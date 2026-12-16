'use strict';
// Brainbox Code: main process.
const { app, BrowserWindow, ipcMain, dialog, Menu, shell, nativeTheme, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

const IS_MAC = process.platform === 'darwin';
const USER_DIR = app.getPath('userData');
const SETTINGS_FILE = path.join(USER_DIR, 'settings.json');
const SESSION_FILE = path.join(USER_DIR, 'session.json');

const DEFAULT_SETTINGS = {
  theme: 'dark',            // "dark" | "light" | "system"
  fontSize: 14,
  lineHeight: 1.6,
  tabSize: 4,
  insertSpaces: true,
  wordWrap: false,
  minimap: true,
  ligatures: false,
  lineNumbers: true,
  highlightActiveLine: true,
  autoCloseBrackets: true,
  trimTrailingWhitespaceOnSave: false,
  ensureNewlineAtEOF: false,
  restoreSession: true,
  ignoredFolders: ['.git', 'node_modules', '.DS_Store', 'dist', 'build', '__pycache__', '.venv', '.next', 'target']
};

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}
function loadSettings() {
  const user = readJSON(SETTINGS_FILE, null);
  if (!user) writeJSON(SETTINGS_FILE, DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(user || {}) };
}

// Files passed on the command line or via "Open with".
const pendingOpen = [];
for (const arg of process.argv.slice(app.isPackaged ? 1 : 2)) {
  if (arg.startsWith('-') || !fs.existsSync(arg)) continue;
  if (path.resolve(arg) === app.getAppPath()) continue;
  pendingOpen.push(path.resolve(arg));
}
app.on('open-file', (e, p) => {
  e.preventDefault();
  const win = BrowserWindow.getAllWindows()[0];
  if (win) win.webContents.send('open-paths', [p]);
  else pendingOpen.push(p);
});

const windows = new Set();

function createWindow(opts = {}) {
  const settings = loadSettings();
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && nativeTheme.shouldUseDarkColors);
  const bg = dark ? '#16181D' : '#FAFAF7';
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;

  const win = new BrowserWindow({
    width: Math.min(1360, sw - 80),
    height: Math.min(880, sh - 60),
    minWidth: 560,
    minHeight: 360,
    backgroundColor: bg,
    show: false,
    title: 'Brainbox Code',
    icon: path.join(__dirname, '..', '..', 'build', 'icons', '512x512.png'),
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 14, y: 13 },
    titleBarOverlay: IS_MAC ? undefined : { color: dark ? '#1E2128' : '#F0F0EB', symbolColor: dark ? '#9AA1AD' : '#5C626C', height: 38 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  windows.add(win);
  win.forceClose = false;
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), {
    query: { platform: process.platform, fresh: opts.fresh ? '1' : '0' }
  });

  win.on('close', (e) => {
    if (win.forceClose) return;
    e.preventDefault();
    win.webContents.send('request-close');
  });
  win.on('closed', () => windows.delete(win));
  // Test hook: BB_SHOT=out.png [BB_EXEC=js] captures the window after load.
  if (process.env.BB_SHOT && windows.size === 1) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      try {
        if (process.env.BB_EXEC) console.log('BB_RESULT', JSON.stringify(await win.webContents.executeJavaScript(process.env.BB_EXEC)));
        await new Promise((r) => setTimeout(r, +(process.env.BB_WAIT || 800)));
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.BB_SHOT, img.toPNG());
      } catch (err) { console.error('shot failed', err); }
      win.forceClose = true; app.exit(0);
    }, 1200));
  }
  win.on('enter-full-screen', () => win.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen', false));

  // Links open in the system browser, never inside the editor.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  return win;
}

// ---------- IPC ----------
const send = (win, channel, ...args) => win && !win.isDestroyed() && win.webContents.send(channel, ...args);

ipcMain.handle('settings:load', () => ({ settings: loadSettings(), path: SETTINGS_FILE, defaults: DEFAULT_SETTINGS }));
ipcMain.handle('settings:save', (_e, s) => { writeJSON(SETTINGS_FILE, s); return true; });
ipcMain.handle('session:load', () => readJSON(SESSION_FILE, null));
ipcMain.handle('session:save', (_e, s) => { writeJSON(SESSION_FILE, s); return true; });
ipcMain.handle('app:pending-open', () => pendingOpen.splice(0));
ipcMain.handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, electron: process.versions.electron }));

