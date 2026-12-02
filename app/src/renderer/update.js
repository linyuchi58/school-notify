// 更新提醒視窗
const $ = (s) => document.querySelector(s);
let info = null;

window.api.onUpdate((p) => {
  info = p;
  $('#cur').textContent = 'v' + p.current;
  $('#new').textContent = 'v' + p.version;
  $('#notes').textContent = p.notes ? '這次更新：\n' + p.notes : '';
  $('#tray-ic').src = p.trayIcon || '';
  $('#alt').hidden = p.trayMode !== false;
  $('#src').textContent = `版本來源：${p.source}`;
});

$('#btn-download').addEventListener('click', async () => {
  if (!info) return;
  await window.api.updateAction('download', info.version);
  $('#btn-download').textContent = '✔ 已開始下載（請看瀏覽器）';
});
$('#btn-quit').addEventListener('click', () => {
  if (confirm('確定要結束「校園訊息通知」？\n結束後要等安裝完新版、重新開啟，才會再收到訊息。')) window.api.updateAction('quit');
});
$('#btn-later').addEventListener('click', () => info && window.api.updateAction('later', info.version));
$('#btn-skip').addEventListener('click', () => {
  if (info && confirm(`確定略過 v${info.version}？之後有更新的版本才會再提醒。`)) window.api.updateAction('skip', info.version);
});
