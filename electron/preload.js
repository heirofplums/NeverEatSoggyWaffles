const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('hy', {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  on: (channel, cb) => {
    const listener = (e, ...args) => cb(...args);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  // Resolve a DataTransfer File to its real path (needed for folder drag & drop).
  pathFor: file => webUtils.getPathForFile(file),
  platform: process.platform,
  // Custom title-bar window controls.
  win: {
    minimize: () => ipcRenderer.invoke('win:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
    close: () => ipcRenderer.invoke('win:close'),
    isMaximized: () => ipcRenderer.invoke('win:isMaximized'),
    onMaximizeChange: cb => {
      const l = (e, v) => cb(v);
      ipcRenderer.on('win:maximized', l);
      return () => ipcRenderer.removeListener('win:maximized', l);
    }
  }
});
