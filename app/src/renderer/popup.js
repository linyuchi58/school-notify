/* global avatar, extChip, linkify, fmtTime, fullTime, targetLabel, PRIORITY, SNOOZE_STEPS, snoozeLabel, beep */
const $ = (s) => document.querySelector(s);
let current = null;

const range = $('#snooze-range');
range.max = SNOOZE_STEPS.length - 1;
const updateLabel = () => { $('#snooze-label').textContent = snoozeLabel(SNOOZE_STEPS[Number(range.value)]); };
range.addEventListener('input', updateLabel);
updateLabel();

window.api.onPopup(({ msg, more, sound }) => {
  const changed = !current || current.id !== msg.id;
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
  $('#sub').textContent = `${fmtTime(msg.createdAt)}・發給 ${targetLabel(msg).replace(/^群組：/, '')}`;
  $('#sub').title = fullTime(msg.createdAt);

  $('#text').replaceChildren(linkify(msg.text || '（只有附件）'));
  $('#text').scrollTop = 0;
  const files = msg.files || [];
  $('#att').hidden = !files.length;
  $('#att').textContent = files.length ? `📎 ${files.length} 個附件：${files.map((f) => f.name).join('、')}（按 ↗ 開啟）` : '';

  // 一般訊息 30 秒後自動收起：底部顯示倒數進度條
  const timer = $('#timer');
  timer.classList.remove('run');
  timer.hidden = msg.priority !== 'normal';
  if (changed && msg.priority === 'normal') { void timer.offsetWidth; timer.classList.add('run'); }

  if (changed) { $('#snooze').hidden = true; $('#btn-snooze').textContent = '⏰ 稍後提醒'; }
  if (sound) beep(msg.priority === 'urgent');
});

$('#btn-ok').addEventListener('click', () => current && window.api.markRead(current.id));
$('#btn-open').addEventListener('click', () => {
  if (current) window.api.markRead(current.id);
  window.api.openMain('inbox');
});
$('#btn-close').addEventListener('click', () => window.api.closePopup());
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
  const at = Date.now() + SNOOZE_STEPS[Number(range.value)] * 60000;
  window.api.remind(current.id, at);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && current) window.api.markRead(current.id);
  if (e.key === 'Escape') window.api.closePopup();
});
