// 校園訊息通知 — 主程式
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, screen, nativeImage, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const { Auth, AuthError } = require('./auth');
const { Api } = require('./api');
const { Store, isQuiet } = require('./store');

const ASSETS = path.join(__dirname, '..', 'assets');
const RENDERER = path.join(__dirname, 'renderer');
const PRELOAD = path.join(__dirname, 'preload.js');

let cfg = null;
let auth, api, store;
let tray = null, mainWin = null, popupWin = null, flasherWin = null;
let pollTimer = null, polling = false, online = false, lastError = '';
let popupQueue = [];
let popupHideTimer = null;
let quitting = false;

/* ───────────────────────── 設定檔 ───────────────────────── */

function loadConfig() {
  // 優先讀取安裝目錄旁的 config.json（方便學校不重新打包就改設定），其次是程式內建的
  const candidates = [
    path.join(path.dirname(app.getPath('exe')), 'config.json'),
    path.join(app.getAppPath(), 'config.json')
  ];
  for (const file of candidates) {
    try {
      const c = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (c.gasUrl && c.googleClientId && c.googleClientSecret) return c;
    } catch { /* 下一個 */ }
  }
  return null;
}

/* ───────────────────────── 狀態快照（給畫面用） ───────────────────────── */

function snapshot() {
  if (!cfg) return { configOk: false };
  const d = store.data;
  const msgs = Object.values(d.messages)
    .map((m) => ({ ...m, state: d.state[m.id] || {} }))
    .sort((a, b) => b.createdAt - a.createdAt);
  return {
    configOk: true,
    signedIn: auth.isSignedIn(),
    account: d.account,
    user: d.user,
    serverConfig: d.serverConfig,
    settings: d.settings,
    inbox: msgs.filter((m) => !m.state.deleted),
    deleted: msgs.filter((m) => m.state.deleted).sort((a, b) => b.state.deletedAt - a.state.deletedAt),
    online,
    lastError,
    quiet: isQuiet(d.settings.quietRanges),
    unread: store.unreadIds().length,
    appVersion: app.getVersion()
  };
}

let lastSnapshotJson = '';
function broadcast() {
  if (!cfg) return;
  const snap = snapshot();
  const json = JSON.stringify(snap);
  if (json !== lastSnapshotJson) {
    // 只在內容有變時才更新畫面，避免每 10 秒重繪打斷使用者操作
    lastSnapshotJson = json;
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('state', snap);
    updateTray();
  }
  updateFlasher();
}

/* ───────────────────────── 輪詢後台 ───────────────────────── */

function schedulePoll(ms) {
  clearTimeout(pollTimer);
  const sec = (store.data.serverConfig && store.data.serverConfig.pollSeconds) || 20;
  pollTimer = setTimeout(() => pollOnce(), ms != null ? ms : sec * 1000);
}

async function pollOnce(full = false) {
  if (!auth.isSignedIn()) return;
  if (polling) return;
  polling = true;
  try {
    const d = store.data;
    const res = await api.call('poll', { version: d.version, full: full || !d.version });
    online = true;
    lastError = '';
    d.user = res.user;
    if (res.config) d.serverConfig = res.config;
    if (res.changed) {
      store.merge(res, d.account);
      d.version = res.version;
    }
    store.save();
  } catch (e) {
    online = false;
    lastError = e.message;
    if (e instanceof AuthError && !auth.isSignedIn()) store.resetAccount(null);
  } finally {
    polling = false;
    evaluate();
    if (auth.isSignedIn()) schedulePoll();
  }
}

/* ───────────────────────── 通知判斷 ───────────────────────── */

function evaluate() {
  if (!cfg) return;
  const d = store.data;
  store.dueReminders();
  const quiet = isQuiet(d.settings.quietRanges);
  let changed = false;

  // 舊的在前，讓彈窗依時間順序出現
  const unread = store.unreadIds().sort((a, b) => d.messages[a].createdAt - d.messages[b].createdAt);
  for (const id of unread) {
    const s = d.state[id];
    const urgent = d.messages[id].priority === 'urgent';
    if (quiet && !urgent) {
      if (!s.notified) { s.notified = 'flasher'; changed = true; }
    } else if (s.notified !== 'popup') {
      // 非靜音時段（或緊急訊息），以及靜音時段結束後，跳出通知卡片
      s.notified = 'popup';
      changed = true;
      enqueuePopup(id);
    }
  }
  if (changed) store.save();
  broadcast();
}

/* ───────────────────────── 系統匣 ───────────────────────── */

function trayIcon(unread) {
  const img = nativeImage.createFromPath(path.join(ASSETS, unread ? 'tray-unread.png' : 'tray.png'));
  return img.resize({ width: 16, height: 16 });
}

function createTray() {
  tray = new Tray(trayIcon(false));
  tray.on('click', openMain);
  updateTray();
}

