// 本機資料：訊息快取、每則訊息的個人狀態、設定
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { builtinTemplates, builtinWordTabs } = require('./templates');

const DELETED_KEEP = 10;
// 訊息最多保留 3 天（含已刪除區），太舊的自動移除，避免資料越積越多拖慢程式
const KEEP_DAYS = 3;

const DEFAULT_SETTINGS = {
  // 靜音時段：這些時間內只在左上角顯示黃底紅色閃爍小圖示（即時通知除外）
  quietRanges: [
    { days: [1, 2, 3, 4, 5], start: '08:40', end: '09:20' },
    { days: [1, 2, 3, 4, 5], start: '09:30', end: '10:10' },
    { days: [1, 2, 3, 4, 5], start: '10:30', end: '11:10' },
    { days: [1, 2, 3, 4, 5], start: '11:20', end: '12:00' },
    { days: [1, 2, 4, 5], start: '13:30', end: '14:10' },
    { days: [1, 2, 4, 5], start: '14:20', end: '15:00' },
    { days: [1, 2, 4, 5], start: '15:20', end: '16:00' }
  ],
  sound: true,
  speakUrgent: true,   // 即時通知：10 秒引導音樂後朗讀訊息
  autoStart: true,
  trayMode: true,     // 常駐在右下角系統匣
  closeAction: 'ask'  // 按視窗 X：ask 每次詢問／hide 縮小待命／quit 結束程式
};

class Store {
  constructor() {
    this.file = path.join(app.getPath('userData'), 'data.json');
    this.data = this._load();
    this._timer = null;
    this._migrateAcks();
    this.pruneOld();
  }

  /** 保留天數：後台設定，但最多 3 天（後台還沒更新時也一樣） */
  keepDays() {
    const n = Number(this.data.serverConfig && this.data.serverConfig.messageDays) || KEEP_DAYS;
    return Math.max(1, Math.min(n, KEEP_DAYS));
  }

  /** 移除超過保留天數的訊息（包含已刪除區裡的），回傳移除幾則 */
  pruneOld() {
    const d = this.data;
    const cutoff = Date.now() - this.keepDays() * 86400000;
    let n = 0;
    for (const [id, m] of Object.entries(d.messages)) {
      if ((m.createdAt || 0) >= cutoff) continue;
      delete d.messages[id];
      delete d.state[id];
      delete d.pendingAcks[id];
      n++;
    }
    for (const [id, t] of Object.entries(d.purged)) if (Date.now() - t > (this.keepDays() + 1) * 86400000) delete d.purged[id];
    if (n) this.save();
    return n;
  }

  /** v0.11.0 更新前已讀的訊息：視為已按「知道了」，補回報給後台 */
  _migrateAcks() {
    const d = this.data;
    if (d.ackMigrated) return;
    for (const [id, s] of Object.entries(d.state)) {
      const m = d.messages[id];
      if (m && s.read && !s.remindAt && !s.ackedAt && m.senderEmail !== d.account) {
        s.ackedAt = Date.now();
        d.pendingAcks[id] = s.ackedAt;
      }
    }
    d.ackMigrated = true;
    this.save();
  }

  _load() {
    let d = {};
    try { d = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* 第一次執行 */ }
    return {
      account: d.account || null,          // 目前登入的 email
      user: d.user || null,                // 後台回傳的使用者資料（角色、狀態）
      serverConfig: d.serverConfig || { pollSeconds: 20, messageDays: KEEP_DAYS, groups: [] },
      version: d.version || '',
      messages: d.messages || {},          // id → 訊息
      state: d.state || {},                // id → { read, deleted, deletedAt, remindAt, notified, firstSeen }
      purged: d.purged || {},              // id → 時間；已永久移除，不再接收
      pendingAcks: d.pendingAcks || {},    // id → 時間；按了「知道了」但還沒回報給後台
      ackMigrated: !!d.ackMigrated,
      settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
      // 常用訊息與常用名單：存在這台電腦，換帳號也保留
      templates: Array.isArray(d.templates) ? d.templates : builtinTemplates(),
      lists: Array.isArray(d.lists) ? d.lists : [],
      // 常用詞（教師、學生、地點、班級等頁籤）：點一下放進訊息
      wordTabs: Array.isArray(d.wordTabs) ? d.wordTabs : builtinWordTabs(),
      // 自訂群組（老師自己的名單，只存在這台電腦）：[{ id, name, members: [email] }]
      myGroups: Array.isArray(d.myGroups) ? d.myGroups : [],
      // 全校名單快取：{ at, users }，背景每 30 分鐘更新
      directory: d.directory || null
    };
  }

