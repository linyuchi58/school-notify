// 本機資料：訊息快取、每則訊息的個人狀態、設定
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { builtinTemplates } = require('./templates');

const DELETED_KEEP = 10;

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
  }

  _load() {
    let d = {};
    try { d = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* 第一次執行 */ }
    return {
      account: d.account || null,          // 目前登入的 email
      user: d.user || null,                // 後台回傳的使用者資料（角色、狀態）
      serverConfig: d.serverConfig || { pollSeconds: 20, messageDays: 30, groups: [] },
      version: d.version || '',
      messages: d.messages || {},          // id → 訊息
      state: d.state || {},                // id → { read, deleted, deletedAt, remindAt, notified, firstSeen }
      purged: d.purged || {},              // id → 時間；已永久移除，不再接收
      settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
      // 常用訊息與常用名單：存在這台電腦，換帳號也保留
      templates: Array.isArray(d.templates) ? d.templates : builtinTemplates(),
      lists: Array.isArray(d.lists) ? d.lists : []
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
    Object.assign(this.data, { account: email, user: null, version: '', messages: {}, state: {}, purged: {} });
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

    for (const m of res.messages || []) {
      serverIds.add(m.id);
      if (d.purged[m.id]) continue;
      const isNew = !d.messages[m.id];
      d.messages[m.id] = m;
      if (isNew) {
        const s = this.st(m.id);
        if (m.senderEmail === myEmail) { s.read = true; s.notified = 'self'; }
        else newIds.push(m.id);
      }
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
    // 清掉太舊的永久移除紀錄
    const keepMs = ((d.serverConfig.messageDays || 30) + 7) * 86400000;
    for (const [id, t] of Object.entries(d.purged)) if (Date.now() - t > keepMs) delete d.purged[id];

    this.save();
    return newIds;
  }

  purge(id) {
    delete this.data.messages[id];
    delete this.data.state[id];
    this.data.purged[id] = Date.now();
  }

  markRead(id) {
    if (!this.data.messages[id]) return;
    const s = this.st(id);
    s.read = true;
    this.save();
  }

  markAllRead() {
    for (const id of Object.keys(this.data.messages)) this.st(id).read = true;
    this.save();
  }

  /** 刪除 → 已刪除區（只保留最近 10 筆） */
  delete(id) {
    if (!this.data.messages[id]) return;
    const s = this.st(id);
    Object.assign(s, { deleted: true, deletedAt: Date.now(), read: true, remindAt: null });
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
      if (s.remindAt && s.remindAt <= now && !s.deleted && this.data.messages[id]) {
        Object.assign(s, { remindAt: null, read: false, notified: null, reminded: true });
        due.push(id);
      }
    }
    if (due.length) this.save();
    return due;
  }

  unreadIds() {
    return Object.keys(this.data.messages).filter((id) => {
      const s = this.data.state[id];
      return s && !s.read && !s.deleted;
    });
  }
}

/** 現在是否在靜音時段內 */
function isQuiet(ranges, date = new Date()) {
  const day = date.getDay();
  const hm = String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
  return (ranges || []).some((r) => (r.days || []).includes(day) && r.start && r.end && hm >= r.start && hm < r.end);
}

module.exports = { Store, isQuiet, DELETED_KEEP };
