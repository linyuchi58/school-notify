// Google 登入（桌面應用程式標準做法：開系統瀏覽器 + 本機 loopback + PKCE）
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { app, shell, safeStorage } = require('electron');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

class Auth {
  constructor(cfg) {
    this.cfg = cfg;
    this.file = path.join(app.getPath('userData'), 'auth.dat');
    this.refreshToken = this._loadRefreshToken();
    this.idToken = null;
    this.idTokenExp = 0;
    this.refreshing = null;
  }

  isSignedIn() {
    return !!this.refreshToken;
  }

  /** 開啟瀏覽器讓使用者登入 Google，回傳 email */
  async signIn() {
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));

    const { code, redirectUri } = await new Promise((resolve, reject) => {
      let redirectUri = '';
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/') { res.writeHead(404); res.end(); return; }
        const err = url.searchParams.get('error');
        const code = url.searchParams.get('code');
        const okState = url.searchParams.get('state') === state;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><meta charset="utf-8"><title>校園訊息通知</title>
          <body style="font-family:sans-serif;text-align:center;padding-top:80px">
          <h2>${code && okState ? '登入完成，可以關閉此頁面回到程式。' : '登入失敗，請回到程式重試。'}</h2></body>`);
        clearTimeout(timer);
        server.close();
        if (err) reject(new Error('Google 登入被取消或失敗：' + err));
        else if (!okState) reject(new Error('登入狀態不符，請重試'));
        else if (code) resolve({ code, redirectUri });
        else reject(new Error('沒有收到授權碼'));
      });
      const timer = setTimeout(() => { server.close(); reject(new Error('登入逾時，請重試')); }, LOGIN_TIMEOUT_MS);
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        redirectUri = `http://127.0.0.1:${server.address().port}`;
        const params = new URLSearchParams({
          client_id: this.cfg.googleClientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: 'openid email profile',
          code_challenge: challenge,
          code_challenge_method: 'S256',
          state,
          access_type: 'offline',
          prompt: 'consent select_account'
        });
        shell.openExternal(`${AUTH_URL}?${params}`);
      });
    });

    const tokens = await this._tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier
    });
    if (!tokens.refresh_token) throw new Error('Google 沒有回傳 refresh token，請重試');
    this.refreshToken = tokens.refresh_token;
    this._saveRefreshToken(tokens.refresh_token);
    this._setIdToken(tokens);
    return this._emailFromIdToken(tokens.id_token);
  }

  signOut() {
    this.refreshToken = null;
    this.idToken = null;
    this.idTokenExp = 0;
    try { fs.unlinkSync(this.file); } catch { /* 不存在就算了 */ }
  }

  /** 取得有效的 ID Token（過期前 2 分鐘自動更新） */
  async getIdToken() {
    if (!this.refreshToken) throw new AuthError('尚未登入');
    if (this.idToken && Date.now() < this.idTokenExp - 120000) return this.idToken;
    if (!this.refreshing) {
      this.refreshing = this._tokenRequest({ grant_type: 'refresh_token', refresh_token: this.refreshToken })
        .then((t) => { this._setIdToken(t); return this.idToken; })
        .finally(() => { this.refreshing = null; });
    }
    return this.refreshing;
  }

  async _tokenRequest(body) {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.cfg.googleClientId,
        client_secret: this.cfg.googleClientSecret,
        ...body
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.error === 'invalid_grant') {
        this.signOut();
        throw new AuthError('登入已失效，請重新登入');
      }
      throw new Error('Google 登入服務錯誤：' + (data.error_description || data.error || res.status));
    }
    return data;
  }

  _setIdToken(t) {
    if (!t.id_token) throw new Error('Google 沒有回傳 id_token');
    this.idToken = t.id_token;
    this.idTokenExp = Date.now() + (Number(t.expires_in) || 3600) * 1000;
  }

  _emailFromIdToken(idToken) {
    try {
      const payload = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64').toString('utf8'));
      return payload.email;
    } catch { return ''; }
  }

  _loadRefreshToken() {
    try {
      const buf = fs.readFileSync(this.file);
      return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8');
    } catch { return null; }
  }

  _saveRefreshToken(token) {
    const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(token) : Buffer.from(token, 'utf8');
    fs.writeFileSync(this.file, data);
  }
}

class AuthError extends Error {}

module.exports = { Auth, AuthError };
