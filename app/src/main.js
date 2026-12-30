// 校園訊息通知 — 主程式
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, screen, nativeImage, powerMonitor, dialog, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { Auth, AuthError } = require('./auth');
const { Api } = require('./api');
const { Store, isQuiet, isExpired } = require('./store');
const { builtinTemplates, builtinWordTabs } = require('./templates');
const { Updater, cmpVersion } = require('./updater');
const { PendingWatcher } = require('./pending');

const ASSETS = path.join(__dirname, '..', 'assets');
const RENDERER = path.join(__dirname, 'renderer');
const PRELOAD = path.join(__dirname, 'preload.js');

let cfg = null;
let auth, api, store;
let tray = null, mainWin = null, popupWin = null, flasherWin = null, soundWin = null;
let pollTimer = null, polling = false, online = false, lastError = '';
let popupQueue = [];
let popupHideTimer = null;
let quitting = false;
let updater = null, updateWin = null;
let pendingWatcher = null, pendingWin = null;

/* 全校名單（指定人員用）：背景每 30 分鐘更新一次，存在本機，打開發送頁時不用等 */
const DIR_REFRESH_MS = 30 * 60000;
let dirRefreshing = null;
const canReadDirectory = () => !!(auth && auth.isSignedIn() && store && store.data.user &&
  store.data.user.status === 'active' && ['admin', 'poster'].includes(store.data.user.role));
