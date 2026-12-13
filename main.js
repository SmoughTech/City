// City — desktop shell: launcher window, auto-updater, game window.
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

// Let the game's synthesized audio start without an extra click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let launcherWin = null;
let gameWin = null;
let lastStatus = { state: 'idle' };
let updateReady = false;

function sendStatus(status) {
  lastStatus = status;
  if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send('update-status', status);
}

function notesToText(notes) {
  if (!notes) return '';
  if (Array.isArray(notes)) return notes.map(n => `v${n.version}\n${n.note || ''}`).join('\n\n');
  return String(notes);
}

function createLauncher() {
  launcherWin = new BrowserWindow({
    width: 980, height: 620, minWidth: 820, minHeight: 540,
    backgroundColor: '#0e1520', show: false, autoHideMenuBar: true, title: 'City',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  launcherWin.loadFile(path.join(__dirname, 'launcher', 'index.html'));
  launcherWin.once('ready-to-show', () => launcherWin.show());
  launcherWin.on('closed', () => { launcherWin = null; if (!gameWin) app.quit(); });
}

function createGame(query) {
  if (gameWin) { gameWin.focus(); return; }
  gameWin = new BrowserWindow({
    width: 1600, height: 900, minWidth: 960, minHeight: 600,
    backgroundColor: '#9fb8c8', autoHideMenuBar: true, title: 'City',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  gameWin.loadFile(path.join(__dirname, 'game', 'index.html'), { query: query || {} });
  // F11 toggles fullscreen; Ctrl+Shift+I opens devtools for debugging.
  gameWin.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { gameWin.setFullScreen(!gameWin.isFullScreen()); e.preventDefault(); }
    if (input.control && input.shift && input.key.toLowerCase() === 'i') gameWin.webContents.toggleDevTools();
  });
  gameWin.on('closed', () => {
    gameWin = null;
    if (launcherWin) launcherWin.show(); else app.quit();
  });
  if (launcherWin) launcherWin.hide();
}

function setupUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => sendStatus({ state: 'checking' }));
  autoUpdater.on('update-available', info => sendStatus({ state: 'available', version: info.version, notes: notesToText(info.releaseNotes) }));
  autoUpdater.on('update-not-available', () => sendStatus({ state: 'latest', version: app.getVersion() }));
  autoUpdater.on('download-progress', p => sendStatus({ state: 'downloading', percent: p.percent, bps: p.bytesPerSecond, transferred: p.transferred, total: p.total }));
  autoUpdater.on('update-downloaded', info => { updateReady = true; sendStatus({ state: 'ready', version: info.version, notes: notesToText(info.releaseNotes) }); });
  autoUpdater.on('error', err => sendStatus({ state: 'error', message: (err && err.message) ? err.message.split('\n')[0] : String(err) }));

  if (!app.isPackaged) { sendStatus({ state: 'dev', version: app.getVersion() }); return; }
  autoUpdater.checkForUpdates().catch(err => sendStatus({ state: 'error', message: String(err.message || err) }));
}

ipcMain.handle('get-info', () => ({ version: app.getVersion(), status: lastStatus, packaged: app.isPackaged }));
ipcMain.on('play', (e, q) => createGame({ server: String((q && q.server) || ''), launch: '1' }));
ipcMain.on('check-updates', () => { if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => {}); });
ipcMain.on('install-update', () => { if (updateReady) autoUpdater.quitAndInstall(false, true); });
ipcMain.on('open-external', (e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
ipcMain.on('quit', () => app.quit());
ipcMain.on('game-res', (e, o) => {
  if (!gameWin || !o) return;
  if (o.full) { gameWin.setFullScreen(true); return; }
  const w = Math.max(960, Math.min(7680, o.w | 0)), h = Math.max(600, Math.min(4320, o.h | 0));
  if (gameWin.isFullScreen()) gameWin.setFullScreen(false);
  gameWin.setContentSize(w, h); gameWin.center();
});
ipcMain.on('game-leave', () => { if (gameWin) gameWin.close(); });

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else {
  app.on('second-instance', () => { const w = gameWin || launcherWin; if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createLauncher();
    launcherWin.webContents.once('did-finish-load', () => setupUpdater());
  });
  app.on('window-all-closed', () => app.quit());
}
