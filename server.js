const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const tmi = require("tmi.js");
const { WebcastPushConnection } = require("tiktok-live-connector");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const publicPath = path.join(__dirname, "public");
app.use(express.static(publicPath));

let twitchClient = null;
let tiktokLive = null;
let hasStarted = false;
let ttsCallback = null;
let statsCallback = null;
let currentConfig = {};

const pendingGifts = new Map();
const recentChats = new Map();

let stats = {
  twitchMessages: 0,
  tiktokMessages: 0,
  gifts: 0,
  aiReplies: 0,
  startedAt: Date.now()
};

function cleanUsername(username) {
  let name = String(username || "");

  const filterOn =
    currentConfig.filterEmojis === true ||
    currentConfig.filterEmojis === "true" ||
    currentConfig.filterEmojis === undefined;

  if (filterOn) {
    name = name
      .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
      .replace(/[^\w\s]/g, "");
  }

  return name.replace(/\s+/g, " ").trim() || "Viewer";
}

function cleanMessage(message) {
  let msg = String(message || "");

  if (currentConfig.filterMessageEmojis === true) {
    msg = msg.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "");
  }

  return msg.replace(/\s+/g, " ").trim();
}

function isDuplicateChat(platform, username, message) {
  const key = `${platform}-${username}-${message}`;
  const now = Date.now();
  const lastSeen = recentChats.get(key);

  if (lastSeen && now - lastSeen < 30000) {
    return true;
  }

  recentChats.set(key, now);

  setTimeout(() => {
    recentChats.delete(key);
  }, 35000);

  return false;
}

function emitStats() {
  if (statsCallback) statsCallback(stats);
  io.emit("statsUpdate", stats);
}

function sendTTS(data) {
  if (ttsCallback && currentConfig.ttsEnabled !== false) {
    ttsCallback(data);
  }
}

function getBotName() {
  return currentConfig.botName || "TrashBot";
}

function getTrashBotReply(message) {
  if (!currentConfig.aiRepliesEnabled) return null;

  const msg = String(message || "").toLowerCase();

  const replies = Array.isArray(currentConfig.trashBotReplies)
    ? currentConfig.trashBotReplies
    : [];

  for (const item of replies) {
    const trigger = String(item.trigger || "").toLowerCase().trim();
    const reply = String(item.reply || "").trim();

    if (trigger && reply && msg.includes(trigger)) {
      return reply;
    }
  }

  return null;
}

function emitChat(platform, username, message) {
  io.emit("chatMessage", {
    platform,
    username,
    message
  });

  sendTTS({
    username,
    message
  });

  const botReply = getTrashBotReply(message);

  if (botReply) {
    stats.aiReplies++;
    emitStats();

    setTimeout(() => {
      io.emit("chatMessage", {
        platform: "bot",
        username: getBotName(),
        message: botReply
      });

      sendTTS({
        username: getBotName(),
        message: botReply
      });
    }, 800);
  }
}

function startTwitch(username) {
  if (!username) return;

  if (twitchClient) {
    twitchClient.disconnect().catch(() => {});
  }

  twitchClient = new tmi.Client({
    channels: [username]
  });

  twitchClient.connect().catch(() => {
    console.log("Twitch connection failed.");
  });

  twitchClient.on("connected", () => {
    console.log(`Connected to Twitch chat: ${username}`);
  });

  twitchClient.on("message", (channel, tags, message, self) => {
    if (self) return;

    const cleanUser = cleanUsername(tags["display-name"] || "Twitch Viewer");
    const cleanText = cleanMessage(message);

    stats.twitchMessages++;
    emitStats();

    emitChat("twitch", cleanUser, cleanText);
  });
}

function startTikTok(username) {
  if (!username) return;

  if (tiktokLive) {
    try {
      tiktokLive.disconnect();
    } catch {}
  }

  tiktokLive = new WebcastPushConnection(username, {
    requestPolling: true,
    processInitialData: false,
    requestPollingIntervalMs: 2000
  });

  tiktokLive.connect()
    .then(() => {
      console.log(`Connected to TikTok LIVE: @${username}`);
    })
    .catch(err => {
      const msg = String(err || "");

      if (msg.includes("NoWSUpgradeError")) {
        console.log("TikTok needs polling/session support. Twitch/overlay still running.");
        return;
      }

      console.log("TikTok connection failed. Twitch/overlay still running.");
    });

  tiktokLive.on("chat", data => {
    const cleanUser = cleanUsername(data.nickname || data.uniqueId || "TikTok Viewer");
    const cleanText = cleanMessage(data.comment);

    if (!isDuplicateChat("tiktok", cleanUser, cleanText)) {
      stats.tiktokMessages++;
      emitStats();
      emitChat("tiktok", cleanUser, cleanText);
    }
  });

  tiktokLive.on("gift", data => {
    const cleanUser = cleanUsername(data.nickname || data.uniqueId || "Viewer");
    const giftName = data.giftName || "Gift";
    const repeatCount = data.repeatCount || 1;
    const key = `${cleanUser}-${giftName}`;

    if (pendingGifts.has(key)) {
      clearTimeout(pendingGifts.get(key).timeout);
    }

    pendingGifts.set(key, {
      cleanUser,
      giftName,
      repeatCount,
      timeout: setTimeout(() => {
        const gift = pendingGifts.get(key);

        if (!gift) return;

        pendingGifts.delete(key);

        const alertText = `${gift.cleanUser} sent ${gift.giftName} x${gift.repeatCount}`;

        stats.gifts++;
        emitStats();

        io.emit("streamAlert", {
          type: "gift",
          text: alertText
        });

        if (currentConfig.giftTTSEnabled !== false) {
          sendTTS({
            username: "Gift alert",
            message: alertText
          });
        }
      }, 1800)
    });
  });
}

function updateConfig(config) {
  currentConfig = {
    ...currentConfig,
    ...config
  };

  io.emit("themeChange", {
    theme: currentConfig.theme || "trashcan"
  });

  startTwitch(currentConfig.twitchUsername);
  startTikTok(currentConfig.tiktokUsername);
}

function resetStats() {
  stats = {
    twitchMessages: 0,
    tiktokMessages: 0,
    gifts: 0,
    aiReplies: 0,
    startedAt: Date.now()
  };

  emitStats();
}

function start(config) {
  if (hasStarted) return;

  hasStarted = true;

  updateConfig(config);

  io.on("connection", socket => {
    console.log("Overlay connected");

    socket.emit("themeChange", {
      theme: currentConfig.theme || "trashcan"
    });

    socket.emit("statsUpdate", stats);

    socket.on("disconnect", () => {
      console.log("Overlay disconnected");
    });
  });

  server.listen(3000, () => {
    console.log("Overlay running at http://127.0.0.1:3000/overlay.html");
    console.log("Chat only: http://127.0.0.1:3000/chat.html");
    console.log("Alerts only: http://127.0.0.1:3000/alerts.html");
  });
}

module.exports = {
  start,
  updateConfig,
  resetStats,
  onTTS: callback => {
    ttsCallback = callback;
  },
  onStats: callback => {
    statsCallback = callback;
  }
};