function refreshDirectory() {
  if (dirRefreshing) return dirRefreshing;
  dirRefreshing = (async () => {
    const users = (await api.call('directory')).users || [];
    store.data.directory = { at: Date.now(), users };
    store.save();
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('directory', { users, at: store.data.directory.at });
    return users;
  })().finally(() => { dirRefreshing = null; });
  return dirRefreshing;
}
function directoryTick() {
  if (!canReadDirectory()) return;
  const d = store.data.directory;
  if (!d || Date.now() - d.at > DIR_REFRESH_MS) refreshDirectory().catch(() => { /* 沒網路就下次再試 */ });
}
const pickedFiles = new Map(); // 選好但尚未送出的附件：token → { path, name, size }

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
    expired: store.expiredIds(),   // 已過期的訊息（到期時讓畫面重繪成灰色）
    templates: d.templates,
    lists: d.lists,
    wordTabs: d.wordTabs,
    myGroups: d.myGroups,
    appVersion: app.getVersion(),
    newVersion: newerVersion()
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
  applyBranding();
  updateFlasher();
  updateTaskbar();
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
    await flushAcks();
    const res = await api.call('poll', { version: d.version, full: full || !d.version });
    online = true;
    lastError = '';
    d.user = res.user;
    if (res.config) d.serverConfig = res.config;
    if (res.changed) {
      store.merge(res, d.account);
      d.version = res.version;
      if (pendingWatcher) pendingWatcher.markDirty();   // 有人新登入時後台會換版本號，重新確認待審核名單
    } else {
      store.pruneOld(); // 程式連續開好幾天時，超過 3 天的訊息也會自動移除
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

/** 把按過「知道了」的訊息回報後台（失敗就留著，下次再送） */
async function flushAcks() {
  const pending = store.data.pendingAcks;
  const ids = Object.keys(pending).filter((id) => store.data.messages[id]).slice(0, 200);
  for (const id of Object.keys(pending)) if (!store.data.messages[id]) delete pending[id];
  if (!ids.length) return;
  // 有點回覆按鈕的，一起送出選了什麼
  const answers = {};
  ids.forEach((id) => { const s = store.data.state[id]; if (s && s.answer) answers[id] = s.answer; });
  try {
    await api.call('ack', { ids, answers });
    ids.forEach((id) => delete pending[id]);
    store.save();
  } catch (e) {
    // 後台還沒更新（未知的操作）時，留到後台更新後再送；其他錯誤也下次再試
    if (e instanceof AuthError) throw e;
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
  let newWhileLocked = false;
  for (const id of unread) {
    const s = d.state[id];
    const urgent = d.messages[id].priority === 'urgent';
    if (quiet && !urgent) {
      if (!s.notified) { s.notified = 'flasher'; changed = true; }
    } else if (s.notified !== 'popup') {
      if (isLocked()) {
        // 螢幕鎖定中：卡片會被鎖定畫面蓋住，先用聲音提醒，解鎖後才跳出卡片
        if (!lockPending.has(id)) { lockPending.add(id); newWhileLocked = true; }
        continue;
      }
      // 非靜音時段（或即時通知），以及靜音時段結束後，跳出通知卡片
      s.notified = 'popup';
      changed = true;
      lockPending.delete(id);
      enqueuePopup(id);
    }
  }
  if (changed) store.save();
  // 顯示中的卡片若已過期或已處理，自動收起或換下一則
  if (popupQueue.some((id) => isExpired(d.messages[id]))) showPopup(false);
  lockAlertTick(newWhileLocked);
  broadcast();
  if (pendingWatcher) pendingWatcher.tick();
}

/* ───────────────────────── 螢幕鎖定時的聲音提醒 ───────────────────────── */

const LOCK_REPEAT_MS = 10 * 60000;  // 每 10 分鐘再響一次
const LOCK_MAX_TIMES = 5;           // 最多響 5 次
let screenLocked = false;
const lockPending = new Set();      // 鎖定期間進來、還沒跳出卡片的訊息
let lockAlert = { times: 0, lastAt: 0 };

let idleLockSupported = false;   // 這台電腦能不能用「閒置狀態」判斷鎖定
function systemLocked() {
  try {
    const locked = powerMonitor.getSystemIdleState(1) === 'locked';
    if (locked) idleLockSupported = true;
    return locked;
  } catch { return false; }
}
function isLocked() {
  return screenLocked || systemLocked();
}
/** 補強：有時收不到鎖定／解鎖事件，每 5 秒自己確認一次 */
function checkLockState() {
  const sys = systemLocked();
  if (sys && !screenLocked) onLock();
  else if (!sys && screenLocked && idleLockSupported) onUnlock();
}

function lockAlertTick(hasNew) {
  const d = store.data;
  // 已讀、刪除或延後的就不用再提醒
  for (const id of [...lockPending]) {
    const s = d.state[id];
    if (!d.messages[id] || !s || s.read || s.deleted || isExpired(d.messages[id])) lockPending.delete(id);
  }
  if (!lockPending.size || !isLocked()) return;
  if (hasNew) lockAlert = { times: 0, lastAt: 0 };   // 有新訊息就重新算 5 次
  if (lockAlert.times >= LOCK_MAX_TIMES) return;
  if (lockAlert.lastAt && Date.now() - lockAlert.lastAt < LOCK_REPEAT_MS) return;
  // 靜音時段中只有即時通知會響
  const quiet = isQuiet(d.settings.quietRanges);
  const ids = [...lockPending].filter((id) => !quiet || d.messages[id].priority === 'urgent');
  if (!ids.length) return;
  lockAlert.times += 1;
  lockAlert.lastAt = Date.now();
  if (!d.settings.sound) return;
  const urgent = ids.some((id) => d.messages[id].priority === 'urgent');
  playSound({ kind: urgent && d.settings.speakUrgent !== false ? 'urgent' : 'beep', urgent });
}

/** 隱藏的音效視窗：鎖定畫面時也能播放聲音 */
function playSound(payload) {
  if (!soundWin || soundWin.isDestroyed()) {
    soundWin = new BrowserWindow({
      show: false, width: 200, height: 100, skipTaskbar: true,
      webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, backgroundThrottling: false }
    });
    soundWin.loadFile(path.join(RENDERER, 'sound.html'));
  }
  const send = () => soundWin.webContents.send('sound', payload);
  if (soundWin.webContents.isLoading()) soundWin.webContents.once('did-finish-load', send); else send();
}

function onLock() {
  if (screenLocked) return;
  screenLocked = true;
  // 一般訊息的卡片若正在 30 秒倒數，先暫停，解鎖後重新開始倒數
  clearTimeout(popupHideTimer);
}

function onUnlock() {
  if (!screenLocked && !lockPending.size) return;
  screenLocked = false;
  lockAlert = { times: 0, lastAt: 0 };
  if (soundWin && !soundWin.isDestroyed()) soundWin.webContents.send('sound', { kind: 'stop' });
  lockPending.clear();
  // 鎖定期間進來的訊息現在跳出（evaluate 會處理）；原本顯示中的卡片重新顯示並重新倒數
  if (popupQueue.length && popupWin && !popupWin.isDestroyed() && popupWin.isVisible()) showPopup(false);
  evaluate();
}

/* ───────────────────────── 工作列提醒 ───────────────────────── */

let taskbarForced = false;   // 因為有未讀訊息才把視窗放到工作列
let lastBadge = -1, lastFlashAt = 0, lastUnread = 0;
const FLASH_EVERY_MS = 5 * 60000;
let flashStopTimer = null;

function updateTaskbar() {
  if (!mainWin || mainWin.isDestroyed() || !auth || !store) return;
  const n = auth.isSignedIn() ? store.unreadIds().length : 0;
  if (n > 0) {
    // 常駐右下角而視窗是隱藏的：在工作列放一個縮小的視窗按鈕
    // 注意：Windows 上「已縮小」的視窗 isVisible() 也是 false，一定要排除，否則每 10 秒會再縮小一次（出現縮小動畫干擾）
    if (!mainWin.isVisible() && !mainWin.isMinimized()) {
      mainWin.minimize();
      if (!mainWin.isVisible()) { mainWin.showInactive(); mainWin.minimize(); }
      taskbarForced = true;
    }
    if (n !== lastBadge) {
      mainWin.setOverlayIcon(badgeIcon(n), `未讀 ${n} 則`);
      mainWin.setTitle(`（${n} 則未讀）${appTitle()}`);
      lastBadge = n;
    }
    // 有新的未讀，或每 5 分鐘：讓工作列按鈕閃動幾秒
    if (!mainWin.isFocused() && (n > lastUnread || Date.now() - lastFlashAt > FLASH_EVERY_MS)) flashTaskbar();
  } else if (lastBadge !== 0) {
    mainWin.setOverlayIcon(null, '');
    mainWin.setTitle(appTitle());
    mainWin.flashFrame(false);
    lastBadge = 0;
    if (taskbarForced && trayEnabled() && mainWin.isMinimized()) mainWin.hide();
    taskbarForced = false;
  }
  lastUnread = n;
}

function flashTaskbar() {
  lastFlashAt = Date.now();
  mainWin.flashFrame(true);
  clearTimeout(flashStopTimer);
  flashStopTimer = setTimeout(() => {
    if (mainWin && !mainWin.isDestroyed()) mainWin.flashFrame(false);
  }, 8000);
}

/** 工作列圖示右下角的紅色數字（用程式畫，不需要圖檔） */
const DIGITS = {
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111']
};
function badgeIcon(n) {
  const S = 32;
  const buf = Buffer.alloc(S * S * 4);
  const px = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = 255;  // BGRA
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x - 15.5, dy = y - 15.5, d = Math.sqrt(dx * dx + dy * dy);
    if (d <= 15.5) d > 13.5 ? px(x, y, 255, 255, 255) : px(x, y, 211, 47, 47);
  }
  const text = String(Math.min(n, 99));
  const sc = text.length === 1 ? 4 : 3;
  const w = text.length * 3 * sc + (text.length - 1) * sc;
  let x0 = Math.round((S - w) / 2);
  const y0 = Math.round((S - 5 * sc) / 2);
  for (const ch of text) {
    DIGITS[ch].forEach((row, ry) => [...row].forEach((on, rx) => {
      if (on === '1') for (let a = 0; a < sc; a++) for (let b = 0; b < sc; b++) px(x0 + rx * sc + a, y0 + ry * sc + b, 255, 255, 255);
    }));
    x0 += 4 * sc;
  }
  return nativeImage.createFromBitmap(buf, { width: S, height: S, scaleFactor: 2 });
}

/* ───────────────────────── 程式名稱與圖示（管理者在「系統設定」自訂，全校同步） ───────────────────────── */

