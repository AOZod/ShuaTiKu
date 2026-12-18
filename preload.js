const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  boot: () => ipcRenderer.invoke("boot"),
  saveSettings: patch => ipcRenderer.invoke("settings:save", patch),
  scan: () => ipcRenderer.invoke("banks:scan"),
  importFiles: () => ipcRenderer.invoke("banks:import"),
  pickDir: () => ipcRenderer.invoke("banks:pickDir"),
  checkDir: p => ipcRenderer.invoke("banks:checkDir", p),
  openFolder: () => ipcRenderer.invoke("banks:openFolder"),
  copy: text => ipcRenderer.invoke("clipboard:write", text),
  quit: () => ipcRenderer.invoke("app:quit")
});
