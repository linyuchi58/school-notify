/**
 * 校園訊息通知 — 後台（Google Apps Script + 試算表）
 *
 * 部署方式：
 *   1. 建立一份新的 Google 試算表 → 擴充功能 → Apps Script，貼上本檔與 appsscript.json
 *   2. 執行一次 setup()（會建立工作表，並把你設為管理者）
 *   3. 在 Config 工作表填入 clientIds（Google OAuth 桌面用戶端 ID）
 *   4. 部署 → 新增部署 → 網頁應用程式：執行身分「我」、存取權「所有人」
 *      （身分驗證由本程式自行驗證 Google ID Token，不依賴 Google 的登入頁）
 */

var SHEET = { users: 'Users', messages: 'Messages', config: 'Config', audit: 'AuditLog', acks: 'Acks' };
var USER_HEADERS = ['email', 'name', 'role', 'groups', 'status', 'createdAt', 'lastSeen', 'note', 'ext'];
var MSG_HEADERS = ['id', 'createdAt', 'senderEmail', 'senderName', 'text', 'targetType', 'targets',
  'priority', 'forceDeleted', 'forceDeletedAt', 'forceDeletedBy', 'files', 'senderExt', 'nudgedAt',
  'expiresAt', 'closedAt', 'closedBy', 'reply', 'postedAt'];
// 「知道了」紀錄：哪一則、誰、幾點按的、選了哪個回覆（空白＝只是看過，沒有點回覆按鈕）
var ACK_HEADERS = ['msgId', 'email', 'time', 'answer'];
// 回覆按鈕：ack＝知道囉／馬上到／下課後處理（預設）；yesno＝要／不要／電話討論；poll＝自訂選項調查
var REPLY_PRESETS = { ack: ['知道囉', '馬上到', '下課後處理'], yesno: ['要', '不要', '電話討論'] };
var MAX_POLL_OPTIONS = 10;
var MAX_SCHEDULE_MS = 30 * 86400000;   // 預約發送最多 30 天後
var NUDGE_GAP_MS = 5 * 60000; // 同一則訊息「再提醒」至少間隔 5 分鐘
var AUDIT_HEADERS = ['time', 'actor', 'action', 'detail'];
var CONFIG_DEFAULTS = [
  ['clientIds', '', 'Google OAuth「桌面應用程式」用戶端 ID，多個用逗號分隔（必填）'],
  ['adminEmails', '', '永遠是管理者的帳號，多個用逗號分隔'],
  ['autoApproveDomains', '', '這些網域的帳號登入後自動啟用（例：school.edu.tw），其他網域需人工核准'],
  ['autoApproveRole', 'reader', '自動啟用時給的角色：reader 或 poster'],
  ['pollSeconds', '20', '桌面端多久檢查一次新訊息（秒），建議 15–60'],
  ['messageDays', '3', '訊息保留幾天（最多 3 天）；超過的每天凌晨自動從試算表刪除'],
  ['groups', '全體教師,低年級,中年級,高年級,行政,科任,教室', '可選的群組名稱，逗號分隔'],
  ['maxFileMB', '10', '附件：單一檔案大小上限（MB），建議不超過 10'],
  ['latestVersion', '', '新版提醒：最新版本號（例：0.7.0）；與 downloadUrl 都填了才會提醒'],
  ['downloadUrl', '', '新版提醒：安裝檔下載網址（GitHub Releases 或雲端硬碟分享連結）'],
  ['updateNotes', '', '新版提醒：這次更新的簡短說明（可空白）'],
  ['maxFiles', '3', '附件：一則訊息最多幾個檔案'],
  ['fileDays', '3', '附件：保留幾天（不會超過訊息保留天數），之後每天凌晨自動移到垃圾桶'],
  ['schedule', '', '全校上課時間與放學時間（請在桌面程式「管理 → 上課時間」設定，不要手動修改）'],
  ['appTitle', '', '程式名稱（左上角與視窗標題），留白＝「校園訊息通知」（請在桌面程式「管理 → 系統設定」修改）'],
  ['appLogo', '', '程式圖示（圖片資料，請在桌面程式「管理 → 系統設定」上傳，不要手動修改）']
];
// 預設上課時間（管理者還沒設定時使用）；days：1=週一 … 5=週五
var DEFAULT_SCHEDULE = {
  periods: [
    { days: [1, 2, 3, 4, 5], start: '08:40', end: '09:20' },
    { days: [1, 2, 3, 4, 5], start: '09:30', end: '10:10' },
    { days: [1, 2, 3, 4, 5], start: '10:30', end: '11:10' },
    { days: [1, 2, 3, 4, 5], start: '11:20', end: '12:00' },
    { days: [1, 2, 4, 5], start: '13:30', end: '14:10' },
    { days: [1, 2, 4, 5], start: '14:20', end: '15:00' },
    { days: [1, 2, 4, 5], start: '15:20', end: '16:00' }
  ],
  dismissal: { 1: '16:00', 2: '16:00', 3: '12:00', 4: '16:00', 5: '16:00' },
  isDefault: true
};
// 訊息最多保留 3 天：太舊的訊息會拖慢後台讀取，每天凌晨自動刪除
var KEEP_DAYS = 3;
var MAX_EXPIRE_MS = KEEP_DAYS * 86400000; // 截止時間最多 3 天後（週五最後一節後設「下一節課」會到下週一，約 2.7 天）
// 不允許傳送的副檔名（執行檔、腳本），避免帳號被盜時被用來散播病毒
var BLOCKED_EXT = ['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh',
  'ps1', 'psm1', 'hta', 'cpl', 'msc', 'jar', 'lnk', 'reg', 'dll', 'sys', 'appx', 'msix', 'iso', 'img', 'vhd', 'vhdx'];
var FILES_FOLDER_NAME = '校園訊息通知_附件';
var ROLES = ['admin', 'poster', 'reader'];
var STATUSES = ['pending', 'active', 'disabled'];
var CACHE_USERS_SEC = 60;