const DEFAULT_TITLE = '校園訊息通知';
function appTitle() {
  const c = (store && store.data.serverConfig) || {};
  return String(c.appTitle || '').trim() || DEFAULT_TITLE;
}
let brandLogoKey = null, brandLogoImg = null;
/** 自訂圖示（nativeImage）；沒有設定或圖壞掉時回傳 null */
function brandLogo() {
  const c = (store && store.data.serverConfig) || {};
  const url = String(c.appLogo || '');
  if (url !== brandLogoKey) {
    brandLogoKey = url;
    brandLogoImg = null;
    if (url) {
      try { const img = nativeImage.createFromDataURL(url); if (!img.isEmpty()) brandLogoImg = img; } catch { /* 用預設圖示 */ }
    }
  }
  return brandLogoImg;
}
/** 系統匣圖示：自訂圖示（有未讀時右下角加紅點），沒有就用內建的 */
function trayIcon(unread) {
  const logo = brandLogo();
  if (!logo) {
    const img = nativeImage.createFromPath(path.join(ASSETS, unread ? 'tray-unread.png' : 'tray.png'));
    return img.resize({ width: 16, height: 16 });
  }
  const S = 32;
  const buf = Buffer.from(logo.resize({ width: S, height: S, quality: 'best' }).toBitmap());
  if (unread && buf.length >= S * S * 4) {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 24.5, y - 24.5);
      if (d > 8) continue;
      const i = (y * S + x) * 4;
      const [r, g, b] = d > 6.3 ? [255, 255, 255] : [229, 57, 53];
      buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = 255;   // BGRA
    }
  }
  return nativeImage.createFromBitmap(buf, { width: S, height: S, scaleFactor: 2 });
}
/** 名稱或圖示改了：視窗標題、工作列圖示、系統匣一起更新 */
let lastBrandApplied = '';
function applyBranding() {
  const key = appTitle() + '|' + brandLogoKey + '|' + ((store && store.data.serverConfig && store.data.serverConfig.appLogo) || '').length;
  if (key === lastBrandApplied) return;
  lastBrandApplied = key;
  const logo = brandLogo();
  const icon = logo ? logo.resize({ width: 64, height: 64, quality: 'best' }) : nativeImage.createFromPath(path.join(ASSETS, 'icon.png'));
  for (const w of [mainWin, updateWin, pendingWin]) if (w && !w.isDestroyed()) w.setIcon(icon);
  lastBadge = -1;   // 讓工作列標題重新套用新名稱
  if (mainWin && !mainWin.isDestroyed() && !(store && store.unreadIds().length)) mainWin.setTitle(appTitle());
}

/** 有比目前更新的版本時回傳版本號（左下角版本號會閃爍） */
function newerVersion() {
  const v = updater && updater.latest && updater.latest.version;
  return v && cmpVersion(v, app.getVersion()) > 0 ? v : '';
}

/* ───────────────────────── 系統匣 ───────────────────────── */

function createTray() {
  tray = new Tray(trayIcon(false));
  tray.on('click', openMain);
  updateTray();
}

function trayEnabled() {
  return !!(store && store.data.settings.trayMode);
}

/** 依設定建立或移除系統匣圖示 */
function applyTrayMode() {
  if (trayEnabled()) {
    if (!tray || tray.isDestroyed()) createTray();
  } else {
    if (tray && !tray.isDestroyed()) tray.destroy();
    tray = null;
    // 沒有系統匣時，視窗若是隱藏的就再也找不到，改成縮小在工作列
    if (mainWin && !mainWin.isDestroyed() && !mainWin.isVisible()) { mainWin.showInactive(); mainWin.minimize(); }
  }
}

function updateTray() {
  if (!tray || tray.isDestroyed()) return;
  const n = store ? store.unreadIds().length : 0;
  tray.setImage(trayIcon(n > 0));
  tray.setToolTip(n ? `${appTitle()} — 未讀 ${n} 則` : appTitle());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '開啟訊息中心', click: openMain },
    { label: '全部標為已讀', enabled: n > 0, click: () => { store.markAllRead(); hidePopup(); broadcast(); } },
    { label: '立即檢查新訊息', enabled: !!(auth && auth.isSignedIn()), click: () => pollOnce(true) },
    { label: '檢查新版本', click: () => manualUpdateCheck() },
    { type: 'separator' },
    { label: '結束程式', click: quitApp }
  ]));
}

/* ───────────────────────── 主視窗 ───────────────────────── */

