const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("settingsApi", {
  load: () => ipcRenderer.invoke("settings:load"),
  save: (next) => ipcRenderer.invoke("settings:save", next),
  testPrint: () => ipcRenderer.invoke("settings:test-print"),
})