/* ───────────────────────── 安裝與選單 ───────────────────────── */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET.users, USER_HEADERS);
  ensureSheet_(ss, SHEET.messages, MSG_HEADERS);
  ensureSheet_(ss, SHEET.audit, AUDIT_HEADERS);
  ensureSheet_(ss, SHEET.acks, ACK_HEADERS);
  var cfg = ensureSheet_(ss, SHEET.config, ['key', 'value', 'description']);
  var existing = cfg.getDataRange().getValues().map(function (r) { return r[0]; });
  CONFIG_DEFAULTS.forEach(function (row) {
    if (existing.indexOf(row[0]) < 0) cfg.appendRow(row);
  });
  // v0.13.0：舊版預設保留 30 天，改成最多 3 天
  ['messageDays', 'fileDays'].forEach(function (k) {
    if ((Number(getConfig_(k)) || 0) > KEEP_DAYS) setConfig_(k, String(KEEP_DAYS));
  });
  var me = (Session.getActiveUser().getEmail() || '').toLowerCase();
  if (me) {
    var admins = getConfig_('adminEmails');
    if (admins.split(',').map(trim_).indexOf(me) < 0) {
      setConfig_('adminEmails', admins ? admins + ',' + me : me);
    }
  }
  // 舊版工作表補上新欄位的標題（files、senderExt、ext）
  addMissingHeaders_(ss.getSheetByName(SHEET.messages), MSG_HEADERS);
  addMissingHeaders_(ss.getSheetByName(SHEET.users), USER_HEADERS);
  filesFolder_(); // 建立附件資料夾（第一次會要求雲端硬碟權限）
  ensureCleanupTrigger_();
  clearCaches_();
  cleanupFiles(); // 立刻清掉超過保留天數的訊息、附件與「知道了」紀錄
  bumpVersion_();
  // 不用 alert：alert 會等使用者在試算表按「確定」，從 Apps Script 編輯器執行時看起來像一直在轉圈
  var done = '設定完成。附件存放在雲端硬碟的「' + FILES_FOLDER_NAME + '」資料夾。修改程式後記得到「管理部署作業」發佈新版本。';
  console.log(done);
  try { SpreadsheetApp.getActiveSpreadsheet().toast(done, '校園訊息', 10); } catch (e) { /* 沒開試算表時略過 */ }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('校園訊息')
    .addItem('手動修改後：立即同步到所有電腦', 'syncNow')
    .addItem('初始化 / 修復工作表', 'setup')
    .addToUi();
}

/** 直接在試算表修改名單或訊息後，執行這個讓桌面端立刻重新抓取。 */
function syncNow() {
  clearCaches_();
  bumpVersion_();
  SpreadsheetApp.getActiveSpreadsheet().toast('已通知所有電腦重新同步');
}

/* ───────────────────────── 入口 ───────────────────────── */

function doGet() {
  return ContentService.createTextOutput('school-notify OK');
}

function doPost(e) {
  var result;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    result = route_(req);
  } catch (err) {
    result = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  if (req.action === 'ping') return { ok: true, version: getVersion_() };

  var ident = verifyIdToken_(req.idToken);
  var user = getOrCreateUser_(ident);

  switch (req.action) {
    case 'me':
      return { ok: true, user: publicUser_(user), config: clientConfig_() };
    case 'poll':
      return poll_(user, req);
  }

  if (user.status !== 'active') throw new Error('帳號尚未啟用，請等待管理者核准');

  switch (req.action) {
    case 'send':            return send_(user, req);
    case 'upload':          requireRole_(user, ['admin', 'poster']); return upload_(user, req);
    case 'download':        return download_(user, req);
    case 'setExt':          requireRole_(user, ['admin', 'poster']); return setExt_(user, req.ext);
    case 'directory':       requireRole_(user, ['admin', 'poster']); return { ok: true, users: directory_() };
    case 'adminListUsers':  requireRole_(user, ['admin']); return { ok: true, users: getUsers_(true).map(publicUser_) };
    case 'adminUpdateUser': requireRole_(user, ['admin']); return adminUpdateUser_(user, req.user);
    case 'adminDeleteUser': requireRole_(user, ['admin']); return adminDeleteUser_(user, req.email);
    case 'setBranding':     requireRole_(user, ['admin']); return setBranding_(user, req.branding);
    case 'adminMessages':   requireRole_(user, ['admin']); return { ok: true, messages: withAckCounts_(listMessages_(null, true)) };
    case 'forceDelete':     requireRole_(user, ['admin', 'poster']); return forceDelete_(user, req.id);
    case 'mySent':          requireRole_(user, ['admin', 'poster']); return { ok: true, messages: withAckCounts_(listMessages_(null, true).filter(function (m) { return m.senderEmail === user.email; })) };
    case 'ack':             return ack_(user, req.ids, req.answers);
    case 'ackStatus':       requireRole_(user, ['admin', 'poster']); return ackStatus_(user, req.id);
    case 'nudge':           requireRole_(user, ['admin', 'poster']); return nudge_(user, req.id);
    case 'closeMsg':        requireRole_(user, ['admin', 'poster']); return closeMsg_(user, req.id);
    case 'setSchedule':     requireRole_(user, ['admin']); return setSchedule_(user, req.schedule);
  }
  throw new Error('未知的操作：' + req.action);
}

/* ───────────────────────── 身分驗證 ───────────────────────── */

function verifyIdToken_(token) {
  if (!token) throw new Error('AUTH: 缺少登入憑證');
  var cache = CacheService.getScriptCache();
  var key = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
    { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('AUTH: 登入憑證無效或已過期');
  var info = JSON.parse(res.getContentText());

  var clientIds = getConfig_('clientIds').split(',').map(trim_).filter(Boolean);
  if (!clientIds.length) throw new Error('後台尚未設定 clientIds（Config 工作表）');
  if (clientIds.indexOf(info.aud) < 0) throw new Error('AUTH: 憑證來源不符');
  if (String(info.email_verified) !== 'true') throw new Error('AUTH: Google 帳號 email 未驗證');
  var expSec = Number(info.exp);
  var remain = Math.floor(expSec - Date.now() / 1000);
  if (remain <= 0) throw new Error('AUTH: 登入憑證已過期');

  var ident = { email: String(info.email).toLowerCase(), name: info.name || info.email };
  cache.put(key, JSON.stringify(ident), Math.max(30, Math.min(remain, 21600)));
  return ident;
}

/* ───────────────────────── 使用者 ───────────────────────── */

function getUsers_(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) {
    var hit = cache.get('users');
    if (hit) return JSON.parse(hit);
  }
  var sh = sheet_(SHEET.users);
  var values = sh.getDataRange().getValues();
  var users = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0]) continue;
    users.push({
      row: i + 1,
      email: String(r[0]).toLowerCase().trim(),
      name: String(r[1] || ''),
      role: ROLES.indexOf(String(r[2])) >= 0 ? String(r[2]) : 'reader',
      groups: String(r[3] || '').split(',').map(trim_).filter(Boolean),
      status: STATUSES.indexOf(String(r[4])) >= 0 ? String(r[4]) : 'pending',
      lastSeen: r[6] instanceof Date ? r[6].getTime() : null,
      ext: String(r[8] || '')
    });
  }
  try { cache.put('users', JSON.stringify(users), CACHE_USERS_SEC); } catch (e) { /* 太大就不快取 */ }
  return users;
}

