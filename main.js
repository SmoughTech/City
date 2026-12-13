// City — desktop shell: launcher window, auto-updater, game window.
const { app, BrowserWindow, ipcMain, shell, Menu, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const { autoUpdater } = require('electron-updater');
const os = require('os');

// Let the game's synthesized audio start without an extra click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let launcherWin = null;
let gameWin = null;
let lastStatus = { state: 'idle' };
let updateReady = false;
let host = null;   // the City server running inside this app (Host & Play)

// addresses other computers on the same network can use to reach this one
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

// conversation settings for the hosted city: which model answers for the citizens. The key is kept encrypted when the
// system offers it (Windows does), never sent to the game window and only used by the server running in this app.
const aiFile = () => path.join(app.getPath('userData'), 'ai.json');
function aiLoad() {
  try {
    const o = JSON.parse(fs.readFileSync(aiFile(), 'utf8'));
    if (o.keyEnc && safeStorage.isEncryptionAvailable()) o.key = safeStorage.decryptString(Buffer.from(o.keyEnc, 'base64'));
    delete o.keyEnc; return o;
  } catch (e) { return { provider: 'off' }; }
}
function aiSave(o) {
  const out = { provider: o.provider || 'off', model: o.model || '', url: o.url || '' };
  if (o.key) { if (safeStorage.isEncryptionAvailable()) out.keyEnc = safeStorage.encryptString(o.key).toString('base64'); else out.key = o.key; }
  fs.mkdirSync(path.dirname(aiFile()), { recursive: true }); fs.writeFileSync(aiFile(), JSON.stringify(out));
}

// start the server once; try the next ports if 7778 is taken (for example by another copy of the server)
function startHost() {
  if (host && host.ready) return Promise.resolve(host.info);
  const S = require('./server/server.js');
  const save = path.join(app.getPath('userData'), 'city-world.json'); // a new file: worlds from City 0.7 and earlier do not carry over
  const tryPort = port => new Promise((resolve, reject) => {
    let srv; srv = S.start({ port, save, ai: aiLoad(), log: (...m) => console.log('[city]', ...m), onListening: () => resolve(srv), onError: e => reject(Object.assign(e, { port })) });
  });
  const attempt = async () => {
    let last;
    for (let port = 7778; port < 7784; port++) {
      try { const srv = await tryPort(port); host = { srv, ready: true, info: { port, addrs: lanAddresses(), save } }; return host.info; }
      catch (e) { last = e; if (e.code !== 'EADDRINUSE') break; }
    }
    host = null;
    throw new Error(last && last.code === 'EADDRINUSE' ? 'Ports 7778 to 7783 are all in use on this computer.' : 'Could not start the server: ' + (last ? last.message : 'unknown error'));
  };
  host = { ready: false, pending: attempt() };
  return host.pending;
}
function stopHost() { if (host && host.srv) { try { host.srv.stop(); } catch (e) { } } host = null; }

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
ipcMain.handle('host', async () => {
  try { const info = host && host.pending && !host.ready ? await host.pending : await startHost(); return { ok: true, ...info }; }
  catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('ai-get', () => { const o = aiLoad(); return { provider: o.provider || 'off', model: o.model || '', url: o.url || '', hasKey: !!o.key }; });
ipcMain.handle('ai-set', (e, o) => {
  const cur = aiLoad(), next = { provider: o.provider, model: o.model, url: o.url, key: o.key || (o.provider === cur.provider ? cur.key : '') };
  aiSave(next);
  if (host && host.ready && host.srv.talk) host.srv.talk.setAI(next); // a city already running picks it up straight away
  return { ok: true };
});
ipcMain.handle('ai-test', async (e, o) => {
  try {
    const { callAI } = require('./server/talk.js'), cur = aiLoad();
    const cfg = { provider: o.provider, model: o.model, url: o.url, key: o.key || cur.key || '' };
    if (cfg.provider === 'off') return { ok: true, text: 'Citizens will use simple built-in replies.' };
    const text = await callAI(cfg, 'You are a friendly person on a city street. Answer in one short sentence.', [{ role: 'user', content: 'Hi! How is your day going?' }]);
    return { ok: true, text };
  } catch (err) { return { ok: false, text: String(err.message || err) }; }
});
ipcMain.handle('host-info', () => host && host.ready ? { ok: true, ...host.info } : { ok: false });
ipcMain.on('check-updates', () => { if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => {}); });
ipcMain.on('install-update', () => { if (updateReady) { stopHost(); autoUpdater.quitAndInstall(false, true); } });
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
  app.on('before-quit', () => stopHost()); // saves the hosted world
}
