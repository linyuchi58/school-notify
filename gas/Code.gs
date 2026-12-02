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

var SHEET = { users: 'Users', messages: 'Messages', config: 'Config', audit: 'AuditLog' };
var USER_HEADERS = ['email', 'name', 'role', 'groups', 'status', 'createdAt', 'lastSeen', 'note', 'ext'];
var MSG_HEADERS = ['id', 'createdAt', 'senderEmail', 'senderName', 'text', 'targetType', 'targets',
  'priority', 'forceDeleted', 'forceDeletedAt', 'forceDeletedBy', 'files', 'senderExt'];
var AUDIT_HEADERS = ['time', 'actor', 'action', 'detail'];
var CONFIG_DEFAULTS = [
  ['clientIds', '', 'Google OAuth「桌面應用程式」用戶端 ID，多個用逗號分隔（必填）'],
  ['adminEmails', '', '永遠是管理者的帳號，多個用逗號分隔'],
  ['autoApproveDomains', '', '這些網域的帳號登入後自動啟用（例：school.edu.tw），其他網域需人工核准'],
  ['autoApproveRole', 'reader', '自動啟用時給的角色：reader 或 poster'],
  ['pollSeconds', '20', '桌面端多久檢查一次新訊息（秒），建議 15–60'],
  ['messageDays', '30', '桌面端顯示最近幾天的訊息'],
  ['groups', '全體教師,低年級,中年級,高年級,行政,科任,教室', '可選的群組名稱，逗號分隔'],
  ['maxFileMB', '10', '附件：單一檔案大小上限（MB），建議不超過 10'],
  ['latestVersion', '', '新版提醒：最新版本號（例：0.7.0）；與 downloadUrl 都填了才會提醒'],
  ['downloadUrl', '', '新版提醒：安裝檔下載網址（GitHub Releases 或雲端硬碟分享連結）'],
  ['updateNotes', '', '新版提醒：這次更新的簡短說明（可空白）'],
  ['maxFiles', '3', '附件：一則訊息最多幾個檔案'],
  ['fileDays', '30', '附件：保留幾天，之後每天凌晨自動移到垃圾桶']
];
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
  var cfg = ensureSheet_(ss, SHEET.config, ['key', 'value', 'description']);
  var existing = cfg.getDataRange().getValues().map(function (r) { return r[0]; });
  CONFIG_DEFAULTS.forEach(function (row) {
    if (existing.indexOf(row[0]) < 0) cfg.appendRow(row);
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
    case 'adminMessages':   requireRole_(user, ['admin']); return { ok: true, messages: listMessages_(null, true) };
    case 'forceDelete':     requireRole_(user, ['admin', 'poster']); return forceDelete_(user, req.id);
    case 'mySent':          requireRole_(user, ['admin', 'poster']); return { ok: true, messages: listMessages_(null, true).filter(function (m) { return m.senderEmail === user.email; }) };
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
    sh.getRange(u.row, 9).setValue(ext);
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

/* ───────────────────────── 訊息 ───────────────────────── */

function poll_(user, req) {
  var version = getVersion_();
  var base = { ok: true, version: version, user: publicUser_(user) };
  if (user.status !== 'active') return Object.assign(base, { changed: false, status: user.status });
  if (!req.full && String(req.version) === version) {
    return Object.assign(base, { changed: false });
  }
  var all = readMessages_();
  var since = Date.now() - Number(getConfig_('messageDays') || 30) * 86400000;
  var visible = [];
  var forceDeletedIds = [];
  all.forEach(function (m) {
    if (m.createdAt < since) return;
    if (m.forceDeleted) { forceDeletedIds.push(m.id); return; }
    if (canSee_(user, m)) visible.push(stripMsg_(m));
  });
  return Object.assign(base, {
    changed: true,
    messages: visible,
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
      senderExt: String(r[12] || '')
    });
  }
  try { cache.put('msgs_' + ver, JSON.stringify(list), 300); } catch (e) { /* 超過 100KB 就不快取 */ }
  return list;
}

function stripMsg_(m) {
  return { id: m.id, createdAt: m.createdAt, senderEmail: m.senderEmail, senderName: m.senderName,
    text: m.text, targetType: m.targetType, targets: m.targets, priority: m.priority, files: m.files, senderExt: m.senderExt };
}

function parseFiles_(v) {
  if (!v) return [];
  try {
    var arr = JSON.parse(String(v));
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function listMessages_(user, includeDeleted) {
  var since = Date.now() - Number(getConfig_('messageDays') || 30) * 86400000;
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

  var id = Utilities.getUuid();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet_(SHEET.messages).appendRow([id, new Date(), user.email, user.name, text, targetType,
      targets.join(','), priority, false, '', '', files.length ? JSON.stringify(files) : '', user.ext || '']);
    files.forEach(function (f) { markFileSent_(f.id, id); });
    audit_(user.email, 'send', id + ' → ' + targetType + ':' + targets.join(',') +
      (files.length ? '（附件 ' + files.length + ' 個）' : ''));
    bumpVersion_();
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

/** 每天執行：附件超過保留天數、或上傳後一天都沒送出的，移到垃圾桶 */
function cleanupFiles() {
  var keepMs = (Number(getConfig_('fileDays')) || 30) * 86400000;
  var now = Date.now();
  var it = filesFolder_().getFiles();
  var n = 0;
  while (it.hasNext()) {
    var f = it.next();
    var meta = {};
    try { meta = JSON.parse(f.getDescription() || '{}'); } catch (e) { /* 視為未送出 */ }
    var age = now - f.getDateCreated().getTime();
    if (age > keepMs || (!meta.msgId && age > 86400000)) { f.setTrashed(true); n++; }
  }
  if (n) audit_('system', 'cleanupFiles', '移到垃圾桶 ' + n + ' 個附件');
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
    messageDays: Number(getConfig_('messageDays')) || 30,
    groups: getConfig_('groups').split(',').map(trim_).filter(Boolean),
    maxFileMB: Number(getConfig_('maxFileMB')) || 10,
    maxFiles: Number(getConfig_('maxFiles')) || 3,
    fileDays: Number(getConfig_('fileDays')) || 30,
    blockedExt: BLOCKED_EXT,
    latestVersion: getConfig_('latestVersion'),
    downloadUrl: getConfig_('downloadUrl'),
    updateNotes: getConfig_('updateNotes')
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

function trim_(s) { return String(s).trim(); }
function lower_(s) { return String(s).toLowerCase(); }