function createMain() {
  const wa = screen.getPrimaryDisplay().workArea;
  mainWin = new BrowserWindow({
    width: Math.min(1220, wa.width - 40),
    height: Math.min(760, wa.height - 40),
    minWidth: 720,
    minHeight: 500,
    show: false,
    title: appTitle(),
    icon: brandLogo() ? brandLogo().resize({ width: 64, height: 64, quality: 'best' }) : path.join(ASSETS, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
  });
  lastBrandApplied = '';
  // 視窗標題由主程式管理（含「（N 則未讀）」），不要被網頁的 <title> 蓋掉
  mainWin.on('page-title-updated', (e) => e.preventDefault());
  mainWin.loadFile(path.join(RENDERER, 'index.html'));
  mainWin.on('close', (e) => {
    if (quitting || !store) return; // 結束中，或沒有設定檔時，直接關閉
    e.preventDefault();
    const action = store.data.settings.closeAction;
    if (action === 'hide') standby();
    else if (action === 'quit') quitApp();
    else askOnClose();
  });
  lockNavigation(mainWin);
}

/** 縮小待命：有系統匣就藏到右下角，沒有就縮小到工作列；兩者都會繼續接收通知 */
function standby() {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (trayEnabled()) mainWin.hide(); else mainWin.minimize();
}

function quitApp() {
  quitting = true;
  app.quit();
}

let asking = false;
async function askOnClose() {
  if (asking) return;
  asking = true;
  try {
    const where = trayEnabled() ? '右下角系統匣' : '工作列';
    const { response, checkboxChecked } = await dialog.showMessageBox(mainWin, {
      type: 'question',
      title: '關閉校園訊息通知',
      message: '要結束程式，還是縮小待命？',
      detail: `縮小待命：程式縮到${where}繼續執行，有新訊息時仍會通知你。\n結束程式：之後不會收到任何通知，直到下次開啟程式。`,
      buttons: ['縮小待命', '結束程式', '取消'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
      checkboxLabel: '記住我的選擇，下次不再詢問（可到「設定」修改）'
    });
    if (response === 2) return;
    if (checkboxChecked) {
      store.data.settings.closeAction = response === 0 ? 'hide' : 'quit';
      store.save();
      broadcast();
    }
    if (response === 0) standby(); else quitApp();
  } finally {
    asking = false;
  }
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
  // 透明視窗：卡片本身有圓角與陰影
  popupWin = new BrowserWindow({
    width: 456,
    height: 318,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    thickFrame: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
  });
  popupWin.setAlwaysOnTop(true, 'screen-saver');
  popupWin.loadFile(path.join(RENDERER, 'popup.html'));
  // 通知卡片不可以被放大成整個螢幕
  popupWin.on('maximize', () => { popupWin.unmaximize(); fixPopupBounds(); });
  popupWin.on('enter-full-screen', () => { popupWin.setFullScreen(false); fixPopupBounds(); });
  lockNavigation(popupWin);
}

function enqueuePopup(id) {
  const m = store.data.messages[id];
  // 即時通知排到最前面，其他依序排隊
  if (!popupQueue.includes(id)) {
    if (m && m.priority === 'urgent') popupQueue.unshift(id); else popupQueue.push(id);
  }
  showPopup(true);
}

function showPopup(withSound) {
  const d = store.data;
  popupQueue = popupQueue.filter((id) => d.messages[id] && d.state[id] && !d.state[id].read && !d.state[id].deleted && !isExpired(d.messages[id]));
  if (!popupQueue.length) { hidePopup(); return; }
  if (!popupWin || popupWin.isDestroyed()) createPopup();

  const id = popupQueue[0];
  const msg = { ...d.messages[id], state: d.state[id] };
  const payload = {
    msg,
    more: popupQueue.length - 1,
    sound: withSound && d.settings.sound,
    // 即時通知的引導音樂與朗讀（每則只播一次，由卡片自己記錄）
    announce: d.settings.sound && d.settings.speakUrgent !== false
  };
  const send = () => popupWin.webContents.send('popup', payload);
  if (popupWin.webContents.isLoading()) popupWin.webContents.once('did-finish-load', send); else send();

  // 即時通知：放大卡片（大字）、放在螢幕正中央；其他訊息：右下角
  popupUrgent = msg.priority === 'urgent';
  // 選項調查的選項多時，卡片加高（一列兩個選項）
  const r = msg.reply || {};
  const n = r.type === 'poll' && Array.isArray(r.options) ? r.options.length : 0;
  popupExtraH = n > 2 ? Math.min(4, Math.ceil(n / 2) - 1) * 42 : 0;
  const urgent = popupUrgent;
  fixPopupBounds(true);

  // 務必在螢幕最上層：每次顯示都重新設定最上層並移到最前面
  popupWin.setAlwaysOnTop(true, 'screen-saver');
  if (urgent) { popupWin.show(); popupWin.focus(); } else popupWin.showInactive();
  popupWin.moveTop();
  keepOnTop(urgent);

  // 一般訊息 30 秒後自動收起（仍為未讀，系統匣會顯示數量）；重要與即時通知要使用者自己關閉
  clearTimeout(popupHideTimer);
  if (msg.priority === 'normal' && !isLocked()) popupHideTimer = setTimeout(() => { popupQueue = []; hidePopup(); }, 30000);
}

/** 卡片的大小與位置：即時通知在正中央（最大 720×520），其他在右下角 456×318 */
let popupUrgent = false;
let popupExtraH = 0;
function popupWantBounds() {
  const wa = screen.getPrimaryDisplay().workArea;
  const [w, h] = popupUrgent ? [Math.min(720, wa.width - 40), Math.min(520 + popupExtraH, wa.height - 40)] : [456, Math.min(360 + popupExtraH, wa.height - 40)];
  return popupUrgent
    ? { x: wa.x + Math.round((wa.width - w) / 2), y: wa.y + Math.round((wa.height - h) / 2), width: w, height: h }
    : { x: wa.x + wa.width - w - 4, y: wa.y + wa.height - h - 4, width: w, height: h };
}
function fixPopupBounds(force) {
  if (!popupWin || popupWin.isDestroyed()) return;
  const want = popupWantBounds();
  const b = popupWin.getBounds();
  // 使用者拖曳移動卡片沒關係；只有大小不對（例如被撐成整個螢幕）才改回來
  if (force || Math.abs(b.width - want.width) > 4 || Math.abs(b.height - want.height) > 4) {
    popupWin.setResizable(true);
    popupWin.setBounds(force ? want : { ...want, x: b.x, y: b.y });
    popupWin.setResizable(false);
    if (!force) { const c = popupWin.getBounds(); if (c.width > want.width + 50 || c.height > want.height + 50) popupWin.setBounds(want); }
  }
}

// 即時通知顯示期間，每 1.5 秒確認一次仍在最上層（避免被簡報放映、全螢幕影片等蓋住）
let onTopTimer = null;
function keepOnTop(on) {
  clearInterval(onTopTimer);
  onTopTimer = null;
  if (!on) return;
  onTopTimer = setInterval(() => {
    if (!popupWin || popupWin.isDestroyed() || !popupWin.isVisible()) { clearInterval(onTopTimer); onTopTimer = null; return; }
    popupWin.setAlwaysOnTop(true, 'screen-saver');
    popupWin.moveTop();
    fixPopupBounds();
  }, 1500);
}

function hidePopup() {
  clearTimeout(popupHideTimer);
  keepOnTop(false);
  if (popupWin && !popupWin.isDestroyed()) popupWin.hide();
}

/* ───────────────────────── 左上角閃爍小圖示（靜音時段） ───────────────────────── */

const FLASHER_SIZE = 44;
let flasherAck = 0;   // 使用者點過小圖示時的未讀數；未讀沒有變多前不再顯示

/** 小圖示一定要維持 44×44：曾發生 Windows 把它撐成整個螢幕（黃色大畫面、蓋住一切、連工作管理員都在它下面） */
function fixFlasherBounds() {
  if (!flasherWin || flasherWin.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea;
  const want = { x: wa.x + 6, y: wa.y + 6, width: FLASHER_SIZE, height: FLASHER_SIZE };
  const b = flasherWin.getBounds();
  if (flasherWin.isMaximized()) flasherWin.unmaximize();
  if (flasherWin.isFullScreen()) flasherWin.setFullScreen(false);
  // 容許 4 像素誤差（Windows 縮放 125%、150% 時回報的大小可能差 1、2 像素），避免一直重設
  const off = (p, q) => Math.abs(p - q) > 4;
  if (off(b.x, want.x) || off(b.y, want.y) || off(b.width, want.width) || off(b.height, want.height)) {
    flasherWin.setBounds(want);
    const c = flasherWin.getBounds();
    // 還是不對（例如縮放比例造成）：整個關掉重建，絕不留下大視窗
    if (c.width > FLASHER_SIZE * 3 || c.height > FLASHER_SIZE * 3) {
      flasherWin.destroy();
      flasherWin = null;
    }
  }
}

function createFlasher() {
  flasherWin = new BrowserWindow({
    width: FLASHER_SIZE,
    height: FLASHER_SIZE,
    minWidth: FLASHER_SIZE,
    minHeight: FLASHER_SIZE,
    maxWidth: FLASHER_SIZE,
    maxHeight: FLASHER_SIZE,
    show: false,
    frame: false,
    thickFrame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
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
  // 任何被放大、全螢幕、改變大小的情況都立刻改回來
  const guard = () => setImmediate(fixFlasherBounds);
  flasherWin.on('maximize', guard);
  flasherWin.on('enter-full-screen', guard);
  flasherWin.on('resize', guard);
  flasherWin.on('moved', guard);
}

function updateFlasher() {
  const d = store.data;
  const quiet = isQuiet(d.settings.quietRanges);
  const n = store.unreadIds().length;
  if (n < flasherAck) flasherAck = n;   // 有讀掉幾則：之後有新訊息時再出現
  const shouldShow = auth.isSignedIn() && quiet && n > 0 && n > flasherAck;
  if (!shouldShow) {
    if (flasherWin && !flasherWin.isDestroyed() && flasherWin.isVisible()) flasherWin.hide();
    return;
  }
  if (!flasherWin || flasherWin.isDestroyed()) createFlasher();
  fixFlasherBounds();
  if (!flasherWin) createFlasher();
  fixFlasherBounds();
  if (!flasherWin) return;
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
    // 由輪詢取得帳號狀態；後台有錯誤時會顯示在畫面上，並自動定時重試
    await pollOnce(true);
    return snapshot();
  });

  handle('auth:cancel', () => auth.cancelSignIn());
  handle('auth:reopen', () => auth.reopenSignIn());

  handle('auth:signOut', () => {
    auth.signOut();
    clearTimeout(pollTimer);
    store.resetAccount(null);
    popupQueue = [];
    hidePopup();
    broadcast();
    if (pendingWatcher) pendingWatcher.tick();   // 登出：關閉待審核對話框
  });

  handle('poll:now', () => pollOnce(true));

  handle('msg:read', (id) => { store.markRead(id); showPopup(false); broadcast(); });
  handle('msg:answer', (id, answer) => { store.answer(id, answer); showPopup(false); broadcast(); pollOnce(); });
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
    const tokens = Array.isArray(payload.fileTokens) ? payload.fileTokens : [];
    const limits = fileLimits();
    if (tokens.length > limits.maxFiles) throw new Error(`一則訊息最多 ${limits.maxFiles} 個附件`);
    // 先逐一上傳附件，取得雲端檔案 id，再送出訊息
    const fileIds = [];
    for (const token of tokens) {
      const f = pickedFiles.get(token);
      if (!f) throw new Error('附件已失效，請重新選擇檔案');
      const buf = await fs.promises.readFile(f.path).catch(() => { throw new Error(`讀不到「${f.name}」，檔案可能已被移動或刪除`); });
      if (buf.length > limits.maxFileMB * 1024 * 1024) throw new Error(`「${f.name}」超過 ${limits.maxFileMB} MB 上限`);
      const up = await api.call('upload', { name: f.name, mime: mimeOf(f.name), data: buf.toString('base64') }, { timeout: 180000 });
      fileIds.push(up.file.id);
    }
    const res = await api.call('send', {
      text: payload.text, targetType: payload.targetType, targets: payload.targets, priority: payload.priority, fileIds,
      expiresAt: Number(payload.expiresAt) || 0,
      reply: payload.reply || { type: 'ack' },
      sendAt: Number(payload.sendAt) || 0
    });
    tokens.forEach((t) => pickedFiles.delete(t));
    pollOnce(true);
    return res.id;
  });

  handle('file:pick', async () => {
    const limits = fileLimits();
    const r = await dialog.showOpenDialog(mainWin, { title: '選擇要附加的檔案', properties: ['openFile', 'multiSelections'] });
    if (r.canceled) return { accepted: [], rejected: [] };
    const accepted = [], rejected = [];
    for (const p of r.filePaths) {
      const name = path.basename(p);
      const ext = path.extname(name).slice(1).toLowerCase();
      let size = 0;
      try { size = fs.statSync(p).size; } catch { rejected.push({ name, reason: '讀不到檔案' }); continue; }
      if (limits.blockedExt.includes(ext)) rejected.push({ name, reason: `基於安全考量，不能傳送 .${ext} 檔案` });
      else if (!size) rejected.push({ name, reason: '檔案是空的' });
      else if (size > limits.maxFileMB * 1024 * 1024) rejected.push({ name, reason: `超過 ${limits.maxFileMB} MB` });
      else {
        const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
        pickedFiles.set(token, { path: p, name, size });
        accepted.push({ token, name, size });
      }
    }
    return { accepted, rejected };
  });

  handle('file:forget', (token) => { pickedFiles.delete(token); });

  // 圖片附件：下載後開在看圖視窗（可標註、複製、下載）
  handle('file:view', async (msgId, fileId) => {
    const info = findAttachment(msgId, fileId);
    const data = await fetchAttachment(msgId, fileId);
    openViewer({ name: info.name, mime: mimeOf(info.name), data: data.toString('base64'), msgId, fileId });
  });

  handle('viewer:copy', (pngDataUrl) => {
    const img = nativeImage.createFromDataURL(String(pngDataUrl));
    if (img.isEmpty()) throw new Error('複製失敗');
    clipboard.writeImage(img);
  });

  handle('viewer:save', async (msgId, fileId, pngDataUrl) => {
    const info = findAttachment(msgId, fileId);
    const annotated = !!pngDataUrl;
    // 有標註就存成 PNG（原圖＋標註），沒標註就存原始檔
    const name = annotated ? info.name.replace(/\.[^.]+$/, '') + '_標註.png' : info.name;
    const r = await dialog.showSaveDialog({ title: '儲存圖片', defaultPath: path.join(app.getPath('downloads'), name) });
    if (r.canceled || !r.filePath) return null;
    const buf = annotated
      ? Buffer.from(String(pngDataUrl).replace(/^data:image\/png;base64,/, ''), 'base64')
      : await fetchAttachment(msgId, fileId);
    await fs.promises.writeFile(r.filePath, buf);
    shell.showItemInFolder(r.filePath);
    return r.filePath;
  });

  handle('clip:text', (text) => { clipboard.writeText(String(text || '')); });

  handle('update:check', () => manualUpdateCheck());
  handle('update:action', (action, version) => {
    const close = () => { if (updateWin && !updateWin.isDestroyed()) updateWin.close(); };
    if (action === 'download') {
      const info = updater && updater.latest;
      if (!info) throw new Error('找不到新版本資訊');
      openExternal(info.url);
    } else if (action === 'later') { updater.snooze(version); close(); }
    else if (action === 'skip') { updater.skip(version); close(); }
    else if (action === 'quit') quitApp();
  });

  handle('me:setExt', async (ext) => {
    try {
      await api.call('setExt', { ext: String(ext || '') });
    } catch (e) {
      if (/未知的操作/.test(e.message)) throw new Error('後台尚未更新到 v0.5.0，請管理者先更新 Apps Script 並發佈新版本');
      throw e;
    }
    await pollOnce(true);
  });

  // 常用訊息與常用名單
  handle('fav:templates', (list) => {
    if (!Array.isArray(list) || list.length > 300) throw new Error('常用訊息資料不正確');
    store.data.templates = list
      .filter((t) => t && typeof t.text === 'string' && t.text.trim())
      .map((t) => ({ id: String(t.id || newId()), text: t.text.slice(0, 5000), pinned: !!t.pinned, builtin: !!t.builtin }));
    store.save();
    broadcast();
  });
  handle('fav:lists', (list) => {
    if (!Array.isArray(list) || list.length > 100) throw new Error('常用名單資料不正確');
    store.data.lists = list
      .filter((x) => x && ['groups', 'users'].includes(x.targetType) && Array.isArray(x.targets) && x.targets.length)
      .map((x) => ({
        id: String(x.id || newId()), name: String(x.name || '未命名名單').slice(0, 40),
        targetType: x.targetType, targets: x.targets.map(String).slice(0, 500), pinned: !!x.pinned
      }));
    store.save();
    broadcast();
  });
  handle('fav:myGroups', (groups) => {
    if (!Array.isArray(groups) || groups.length > 50) throw new Error('自訂群組最多 50 個');
    const seen = new Set();
    store.data.myGroups = groups
      .filter((g) => g && typeof g.name === 'string' && g.name.trim())
      .map((g) => ({
        id: String(g.id || newId()),
        name: g.name.trim().slice(0, 20),
        members: Array.from(new Set((Array.isArray(g.members) ? g.members : [])
          .map((e) => String(e).trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+$/.test(e)))).slice(0, 500)
      }))
      .filter((g) => !seen.has(g.name) && seen.add(g.name));
    store.save();
    broadcast();
  });
  handle('fav:wordTabs', (tabs) => {
    if (!Array.isArray(tabs) || tabs.length > 30) throw new Error('常用詞資料不正確');
    store.data.wordTabs = tabs
      .filter((t) => t && typeof t.name === 'string' && t.name.trim())
      .map((t) => ({
        id: String(t.id || newId()), name: t.name.trim().slice(0, 10),
        words: Array.from(new Set((Array.isArray(t.words) ? t.words : []).map((w) => String(w).trim().slice(0, 40)).filter(Boolean))).slice(0, 2000)
      }));
    store.save();
    broadcast();
  });
  handle('fav:restoreWordTabs', () => {
    // 把內建頁籤（教師、學生、地點、班級）缺的加回來；內建的地點、班級缺的詞也補回，自己加的不動
    const tabs = store.data.wordTabs.map((t) => ({ ...t, words: t.words.slice() }));
    let added = 0;
    builtinWordTabs().forEach((b) => {
      const t = tabs.find((x) => x.id === b.id);
      if (!t) { tabs.push(b); added += b.words.length || 1; return; }
      b.words.forEach((w) => { if (!t.words.includes(w)) { t.words.push(w); added++; } });
    });
    store.data.wordTabs = tabs;
    store.save();
    broadcast();
    return added;
  });
  handle('fav:restoreBuiltins', () => {
    // 把被刪掉的內建範本加回來，自己新增的不動
    const have = new Set(store.data.templates.map((t) => t.id));
    const missing = builtinTemplates().filter((t) => !have.has(t.id));
    store.data.templates = store.data.templates.concat(missing);
    store.save();
    broadcast();
    return missing.length;
  });

  handle('file:download', async (msgId, fileId) => {
    const info = findAttachment(msgId, fileId);
    const r = await dialog.showSaveDialog(mainWin, {
      title: '儲存附件',
      defaultPath: path.join(app.getPath('downloads'), info.name)
    });
    if (r.canceled || !r.filePath) return null;
    await fs.promises.writeFile(r.filePath, await fetchAttachment(msgId, fileId));
    shell.showItemInFolder(r.filePath);
    return r.filePath;
  });

  handle('directory', async () => {
    const d = store.data.directory;
    if (d && Array.isArray(d.users) && d.users.length) {
      if (Date.now() - d.at > DIR_REFRESH_MS) refreshDirectory().catch(() => {});   // 舊了就在背景更新，先用手上的
      return { users: d.users, at: d.at };
    }
    const users = await refreshDirectory();
    return { users, at: store.data.directory.at };
  });
  handle('directory:refresh', async () => {
    const users = await refreshDirectory();
    return { users, at: store.data.directory.at };
  });
  handle('admin:users', async () => (await api.call('adminListUsers')).users);
  handle('admin:updateUser', async (user) => { await api.call('adminUpdateUser', { user }); recheckPending(); });
  handle('admin:deleteUser', async (email) => {
    try { await api.call('adminDeleteUser', { email }); } catch (e) { throw backendTooOld(e, 'v0.16.0'); }
    recheckPending();
  });
  handle('pending:approve', async (email, role) => {
    if (!['reader', 'poster', 'admin'].includes(role)) throw new Error('角色不正確');
    // 先確認最新狀態：可能已被其他管理者處理，不要蓋掉他設定的角色或群組
    const u = (await api.call('adminListUsers')).users.find((x) => x.email === email);
    if (u && u.status === 'pending') {
      await api.call('adminUpdateUser', { user: { email, name: u.name, role, groups: u.groups, status: 'active' } });
    }
    pendingWatcher.dropUser(email);
    recheckPending();
  });
  handle('pending:action', (action) => {
    if (pendingWin && !pendingWin.isDestroyed()) pendingWin.close();   // 關閉時會設定 1 小時後再提醒
    if (action === 'admin') openMain('admin-users');
  });
  handle('admin:setBranding', async (branding) => {
    try { await api.call('setBranding', { branding }); } catch (e) { throw backendTooOld(e, 'v0.16.0'); }
    await pollOnce(true);
  });
  handle('admin:messages', async () => (await api.call('adminMessages')).messages);
  handle('msg:mySent', async () => (await api.call('mySent')).messages);
  handle('msg:ackStatus', async (id) => {
    try { return await api.call('ackStatus', { id }); } catch (e) { throw backendTooOld(e); }
  });
  handle('msg:nudge', async (id) => {
    try { await api.call('nudge', { id }); } catch (e) { throw backendTooOld(e); }
  });
  handle('msg:close', async (id) => {
    try { await api.call('closeMsg', { id }); } catch (e) { throw backendTooOld(e, 'v0.12.0'); }
    await pollOnce(true);
  });
  handle('admin:setSchedule', async (schedule) => {
    try { await api.call('setSchedule', { schedule }); } catch (e) { throw backendTooOld(e, 'v0.12.0'); }
    await pollOnce(true);
  });

  // 非圖片附件：下載到暫存資料夾後，用電腦預設的程式直接開啟（PDF、Word…）
  handle('file:open', async (msgId, fileId) => {
    const info = findAttachment(msgId, fileId);
    const ext = path.extname(info.name).slice(1).toLowerCase();
    if (fileLimits().blockedExt.includes(ext)) throw new Error(`基於安全考量，不能直接開啟 .${ext} 檔案`);
    const dir = path.join(app.getPath('temp'), 'school-notify', fileId);
    const file = path.join(dir, info.name.replace(/[\\/:*?"<>|]/g, '_'));
    if (!fs.existsSync(file)) {
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(file, await fetchAttachment(msgId, fileId));
    }
    const err = await shell.openPath(file);
    if (err) throw new Error('這台電腦沒有可以開啟這個檔案的程式，請改用「另存」');
    return file;
  });
  handle('admin:forceDelete', async (id) => { await api.call('forceDelete', { id }); await pollOnce(true); });

  handle('settings:save', (settings) => {
    const s = store.data.settings;
    if (Array.isArray(settings.quietRanges)) {
      s.quietRanges = settings.quietRanges
        .filter((r) => /^\d\d:\d\d$/.test(r.start) && /^\d\d:\d\d$/.test(r.end) && r.start < r.end)
        .map((r) => ({ days: (r.days || []).map(Number).filter((x) => x >= 0 && x <= 6), start: r.start, end: r.end }));
    }
    if (typeof settings.sound === 'boolean') s.sound = settings.sound;
    if (typeof settings.speakUrgent === 'boolean') s.speakUrgent = settings.speakUrgent;
    if (typeof settings.autoStart === 'boolean') { s.autoStart = settings.autoStart; applyAutoStart(); }
    if (['ask', 'hide', 'quit'].includes(settings.closeAction)) s.closeAction = settings.closeAction;
    if (typeof settings.trayMode === 'boolean' && settings.trayMode !== s.trayMode) { s.trayMode = settings.trayMode; applyTrayMode(); }
    store.save();
    evaluate();
  });

  handle('open:external', (url) => openExternal(url));
  handle('open:main', (tab) => openMain(tab));
  handle('flasher:click', () => {
    // 點了左上角小圖示：先把小圖示收起來（未讀沒有變多前不再出現），再打開訊息中心
    flasherAck = store.unreadIds().length;
    if (flasherWin && !flasherWin.isDestroyed()) flasherWin.hide();
    openMain('inbox');
  });
  handle('popup:close', () => { popupQueue = []; hidePopup(); });
  handle('app:quit', () => {
    // 左下角「結束程式」：正常結束，3 秒內沒關掉就強制關閉
    setTimeout(() => { if (store) store.flush(); app.exit(0); }, 3000);
    quitApp();
  });
}

function backendTooOld(e, ver = 'v0.11.0') {
  return /未知的操作/.test(e.message) ? new Error(`後台尚未更新到 ${ver}，請管理者先更新 Apps Script 並發佈新版本`) : e;
}

/* ───────────────────────── 附件 ───────────────────────── */

const DEFAULT_BLOCKED_EXT = ['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh',
  'ps1', 'psm1', 'hta', 'cpl', 'msc', 'jar', 'lnk', 'reg', 'dll', 'sys', 'appx', 'msix', 'iso', 'img', 'vhd', 'vhdx'];

/** 附件限制以後台 Config 為準，後台還沒更新時用預設值 */
function fileLimits() {
  const c = (store && store.data.serverConfig) || {};
  return {
    maxFileMB: c.maxFileMB || 10,
    maxFiles: c.maxFiles || 3,
    blockedExt: Array.isArray(c.blockedExt) ? c.blockedExt : DEFAULT_BLOCKED_EXT
  };
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function findAttachment(msgId, fileId) {
  const msg = store.data.messages[msgId];
  const info = msg && (msg.files || []).find((f) => f.id === fileId);
  if (!info) throw new Error('找不到這個附件');
  return info;
}

// 最近下載的附件暫存在記憶體，重複開啟或存檔不用再下載一次
const attachmentCache = new Map();
async function fetchAttachment(msgId, fileId) {
  if (attachmentCache.has(fileId)) return attachmentCache.get(fileId);
  const res = await api.call('download', { msgId, fileId }, { timeout: 180000 });
  const buf = Buffer.from(res.data, 'base64');
  attachmentCache.set(fileId, buf);
  while (attachmentCache.size > 5) attachmentCache.delete(attachmentCache.keys().next().value);
  return buf;
}

/* ───────────────────────── 看圖視窗 ───────────────────────── */

function openViewer(payload) {
  const wa = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    width: Math.min(1100, wa.width - 80),
    height: Math.min(820, wa.height - 80),
    minWidth: 520,
    minHeight: 360,
    title: payload.name,
    icon: path.join(ASSETS, 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#2b2f36',
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
  });
  win.loadFile(path.join(RENDERER, 'viewer.html'));
  win.webContents.once('did-finish-load', () => win.webContents.send('viewer', payload));
  lockNavigation(win);
}

const MIME = {
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  txt: 'text/plain', csv: 'text/csv', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', mp3: 'audio/mpeg', mp4: 'video/mp4', zip: 'application/zip'
};
function mimeOf(name) {
  return MIME[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream';
}

/* ───────────────────────── 其他 ───────────────────────── */

function applyAutoStart() {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!store.data.settings.autoStart });
}

/* ───────────────────────── 新版本提醒 ───────────────────────── */

function setupAutoUpdate() {
  // 不再背景自動下載安裝；改為有新版時跳出「更新提醒」視窗，引導使用者先關閉程式再安裝
  updater = new Updater({ getStore: () => store, show: showUpdateWindow });
  // 每次檢查完都更新畫面：左下角版本號有新版時會閃爍
  const check = updater.check.bind(updater);
  updater.check = async (manual) => { try { return await check(manual); } finally { broadcast(); } };
  updater.start();
}

function showUpdateWindow(info) {
  const payload = {
    ...info,
    trayIcon: nativeImage.createFromPath(path.join(ASSETS, 'tray.png')).resize({ width: 16, height: 16 }).toDataURL(),
    trayMode: trayEnabled()
  };
  if (updateWin && !updateWin.isDestroyed()) {
    updateWin.webContents.send('update', payload);
    updateWin.show();
    updateWin.focus();
    return;
  }
  updateWin = new BrowserWindow({
    width: 640,
    height: 640,
    resizable: true,
    minimizable: true,
    maximizable: false,
    title: `${appTitle()} — 有新版本`,
    icon: path.join(ASSETS, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
  });
  updateWin.loadFile(path.join(RENDERER, 'update.html'));
  updateWin.webContents.once('did-finish-load', () => updateWin.webContents.send('update', payload));
  lockNavigation(updateWin);
}

async function manualUpdateCheck() {
  const r = await updater.check(true);
  if (r.status === 'new') return r;
  const msg = r.status === 'latest' ? `目前已是最新版本（v${r.current}）。` : '目前無法取得新版本資訊，請稍後再試，或洽管理者。';
  await dialog.showMessageBox({ type: 'info', title: '檢查新版本', message: msg, buttons: ['確定'], noLink: true });
  return r;
}

/* ───────────────────────── 新使用者等待審核（只有管理者） ───────────────────────── */

function setupPendingWatcher() {
  pendingWatcher = new PendingWatcher({
    fetchUsers: async () => (await api.call('adminListUsers')).users || [],
    adminEmail: () => {
      const u = auth.isSignedIn() && store.data.user;
      return u && u.status === 'active' && u.role === 'admin' ? u.email : '';
    },
    // 靜音時段（上課投影中）與螢幕鎖定時先不跳，結束後再跳
    canShow: () => !isQuiet(store.data.settings.quietRanges) && !isLocked(),
    isOpen: () => !!(pendingWin && !pendingWin.isDestroyed()),
    show: showPendingWindow,
    update: updatePendingWindow,
    close: () => { if (pendingWin && !pendingWin.isDestroyed()) pendingWin.destroy(); }
  });
}

/** 名單可能有變：馬上重新確認 */
function recheckPending() {
  if (!pendingWatcher) return;
  pendingWatcher.markDirty();
  pendingWatcher.tick();
}

function sendPending(users) {
  const win = pendingWin;
  const send = () => { if (!win.isDestroyed()) win.webContents.send('pending', { users }); };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
}

function updatePendingWindow(users) {
  sendPending(users);
  if (users.length) return;
  // 全部處理完：顯示「都處理完了」1.5 秒後自動關閉（這段時間又有新的人就不關）
  const win = pendingWin;
  setTimeout(() => { if (!win.isDestroyed() && !pendingWatcher.users.length) win.close(); }, 1500);
}

function showPendingWindow(users, isNew) {
  if (!pendingWin || pendingWin.isDestroyed()) {
    const wa = screen.getPrimaryDisplay().workArea;
    const logo = brandLogo();
    pendingWin = new BrowserWindow({
      width: Math.min(600, wa.width - 40),
      height: Math.min(260 + Math.min(users.length, 5) * 70, wa.height - 40),
      minWidth: 460,
      minHeight: 280,
      show: false,
      center: true,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      title: `${appTitle()} — 有新使用者等待審核`,
      icon: logo ? logo.resize({ width: 64, height: 64, quality: 'best' }) : path.join(ASSETS, 'icon.png'),
      autoHideMenuBar: true,
      webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
    });
    pendingWin.on('page-title-updated', (e) => e.preventDefault());
    pendingWin.on('close', () => pendingWatcher.snooze());
    pendingWin.loadFile(path.join(RENDERER, 'pending.html'));
    lockNavigation(pendingWin);
  }
  sendPending(users);
  if (pendingWin.isMinimized()) pendingWin.restore();
  // 用 showInactive：跳到最上層但不搶走鍵盤，避免正在打字時誤按到按鈕
  pendingWin.showInactive();
  pendingWin.moveTop();
  pendingWin.flashFrame(true);
  pendingWin.once('focus', () => { if (pendingWin && !pendingWin.isDestroyed()) pendingWin.flashFrame(false); });
  if (isNew && store.data.settings.sound) playSound({ kind: 'beep', urgent: false });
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

    createMain();
    applyTrayMode();
    applyAutoStart();
    setupAutoUpdate();
    setupPendingWatcher();

    const needsAttention = !auth.isSignedIn() || !store.data.user || store.data.user.status !== 'active';
    if (needsAttention) mainWin.once('ready-to-show', () => mainWin.show());
    // 不常駐系統匣時，開機啟動也要在工作列留一個縮小的視窗，否則使用者找不到程式
    else if (!trayEnabled()) mainWin.once('ready-to-show', () => { mainWin.showInactive(); mainWin.minimize(); });

    if (auth.isSignedIn()) pollOnce(true);
    setInterval(evaluate, 10000);
    setTimeout(directoryTick, 15000);          // 開機 15 秒後先更新一次全校名單
    setInterval(directoryTick, 60000);         // 之後每分鐘檢查，超過 30 分鐘就背景更新
    powerMonitor.on('resume', () => pollOnce(true));
    powerMonitor.on('lock-screen', onLock);
    powerMonitor.on('unlock-screen', onUnlock);
    setInterval(checkLockState, 5000);
    // 螢幕解析度、縮放比例改變或螢幕休眠醒來時：小圖示與卡片的大小、位置重新校正
    screen.on('display-metrics-changed', () => { fixFlasherBounds(); fixPopupBounds(); updateFlasher(); });
  });

  app.on('window-all-closed', () => { /* 常駐系統匣，不結束 */ });
  app.on('before-quit', () => { quitting = true; if (store) store.flush(); });
}