function updateTray() {
  if (!tray) return;
  const n = store ? store.unreadIds().length : 0;
  tray.setImage(trayIcon(n > 0));
  tray.setToolTip(n ? `校園訊息通知 — 未讀 ${n} 則` : '校園訊息通知');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '開啟訊息中心', click: openMain },
    { label: '全部標為已讀', enabled: n > 0, click: () => { store.markAllRead(); hidePopup(); broadcast(); } },
    { label: '立即檢查新訊息', enabled: !!(auth && auth.isSignedIn()), click: () => pollOnce(true) },
    { type: 'separator' },
    { label: '結束程式', click: () => { quitting = true; app.quit(); } }
  ]));
}

/* ───────────────────────── 主視窗 ───────────────────────── */

function createMain() {
  mainWin = new BrowserWindow({
    width: 980,
    height: 700,
    minWidth: 720,
    minHeight: 500,
    show: false,
    title: '校園訊息通知',
    icon: path.join(ASSETS, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
  });
  mainWin.loadFile(path.join(RENDERER, 'index.html'));
  mainWin.on('close', (e) => {
    if (!quitting) { e.preventDefault(); mainWin.hide(); }
  });
  lockNavigation(mainWin);
}

function openMain(tab) {
  if (!mainWin || mainWin.isDestroyed()) createMain();
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
  if (typeof tab === 'string') mainWin.webContents.send('goto', tab);
}

/** 視窗內不允許跳到其他網址；所有連結一律用系統瀏覽器開啟 */
function lockNavigation(win) {
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); openExternal(url); }
  });
}

