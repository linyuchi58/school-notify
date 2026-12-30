// 新使用者等待審核：管理者的電腦主動檢查，並決定什麼時候跳出對話框
// 用後台原有的 adminListUsers，不需要更新 Apps Script
const RECHECK_MS = 30 * 60000;   // 平常有新使用者時後台會換版本號；這是保險用的定時檢查
const SNOOZE_MS = 60 * 60000;    // 按「1 小時後再提醒」或 ✕ 之後
const RETRY_MS = 60000;          // 讀取失敗（例如沒網路）後多久再試

class PendingWatcher {
  /**
   * @param {object} o
   * @param {() => Promise<object[]>} o.fetchUsers 讀取全部使用者
   * @param {() => string} o.adminEmail 目前登入且已啟用的管理者 email；不是管理者時回傳 ''
   * @param {() => boolean} o.canShow 現在適不適合跳出（靜音時段、螢幕鎖定時不跳）
   * @param {(users: object[], isNew: boolean) => void} o.show 跳出對話框
   * @param {(users: object[]) => void} o.update 對話框開著時更新名單（空的＝全部處理完）
   * @param {() => void} o.close 直接關閉對話框（登出、不再是管理者）
   * @param {() => boolean} o.isOpen
   */
  constructor(o) {
    this.o = o;
    this.reset('');
  }

  reset(account) {
    this.account = account;
    this.users = [];
    this.seen = new Set();     // 已經跳出提醒過的人
    this.snoozeUntil = 0;
    this.dirty = true;         // 需要重新讀名單
    this.checkedAt = 0;
    this.retryAt = 0;
    this.busy = null;
    this.gen = (this.gen || 0) + 1;   // 名單被改過（登出、剛核准）時加 1，讀到一半的舊名單就不採用
  }

  /** 剛核准的人先從名單拿掉，不用等重新讀取 */
  dropUser(email) {
    this.gen += 1;
    this.busy = null;
    this.dirty = true;
    this.users = this.users.filter((u) => u.email !== email);
    this.seen.delete(email);
    if (this.o.isOpen()) this.o.update(this.users);
  }

  markDirty() { this.dirty = true; }

  snooze() { this.snoozeUntil = Date.now() + SNOOZE_MS; }

  /** 每 10 秒與每次檢查新訊息後執行 */
  async tick() {
    const me = this.o.adminEmail();
    if (me !== this.account) {
      this.reset(me);
      this.o.close();
    }
    if (!me) return;
    const now = Date.now();
    const snoozeOver = this.users.length && !this.o.isOpen() && now >= this.snoozeUntil && now - this.checkedAt > RETRY_MS;
    if ((this.dirty || snoozeOver || now - this.checkedAt > RECHECK_MS) && now >= this.retryAt) {
      try { await this.refresh(); } catch { return; /* 下次再試 */ }
    }
    this.maybeShow();
  }

  refresh() {
    if (this.busy) return this.busy;
    const gen = this.gen;
    this.dirty = false;
    const job = this.o.fetchUsers().then((all) => {
      if (this.gen !== gen) return;
      this.users = all.filter((u) => u.status === 'pending');
      this.checkedAt = Date.now();
      this.retryAt = 0;
      // 已處理的人移出紀錄：刪除後又重新登入時，才會再提醒一次
      const now = new Set(this.users.map((u) => u.email));
      for (const e of [...this.seen]) if (!now.has(e)) this.seen.delete(e);
      if (this.o.isOpen()) this.o.update(this.users);
    }).catch((e) => {
      if (this.gen === gen) { this.dirty = true; this.retryAt = Date.now() + RETRY_MS; }
      throw e;
    }).finally(() => { if (this.busy === job) this.busy = null; });
    this.busy = job;
    return job;
  }

  maybeShow() {
    if (!this.account || !this.users.length || !this.o.canShow()) return;
    const isNew = this.users.some((u) => !this.seen.has(u.email));
    if (!isNew && (this.o.isOpen() || Date.now() < this.snoozeUntil)) return;
    this.users.forEach((u) => this.seen.add(u.email));
    this.o.show(this.users, isNew);
  }
}

module.exports = { PendingWatcher, RECHECK_MS, SNOOZE_MS, RETRY_MS };
