// 看圖視窗：顯示圖片附件，可用紅筆、螢光筆標記，橡皮擦只擦標記
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const base = $('#base');
const ink = $('#ink');
const bctx = base.getContext('2d');
const ictx = ink.getContext('2d');

let info = null;       // { name, mime, msgId, fileId }
let tool = null;       // null（只看）| 'pen' | 'marker' | 'eraser'
let sizeFactor = 1;
let unit = 3;          // 依圖片大小決定的基本筆寬
let strokes = [];      // 已畫的筆劃 { tool, width, points: [[x, y], …] }
let current = null;

const STYLE = {
  pen: { color: '#e53935', mult: 1 },
  marker: { color: '#ffeb3b', mult: 6 },
  eraser: { color: '#000', mult: 8 }
};

function toast(text, isError) {
  const t = $('#toast');
  t.textContent = text;
  t.className = 'toast' + (isError ? ' error' : '');
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2500);
}

window.api.onViewer((p) => {
  info = p;
  document.title = p.name;
  $('#name').textContent = p.name;
  $('#name').title = p.name;
  const img = new Image();
  img.onload = () => {
    base.width = ink.width = img.naturalWidth;
    base.height = ink.height = img.naturalHeight;
    bctx.drawImage(img, 0, 0);
    unit = Math.max(2, Math.round(Math.max(img.naturalWidth, img.naturalHeight) / 400));
    $('#loading').hidden = true;
    $('#wrap').hidden = false;
  };
  img.onerror = () => { $('#loading').textContent = '這個圖片格式無法顯示，請用「下載」存到電腦後開啟。'; };
  img.src = `data:${p.mime};base64,${p.data}`;
});

/* ───────── 工具列 ───────── */

function setTool(t) {
  tool = tool === t ? null : t;
  $$('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  ink.classList.toggle('drawing', !!tool);
}
$$('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
$$('[data-size]').forEach((b) => b.addEventListener('click', () => {
  sizeFactor = Number(b.dataset.size);
  $$('[data-size]').forEach((x) => x.classList.toggle('active', x === b));
}));

function undo() { strokes.pop(); redraw(); }
$('#btn-undo').addEventListener('click', undo);
$('#btn-clear').addEventListener('click', () => {
  if (!strokes.length) return;
  if (confirm('確定要清除全部標記？')) { strokes = []; redraw(); }
});
$('#btn-close').addEventListener('click', () => window.close());

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.close();
  if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  if (e.ctrlKey && e.key.toLowerCase() === 'c') { e.preventDefault(); copy(); }
});

/* ───────── 畫線 ───────── */

function point(e) {
  const r = ink.getBoundingClientRect();
  return [(e.clientX - r.left) * ink.width / r.width, (e.clientY - r.top) * ink.height / r.height];
}

ink.addEventListener('pointerdown', (e) => {
  if (!tool || e.button !== 0) return;
  ink.setPointerCapture(e.pointerId);
  current = { tool, width: unit * STYLE[tool].mult * sizeFactor, points: [point(e)] };
  strokes.push(current);
  redraw();
});
ink.addEventListener('pointermove', (e) => {
  if (!current) return;
  current.points.push(point(e));
  redraw();
});
const endStroke = () => { current = null; };
ink.addEventListener('pointerup', endStroke);
ink.addEventListener('pointercancel', endStroke);

function tracePath(ctx, s) {
  ctx.lineWidth = s.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const [x0, y0] = s.points[0];
  ctx.moveTo(x0, y0);
  if (s.points.length === 1) ctx.lineTo(x0 + 0.01, y0);
  for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i][0], s.points[i][1]);
  ctx.stroke();
}

// 螢光筆先畫在暫存畫布再以半透明疊上，筆劃重疊處才不會越畫越深
const tmp = document.createElement('canvas');
const tctx = tmp.getContext('2d');

function redraw() {
  ictx.clearRect(0, 0, ink.width, ink.height);
  for (const s of strokes) {
    if (s.tool === 'marker') {
      tmp.width = ink.width;
      tmp.height = ink.height;
      tctx.strokeStyle = STYLE.marker.color;
      tracePath(tctx, s);
      ictx.globalCompositeOperation = 'source-over';
      ictx.globalAlpha = 0.45;
      ictx.drawImage(tmp, 0, 0);
      ictx.globalAlpha = 1;
    } else {
      ictx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
      ictx.strokeStyle = STYLE[s.tool].color;
      tracePath(ictx, s);
    }
  }
  ictx.globalCompositeOperation = 'source-over';
}

/* ───────── 複製與下載 ───────── */

function hasMarks() {
  return strokes.some((s) => s.tool !== 'eraser');
}

function composite() {
  const c = document.createElement('canvas');
  c.width = base.width;
  c.height = base.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(base, 0, 0);
  ctx.drawImage(ink, 0, 0);
  return c.toDataURL('image/png');
}

async function copy() {
  if (!info || $('#wrap').hidden) return;
  try {
    await window.api.viewerCopy(composite());
    toast(hasMarks() ? '已複製（含標記），可以直接貼上' : '已複製，可以直接貼上');
  } catch (e) { toast(e.message, true); }
}
$('#btn-copy').addEventListener('click', copy);

$('#btn-save').addEventListener('click', async () => {
  if (!info) return;
  try {
    const saved = await window.api.viewerSave(info.msgId, info.fileId, hasMarks() ? composite() : null);
    if (saved) toast('已儲存：' + saved);
  } catch (e) { toast(e.message, true); }
});
