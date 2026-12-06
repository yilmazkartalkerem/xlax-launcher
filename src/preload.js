const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('xlax', {
  login: () => ipcRenderer.invoke('xlax:login'),
  play: (authData) => ipcRenderer.invoke('xlax:play', authData),
  onProgress: (cb) => ipcRenderer.on('xlax:progress', (_e, data) => cb(data)),
  onClosed: (cb) => ipcRenderer.on('xlax:closed', () => cb()),
  openSite: () => ipcRenderer.invoke('xlax:openSite'),
  getSettings: () => ipcRenderer.invoke('xlax:getSettings'),
  setMaxRam: (gb) => ipcRenderer.invoke('xlax:setMaxRam', gb),
  uploadSkin: (payload) => ipcRenderer.invoke('xlax:uploadSkin', payload),
});
