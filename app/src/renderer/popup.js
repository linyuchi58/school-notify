/* global linkify, fmtTime, PRIORITY, SNOOZE_STEPS, snoozeLabel, beep */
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
  $('#bar').className = 'bar ' + p.cls;
  $('#title').textContent = (msg.priority === 'urgent' ? '🚨 緊急訊息' : msg.priority === 'important' ? '❗ 重要訊息' : '📢 新訊息') +
    (msg.state && msg.state.reminded ? '（再次提醒）' : '');
  $('#sender').textContent = msg.senderName || msg.senderEmail;
  $('#time').textContent = fmtTime(msg.createdAt);
  $('#text').replaceChildren(linkify(msg.text));
  $('#more').textContent = more ? `還有 ${more} 則` : '';
  if (changed) { $('#snooze').hidden = true; $('#btn-snooze').textContent = '⏰ 延後'; }
  if (sound) beep(msg.priority === 'urgent');
});

$('#btn-ok').addEventListener('click', () => current && window.api.markRead(current.id));
$('#btn-open').addEventListener('click', () => {
  if (current) window.api.markRead(current.id);
  window.api.openMain('inbox');
});
$('#btn-close').addEventListener('click', () => window.api.closePopup());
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