ipcMain.handle('dialog:open-file', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openFile', 'multiSelections'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('dialog:open-folder', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('dialog:save-as', async (e, defaultPath) => {
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('dialog:confirm-unsaved', async (e, names) => {
  const list = names.slice(0, 6).join('\n') + (names.length > 6 ? `\n…and ${names.length - 6} more` : '');
  const r = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
    type: 'warning',
    buttons: ['Save all', "Don't save", 'Cancel'],
    defaultId: 0, cancelId: 2,
    message: names.length === 1 ? `Save changes to ${names[0]}?` : `Save changes to ${names.length} files?`,
    detail: (names.length > 1 ? list + '\n\n' : '') + "Your changes are lost if you don't save them."
  });
  return ['save', 'discard', 'cancel'][r.response];
});

ipcMain.handle('fs:stat', async (_e, p) => {
  try { const s = await fsp.stat(p); return { isDir: s.isDirectory(), size: s.size, mtime: s.mtimeMs }; } catch { return null; }
});
ipcMain.handle('fs:read-dir', async (_e, dir, ignored = []) => {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  return entries
    .filter((d) => !ignored.includes(d.name))
    .map((d) => ({ name: d.name, path: path.join(dir, d.name), isDir: d.isDirectory() || (d.isSymbolicLink() && safeIsDir(path.join(dir, d.name))) }))
    .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) : a.isDir ? -1 : 1));
});
function safeIsDir(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }

// Flat list of files for "Go to file". Capped so a huge folder never stalls the app.
ipcMain.handle('fs:list-files', async (_e, root, ignored = [], limit = 20000) => {
  const out = [];
  const stack = [root];
  while (stack.length && out.length < limit) {
    const dir = stack.pop();
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const d of entries) {
      if (ignored.includes(d.name)) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) stack.push(p);
      else if (d.isFile()) out.push(p);
      if (out.length >= limit) break;
    }
  }
  return out;
});

ipcMain.handle('fs:read-file', async (_e, p) => {
  const buf = await fsp.readFile(p);
  const s = await fsp.stat(p);
  // Treat files with NUL bytes in the first 8 KB as binary.
  const head = buf.subarray(0, 8192);
  if (head.includes(0)) return { binary: true, size: s.size, mtime: s.mtimeMs };
  let text = buf.toString('utf8');
  let bom = false;
  if (text.charCodeAt(0) === 0xfeff) { text = text.slice(1); bom = true; }
  const eol = /\r\n/.test(text.slice(0, 100000)) ? 'CRLF' : 'LF';
  return { text, eol, bom, size: s.size, mtime: s.mtimeMs };
});
ipcMain.handle('fs:write-file', async (_e, p, text, { eol = 'LF', bom = false } = {}) => {
  let out = eol === 'CRLF' ? text.replace(/\r?\n/g, '\r\n') : text;
  if (bom) out = '﻿' + out;
  await fsp.mkdir(path.dirname(p), { recursive: true });
  await fsp.writeFile(p, out, 'utf8');
  const s = await fsp.stat(p);
  return { mtime: s.mtimeMs };
});
ipcMain.handle('fs:create', async (_e, p, isDir) => {
  if (fs.existsSync(p)) throw new Error('A file or folder with that name already exists.');
  if (isDir) await fsp.mkdir(p, { recursive: true });
  else { await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, ''); }
  return true;
});
ipcMain.handle('fs:rename', async (_e, from, to) => {
  if (fs.existsSync(to)) throw new Error('A file or folder with that name already exists.');
  await fsp.rename(from, to); return true;
});
// Plain-text or regex search across the folder, for "Find in folder".
ipcMain.handle('fs:search', async (_e, root, query, opts = {}) => {
  const { regex = false, caseSensitive = false, wholeWord = false, ignored = [], maxResults = 2000 } = opts;
  let src = regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (wholeWord) src = `\\b${src}\\b`;
  let re;
  try { re = new RegExp(src, caseSensitive ? 'g' : 'gi'); } catch (err) { return { error: String(err.message) }; }
  const files = [];
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries; try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const d of entries) {
      if (ignored.includes(d.name)) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) stack.push(p); else if (d.isFile()) files.push(p);
    }
  }
  const results = []; let total = 0; let truncated = false;
  for (const f of files) {
    let buf; try { const st = await fsp.stat(f); if (st.size > 4 * 1024 * 1024) continue; buf = await fsp.readFile(f); } catch { continue; }
    if (buf.subarray(0, 8192).includes(0)) continue;
    const lines = buf.toString('utf8').split(/\r?\n/);
    const matches = [];
    for (let i = 0; i < lines.length; i++) {
      re.lastIndex = 0; const line = lines[i]; let m;
      while ((m = re.exec(line))) {
        matches.push({ line: i + 1, col: m.index, len: m[0].length || 1, text: line.length > 400 ? line.slice(Math.max(0, m.index - 100), m.index + 300) : line, offset: line.length > 400 ? Math.max(0, m.index - 100) : 0 });
        total++; if (!m[0].length) re.lastIndex++;
        if (total >= maxResults) { truncated = true; break; }
      }
      if (truncated) break;
    }
    if (matches.length) results.push({ path: f, matches });
    if (truncated) break;
  }
  return { results, total, truncated, filesSearched: files.length };
});
ipcMain.handle('fs:trash', async (_e, p) => { await shell.trashItem(p); return true; });
ipcMain.handle('shell:reveal', (_e, p) => shell.showItemInFolder(p));
ipcMain.handle('shell:open-external', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });

// Watch the open folder so the sidebar stays current.
const watchers = new Map();
ipcMain.handle('fs:watch', (e, root) => {
  const id = e.sender.id;
  watchers.get(id)?.close();
  watchers.delete(id);
  if (!root) return;
  try {
    let timer = null;
    const w = fs.watch(root, { recursive: process.platform !== 'linux' }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => !e.sender.isDestroyed() && e.sender.send('fs:changed'), 250);
    });
    w.on('error', () => {});
    watchers.set(id, w);
  } catch { /* watching is best-effort */ }
});

ipcMain.on('window:close-confirmed', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) { win.forceClose = true; win.close(); }
});
ipcMain.on('window:new', () => createWindow({ fresh: true }));
ipcMain.on('window:set-title', (e, t) => BrowserWindow.fromWebContents(e.sender)?.setTitle(t));
ipcMain.on('window:set-edited', (e, edited) => BrowserWindow.fromWebContents(e.sender)?.setDocumentEdited?.(edited));
ipcMain.on('window:overlay', (e, dark) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!IS_MAC && win?.setTitleBarOverlay) {
    try { win.setTitleBarOverlay({ color: dark ? '#1E2128' : '#F0F0EB', symbolColor: dark ? '#9AA1AD' : '#5C626C', height: 38 }); } catch {}
  }
  if (win) win.setBackgroundColor(dark ? '#16181D' : '#FAFAF7');
});
ipcMain.on('window:toggle-fullscreen', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.setFullScreen(!win.isFullScreen());
});
ipcMain.on('menu:popup', (e, items) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const menu = Menu.buildFromTemplate(items.map((it) => it === '-' ? { type: 'separator' } : {
    label: it.label, enabled: it.enabled !== false, click: () => send(win, 'menu:picked', it.id)
  }));
  menu.popup({ window: win });
});