  save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), 300);
  }

  flush() {
    clearTimeout(this._timer);
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }

  /** 換帳號或登出時清掉訊息，但保留本機設定 */
  resetAccount(email) {
    Object.assign(this.data, { account: email, user: null, version: '', messages: {}, state: {}, purged: {}, pendingAcks: {}, directory: null });
    this.save();
  }

  st(id) {
    if (!this.data.state[id]) this.data.state[id] = { read: false, deleted: false, deletedAt: null, remindAt: null, notified: null, firstSeen: Date.now() };
    return this.data.state[id];
  }

  /** 合併後台回傳的訊息清單，回傳新進訊息的 id 陣列 */
  merge(res, myEmail) {
    const d = this.data;
    const newIds = [];
    const serverIds = new Set();

    const cutoff = Date.now() - this.keepDays() * 86400000;
    for (const m of res.messages || []) {
      serverIds.add(m.id);
      if (d.purged[m.id] || (m.createdAt || 0) < cutoff) continue;
      const isNew = !d.messages[m.id];
      d.messages[m.id] = m;
      if (isNew) {
        const s = this.st(m.id);
        if (m.senderEmail === myEmail) { s.read = true; s.notified = 'self'; }
        else newIds.push(m.id);
      }
    }
    // 同一帳號在別台電腦按過「知道了」：這台也視為已讀
    for (const id of res.myAcks || []) {
      const s = d.state[id];
      if (!s || s.ackedAt) continue;
      s.ackedAt = Date.now();
      if (!s.remindAt) s.read = true;
    }
    // 同一帳號在別台電腦點過的回覆（這台還沒送出的回覆優先）
    for (const [id, ans] of Object.entries(res.myAnswers || {})) {
      const s = d.state[id];
      if (s && !d.pendingAcks[id]) s.answer = ans;
    }

    // 發訊者按了「再提醒還沒按的人」：還沒按「知道了」的，重新跳出通知
    for (const m of res.messages || []) {
      const s = d.state[m.id];
      if (!s || !m.nudgedAt || m.nudgedAt <= (s.nudgeSeen || 0)) continue;
      const first = s.nudgeSeen == null && newIds.includes(m.id);
      s.nudgeSeen = m.nudgedAt;
      // 預設類型：看過就不再提醒；要不要、調查類：還沒點選回覆的也要再跳出
      const done = m.reply && m.reply.type && m.reply.type !== 'ack' ? !!s.answer : !!s.ackedAt;
      if (first || done || s.deleted || m.senderEmail === myEmail || isExpired(m)) continue;
      Object.assign(s, { read: false, notified: null, remindAt: null, reminded: true });
    }

    // 管理端強制刪除：直接移除，不進已刪除區
    for (const id of res.forceDeletedIds || []) this.purge(id);

    // 後台已不再提供（過期或對象變更）的訊息：未刪除的就移除
    for (const id of Object.keys(d.messages)) {
      if (!serverIds.has(id) && !(d.state[id] && d.state[id].deleted)) {
        delete d.messages[id];
        delete d.state[id];
      }
    }
    // 超過 3 天的訊息（含已刪除區）與太舊的永久移除紀錄一併清掉
    this.pruneOld();

    this.save();
    return newIds;
  }

  purge(id) {
    delete this.data.messages[id];
    delete this.data.state[id];
    delete this.data.pendingAcks[id];
    this.data.purged[id] = Date.now();
  }

  /** 記下「知道了」，等下次連線時回報後台（自己發的訊息不用回報） */
  ack(id) {
    const m = this.data.messages[id];
    const s = this.st(id);
    if (!m || s.ackedAt || m.senderEmail === this.data.account) return;
    s.ackedAt = Date.now();
    this.data.pendingAcks[id] = s.ackedAt;
  }

  /** 點了回覆按鈕（知道囉、要、選項一…）：標為已讀，並記下選的回覆，等下次連線回報後台（可以更改） */
  answer(id, answer) {
    const m = this.data.messages[id];
    if (!m || m.senderEmail === this.data.account) return;
    const s = this.st(id);
    s.read = true;
    s.remindAt = null;
    s.answer = String(answer || '');
    s.ackedAt = s.ackedAt || Date.now();
    this.data.pendingAcks[id] = Date.now();
    this.save();
  }

  markRead(id) {
    if (!this.data.messages[id]) return;
    const s = this.st(id);
    s.read = true;
    this.ack(id);
    this.save();
  }

  markAllRead() {
    for (const id of Object.keys(this.data.messages)) { this.st(id).read = true; this.ack(id); }
    this.save();
  }

  /** 刪除 → 已刪除區（只保留最近 10 筆） */
  delete(id) {
    if (!this.data.messages[id]) return;
    const s = this.st(id);
    Object.assign(s, { deleted: true, deletedAt: Date.now(), read: true, remindAt: null });
    this.ack(id); // 刪除也代表已經看過
    const deleted = Object.entries(this.data.state)
      .filter(([, x]) => x.deleted)
      .sort((a, b) => b[1].deletedAt - a[1].deletedAt);
    for (const [oldId] of deleted.slice(DELETED_KEEP)) this.purge(oldId);
    this.save();
  }

  restore(id) {
    const s = this.data.state[id];
    if (!s || !this.data.messages[id]) return;
    Object.assign(s, { deleted: false, deletedAt: null });
    this.save();
  }

  /** 設定再次提醒時間（延後提醒、指定時間提醒都用這個）；null 為取消 */
  setRemind(id, at) {
    if (!this.data.messages[id]) return;
    const s = this.st(id);
    s.remindAt = at || null;
    if (at) s.read = true; // 先收起來，時間到再跳出
    this.save();
  }

  /** 檢查到期的提醒，回傳到期的 id 陣列 */
  dueReminders(now = Date.now()) {
    const due = [];
    for (const [id, s] of Object.entries(this.data.state)) {
      if (s.remindAt && s.remindAt <= now && isExpired(this.data.messages[id], now)) {
        s.remindAt = null; // 已過期：不再提醒
        continue;
      }
      if (s.remindAt && s.remindAt <= now && !s.deleted && this.data.messages[id]) {
        Object.assign(s, { remindAt: null, read: false, notified: null, reminded: true });
        due.push(id);
      }
    }
    if (due.length) this.save();
    return due;
  }

  /** 還沒按「知道了」、而且還沒過期的訊息（過期的不再提醒，也不算在未讀數量） */
  unreadIds(now = Date.now()) {
    return Object.keys(this.data.messages).filter((id) => {
      const s = this.data.state[id];
      return s && !s.read && !s.deleted && !isExpired(this.data.messages[id], now);
    });
  }

  expiredIds(now = Date.now()) {
    return Object.keys(this.data.messages).filter((id) => isExpired(this.data.messages[id], now));
  }
}

/** 已過截止時間，或發送者已標示「已處理，不用再通知」 */
function isExpired(m, now = Date.now()) {
  return !!(m && (m.closedAt || (m.expiresAt && now >= m.expiresAt)));
}

/** 現在是否在靜音時段內 */
function isQuiet(ranges, date = new Date()) {
  const day = date.getDay();
  const hm = String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
  return (ranges || []).some((r) => (r.days || []).includes(day) && r.start && r.end && hm >= r.start && hm < r.end);
}

module.exports = { Store, isQuiet, isExpired, DELETED_KEEP };
