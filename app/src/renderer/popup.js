/* global Announcer, el, avatar, extChip, linkify, fmtTime, fullTime, targetLabel, PRIORITY, SNOOZE_STEPS, snoozeLabel, beep, fmtDeadline */
const $ = (s) => document.querySelector(s);
let current = null;
const announced = new Set();   // 已播報過的即時通知，避免重複播放

/* 即時通知語音：10 秒引導音樂 → 朗讀；下方大按鈕可隨時關閉 */
const muteBtn = $('#btn-mute');
const announcer = new Announcer(({ phase, left }) => {
  muteBtn.classList.toggle('counting', phase === 'intro');
  muteBtn.classList.toggle('idle', phase === 'idle');
  if (phase === 'intro') muteBtn.textContent = `🔇 關閉語音（${left} 秒後開始朗讀訊息）`;
  else if (phase === 'speaking') muteBtn.textContent = '🔇 停止朗讀';
  else muteBtn.textContent = '🔊 朗讀訊息';
});
muteBtn.addEventListener('click', () => {
  if (!current) return;
  if (announcer.phase === 'idle') announcer.speakNow(current);
  else announcer.stop();
});
// 卡片被收起（已讀、延後、關閉）時一定停止聲音
document.addEventListener('visibilitychange', () => { if (document.hidden) announcer.stop(); });

const range = $('#snooze-range');
range.max = SNOOZE_STEPS.length - 1;
const updateLabel = () => { $('#snooze-label').textContent = snoozeLabel(SNOOZE_STEPS[Number(range.value)]); };
range.addEventListener('input', updateLabel);
updateLabel();

window.api.onPopup(({ msg, more, sound, announce }) => {
  const changed = !current || current.id !== msg.id;
  if (changed) announcer.stop();
  current = msg;
  const p = PRIORITY[msg.priority] || PRIORITY.normal;

  const card = $('#card');
  card.className = 'pcard ' + p.cls;
  if (changed) { void card.offsetWidth; card.classList.add('enter'); }

  $('#hd-ic').textContent = p.icon;
  $('#hd-title').textContent = p.title;
  $('#hd-tag').hidden = !(msg.state && msg.state.reminded);
  $('#count').textContent = more ? `還有 ${more} 則` : '';

  $('#avatar').replaceChildren(avatar(msg.senderName, msg.senderEmail, true));
  $('#sender').textContent = msg.senderName || msg.senderEmail;
  $('#ext').replaceChildren(extChip(msg.senderExt, true) || '');
  $('#sub').textContent = `${fmtTime(msg.createdAt)}・發給 ${targetLabel(msg).replace(/^群組：/, '')}` +
    (msg.expiresAt ? `・⏳ ${fmtDeadline(msg.expiresAt)} 截止` : '');
  $('#sub').title = fullTime(msg.createdAt);

  $('#text').replaceChildren(linkify(msg.text || '（只有附件）'));
  $('#text').scrollTop = 0;
  const files = msg.files || [];
  $('#att').hidden = !files.length;
  $('#att').replaceChildren(...files.map((f) => el('button', {
    class: 'att-chip',
    title: '點一下直接開啟',
    onclick: (e) => openAtt(msg, f, e.currentTarget)
  }, (IMG.test(f.name) ? '🖼 ' : '📎 ') + f.name)));

  // 一般訊息 30 秒後自動收起：底部顯示倒數進度條
  const timer = $('#timer');
  timer.classList.remove('run');
  timer.hidden = msg.priority !== 'normal';
  if (changed && msg.priority === 'normal') { void timer.offsetWidth; timer.classList.add('run'); }

  if (changed) { $('#snooze').hidden = true; $('#btn-snooze').textContent = '⏰ 稍後提醒'; }
  const urgent = msg.priority === 'urgent';
  muteBtn.hidden = !urgent;
  if (urgent && announce && !announced.has(msg.id)) {
    announced.add(msg.id);
    announcer.start(msg);
  } else {
    if (sound) beep(urgent);
    if (urgent && announcer.phase === 'idle') announcer.set('idle');
  }
});

const IMG = /\.(jpe?g|png|gif|webp|bmp)$/i;

/** 點附件直接開啟：圖片開看圖視窗，其他用電腦預設程式開啟 */
async function openAtt(msg, f, btn) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = '開啟中…';
  try {
    if (IMG.test(f.name)) await window.api.viewFile(msg.id, f.id);
    else await window.api.openFile(msg.id, f.id);
  } catch (e) {
    btn.textContent = '⚠ ' + e.message;
    btn.title = e.message;
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  btn.textContent = old;
}

$('#btn-ok').addEventListener('click', () => { announcer.stop(); if (current) window.api.markRead(current.id); });
$('#btn-open').addEventListener('click', () => {
  announcer.stop();
  if (current) window.api.markRead(current.id);
  window.api.openMain('inbox');
});
$('#btn-close').addEventListener('click', () => { announcer.stop(); window.api.closePopup(); });
$('#btn-copy').addEventListener('click', async () => {
  if (!current || !current.text) return;
  await window.api.copyText(current.text);
  $('#btn-copy').textContent = '✔';
  setTimeout(() => { $('#btn-copy').textContent = '📋'; }, 1500);
});
$('#btn-snooze').addEventListener('click', () => {
  if (!current) return;
  if ($('#snooze').hidden) {
    $('#snooze').hidden = false;
    $('#btn-snooze').textContent = '✔ 確定延後';
    return;
  }
  announcer.stop();
  const at = Date.now() + SNOOZE_STEPS[Number(range.value)] * 60000;
  window.api.remind(current.id, at);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && current) { announcer.stop(); window.api.markRead(current.id); }
  if (e.key === 'Escape') { announcer.stop(); window.api.closePopup(); }
});