// ---------- Application menu ----------
// Every item routes to a renderer command so the palette and menu share one source of truth.
function buildMenu() {
  // Shortcuts are handled in the renderer, so accelerators here are display-only.
  const cmd = (label, id, accelerator, extra = {}) => ({
    label, accelerator, registerAccelerator: false, ...extra,
    click: (_i, win) => {
      if (!win) { if (id === 'window.new') createWindow({ fresh: true }); return; }
      send(win, 'command', id);
    }
  });
  const template = [
    ...(IS_MAC ? [{
      label: 'Brainbox Code',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        cmd('Settings…', 'settings.open', 'Cmd+,'),
        { type: 'separator' },
        { role: 'services' }, { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
        { type: 'separator' }, { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File',
      submenu: [
        cmd('New file', 'file.new', 'CmdOrCtrl+N'),
        cmd('New window', 'window.new', 'CmdOrCtrl+Shift+N'),
        { type: 'separator' },
        cmd('Open file…', 'file.open', 'CmdOrCtrl+O'),
        cmd('Open folder…', 'folder.open', 'CmdOrCtrl+Shift+O'),
        { type: 'separator' },
        cmd('Save', 'file.save', 'CmdOrCtrl+S'),
        cmd('Save as…', 'file.saveAs', 'CmdOrCtrl+Shift+S'),
        cmd('Save all', 'file.saveAll', 'CmdOrCtrl+Alt+S'),
        { type: 'separator' },
        cmd('Reopen closed tab', 'tab.reopen', 'CmdOrCtrl+Shift+T'),
        cmd('Close tab', 'tab.close', 'CmdOrCtrl+W'),
        cmd('Close folder', 'folder.close'),
        ...(IS_MAC ? [] : [{ type: 'separator' }, cmd('Settings', 'settings.open', 'Ctrl+,'), { type: 'separator' }, { role: 'quit', label: 'Exit' }])
      ]
    },
    {
      label: 'Edit',
      submenu: [
        cmd('Undo', 'edit.undo', 'CmdOrCtrl+Z'), cmd('Redo', 'edit.redo', IS_MAC ? 'Cmd+Shift+Z' : 'Ctrl+Y'), { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        cmd('Toggle comment', 'edit.toggleComment', 'CmdOrCtrl+/'),
        cmd('Duplicate line', 'edit.duplicateLine', 'CmdOrCtrl+Shift+D'),
        cmd('Delete line', 'edit.deleteLine', 'CmdOrCtrl+Shift+K'),
        cmd('Move line up', 'edit.moveLineUp', IS_MAC ? 'Cmd+Ctrl+Up' : 'Ctrl+Shift+Up'),
        cmd('Move line down', 'edit.moveLineDown', IS_MAC ? 'Cmd+Ctrl+Down' : 'Ctrl+Shift+Down'),
        { type: 'separator' },
        cmd('Sort lines', 'edit.sortLines', 'F5'),
        cmd('Upper case', 'edit.upper'),
        cmd('Lower case', 'edit.lower')
      ]
    },
    {
      label: 'Selection',
      submenu: [
        cmd('Add next occurrence', 'sel.addNext', 'CmdOrCtrl+D', { registerAccelerator: false }),
        cmd('Select all occurrences', 'sel.all', IS_MAC ? 'Cmd+Ctrl+G' : 'Alt+F3', { registerAccelerator: false }),
        cmd('Split selection into lines', 'sel.splitLines', 'CmdOrCtrl+Shift+L', { registerAccelerator: false }),
        cmd('Add cursor above', 'sel.cursorAbove', IS_MAC ? 'Cmd+Alt+Up' : 'Ctrl+Alt+Up', { registerAccelerator: false }),
        cmd('Add cursor below', 'sel.cursorBelow', IS_MAC ? 'Cmd+Alt+Down' : 'Ctrl+Alt+Down', { registerAccelerator: false }),
        cmd('Expand selection to line', 'sel.line', 'CmdOrCtrl+L', { registerAccelerator: false }),
        cmd('Expand selection to brackets', 'sel.brackets', 'CmdOrCtrl+Shift+M', { registerAccelerator: false })
      ]
    },
    {
      label: 'Find',
      submenu: [
        cmd('Find…', 'find.open', 'CmdOrCtrl+F', { registerAccelerator: false }),
        cmd('Replace…', 'find.replace', IS_MAC ? 'Cmd+Alt+F' : 'Ctrl+H', { registerAccelerator: false }),
        cmd('Find next', 'find.next', 'F3', { registerAccelerator: false }),
        cmd('Find previous', 'find.prev', 'Shift+F3', { registerAccelerator: false }),
        { type: 'separator' },
        cmd('Find in folder…', 'find.inFolder', 'CmdOrCtrl+Shift+F')
      ]
    },
    {
      label: 'View',
      submenu: [
        cmd('Command palette', 'palette.commands', 'CmdOrCtrl+Shift+P'),
        cmd('Go to file…', 'palette.files', 'CmdOrCtrl+P'),
        cmd('Go to symbol…', 'palette.symbols', 'CmdOrCtrl+R'),
        cmd('Go to line…', 'palette.line', 'Ctrl+G'),
        { type: 'separator' },
        cmd('Toggle sidebar', 'view.sidebar', 'CmdOrCtrl+B'),
        cmd('Toggle minimap', 'view.minimap', 'CmdOrCtrl+Shift+J'),
        cmd('Toggle word wrap', 'view.wrap', 'Alt+Z'),
        cmd('Focus mode', 'view.focus', IS_MAC ? 'Cmd+Ctrl+Shift+F' : 'Shift+F11'),
        cmd('Toggle light and dark theme', 'view.theme'),
        { type: 'separator' },
        cmd('Zoom in', 'view.zoomIn', 'CmdOrCtrl+='),
        cmd('Zoom out', 'view.zoomOut', 'CmdOrCtrl+-'),
        cmd('Reset zoom', 'view.zoomReset', 'CmdOrCtrl+0'),
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])
      ]
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(IS_MAC ? [{ type: 'separator' }, { role: 'front' }] : [])]
    },
    {
      label: 'Help',
      submenu: [
        cmd('Keyboard shortcuts', 'help.shortcuts'),
        cmd('Welcome', 'help.welcome')
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const paths = argv.slice(1).filter((a) => !a.startsWith('-') && fs.existsSync(a)).map((a) => path.resolve(a));
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (paths.length) win.webContents.send('open-paths', paths);
    }
  });
  app.setName('Brainbox Code');
  app.setAboutPanelOptions?.({ applicationName: 'Brainbox Code', copyright: 'Your thinking, in code.' });
  app.whenReady().then(() => {
    buildMenu();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (!IS_MAC) app.quit(); });
}
