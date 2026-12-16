'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (channel) => (fn) => {
  const h = (_e, ...args) => fn(...args);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('bb', {
  settings: {
    load: () => ipcRenderer.invoke('settings:load'),
    save: (s) => ipcRenderer.invoke('settings:save', s)
  },
  session: {
    load: () => ipcRenderer.invoke('session:load'),
    save: (s) => ipcRenderer.invoke('session:save', s)
  },
  app: {
    pendingOpen: () => ipcRenderer.invoke('app:pending-open'),
    info: () => ipcRenderer.invoke('app:info')
  },
  dialog: {
    openFile: () => ipcRenderer.invoke('dialog:open-file'),
    openFolder: () => ipcRenderer.invoke('dialog:open-folder'),
    saveAs: (p) => ipcRenderer.invoke('dialog:save-as', p),
    confirmUnsaved: (names) => ipcRenderer.invoke('dialog:confirm-unsaved', names)
  },
  fs: {
    stat: (p) => ipcRenderer.invoke('fs:stat', p),
    readDir: (p, ignored) => ipcRenderer.invoke('fs:read-dir', p, ignored),
    listFiles: (root, ignored) => ipcRenderer.invoke('fs:list-files', root, ignored),
    readFile: (p) => ipcRenderer.invoke('fs:read-file', p),
    writeFile: (p, text, opts) => ipcRenderer.invoke('fs:write-file', p, text, opts),
    create: (p, isDir) => ipcRenderer.invoke('fs:create', p, isDir),
    rename: (a, b) => ipcRenderer.invoke('fs:rename', a, b),
    trash: (p) => ipcRenderer.invoke('fs:trash', p),
    search: (root, q, opts) => ipcRenderer.invoke('fs:search', root, q, opts),
    watch: (root) => ipcRenderer.invoke('fs:watch', root),
    onChanged: on('fs:changed')
  },
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  shell: {
    reveal: (p) => ipcRenderer.invoke('shell:reveal', p),
    openExternal: (u) => ipcRenderer.invoke('shell:open-external', u)
  },
  win: {
    closeConfirmed: () => ipcRenderer.send('window:close-confirmed'),
    newWindow: () => ipcRenderer.send('window:new'),
    setTitle: (t) => ipcRenderer.send('window:set-title', t),
    setEdited: (b) => ipcRenderer.send('window:set-edited', b),
    setOverlay: (dark) => ipcRenderer.send('window:overlay', dark),
    toggleFullscreen: () => ipcRenderer.send('window:toggle-fullscreen'),
    popup: (items) => ipcRenderer.send('menu:popup', items),
    onMenuPicked: on('menu:picked'),
    onCommand: on('command'),
    onRequestClose: on('request-close'),
    onOpenPaths: on('open-paths'),
    onFullscreen: on('fullscreen')
  }
});
