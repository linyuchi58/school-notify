// 左上角黃底紅色閃爍小圖示
const icon = document.getElementById('icon');
const count = document.getElementById('count');

window.api.onFlasher(({ count: n }) => {
  count.textContent = n > 99 ? '99+' : String(n);
  icon.title = `有 ${n} 則未讀訊息，點一下查看`;
});

// 點一下：小圖示先收起來，再打開訊息中心（以免小圖示擋在訊息中心前面）
icon.addEventListener('click', () => window.api.flasherClick());