function getOrCreateUser_(ident) {
  var admins = getConfig_('adminEmails').split(',').map(trim_).map(lower_);
  var isBootAdmin = admins.indexOf(ident.email) >= 0;
  var user = findUser_(getUsers_(false), ident.email);

  if (!user) {
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      user = findUser_(getUsers_(true), ident.email);
      if (!user) {
        var domain = ident.email.split('@')[1] || '';
        var autoDomains = getConfig_('autoApproveDomains').split(',').map(trim_).map(lower_).filter(Boolean);
        var auto = autoDomains.indexOf(domain) >= 0;
        var role = isBootAdmin ? 'admin' : (auto ? (getConfig_('autoApproveRole') === 'poster' ? 'poster' : 'reader') : 'reader');
        var status = (isBootAdmin || auto) ? 'active' : 'pending';
        sheet_(SHEET.users).appendRow([ident.email, ident.name, role, '', status, new Date(), new Date(), '']);
        audit_(ident.email, 'register', status);
        clearCaches_();
        bumpVersion_();
        user = findUser_(getUsers_(true), ident.email);
      }
    } finally {
      lock.releaseLock();
    }
  }
  if (isBootAdmin) { user.role = 'admin'; user.status = 'active'; }
  touchLastSeen_(user);
  return user;
}

function findUser_(users, email) {
  for (var i = 0; i < users.length; i++) if (users[i].email === email) return users[i];
  return null;
}

function touchLastSeen_(user) {
  var cache = CacheService.getScriptCache();
  var key = 'seen_' + user.email;
  if (cache.get(key)) return;
  cache.put(key, '1', 600);
  var fresh = findUser_(getUsers_(true), user.email);
  if (fresh) sheet_(SHEET.users).getRange(fresh.row, 7).setValue(new Date());
}

function publicUser_(u) {
  return { email: u.email, name: u.name, role: u.role, groups: u.groups, status: u.status, lastSeen: u.lastSeen || null, ext: u.ext || '' };
}

function directory_() {
  return getUsers_(false).filter(function (u) { return u.status === 'active'; })
    .map(function (u) { return { email: u.email, name: u.name, groups: u.groups }; });
}

/** 設定自己的分機號碼（會顯示在之後發出的訊息上） */
function setExt_(user, ext) {
  ext = String(ext || '').trim();
  if (ext.length > 12 || !/^[0-9#*\-\s]*$/.test(ext)) throw new Error('分機號碼只能包含數字，以及 # * - 符號，最多 12 個字');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var u = findUser_(getUsers_(true), user.email);
    if (!u) throw new Error('找不到使用者');
    var sh = sheet_(SHEET.users);
    if (sh.getRange(1, 9).getValue() !== 'ext') sh.getRange(1, 9).setValue('ext').setFontWeight('bold');
    sh.getRange(u.row, 9).setValue(asText_(ext));
    audit_(user.email, 'setExt', ext);
    clearCaches_();
  } finally {
    lock.releaseLock();
  }
  return { ok: true, ext: ext };
}

function adminUpdateUser_(actor, input) {
  if (!input || !input.email) throw new Error('缺少 email');
  var email = String(input.email).toLowerCase();
  if (ROLES.indexOf(input.role) < 0) throw new Error('角色不正確');
  if (STATUSES.indexOf(input.status) < 0) throw new Error('狀態不正確');
  var groups = (input.groups || []).map(trim_).filter(Boolean).join(',');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var u = findUser_(getUsers_(true), email);
    if (!u) throw new Error('找不到使用者');
    var sh = sheet_(SHEET.users);
    sh.getRange(u.row, 2, 1, 4).setValues([[input.name || u.name, input.role, groups, input.status]]);
    audit_(actor.email, 'updateUser', email + ' role=' + input.role + ' status=' + input.status + ' groups=' + groups);
    clearCaches_();
    bumpVersion_();
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

/** 從名單刪除使用者（整列刪除）。他若再登入，會重新出現在待審核（或依自動核准網域直接啟用）。 */
function adminDeleteUser_(actor, email) {
  email = String(email || '').toLowerCase().trim();
  if (!email) throw new Error('缺少 email');
  if (email === actor.email) throw new Error('不能刪除自己的帳號');
  var admins = getConfig_('adminEmails').split(',').map(trim_).map(lower_);
  if (admins.indexOf(email) >= 0) throw new Error('這是設定檔 adminEmails 裡的固定管理者，不能刪除');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var u = findUser_(getUsers_(true), email);
    if (!u) throw new Error('找不到使用者（可能已被刪除）');
    sheet_(SHEET.users).deleteRow(u.row);
    CacheService.getScriptCache().remove('seen_' + email);
    audit_(actor.email, 'deleteUser', email + ' ' + u.name);
    clearCaches_();
    bumpVersion_();
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

/* ───────────────────────── 程式名稱與圖示（全校共用） ───────────────────────── */

var MAX_LOGO_CHARS = 40000;   // 試算表一格最多 5 萬字；桌面端會先把圖縮成 64×64 PNG（通常 3～15 千字）

function setBranding_(user, input) {
  input = input || {};
  var title = String(input.title || '').trim();
  if (title.length > 20) throw new Error('程式名稱最多 20 個字');
  var logo = String(input.logo || '');
  if (logo && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(logo)) throw new Error('圖示格式不正確');
  if (logo.length > MAX_LOGO_CHARS) throw new Error('圖示檔太大，請換一張比較簡單的圖');
  setConfig_('appTitle', title);
  setConfig_('appLogo', logo);
  audit_(user.email, 'setBranding', (title || '（預設名稱）') + (logo ? '＋自訂圖示' : ''));
  bumpVersion_();
  return { ok: true };
}

/* ───────────────────────── 訊息 ───────────────────────── */

function poll_(user, req) {
  checkScheduledDue_();   // 預約發送的時間到了：換版本號，讓大家重新同步
  var version = getVersion_();
  var base = { ok: true, version: version, user: publicUser_(user) };
  if (user.status !== 'active') return Object.assign(base, { changed: false, status: user.status });
  if (!req.full && String(req.version) === version) {
    return Object.assign(base, { changed: false });
  }
  var all = readMessages_();
  var since = Date.now() - messageDays_() * 86400000;
  var visible = [];
  var forceDeletedIds = [];
  var now = Date.now();
  all.forEach(function (m) {
    if (m.createdAt < since) return;
    if (m.createdAt > now) return;   // 預約發送、還沒到時間
    if (m.forceDeleted) { forceDeletedIds.push(m.id); return; }
    if (canSee_(user, m)) visible.push(stripMsg_(m));
  });
  // 自己已按「知道了」的訊息（同一帳號在別台電腦按過，這台也視為已讀）
  var myAcks = [];
  var myAnswers = {};
  readAcks_().forEach(function (a) {
    if (a.email !== user.email) return;
    myAcks.push(a.msgId);
    if (a.answer) myAnswers[a.msgId] = a.answer;
  });
  return Object.assign(base, {
    changed: true,
    messages: visible,
    myAcks: myAcks,
    myAnswers: myAnswers,
    forceDeletedIds: forceDeletedIds,
    config: clientConfig_()
  });
}

function canSee_(user, m) {
  if (m.senderEmail === user.email) return true;
  if (m.targetType === 'all') return true;
  if (m.targetType === 'groups') {
    for (var i = 0; i < m.targets.length; i++) if (user.groups.indexOf(m.targets[i]) >= 0) return true;
    return false;
  }
  if (m.targetType === 'users') return m.targets.indexOf(user.email) >= 0;
  return false;
}

function readMessages_() {
  var cache = CacheService.getScriptCache();
  var ver = getVersion_();
  var hit = cache.get('msgs_' + ver);
  if (hit) return JSON.parse(hit);
  var values = sheet_(SHEET.messages).getDataRange().getValues();
  var list = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0]) continue;
    list.push({
      id: String(r[0]),
      createdAt: r[1] instanceof Date ? r[1].getTime() : Number(r[1]) || 0,
      senderEmail: String(r[2]).toLowerCase(),
      senderName: String(r[3] || ''),
      text: String(r[4] || ''),
      targetType: String(r[5] || 'all'),
      targets: String(r[6] || '').split(',').map(trim_).filter(Boolean).map(function (t) {
        return t.indexOf('@') > 0 ? t.toLowerCase() : t;
      }),
      priority: String(r[7] || 'normal'),
      forceDeleted: r[8] === true || String(r[8]).toUpperCase() === 'TRUE',
      forceDeletedAt: r[9] instanceof Date ? r[9].getTime() : null,
      forceDeletedBy: String(r[10] || ''),
      files: parseFiles_(r[11]),
      senderExt: String(r[12] || ''),
      nudgedAt: r[13] instanceof Date ? r[13].getTime() : Number(r[13]) || 0,
      expiresAt: r[14] instanceof Date ? r[14].getTime() : Number(r[14]) || 0,
      closedAt: r[15] instanceof Date ? r[15].getTime() : Number(r[15]) || 0,
      closedBy: String(r[16] || ''),
      reply: parseReply_(r[17]),
      postedAt: r[18] instanceof Date ? r[18].getTime() : Number(r[18]) || 0
    });
  }
  try { cache.put('msgs_' + ver, JSON.stringify(list), 300); } catch (e) { /* 超過 100KB 就不快取 */ }
  return list;
}

