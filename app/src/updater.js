// 新版本檢查：比對後台 Config（latestVersion、downloadUrl、updateNotes）與 GitHub Releases，
// 有新版就開「更新提醒」視窗，說明如何先關閉程式再安裝。
const { app } = require('electron');

const GITHUB_REPO = 'linyuchi58/school-notify';
const CHECK_EVERY_MS = 6 * 3600 * 1000;
const SNOOZE_MS = 24 * 3600 * 1000;

/** 比較版本號：a > b 回傳正數 */
function cmpVersion(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

async function fromGitHub(repo) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'school-notify' },
      signal: ctrl.signal
    });
    if (!res.ok) return null; // 還沒有發佈版本，或 repo 不公開
    const r = await res.json();
    const exe = (r.assets || []).find((a) => /\.exe$/i.test(a.name));
    return {
      version: String(r.tag_name || r.name || '').replace(/^v/i, ''),
      url: exe ? exe.browser_download_url : r.html_url,
      notes: String(r.body || '').slice(0, 3000),
      source: 'GitHub'
    };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function fromServer(serverConfig) {
  const c = serverConfig || {};
  if (!c.latestVersion || !c.downloadUrl) return null;
  return { version: String(c.latestVersion).replace(/^v/i, ''), url: String(c.downloadUrl), notes: String(c.updateNotes || ''), source: '學校後台' };
}

class Updater {
  /**
   * @param {object} o
   * @param {() => object} o.getStore  回傳 store（data.update 存提醒狀態）
   * @param {(info) => void} o.show    有新版時開提醒視窗
   * @param {string} [o.repo]
   */
  constructor(o) {
    this.o = o;
    this.repo = o.repo || GITHUB_REPO;
    this.latest = null;
  }

  state() {
    const d = this.o.getStore().data;
    if (!d.update) d.update = { skip: '', snoozeVersion: '', snoozeUntil: 0 };
    return d.update;
  }

  /** 找出最新版本（後台與 GitHub 取較新的） */
  async find() {
    const store = this.o.getStore();
    const candidates = [fromServer(store.data.serverConfig), await fromGitHub(this.repo)].filter((x) => x && x.version);
    candidates.sort((a, b) => cmpVersion(b.version, a.version));
    this.latest = candidates[0] || null;
    return this.latest;
  }

  /**
   * 檢查更新
   * @param {boolean} manual 使用者手動按「檢查更新」：不管稍後提醒或略過，都直接顯示結果
   * @returns {{ status: 'new'|'latest'|'unknown', current, latest? }}
   */
  async check(manual) {
    const current = app.getVersion();
    const latest = await this.find();
    if (!latest) return { status: 'unknown', current };
    if (cmpVersion(latest.version, current) <= 0) return { status: 'latest', current, latest: latest.version };
    const st = this.state();
    const snoozed = st.snoozeVersion === latest.version && Date.now() < st.snoozeUntil;
    if (manual || (st.skip !== latest.version && !snoozed)) this.o.show({ ...latest, current });
    return { status: 'new', current, latest: latest.version };
  }

  snooze(version) {
    Object.assign(this.state(), { snoozeVersion: version, snoozeUntil: Date.now() + SNOOZE_MS });
    this.o.getStore().save();
  }

  skip(version) {
    this.state().skip = version;
    this.o.getStore().save();
  }

  start() {
    setTimeout(() => this.check(false).catch(() => {}), 30 * 1000);
    setInterval(() => this.check(false).catch(() => {}), CHECK_EVERY_MS);
  }
}

module.exports = { Updater, cmpVersion };
