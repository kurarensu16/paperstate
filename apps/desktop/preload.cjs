const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("paperstateDesktop", {
  isDesktop: true,
  pickFolder: () => ipcRenderer.invoke("paperstate:pick-folder"),
  openDataFolder: () => ipcRenderer.invoke("paperstate:open-data-folder"),
});