function stripMsg_(m) {
  return { id: m.id, createdAt: m.createdAt, senderEmail: m.senderEmail, senderName: m.senderName,
    text: m.text, targetType: m.targetType, targets: m.targets, priority: m.priority, files: m.files, senderExt: m.senderExt, nudgedAt: m.nudgedAt || 0,
    expiresAt: m.expiresAt || 0, closedAt: m.closedAt || 0, closedBy: m.closedBy || '',
    reply: m.reply, postedAt: m.postedAt || 0 };
}

/** 回覆設定：{ type: 'ack'|'yesno'|'poll', options: [...] }；舊訊息沒有設定＝ack */
function parseReply_(v) {
  var r = null;
  if (v) { try { r = JSON.parse(String(v)); } catch (e) { r = null; } }
  if (!r || !r.type || r.type === 'ack') return { type: 'ack', options: REPLY_PRESETS.ack };
  if (r.type === 'yesno') return { type: 'yesno', options: REPLY_PRESETS.yesno };
  return { type: 'poll', options: (Array.isArray(r.options) ? r.options : []).map(String) };
}

/** 檢查發送時送來的回覆設定 */
function cleanReply_(input) {
  var type = input && input.type;
  if (type === 'yesno') return { type: 'yesno' };
  if (type !== 'poll') return { type: 'ack' };
  var seen = {};
  var options = (Array.isArray(input.options) ? input.options : []).map(function (o) { return String(o).trim(); })
    .filter(function (o) { if (!o || seen[o]) return false; seen[o] = true; return true; });
  if (options.length < 2) throw new Error('選項調查至少要有 2 個選項');
  if (options.length > MAX_POLL_OPTIONS) throw new Error('選項最多 ' + MAX_POLL_OPTIONS + ' 個');
  options.forEach(function (o) { if (o.length > 40) throw new Error('每個選項最多 40 個字：' + o.slice(0, 10) + '…'); });
  return { type: 'poll', options: options };
}

/* ───────── 預約發送：時間到時換版本號，讓各電腦重新同步而收到訊息 ───────── */

function nextDue_() {
  var cache = CacheService.getScriptCache();
  var v = cache.get('nextDue');
  if (v == null) {
    v = PropertiesService.getScriptProperties().getProperty('nextDue') || '0';
    cache.put('nextDue', v, 21600);
  }
  return Number(v) || 0;
}

function setNextDue_(t) {
  var v = String(t || 0);
  PropertiesService.getScriptProperties().setProperty('nextDue', v);
  CacheService.getScriptCache().put('nextDue', v, 21600);
}

/** 從訊息表找出最近一則「還沒到時間」的預約訊息 */
function recomputeNextDue_() {
  var now = Date.now();
  var next = 0;
  readMessages_().forEach(function (m) {
    if (m.forceDeleted || m.createdAt <= now) return;
    if (!next || m.createdAt < next) next = m.createdAt;
  });
  setNextDue_(next);
}

function checkScheduledDue_() {
  var due = nextDue_();
  if (!due || Date.now() < due) return;
  bumpVersion_();
  recomputeNextDue_();
}

