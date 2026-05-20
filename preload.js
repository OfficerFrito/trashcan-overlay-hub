const {
  contextBridge,
  ipcRenderer
} = require("electron");

contextBridge.exposeInMainWorld(
  "overlayAPI",
  {

    getConfig: () =>
      ipcRenderer.invoke(
        "get-config"
      ),

    saveConfig: config =>
      ipcRenderer.invoke(
        "save-config",
        config
      ),

    resetStats: () =>
      ipcRenderer.invoke(
        "reset-stats"
      ),

    testTTS: () =>
      ipcRenderer.invoke(
        "test-tts"
      ),

    onStatsUpdate: callback => {

      ipcRenderer.on(
        "stats-update",
        (
          event,
          data
        ) => callback(data)
      );
    }
  }
);