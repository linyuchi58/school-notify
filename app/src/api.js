// 與 GAS 後台溝通
const { AuthError } = require('./auth');

class Api {
  constructor(cfg, auth) {
    this.cfg = cfg;
    this.auth = auth;
  }

  async call(action, payload = {}, opts = {}) {
    const idToken = await this.auth.getIdToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeout || 30000);
    let text;
    try {
      // GAS 會先回 302 轉址，fetch 會自動跟隨並改用 GET 取回結果
      const res = await fetch(this.cfg.gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, idToken, ...payload }),
        redirect: 'follow',
        signal: controller.signal
      });
      text = await res.text();
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? '連線逾時' : '無法連線到伺服器');
    } finally {
      clearTimeout(timer);
    }
    let data;
    try { data = JSON.parse(text); } catch {
      throw new Error('伺服器回應格式錯誤（請確認 GAS 已部署為「所有人」可存取）');
    }
    if (!data.ok) {
      if (String(data.error).startsWith('AUTH:')) throw new AuthError(data.error.replace(/^AUTH:\s*/, ''));
      throw new Error(data.error || '未知錯誤');
    }
    return data;
  }
}

module.exports = { Api };