function parseFiles_(v) {
  if (!v) return [];
  try {
    var arr = JSON.parse(String(v));
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function listMessages_(user, includeDeleted) {
  var since = Date.now() - messageDays_() * 86400000;
  return readMessages_().filter(function (m) {
    return m.createdAt >= since && (includeDeleted || !m.forceDeleted);
  }).reverse();
}

function send_(user, req) {
  requireRole_(user, ['admin', 'poster']);
  var text = String(req.text || '').trim();
  var files = checkUploadedFiles_(user, req.fileIds);
  if (!text && !files.length) throw new Error('訊息內容不可空白');
  if (text.length > 5000) throw new Error('訊息太長（上限 5000 字）');
  var targetType = req.targetType;
  if (['all', 'groups', 'users'].indexOf(targetType) < 0) throw new Error('接收對象類型不正確');
  var targets = (req.targets || []).map(trim_).filter(Boolean);
  if (targetType === 'users') targets = targets.map(lower_);
  if (targetType !== 'all' && !targets.length) throw new Error('請選擇接收對象');
  var priority = ['normal', 'important', 'urgent'].indexOf(req.priority) >= 0 ? req.priority : 'normal';
  if (priority === 'urgent' && user.role !== 'admin') throw new Error('只有管理者可以發送「即時通知」');
  var reply = cleanReply_(req.reply);
  if (reply.type === 'poll' && !text) throw new Error('請輸入調查的標題說明');
  // 預約發送：sendAt 在 1 分鐘以後才算預約；訊息的時間（createdAt）就是預約的時間
  var now = Date.now();
  var sendAt = Number(req.sendAt) || 0;
  var scheduled = sendAt > now + 60000;
  if (sendAt && !scheduled && sendAt < now - 60000) throw new Error('預約時間已經過了，請重新選擇');
  if (scheduled && sendAt > now + MAX_SCHEDULE_MS) throw new Error('預約時間最多 30 天後');
  var base = scheduled ? sendAt : now;
  var expiresAt = Number(req.expiresAt) || 0;
  if (expiresAt) {
    if (expiresAt <= base) throw new Error(scheduled ? '截止時間要晚於預約發送的時間' : '截止時間已經過了，請重新選擇「通知有效到」');
    if (expiresAt > base + MAX_EXPIRE_MS) throw new Error('截止時間太遠，請重新選擇');
  }

  var id = Utilities.getUuid();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var msh = sheet_(SHEET.messages);
    addMissingHeaders_(msh, MSG_HEADERS);
    msh.appendRow([id, new Date(base), user.email, asText_(user.name), asText_(text), targetType,
      asText_(targets.join(',')), priority, false, '', '', files.length ? JSON.stringify(files) : '', asText_(user.ext),
      '', expiresAt ? new Date(expiresAt) : '', '', '', reply.type === 'ack' ? '' : JSON.stringify(reply), new Date(now)]);
    files.forEach(function (f) { markFileSent_(f.id, id); });
    audit_(user.email, scheduled ? 'schedule' : 'send', id + ' → ' + targetType + ':' + targets.join(',') +
      (files.length ? '（附件 ' + files.length + ' 個）' : '') + (reply.type !== 'ack' ? '（回覆：' + reply.type + '）' : '') +
      (scheduled ? '（預約 ' + Utilities.formatDate(new Date(sendAt), 'Asia/Taipei', 'MM/dd HH:mm') + '）' : ''));
    bumpVersion_();
    if (scheduled) {
      var due = nextDue_();
      if (!due || due <= now || sendAt < due) setNextDue_(sendAt);
    }
  } finally {
    lock.releaseLock();
  }
  return { ok: true, id: id };
}

function forceDelete_(user, id) {
  if (!id) throw new Error('缺少訊息 id');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_(SHEET.messages);
    var ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
    for (var i = 1; i < ids.length; i++) {
      if (String(ids[i][0]) === String(id)) {
        // 管理者可刪任何訊息；可張貼者只能刪自己發的
        if (user.role !== 'admin' && String(sh.getRange(i + 1, 3).getValue()).toLowerCase() !== user.email) {
          throw new Error('只能強制刪除自己發出的訊息');
        }
        sh.getRange(i + 1, 9, 1, 3).setValues([[true, new Date(), user.email]]);
        // 附件一併移到垃圾桶
        parseFiles_(sh.getRange(i + 1, 12).getValue()).forEach(function (f) {
          try { DriveApp.getFileById(f.id).setTrashed(true); } catch (e) { /* 已不存在 */ }
        });
        audit_(user.email, 'forceDelete', id);
        bumpVersion_();
        return { ok: true };
      }
    }
  } finally {
    lock.releaseLock();
  }
  throw new Error('找不到該訊息');
}

/* ───────────────────────── 「知道了」紀錄（已讀回條） ───────────────────────── */

function ackSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SHEET.acks) || ensureSheet_(ss, SHEET.acks, ACK_HEADERS);
}

/** 讀取所有「知道了」紀錄：[{ msgId, email, time }] */
function readAcks_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('acks');
  if (hit) return JSON.parse(hit);
  var values = ackSheet_().getDataRange().getValues();
  var list = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] || !r[1]) continue;
    list.push({ msgId: String(r[0]), email: String(r[1]).toLowerCase(), time: r[2] instanceof Date ? r[2].getTime() : Number(r[2]) || 0,
      answer: String(r[3] || '') });
  }
  try { cache.put('acks', JSON.stringify(list), 600); } catch (e) { /* 太大就不快取 */ }
  return list;
}

/** msgId → { email: time } */
function ackMap_() {
  var map = {};
  readAcks_().forEach(function (a) {
    if (!map[a.msgId]) map[a.msgId] = {};
    if (!map[a.msgId][a.email]) map[a.msgId][a.email] = a.time;
  });
  return map;
}

/** 這則訊息應該收到的人：已啟用、看得到、不是發訊者本人 */
function recipients_(m) {
  return getUsers_(false).filter(function (u) {
    return u.status === 'active' && u.email !== m.senderEmail && canSee_(u, m);
  });
}

