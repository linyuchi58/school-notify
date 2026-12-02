// 主視窗與通知卡片共用的小工具
/* exported avatar, fullTime, dateGroup, extChip, fmtSize, el, linkify, fmtTime, PRIORITY, SNOOZE_STEPS, snoozeLabel, targetLabel, beep, roleLabel, statusLabel */

const PRIORITY = {
  normal: { label: '一般', cls: 'p-normal', title: '校園公告', icon: '📢' },
  important: { label: '重要', cls: 'p-important', title: '重要通知', icon: '❗' },
  urgent: { label: '即時通知', cls: 'p-urgent', title: '即時通知・請立即處理', icon: '⚡' }
};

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
