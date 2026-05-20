const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Menu,
  shell
} = require("electron");

const { autoUpdater } = require("electron-updater");

const path = require("path");
const fs = require("fs");

const defaultConfig = {
  twitchUsername: "trashcangaming130",
  tiktokUsername: "_trashcan_gaming",

  botName: "TrashBot",
  filterEmojis: true,
  filterMessageEmojis: false,

  ttsEnabled: true,
  giftTTSEnabled: true,
  ttsVolume: 1,

  soundEffectsEnabled: true,
  aiRepliesEnabled: true,

  theme: "trashcan",

  trashBotReplies: [
    { trigger: "hello", reply: "Welcome to the dumpster." },
    { trigger: "gg", reply: "GG, that was clean." },
    { trigger: "trash", reply: "Stay trashy." }
  ]
};

let overlayServer;
let mainWindow;
let ttsWindow;

function getConfigPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function ensureConfig() {
  const configPath = getConfigPath();

  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, JSON.stringify(defaultConfig, null, 2));
  }

  return configPath;
}

function readConfig() {
  const saved = JSON.parse(fs.readFileSync(ensureConfig(), "utf8"));
  return { ...defaultConfig, ...saved };
}

function saveConfig(config) {
  fs.writeFileSync(ensureConfig(), JSON.stringify(config, null, 2));
}

function setupMenu() {
  const template = [
    {
      label: "Help",
      submenu: [
        { label: "Discord: @trashcan_gaming", enabled: false },
        { label: `Version ${app.getVersion()}`, enabled: false }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  setupMenu();

  mainWindow = new BrowserWindow({
    width: 1420,
    height: 1040,
    resizable: true,
    title: "Trashcan Overlay Hub",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, "public", "control.html"));
}

function createTTSWindow() {
  ttsWindow = new BrowserWindow({
    width: 300,
    height: 200,
    show: false,
    title: "Trashcan TTS Engine",
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      autoplayPolicy: "no-user-gesture-required"
    }
  });

  ttsWindow.loadFile(path.join(__dirname, "public", "tts.html"));
}

function speakApp(text) {
  const config = readConfig();

  if (config.ttsEnabled === false) return;
  if (!ttsWindow) return;

  ttsWindow.webContents.send("speak", {
    text: String(text || ""),
    volume: config.ttsVolume ?? 1
  });
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = true;

  autoUpdater.on("update-downloaded", async () => {
    const result = await dialog.showMessageBox(mainWindow, {
      type: "info",
      buttons: ["Restart Now", "Later"],
      defaultId: 0,
      cancelId: 1,
      title: "Update Ready",
      message: "A new Trashcan Overlay Hub update is ready.",
      detail: "Restart the app to install it."
    });

    if (result.response === 0) {
      autoUpdater.quitAndInstall();
    }
  });

  autoUpdater.on("error", err => {
    console.log("Auto updater error:", err);
  });
}

app.whenReady().then(() => {
  overlayServer = require("./server");

  const config = readConfig();

  createTTSWindow();

  overlayServer.start(config);

  overlayServer.onTTS(data => {
    speakApp(`${data.username} says ${data.message}`);
  });

  overlayServer.onStats(data => {
    if (mainWindow) {
      mainWindow.webContents.send("stats-update", data);
    }
  });

  createWindow();
  setupAutoUpdater();

  if (app.isPackaged) {
    autoUpdater.checkForUpdatesAndNotify();
  }
});

ipcMain.handle("get-config", () => {
  return readConfig();
});

ipcMain.handle("save-config", async (event, newConfig) => {
  const cleanConfig = {
    ...readConfig(),
    ...newConfig,

    twitchUsername: String(newConfig.twitchUsername || "").trim().replace("@", ""),
    tiktokUsername: String(newConfig.tiktokUsername || "").trim().replace("@", ""),
    botName: String(newConfig.botName || "TrashBot").trim(),

    filterEmojis: newConfig.filterEmojis === true,
    filterMessageEmojis: newConfig.filterMessageEmojis === true,

    ttsEnabled: newConfig.ttsEnabled === true,
    giftTTSEnabled: newConfig.giftTTSEnabled === true,

    trashBotReplies: Array.isArray(newConfig.trashBotReplies)
      ? newConfig.trashBotReplies
      : []
  };

  saveConfig(cleanConfig);
  overlayServer.updateConfig(cleanConfig);

  return true;
});

ipcMain.handle("reset-stats", () => {
  overlayServer.resetStats();
  return true;
});

ipcMain.handle("test-tts", () => {
  speakApp("Trashcan Overlay Hub TTS is working.");
  return true;
});

app.on("window-all-closed", () => {
  app.quit();
});