/** 桌面端回報：使用者看過／點了回覆按鈕（ids 為訊息 id 陣列；answers 為 id → 選的回覆，可以更改） */
function ack_(user, ids, answers) {
  ids = (Array.isArray(ids) ? ids : []).map(String).slice(0, 200);
  answers = answers && typeof answers === 'object' ? answers : {};
  if (!ids.length) return { ok: true, saved: 0 };
  var byId = {};
  readMessages_().forEach(function (m) { byId[m.id] = m; });
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    CacheService.getScriptCache().remove('acks');
    var sh = ackSheet_();
    addMissingHeaders_(sh, ACK_HEADERS);
    var done = {};
    readAcks_().forEach(function (a) { if (a.email === user.email) done[a.msgId] = a.answer || ''; });
    var now = new Date();
    var rows = [];
    var changes = {};   // 已經回報過、這次換了回覆
    ids.forEach(function (id) {
      var m = byId[id];
      if (!m || m.senderEmail === user.email || !canSee_(user, m)) return;
      var ans = String(answers[id] || '');
      if (ans && m.reply.options.indexOf(ans) < 0) ans = '';   // 不是這則訊息的選項就不記
      if (done.hasOwnProperty(id)) {
        if (ans && ans !== done[id]) changes[id] = ans;
        return;
      }
      done[id] = ans;
      rows.push([id, user.email, now, asText_(ans)]);
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
    var changed = Object.keys(changes);
    if (changed.length) {
      var values = sh.getDataRange().getValues();
      for (var i = 1; i < values.length; i++) {
        var mid = String(values[i][0]);
        if (changes.hasOwnProperty(mid) && String(values[i][1]).toLowerCase() === user.email) {
          sh.getRange(i + 1, 3, 1, 2).setValues([[now, asText_(changes[mid])]]);
        }
      }
    }
    if (rows.length || changed.length) CacheService.getScriptCache().remove('acks');
    return { ok: true, saved: rows.length, changed: changed.length };
  } finally {
    lock.releaseLock();
  }
}

/** 訊息清單加上「已知道 N／總數」 */
function withAckCounts_(list) {
  var map = ackMap_();
  var ansMap = answerMap_();
  return list.map(function (m) {
    if (m.forceDeleted) return m;
    var acked = map[m.id] || {};
    var total = {};
    recipients_(m).forEach(function (u) { total[u.email] = true; });
    Object.keys(acked).forEach(function (e) { total[e] = true; });
    var counts = {};
    var answered = 0;
    Object.keys(acked).forEach(function (e) {
      var a = ansMap[m.id] && ansMap[m.id][e];
      if (a) { counts[a] = (counts[a] || 0) + 1; answered++; }
    });
    return Object.assign({}, m, { ack: { acked: Object.keys(acked).length, total: Object.keys(total).length, answered: answered, counts: counts } });
  });
}

/** msgId → { email: answer } */
function answerMap_() {
  var map = {};
  readAcks_().forEach(function (a) {
    if (!a.answer) return;
    if (!map[a.msgId]) map[a.msgId] = {};
    map[a.msgId][a.email] = a.answer;
  });
  return map;
}

function findMessage_(id) {
  var all = readMessages_();
  for (var i = 0; i < all.length; i++) if (all[i].id === String(id)) return all[i];
  return null;
}

/** 已按／還沒按名單：只有發訊者本人與管理者可以看 */
function ackStatus_(user, id) {
  var m = findMessage_(id);
  if (!m) throw new Error('找不到該訊息');
  if (user.role !== 'admin' && m.senderEmail !== user.email) throw new Error('只能查看自己發出的訊息');
  var acked = ackMap_()[m.id] || {};
  var answers = answerMap_()[m.id] || {};
  var users = getUsers_(false);
  var nameOf = {};
  users.forEach(function (u) { nameOf[u.email] = u.name; });
  var ackedList = Object.keys(acked).map(function (e) { return { email: e, name: nameOf[e] || e, time: acked[e], answer: answers[e] || '' }; })
    .sort(function (a, b) { return a.time - b.time; });
  var pending = recipients_(m).filter(function (u) { return !acked[u.email]; })
    .map(function (u) { return { email: u.email, name: u.name || u.email, lastSeen: u.lastSeen || null }; })
    .sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh-Hant'); });
  return { ok: true, acked: ackedList, pending: pending, nudgedAt: m.nudgedAt || 0, reply: m.reply };
}

/** 再提醒還沒按「知道了」的人：記下時間，桌面端看到後重新跳出通知 */
function nudge_(user, id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_(SHEET.messages);
    addMissingHeaders_(sh, MSG_HEADERS);
    var ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
    for (var i = 1; i < ids.length; i++) {
      if (String(ids[i][0]) !== String(id)) continue;
      var row = sh.getRange(i + 1, 1, 1, MSG_HEADERS.length).getValues()[0];
      if (user.role !== 'admin' && String(row[2]).toLowerCase() !== user.email) throw new Error('只能提醒自己發出的訊息');
      if (row[8] === true || String(row[8]).toUpperCase() === 'TRUE') throw new Error('這則訊息已被強制刪除');
      var exp = row[14] instanceof Date ? row[14].getTime() : Number(row[14]) || 0;
      if (row[15] || (exp && exp <= Date.now())) throw new Error('這則訊息已過期或已處理，請改用「改發給還沒按的人」');
      var last = row[13] instanceof Date ? row[13].getTime() : Number(row[13]) || 0;
      if (Date.now() - last < NUDGE_GAP_MS) throw new Error('剛剛已經提醒過了，請 5 分鐘後再試');
      sh.getRange(i + 1, 14).setValue(new Date());
      audit_(user.email, 'nudge', id);
      bumpVersion_();
      return { ok: true };
    }
  } finally {
    lock.releaseLock();
  }
  throw new Error('找不到該訊息');
}

/** 已處理，不用再通知：所有人的電腦停止提醒，訊息與名單保留 */
function closeMsg_(user, id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_(SHEET.messages);
    addMissingHeaders_(sh, MSG_HEADERS);
    var ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
    for (var i = 1; i < ids.length; i++) {
      if (String(ids[i][0]) !== String(id)) continue;
      var sender = String(sh.getRange(i + 1, 3).getValue()).toLowerCase();
      if (user.role !== 'admin' && sender !== user.email) throw new Error('只能結束自己發出的訊息');
      sh.getRange(i + 1, 16, 1, 2).setValues([[new Date(), user.email]]);
      audit_(user.email, 'closeMsg', id);
      bumpVersion_();
      return { ok: true };
    }
  } finally {
    lock.releaseLock();
  }
  throw new Error('找不到該訊息');
}

/* ───────────────────────── 全校上課時間 ───────────────────────── */

function getSchedule_() {
  var raw = getConfig_('schedule');
  if (raw) {
    try {
      var s = JSON.parse(raw);
      if (s && Array.isArray(s.periods)) return s;
    } catch (e) { /* 用預設值 */ }
  }
  return DEFAULT_SCHEDULE;
}

