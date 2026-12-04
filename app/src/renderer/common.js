// 主視窗與通知卡片共用的小工具
/* exported replyInfo, avatar, fullTime, dateGroup, extChip, fmtSize, el, linkify, fmtTime, PRIORITY, SNOOZE_STEPS, snoozeLabel, targetLabel, beep, roleLabel, statusLabel, nextClassStart, dismissalAt, fmtDeadline, isExpiredMsg, atTime */

const PRIORITY = {
  normal: { label: '一般', cls: 'p-normal', title: '校園公告', icon: '📢' },
  important: { label: '重要', cls: 'p-important', title: '重要通知', icon: '❗' },
  urgent: { label: '即時通知', cls: 'p-urgent', title: '即時通知・請立即處理', icon: '⚡' }
};

/** 回覆按鈕：ack＝知道囉／馬上到／下課後處理（預設）；yesno＝要／不要／電話討論；poll＝選項調查 */
const REPLY_ICONS = { 知道囉: '✓', 馬上到: '🏃', 下課後處理: '🕘', 要: '👍', 不要: '👎', 電話討論: '📞' };
function replyInfo(m) {
  const r = (m && m.reply) || {};
  if (r.type === 'yesno') return { type: 'yesno', options: ['要', '不要', '電話討論'] };
  if (r.type === 'poll' && Array.isArray(r.options) && r.options.length) return { type: 'poll', options: r.options };
  return { type: 'ack', options: ['知道囉', '馬上到', '下課後處理'] };
}
/** 回覆按鈕上的字：預設與要不要類加小圖示；調查類加編號 ①② */
function replyLabel(info, opt, i) {
  if (info.type === 'poll') return `${'①②③④⑤⑥⑦⑧⑨⑩'[i] || (i + 1) + '.'} ${opt}`;
  return `${REPLY_ICONS[opt] || ''} ${opt}`.trim();
}

/** 發訊者頭像：取姓名第一個字，顏色依 email 固定 */
function avatar(name, email, big) {
  const s = String(email || name || '?');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  const ch = String(name || email || '?').trim().charAt(0) || '?';
  return el('span', { class: 'avatar' + (big ? ' big' : ''), style: `background: hsl(${h}, 52%, 46%)`, 'aria-hidden': 'true' }, ch);
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
function fullTime(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}（${WEEK[d.getDay()]}）${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 收件匣日期分組標題：今天、昨天、12月1日（一） */
function dateGroup(ms) {
  const d = new Date(ms);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return '今天';
  if (d.toDateString() === y.toDateString()) return '昨天';
  return `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）`;
}

// 延後提醒滑桿的刻度（分鐘）：10 分鐘 ～ 24 小時
const SNOOZE_STEPS = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 960, 1440];

function snoozeLabel(min) {
  if (min < 60) return `${min} 分鐘`;
  const h = min / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} 小時`;
}

/** 建立元素：el('div', {class:'x', onclick: fn}, '文字', child) */
function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (k === 'value') node.value = v;
    else if (k === 'checked') node.checked = !!v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

/** 把文字中的網址變成可點擊的連結（不使用 innerHTML，避免注入） */
function linkify(text) {
  const frag = document.createDocumentFragment();
  const re = /https?:\/\/[^\s<>"'，。、）)]+/gi;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(document.createTextNode(text.slice(last, m.index)));
    const url = m[0];
    frag.append(el('a', {
      href: '#',
      class: 'link',
      title: url,
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); window.api.openExternal(url); }
    }, url));
    last = m.index + url.length;
  }
  if (last < text.length) frag.append(document.createTextNode(text.slice(last)));
  return frag;
}

/** 發訊者分機（醒目標示，方便回電） */
function extChip(ext, big) {
  if (!ext) return null;
  return el('span', { class: 'ext-chip' + (big ? ' big' : ''), title: '發訊者的分機號碼' }, `☎ 分機 ${ext}`);
}

function fmtSize(bytes) {
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `昨天 ${hm}`;
  const t = new Date(now); t.setDate(now.getDate() + 1);
  if (d.toDateString() === t.toDateString()) return `明天 ${hm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

function targetLabel(m) {
  if (m.targetType === 'all') return '全體';
  if (m.targetType === 'groups') return '群組：' + m.targets.join('、');
  return `指定 ${m.targets.length} 人`;
}

const roleLabel = { admin: '管理者', poster: '可張貼', reader: '唯讀' };
const statusLabel = { pending: '待審核', active: '已啟用', disabled: '已停用' };

/** 提示音（不需要音效檔） */
function beep(urgent) {
  try {
    const ctx = new AudioContext();
    const notes = urgent ? [880, 660, 880, 660, 880] : [784, 1046];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.17);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch { /* 沒有音效裝置 */ }
}

/* ───────── 截止時間（通知有效到） ───────── */

/** 某一天的 hh:mm 轉成時間 */
function atTime(base, hm) {
  const [h, m] = String(hm).split(':').map(Number);
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

/** 下一節課的上課時間（依管理者設定的全校課表；週末會找到下週一） */
function nextClassStart(schedule, now = Date.now()) {
  const periods = (schedule && schedule.periods) || [];
  for (let i = 0; i < 8; i++) {
    const day = new Date(now + i * 86400000);
    const starts = periods.filter((p) => (p.days || []).includes(day.getDay()))
      .map((p) => atTime(day, p.start)).filter((t) => t > now + 60000).sort((a, b) => a - b);
    if (starts.length) return starts[0];
  }
  return null;
}

/** 今天的放學時間（已經過了或今天沒上課就是 null） */
function dismissalAt(schedule, now = Date.now()) {
  const day = new Date(now).getDay();
  const hm = schedule && schedule.dismissal && schedule.dismissal[day];
  if (!hm) return null;
  const t = atTime(now, hm);
  return t > now + 60000 ? t : null;
}

/** 截止時間顯示：今天 10:30／明天（五）08:40／12/8（一）08:40 */
function fmtDeadline(ms, now = Date.now()) {
  const d = new Date(ms);
  const p2 = (n) => String(n).padStart(2, '0');
  const hm = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
  const diff = Math.floor((ms - day0.getTime()) / 86400000);
  if (diff === 0) return `今天 ${hm}`;
  if (diff === 1) return `明天（${WEEK[d.getDay()]}）${hm}`;
  return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）${hm}`;
}

/** 已過期或發送者已標示「已處理」 */
function isExpiredMsg(m, now = Date.now()) {
  return !!(m && (m.closedAt || (m.expiresAt && now >= m.expiresAt)));
}
