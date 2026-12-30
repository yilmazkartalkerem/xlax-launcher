const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('xlax', {
  login: () => ipcRenderer.invoke('xlax:login'),
  tryAutoLogin: () => ipcRenderer.invoke('xlax:tryAutoLogin'),
  logout: () => ipcRenderer.invoke('xlax:logout'),
  play: (authData) => ipcRenderer.invoke('xlax:play', authData),
  onProgress: (cb) => ipcRenderer.on('xlax:progress', (_e, data) => cb(data)),
  onClosed: (cb) => ipcRenderer.on('xlax:closed', () => cb()),
  openSite: () => ipcRenderer.invoke('xlax:openSite'),
  openInsta: () => ipcRenderer.invoke('xlax:openInsta'),
  getSettings: () => ipcRenderer.invoke('xlax:getSettings'),
  setMaxRam: (gb) => ipcRenderer.invoke('xlax:setMaxRam', gb),
  selectMod: () => ipcRenderer.invoke('xlax:selectMod'),
  clearMod: () => ipcRenderer.invoke('xlax:clearMod'),
  openModsFolder: () => ipcRenderer.invoke('xlax:openModsFolder'),
});