function setSchedule_(user, input) {
  var hm = /^\d\d:\d\d$/;
  if (!input || !Array.isArray(input.periods)) throw new Error('上課時間資料不正確');
  var periods = input.periods.map(function (p) {
    var days = (p.days || []).map(Number).filter(function (d) { return d >= 1 && d <= 5; });
    if (!days.length || !hm.test(p.start) || !hm.test(p.end) || p.start >= p.end) throw new Error('每一節都要勾選星期，且下課時間要晚於上課時間');
    return { days: days, start: p.start, end: p.end };
  }).sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
  if (periods.length > 20) throw new Error('節次太多（最多 20 節）');
  var dismissal = {};
  [1, 2, 3, 4, 5].forEach(function (d) {
    var v = input.dismissal && input.dismissal[d];
    if (v && !hm.test(v)) throw new Error('放學時間格式不正確');
    if (v) dismissal[d] = v;
  });
  setConfig_('schedule', JSON.stringify({ periods: periods, dismissal: dismissal }));
  audit_(user.email, 'setSchedule', periods.length + ' 節');
  bumpVersion_();
  return { ok: true };
}

/** 訊息保留天數（最多 KEEP_DAYS 天） */
function messageDays_() {
  var n = Number(getConfig_('messageDays')) || KEEP_DAYS;
  return Math.max(1, Math.min(n, KEEP_DAYS));
}

/** 附件保留天數（不超過訊息保留天數） */
function fileDays_() {
  var n = Number(getConfig_('fileDays')) || KEEP_DAYS;
  return Math.max(1, Math.min(n, messageDays_()));
}

/** 從 Messages 工作表刪除超過保留天數的訊息，讓後台每次讀取都很快 */
function cleanupMessages_() {
  var cutoff = Date.now() - messageDays_() * 86400000;
  var sh = sheet_(SHEET.messages);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var removed = 0;
  try {
    var values = sh.getDataRange().getValues();
    if (values.length <= 1) return;
    var width = values[0].length;
    var keep = values.slice(1).filter(function (r) {
      var t = r[1] instanceof Date ? r[1].getTime() : Number(r[1]) || 0;
      return r[0] && t >= cutoff;
    });
    removed = values.length - 1 - keep.length;
    if (!removed) return;
    sh.getRange(2, 1, values.length - 1, width).clearContent();
    if (keep.length) sh.getRange(2, 1, keep.length, width).setValues(keep.map(keepText_));
    // 刪掉多出來的空白列，讓工作表變小（保留 50 列空白）
    var extra = sh.getMaxRows() - (keep.length + 1) - 50;
    if (extra > 0) sh.deleteRows(keep.length + 52, extra);
  } finally {
    lock.releaseLock();
  }
  if (removed) {
    audit_('system', 'cleanupMessages', '刪除 ' + removed + ' 則超過 ' + messageDays_() + ' 天的訊息');
    bumpVersion_(); // 讓各電腦重新同步，也讓舊的訊息快取失效
  }
}

/** 清掉超過訊息保留天數的「知道了」紀錄（每天凌晨跟著附件清理一起執行） */
function cleanupAcks_() {
  var keepMs = (messageDays_() + 1) * 86400000;
  var sh = ackSheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var values = sh.getDataRange().getValues();
    if (values.length <= 1) return;
    var keep = values.slice(1).filter(function (r) {
      var t = r[2] instanceof Date ? r[2].getTime() : Number(r[2]) || 0;
      return r[0] && Date.now() - t <= keepMs;
    });
    if (keep.length === values.length - 1) return;
    var width = values[0].length;
    sh.getRange(2, 1, values.length - 1, width).clearContent();
    if (keep.length) sh.getRange(2, 1, keep.length, width).setValues(keep.map(keepText_));
    CacheService.getScriptCache().remove('acks');
  } finally {
    lock.releaseLock();
  }
}

/* ───────────────────────── 附件 ───────────────────────── */

function filesFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('filesFolderId');
  if (id) {
    try {
      var f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* 資料夾被刪除，重新建立 */ }
  }
  var folder = DriveApp.createFolder(FILES_FOLDER_NAME);
  folder.setDescription('校園訊息通知的附件，請勿手動分享。超過保留天數會自動移到垃圾桶。');
  props.setProperty('filesFolderId', folder.getId());
  return folder;
}

function fileExt_(name) {
  var m = /\.([^.]+)$/.exec(String(name));
  return m ? m[1].toLowerCase() : '';
}

