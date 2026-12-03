/* global Announcer, beep */
// 螢幕鎖定時的提醒聲音（由主程式每 10 分鐘呼叫一次，最多 5 次）
const announcer = new Announcer(() => {});

window.api.onSound(({ kind, urgent }) => {
  if (kind === 'stop') { announcer.stop(); return; }
  if (kind === 'urgent') {
    // 即時通知：10 秒引導音樂 → 「有新訊息通知」（不唸內容）
    announcer.startPhrase('有新訊息通知');
  } else {
    beep(!!urgent);
    setTimeout(() => beep(!!urgent), 1200);
  }
});
