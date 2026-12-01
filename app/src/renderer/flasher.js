// 左上角黃底紅色閃爍小圖示
const icon = document.getElementById('icon');
const count = document.getElementById('count');

window.api.onFlasher(({ count: n }) => {
  count.textContent = n > 99 ? '99+' : String(n);
  icon.title = `有 ${n} 則未讀訊息，點一下查看`;
});

icon.addEventListener('click', () => window.api.openMain('inbox'));