function upload_(user, req) {
  var name = String(req.name || '').replace(/[\\/:*?"<>|\r\n]/g, '_').trim().slice(0, 150);
  if (!name) throw new Error('缺少檔名');
  if (BLOCKED_EXT.indexOf(fileExt_(name)) >= 0) throw new Error('基於安全考量，不能傳送「.' + fileExt_(name) + '」檔案');
  var bytes = Utilities.base64Decode(String(req.data || ''));
  var maxMB = Number(getConfig_('maxFileMB')) || 10;
  if (!bytes.length) throw new Error('檔案是空的');
  if (bytes.length > maxMB * 1024 * 1024) throw new Error('「' + name + '」超過 ' + maxMB + ' MB 上限');
  var blob = Utilities.newBlob(bytes, String(req.mime || 'application/octet-stream'), name);
  var file = filesFolder_().createFile(blob);
  // 尚未送出的檔案標記上傳者；送出後改記訊息 id。沒送出的檔案隔天會被清掉
  file.setDescription(JSON.stringify({ uploader: user.email, msgId: '' }));
  return { ok: true, file: { id: file.getId(), name: name, size: bytes.length } };
}

/** 確認要附加的檔案都是本人剛上傳、尚未用在其他訊息的 */
function checkUploadedFiles_(user, fileIds) {
  var ids = (fileIds || []).map(String).filter(Boolean);
  if (!ids.length) return [];
  var maxFiles = Number(getConfig_('maxFiles')) || 3;
  if (ids.length > maxFiles) throw new Error('一則訊息最多 ' + maxFiles + ' 個附件');
  var folderId = filesFolder_().getId();
  return ids.map(function (id) {
    var f;
    try { f = DriveApp.getFileById(id); } catch (e) { throw new Error('找不到上傳的附件，請重新選擇檔案'); }
    var meta = {};
    try { meta = JSON.parse(f.getDescription() || '{}'); } catch (e) { /* 視為無效 */ }
    var inFolder = f.getParents().hasNext() && f.getParents().next().getId() === folderId;
    if (!inFolder || f.isTrashed() || meta.uploader !== user.email || meta.msgId) {
      throw new Error('附件無效，請重新選擇檔案');
    }
    return { id: id, name: f.getName(), size: f.getSize() };
  });
}

function markFileSent_(fileId, msgId) {
  var f = DriveApp.getFileById(fileId);
  var meta = {};
  try { meta = JSON.parse(f.getDescription() || '{}'); } catch (e) { /* 覆寫 */ }
  meta.msgId = msgId;
  f.setDescription(JSON.stringify(meta));
}

function download_(user, req) {
  var msg = null;
  var all = readMessages_();
  for (var i = 0; i < all.length; i++) if (all[i].id === String(req.msgId)) { msg = all[i]; break; }
  if (!msg || msg.forceDeleted || !canSee_(user, msg)) throw new Error('找不到這則訊息，或你沒有權限');
  var info = null;
  for (var j = 0; j < msg.files.length; j++) if (msg.files[j].id === String(req.fileId)) info = msg.files[j];
  if (!info) throw new Error('找不到這個附件');
  var f;
  try { f = DriveApp.getFileById(info.id); } catch (e) { f = null; }
  if (!f || f.isTrashed()) throw new Error('附件已超過保留期限，已被刪除');
  return { ok: true, name: info.name, data: Utilities.base64Encode(f.getBlob().getBytes()) };
}

/** 每天凌晨 3 點執行：附件超過保留天數、或上傳後一天都沒送出的，移到垃圾桶；並刪除過舊的訊息與「知道了」紀錄 */
function cleanupFiles() {
  var keepMs = fileDays_() * 86400000;
  var now = Date.now();
  // 保留天數從「訊息的時間」起算：預約發送的附件，在訊息送出前與送出後的保留期間內都不能刪
  var msgTime = {};
  readMessages_().forEach(function (m) { msgTime[m.id] = m.createdAt; });
  var it = filesFolder_().getFiles();
  var n = 0;
  while (it.hasNext()) {
    var f = it.next();
    var meta = {};
    try { meta = JSON.parse(f.getDescription() || '{}'); } catch (e) { /* 視為未送出 */ }
    var age = now - Math.max(f.getDateCreated().getTime(), msgTime[meta.msgId] || 0);
    if (age > keepMs || (!meta.msgId && age > 86400000)) { f.setTrashed(true); n++; }
  }
  if (n) audit_('system', 'cleanupFiles', '移到垃圾桶 ' + n + ' 個附件');
  try { cleanupMessages_(); } catch (e) { audit_('system', 'cleanupMessages', String(e)); }
  try { cleanupAcks_(); } catch (e) { audit_('system', 'cleanupAcks', String(e)); }
}

function ensureCleanupTrigger_() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'cleanupFiles'; });
  if (!exists) ScriptApp.newTrigger('cleanupFiles').timeBased().everyDays(1).atHour(3).create();
}

/* ───────────────────────── 版本號（讓桌面端快速判斷有無變動） ───────────────────────── */

function getVersion_() {
  var cache = CacheService.getScriptCache();
  var v = cache.get('ver');
  if (v) return v;
  v = PropertiesService.getScriptProperties().getProperty('ver') || '1';
  cache.put('ver', v, 21600);
  return v;
}

function bumpVersion_() {
  var v = String(Date.now());
  PropertiesService.getScriptProperties().setProperty('ver', v);
  CacheService.getScriptCache().put('ver', v, 21600);
  return v;
}

/* ───────────────────────── 設定與工具 ───────────────────────── */

function clientConfig_() {
  return {
    pollSeconds: Math.max(10, Number(getConfig_('pollSeconds')) || 20),
    messageDays: messageDays_(),
    groups: getConfig_('groups').split(',').map(trim_).filter(Boolean),
    maxFileMB: Number(getConfig_('maxFileMB')) || 10,
    maxFiles: Number(getConfig_('maxFiles')) || 3,
    fileDays: fileDays_(),
    blockedExt: BLOCKED_EXT,
    latestVersion: getConfig_('latestVersion'),
    downloadUrl: getConfig_('downloadUrl'),
    updateNotes: getConfig_('updateNotes'),
    schedule: getSchedule_(),
    appTitle: getConfig_('appTitle'),
    appLogo: getConfig_('appLogo')
  };
}

function getConfig_(key) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('config');
  var cfg;
  if (hit) {
    cfg = JSON.parse(hit);
  } else {
    cfg = {};
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.config);
    if (sh) sh.getDataRange().getValues().forEach(function (r) { if (r[0]) cfg[String(r[0])] = String(r[1]); });
    cache.put('config', JSON.stringify(cfg), 120);
  }
  return cfg[key] || '';
}

function setConfig_(key, value) {
  var sh = sheet_(SHEET.config);
  var values = sh.getDataRange().getValues();
  for (var i = 0; i < values.length; i++) {
    if (values[i][0] === key) { sh.getRange(i + 1, 2).setValue(value); clearCaches_(); return; }
  }
  sh.appendRow([key, value, '']);
  clearCaches_();
}

function requireRole_(user, roles) {
  if (roles.indexOf(user.role) < 0) throw new Error('權限不足');
}

function audit_(actor, action, detail) {
  sheet_(SHEET.audit).appendRow([new Date(), actor, action, detail]);
}

function clearCaches_() {
  CacheService.getScriptCache().removeAll(['users', 'config']);
}

function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('找不到工作表「' + name + '」，請先執行 setup()');
  return sh;
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sh;
}

function addMissingHeaders_(sh, headers) {
  if (!sh) return;
  var cur = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (h, i) {
    if (!cur[i]) sh.getRange(1, i + 1).setValue(h).setFontWeight('bold');
  });
}

/**
 * 寫進試算表的文字前面加上 '，試算表才會原樣保存。
 * 不加的話「12/25」「10:30」會被改成日期時間、「=…」會變成公式、「012」會變成 12。
 * 讀出來的內容不會有這個 '。
 */
function asText_(s) {
  s = String(s == null ? '' : s);
  return s ? "'" + s : '';
}

/** 整列重新寫回時用：文字維持文字，日期、數字、是否值不變 */
function keepText_(row) {
  return row.map(function (v) { return typeof v === 'string' ? asText_(v) : v; });
}

function trim_(s) { return String(s).trim(); }
function lower_(s) { return String(s).toLowerCase(); }