function openExternal(url) {
  if (/^https?:\/\//i.test(String(url))) shell.openExternal(url);
}

/* ───────────────────────── 通知卡片（右下角） ───────────────────────── */

function createPopup() {
  popupWin = new BrowserWindow({
    width: 380,
    height: 230,
    show: false,
    frame: false,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    minimizable: false,
    maximizable: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
  });
  popupWin.setAlwaysOnTop(true, 'screen-saver');
  popupWin.loadFile(path.join(RENDERER, 'popup.html'));
  lockNavigation(popupWin);
}

function enqueuePopup(id) {
  if (!popupQueue.includes(id)) popupQueue.push(id);
  showPopup(true);
}

function showPopup(withSound) {
  const d = store.data;
  popupQueue = popupQueue.filter((id) => d.messages[id] && d.state[id] && !d.state[id].read && !d.state[id].deleted);
  if (!popupQueue.length) { hidePopup(); return; }
  if (!popupWin || popupWin.isDestroyed()) createPopup();

  const id = popupQueue[0];
  const msg = { ...d.messages[id], state: d.state[id] };
  const payload = { msg, more: popupQueue.length - 1, sound: withSound && d.settings.sound };
  const send = () => popupWin.webContents.send('popup', payload);
  if (popupWin.webContents.isLoading()) popupWin.webContents.once('did-finish-load', send); else send();

  const wa = screen.getPrimaryDisplay().workArea;
  const [w, h] = popupWin.getSize();
  popupWin.setPosition(wa.x + wa.width - w - 12, wa.y + wa.height - h - 12);
  if (msg.priority === 'urgent') { popupWin.show(); popupWin.focus(); } else popupWin.showInactive();

  // 一般訊息 30 秒後自動收起（仍為未讀，系統匣會顯示數量）；重要與緊急訊息要使用者自己關閉
  clearTimeout(popupHideTimer);
  if (msg.priority === 'normal') popupHideTimer = setTimeout(() => { popupQueue = []; hidePopup(); }, 30000);
}

function hidePopup() {
  clearTimeout(popupHideTimer);
  if (popupWin && !popupWin.isDestroyed()) popupWin.hide();
}

/* ───────────────────────── 左上角閃爍小圖示（靜音時段） ───────────────────────── */

function createFlasher() {
  flasherWin = new BrowserWindow({
    width: 44,
    height: 44,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
  });
  flasherWin.setAlwaysOnTop(true, 'screen-saver');
  flasherWin.setVisibleOnAllWorkspaces(true);
  flasherWin.loadFile(path.join(RENDERER, 'flasher.html'));
}

function updateFlasher() {
  const d = store.data;
  const quiet = isQuiet(d.settings.quietRanges);
  const n = store.unreadIds().length;
  const shouldShow = auth.isSignedIn() && quiet && n > 0;
  if (!shouldShow) {
    if (flasherWin && !flasherWin.isDestroyed() && flasherWin.isVisible()) flasherWin.hide();
    return;
  }
  if (!flasherWin || flasherWin.isDestroyed()) createFlasher();
  const wa = screen.getPrimaryDisplay().workArea;
  flasherWin.setPosition(wa.x + 6, wa.y + 6);
  const send = () => flasherWin.webContents.send('flasher', { count: n });
  if (flasherWin.webContents.isLoading()) flasherWin.webContents.once('did-finish-load', send); else send();
  if (!flasherWin.isVisible()) flasherWin.showInactive();
}

/* ───────────────────────── IPC：畫面呼叫的功能 ───────────────────────── */

function handle(name, fn) {
  ipcMain.handle(name, async (_e, ...args) => {
    try {
      const result = await fn(...args);
      return { ok: true, result };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });
}

function registerIpc() {
  handle('state:get', () => snapshot());

  handle('auth:signIn', async () => {
    const email = await auth.signIn();
    if (store.data.account !== email) store.resetAccount(email);
    const res = await api.call('me');
    store.data.user = res.user;
    store.data.serverConfig = res.config;
    store.save();
    await pollOnce(true);
    return snapshot();
  });

  handle('auth:signOut', () => {
    auth.signOut();
    clearTimeout(pollTimer);
    store.resetAccount(null);
    popupQueue = [];
    hidePopup();
    broadcast();
  });

  handle('poll:now', () => pollOnce(true));

  handle('msg:read', (id) => { store.markRead(id); showPopup(false); broadcast(); });
  handle('msg:readAll', () => { store.markAllRead(); hidePopup(); broadcast(); });
  handle('msg:delete', (id) => { store.delete(id); showPopup(false); broadcast(); });
  handle('msg:restore', (id) => { store.restore(id); broadcast(); });
  handle('msg:remind', (id, at) => {
    if (at != null && (typeof at !== 'number' || at <= Date.now())) throw new Error('提醒時間必須在未來');
    store.setRemind(id, at);
    showPopup(false);
    broadcast();
  });

  handle('msg:send', async (payload) => {
    const res = await api.call('send', payload);
    pollOnce(true);
    return res.id;
  });

  handle('directory', async () => (await api.call('directory')).users);
  handle('admin:users', async () => (await api.call('adminListUsers')).users);
  handle('admin:updateUser', async (user) => { await api.call('adminUpdateUser', { user }); });
  handle('admin:messages', async () => (await api.call('adminMessages')).messages);
  handle('admin:forceDelete', async (id) => { await api.call('forceDelete', { id }); await pollOnce(true); });

  handle('settings:save', (settings) => {
    const s = store.data.settings;
    if (Array.isArray(settings.quietRanges)) {
      s.quietRanges = settings.quietRanges
        .filter((r) => /^\d\d:\d\d$/.test(r.start) && /^\d\d:\d\d$/.test(r.end) && r.start < r.end)
        .map((r) => ({ days: (r.days || []).map(Number).filter((x) => x >= 0 && x <= 6), start: r.start, end: r.end }));
    }
    if (typeof settings.sound === 'boolean') s.sound = settings.sound;
    if (typeof settings.autoStart === 'boolean') { s.autoStart = settings.autoStart; applyAutoStart(); }
    store.save();
    evaluate();
  });

  handle('open:external', (url) => openExternal(url));
  handle('open:main', (tab) => openMain(tab));
  handle('popup:close', () => { popupQueue = []; hidePopup(); });
}

/* ───────────────────────── 其他 ───────────────────────── */

function applyAutoStart() {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!store.data.settings.autoStart });
}

function setupAutoUpdate() {
  if (!app.isPackaged) return;
  try {
    const { autoUpdater } = require('electron-updater');
    const check = () => autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    check();
    setInterval(check, 6 * 3600 * 1000);
  } catch { /* 沒裝 electron-updater 就略過 */ }
}

/* ───────────────────────── 啟動 ───────────────────────── */

// 讓通知卡片不需要使用者先點擊就能發出提示音
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => openMain());

  app.whenReady().then(() => {
    app.setAppUserModelId('tw.edu.school.notify');
    cfg = loadConfig();
    registerIpc();

    if (!cfg) {
      // 沒有設定檔：只開主視窗顯示說明
      createMain();
      mainWin.once('ready-to-show', () => mainWin.show());
      return;
    }

    auth = new Auth(cfg);
    api = new Api(cfg, auth);
    store = new Store();

    createTray();
    createMain();
    applyAutoStart();
    setupAutoUpdate();

    const needsAttention = !auth.isSignedIn() || !store.data.user || store.data.user.status !== 'active';
    if (needsAttention) mainWin.once('ready-to-show', () => mainWin.show());

    if (auth.isSignedIn()) pollOnce(true);
    setInterval(evaluate, 10000);
    powerMonitor.on('resume', () => pollOnce(true));
    screen.on('display-metrics-changed', () => updateFlasher());
  });

  app.on('window-all-closed', () => { /* 常駐系統匣，不結束 */ });
  app.on('before-quit', () => { quitting = true; if (store) store.flush(); });
}
