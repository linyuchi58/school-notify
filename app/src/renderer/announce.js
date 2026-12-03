/* 即時通知的語音播報：先播 10 秒引導音樂，再用電腦的中文語音朗讀訊息。
   引導音樂是程式即時合成的鐘聲旋律（原創，不用音樂檔）。
   老師正在上課時，可在 10 秒內按「關閉語音」，就不會突然唸出訊息內容。 */
/* exported Announcer */

const INTRO_SECONDS = 10;

class Announcer {
  /** @param {(state: {phase: 'intro'|'speaking'|'idle', left?: number}) => void} onState */
  constructor(onState) {
    this.onState = onState;
    this.ctx = null;
    this.timers = [];
    this.phase = 'idle';
  }

  /** 開始：引導音樂 10 秒 → 朗讀 */
  start(msg) {
    this.stop();
    this.msg = msg;
    this.phrase = null;
    this.playIntro();
    let left = INTRO_SECONDS;
    this.set('intro', left);
    this.timers.push(setInterval(() => {
      left -= 1;
      if (left > 0) this.set('intro', left);
    }, 1000));
    this.timers.push(setTimeout(() => this.speak(), INTRO_SECONDS * 1000));
  }

  /** 螢幕鎖定時用：先播引導音樂，再只說一句固定的話（不唸訊息內容，以免旁人聽到） */
  startPhrase(text) {
    this.stop();
    this.msg = null;
    this.phrase = text;
    this.playIntro();
    this.set('intro', INTRO_SECONDS);
    this.timers.push(setTimeout(() => this.speak(), INTRO_SECONDS * 1000));
  }

  /** 只朗讀（使用者按「朗讀訊息」再聽一次） */
  speakNow(msg) {
    this.stop();
    this.msg = msg;
    this.phrase = null;
    this.speak();
  }

  /** 停止所有聲音 */
  stop() {
    this.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    this.timers = [];
    if (this.ctx) { try { this.ctx.close(); } catch { /* 已關閉 */ } this.ctx = null; }
    try { speechSynthesis.cancel(); } catch { /* 沒有語音功能 */ }
    if (this.phase !== 'idle') this.set('idle');
  }

  set(phase, left) {
    this.phase = phase;
    this.onState({ phase, left });
  }

  /* ───────── 引導音樂：柔和的鐘聲旋律，約 10 秒，最後漸弱 ───────── */
  playIntro() {
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.22;
      master.connect(ctx.destination);
      // 五聲音階（C D E G A）組成的四句旋律，每句 2.5 秒
      const N = { C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, G4: 392, A4: 440 };
      const phrases = [
        ['C5', 'E5', 'G5', 'C6'],
        ['A5', 'G5', 'E5', 'G5'],
        ['C5', 'E5', 'G5', 'A5'],
        ['G5', 'E5', 'D5', 'C5']
      ];
      const t0 = ctx.currentTime + 0.05;
      phrases.forEach((ph, pi) => {
        ph.forEach((n, ni) => this.bell(ctx, master, N[n], t0 + pi * 2.5 + ni * 0.5, pi === 3 && ni === 3 ? 2.2 : 1.4));
      });
      // 每句開頭加一個低音襯底
      ['C5', 'A4', 'C5', 'G4'].forEach((n, pi) => this.bell(ctx, master, N[n] / 2, t0 + pi * 2.5, 2.4, 0.5));
      // 最後一秒漸弱
      master.gain.setValueAtTime(0.22, t0 + INTRO_SECONDS - 1.2);
      master.gain.linearRampToValueAtTime(0.0001, t0 + INTRO_SECONDS - 0.1);
    } catch { /* 沒有音效裝置 */ }
  }

  bell(ctx, out, freq, t, dur, vol = 1) {
    // 鐘聲：基音＋高八度泛音，快速起音、指數衰減
    [[1, 1], [2, 0.35], [3, 0.12]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq * mult;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.6 * amp * vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
  }

  /* ───────── 朗讀訊息 ───────── */
  speak() {
    this.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    this.timers = [];
    if (this.ctx) { try { this.ctx.close(); } catch { /* 已關閉 */ } this.ctx = null; }
    const m = this.msg;
    if ((!m && !this.phrase) || typeof speechSynthesis === 'undefined') { this.set('idle'); return; }
    let words = this.phrase;
    if (!words) {
      const sender = m.senderName || '';
      const ext = m.senderExt ? `，分機 ${String(m.senderExt).split('').join(' ')}` : '';
      const body = String(m.text || '請查看附件')
        .replace(/https?:\/\/\S+/g, '（網址）')
        .replace(/[【】]/g, '');
      words = `即時通知。${sender}${ext}。${body}`;
    }
    const u = new SpeechSynthesisUtterance(words);
    const voices = speechSynthesis.getVoices();
    u.voice = voices.find((v) => /zh[-_]TW/i.test(v.lang)) || voices.find((v) => /^zh/i.test(v.lang)) || null;
    u.lang = (u.voice && u.voice.lang) || 'zh-TW';
    u.rate = 0.95;
    u.volume = 1;
    u.onend = () => this.set('idle');
    u.onerror = () => this.set('idle');
    this.set('speaking');
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
}

// 先載入語音清單（Windows 上第一次取得可能是空的）
try { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices(); } catch { /* 略過 */ }
