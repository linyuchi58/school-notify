/* 常用訊息與常用詞（發送訊息頁右側）
   與 app.js 共用全域：$, $$, el, S, run, toast, directory, strokeCollator */
/* global $, $$, el, S, run, toast, directory, strokeCollator, isFindPerson, setExpiry */

let dialogMode = null;  // { item, preset }：編輯常用訊息
let wordTab = null;     // 目前選的常用詞頁籤 id

const favQuery = () => $('#fav-search').value.trim().toLowerCase();
const pinnedFirst = (arr) => arr.map((x, i) => [x, i]).sort((a, b) => (b[0].pinned - a[0].pinned) || (a[1] - b[1])).map((x) => x[0]);

function renderFav() {
  if (!S || !S.templates) return;
  const q = favQuery();

  const tpls = pinnedFirst(S.templates).filter((t) => !q || t.text.toLowerCase().includes(q));
  $('#fav-msg-count').textContent = `(${S.templates.length})`;
  $('#fav-msg-list').replaceChildren(...(tpls.length ? tpls.map((t) =>
    el('div', { class: 'fav-row' + (t.pinned ? ' pinned' : '') },
      el('span', { class: 'fav-text', title: t.text + '\n\n（點一下套用）', onclick: () => applyTemplate(t) }, t.text),
      el('button', { class: 'fav-ic star' + (t.pinned ? ' on' : ''), title: t.pinned ? '取消置頂' : '置頂', onclick: () => togglePin('tpl', t.id) }, t.pinned ? '★' : '☆'),
      el('button', { class: 'fav-ic', title: '編輯', onclick: () => openDialog('tpl', t) }, '✎'),
      el('button', { class: 'fav-ic', title: '刪除', onclick: () => removeItem('tpl', t) }, '✕')
    )) : [el('div', { class: 'fav-empty' }, q ? '找不到符合的常用訊息' : '還沒有常用訊息，按「＋ 新增」建立')]));

  renderWords();
  if (typeof renderMyGroups === 'function') renderMyGroups();   // mygroups.js
}

/* ───────── 套用 ───────── */

function selectNextPlaceholder(ta, from) {
  const v = ta.value;
  let i = v.indexOf('【', from);
  if (i < 0) i = v.indexOf('【');
  if (i < 0) return false;
  const j = v.indexOf('】', i);
  if (j < 0) return false;
  ta.focus();
  ta.setSelectionRange(i, j + 1);
  return true;
}

function putText(text) {
  const ta = $('#c-text');
  if (ta.value.trim() && ta.value.trim() !== text && !confirm('要用這則常用訊息取代目前輸入的內容嗎？')) return false;
  ta.value = text;
  if (!selectNextPlaceholder(ta, 0)) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  return true;
}

/* 有【】的範本：跳出填寫表，每個【】一個欄位，並記住最近填過的內容（例如班級、地點） */
let fillTpl = null;
const placeholders = (text) => Array.from(new Set((text.match(/【[^】]+】/g) || []).map((x) => x.slice(1, -1))));

function fillHistory() {
  try { return JSON.parse(localStorage.getItem('fillHistory') || '{}'); } catch { return {}; }
}

function applyTemplate(t) {
  if (isFindPerson(t)) setExpiry('next');   // 找人廣播：預設「下一節課的上課前」
  const labels = placeholders(t.text);
  if (!labels.length) { putText(t.text); return; }
  fillTpl = t;
  const hist = fillHistory();
  $('#fill-fields').replaceChildren(...labels.flatMap((label, i) => {
    const listId = 'fill-dl-' + i;
    return [
      el('label', { for: 'fill-in-' + i }, label),
      el('span', {},
        el('input', { id: 'fill-in-' + i, 'data-label': label, list: listId, placeholder: `輸入${label}（可留白，之後再填）`, autocomplete: 'off', oninput: fillPreview }),
        el('datalist', { id: listId }, Array.from(new Set((hist[label] || []).concat(wordsForLabel(label)))).map((v) => el('option', { value: v }))))
    ];
  }));
  fillPreview();
  $('#fill-dialog').showModal();
  const first = $('#fill-in-0');
  if (first) first.focus();
}

function fillValues() {
  const vals = {};
  $$('#fill-fields input').forEach((i) => { vals[i.dataset.label] = i.value.trim(); });
  return vals;
}

function fillPreview() {
  if (!fillTpl) return;
  const vals = fillValues();
  const parts = fillTpl.text.split(/(【[^】]+】)/);
  $('#fill-preview').replaceChildren(...parts.map((p) => {
    const m = /^【([^】]+)】$/.exec(p);
    if (!m) return p;
    return vals[m[1]] ? el('span', { class: 'ph' }, vals[m[1]]) : p;
  }));
}

$('#fill-ok').addEventListener('click', () => {
  const vals = fillValues();
  const text = fillTpl.text.replace(/【([^】]+)】/g, (all, label) => vals[label] || all);
  // 記住這次填的內容，下次可從下拉選單挑
  const hist = fillHistory();
  Object.entries(vals).forEach(([k, v]) => {
    if (!v) return;
    hist[k] = [v].concat((hist[k] || []).filter((x) => x !== v)).slice(0, 15);
  });
  try { localStorage.setItem('fillHistory', JSON.stringify(hist)); } catch { /* 略過 */ }
  $('#fill-dialog').close();
  putText(text);
});
$('#fill-raw').addEventListener('click', () => { $('#fill-dialog').close(); putText(fillTpl.text); });
$('#fill-cancel').addEventListener('click', () => $('#fill-dialog').close());
$('#fill-fields').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const inputs = $$('#fill-fields input');
  const i = inputs.indexOf(e.target);
  if (i >= 0 && i < inputs.length - 1) inputs[i + 1].focus();
  else $('#fill-ok').click();
});

// 在訊息框按 Tab 跳到下一個【】
$('#c-text').addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.shiftKey) return;
  const ta = e.target;
  if (selectNextPlaceholder(ta, ta.selectionEnd)) e.preventDefault();
});

/* ───────── 新增、編輯、刪除、置頂 ───────── */

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

async function saveAll(kind, arr) {
  await run(() => window.api.saveTemplates(arr));
}

function togglePin(kind, id) {
  const arr = S.templates.map((x) => (x.id === id ? { ...x, pinned: !x.pinned } : x));
  saveAll(kind, arr);
}

function removeItem(kind, item) {
  if (!confirm(`確定要刪除這則常用訊息？\n「${item.text.slice(0, 40)}${item.text.length > 40 ? '…' : ''}」`)) return;
  const arr = S.templates.filter((x) => x.id !== item.id);
  saveAll(kind, arr);
}

function openDialog(kind, item, preset) {
  dialogMode = { item: item || null, preset: preset || null };
  $('#fd-title').textContent = item ? '編輯常用訊息' : '新增常用訊息';
  $('#fd-text').value = item ? item.text : (preset || '');
  $('#fav-dialog').showModal();
  $('#fd-text').focus();
}

$('#fd-cancel').addEventListener('click', () => $('#fav-dialog').close());
$('#fd-ok').addEventListener('click', async () => {
  const { item } = dialogMode || {};
  const text = $('#fd-text').value.trim();
  if (!text) return toast('請輸入訊息內容', true);
  const arr = item ? S.templates.map((t) => (t.id === item.id ? { ...t, text } : t))
    : [{ id: newId(), text, pinned: false }].concat(S.templates);
  await saveAll('tpl', arr);
  $('#fav-dialog').close();
  toast('已儲存');
});

$('#btn-tpl-add').addEventListener('click', () => openDialog('tpl'));
$('#btn-tpl-save').addEventListener('click', () => {
  const text = $('#c-text').value.trim();
  if (!text) return toast('左邊訊息內容是空的', true);
  openDialog('tpl', null, text);
});
$('#btn-tpl-restore').addEventListener('click', async () => {
  const n = await run(() => window.api.restoreBuiltins());
  toast(n ? `已加回 ${n} 則內建範本` : '內建範本都還在，不需要還原');
});
$('#fav-search').addEventListener('input', renderFav);

/* ───────── 常用詞（教師、學生、地點、班級…）───────── */

const wordTabs = () => (S && S.wordTabs) || [];
const curTab = () => wordTabs().find((t) => t.id === wordTab) || wordTabs()[0] || null;
const splitWords = (text) => Array.from(new Set(String(text).split(/[\n,，、;；\t]+/).map((w) => w.trim()).filter(Boolean)));

/** 填寫表的下拉選單：欄位名稱和頁籤有關時，順便列出該頁籤的詞（例如【班級】→ 班級頁籤） */
function wordsForLabel(label) {
  const alias = { 處室: '地點', 地點: '地點', 班級: '班級', 姓名: '教師', 老師: '教師', 教師: '教師', 學生: '學生' };
  const want = new Set();
  Object.entries(alias).forEach(([k, v]) => { if (label.includes(k)) want.add(v); });
  return wordTabs().filter((t) => want.has(t.name) || label.includes(t.name)).flatMap((t) => t.words);
}

function renderWords() {
  const tabs = wordTabs();
  const cur = curTab();
  if (cur) wordTab = cur.id;
  $('#word-tabs').replaceChildren(
    ...tabs.map((t) => el('button', {
      class: 'word-tab' + (cur && t.id === cur.id ? ' on' : ''),
      title: `${t.name}（${t.words.length} 個）\n按右鍵（或點兩下）可改名稱或刪除這個頁籤`,
      onclick: () => { wordTab = t.id; renderWords(); },
      ondblclick: () => openWordDialog('tab', t),
      oncontextmenu: (e) => { e.preventDefault(); openWordDialog('tab', t); }
    }, t.name)),
    el('button', { class: 'word-tab add', title: '新增一個頁籤分類（例如：社團、處室）。\n要在目前的頁籤加名字，請按上方「＋ 新增詞」', onclick: () => openWordDialog('newtab') }, '＋頁籤'));

  if (!cur) { $('#word-list').replaceChildren(el('div', { class: 'fav-empty' }, '按「＋」新增頁籤')); return; }
  const q = favQuery();
  const words = cur.words.filter((w) => !q || w.toLowerCase().includes(q));
  const empty = [];
  if (!cur.words.length) {
    empty.push(el('div', { class: 'fav-empty' }, `「${cur.name}」還沒有內容，按上面「＋ 新增詞」加入`));
    if (cur.name === '教師' && directory && directory.length) {
      empty.push(el('div', { class: 'center' }, el('button', { class: 'btn small', onclick: importTeachers }, '從全校名單帶入老師姓名')));
    }
  } else if (!words.length) empty.push(el('div', { class: 'fav-empty' }, '找不到符合的詞'));
  $('#word-list').replaceChildren(...(words.length ? words.map((w) =>
    el('button', {
      class: 'word-chip', title: `點一下放進訊息：${w}\n右鍵刪除`,
      onclick: () => insertWord(w),
      oncontextmenu: (e) => { e.preventDefault(); removeWord(cur, w); }
    }, w)) : empty));
}

/** 把詞放進訊息：有選取（例如【班級】）就取代，然後自動選下一個【】；沒選取就插在游標位置 */
function insertWord(w) {
  const ta = $('#c-text');
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const wasPlaceholder = /^【[^】]*】$/.test(ta.value.slice(start, end));
  ta.focus();
  ta.setRangeText(w, start, end, 'end');
  const pos = start + w.length;
  if (!(wasPlaceholder && selectNextPlaceholder(ta, pos))) ta.setSelectionRange(pos, pos);
}

async function saveWordTabs(tabs) {
  await run(() => window.api.saveWordTabs(tabs));
}

function removeWord(tab, w) {
  if (!confirm(`要從「${tab.name}」刪除「${w}」嗎？`)) return;
  saveWordTabs(wordTabs().map((t) => (t.id === tab.id ? { ...t, words: t.words.filter((x) => x !== w) } : t)));
}

async function importTeachers() {
  const tab = curTab();
  const names = (directory || []).map((u) => u.name).filter(Boolean).sort(strokeCollator.compare);
  if (!names.length) return toast('全校名單是空的', true);
  await saveWordTabs(wordTabs().map((t) => (t.id === tab.id ? { ...t, words: Array.from(new Set(t.words.concat(names))) } : t)));
  toast(`已帶入 ${names.length} 位老師姓名`);
}

let wordMode = null;   // { kind: 'add' | 'edit' | 'tab' | 'newtab', tab }
function openWordDialog(kind, tab) {
  wordMode = { kind, tab: tab || null };
  const isTab = kind === 'tab' || kind === 'newtab';
  $('#wd-title').textContent = { add: `新增詞到「${tab && tab.name}」頁籤`, edit: `編輯「${tab && tab.name}」頁籤的全部內容`, tab: `「${tab && tab.name}」頁籤設定`, newtab: '新增一個頁籤分類' }[kind];
  $('#wd-hint').textContent = kind === 'newtab'
    ? `這裡是建立新的分類頁籤（例如「社團」），不是新增名字。要在「${(curTab() || {}).name || '目前頁籤'}」加名字，請取消後按上方「＋ 新增詞」。`
    : kind === 'tab' ? '可以改頁籤名稱（最多 10 個字）或內容，也可以刪除整個頁籤。'
      : '每行一個，或用逗號、頓號分開；可以從 Excel 直接複製一整欄貼上。';
  $('#wd-name').placeholder = '頁籤名稱，例如：社團、處室（最多 10 個字）';
  $('#wd-text').placeholder = isTab ? '（可留白）這個頁籤裡的詞，每行一個' : '每行一個，或用逗號、頓號分開';
  $('#wd-name').hidden = !isTab;
  $('#wd-name').value = kind === 'tab' ? tab.name : '';
  $('#wd-text').value = kind === 'edit' || kind === 'tab' ? tab.words.join('\n') : '';
  $('#wd-del').hidden = kind !== 'tab';
  $('#word-dialog').showModal();
  (isTab ? $('#wd-name') : $('#wd-text')).focus();
}

$('#btn-word-add').addEventListener('click', () => { const t = curTab(); if (t) openWordDialog('add', t); else openWordDialog('newtab'); });
$('#btn-word-edit').addEventListener('click', () => { const t = curTab(); if (t) openWordDialog('edit', t); });
$('#wd-cancel').addEventListener('click', () => $('#word-dialog').close());
$('#wd-ok').addEventListener('click', async () => {
  const { kind, tab } = wordMode || {};
  const words = splitWords($('#wd-text').value);
  let tabs = wordTabs();
  if (kind === 'add') {
    if (!words.length) return toast('請輸入要新增的詞', true);
    tabs = tabs.map((t) => (t.id === tab.id ? { ...t, words: Array.from(new Set(t.words.concat(words))) } : t));
  } else if (kind === 'edit') {
    tabs = tabs.map((t) => (t.id === tab.id ? { ...t, words } : t));
  } else {
    const name = $('#wd-name').value.trim();
    if (!name) return toast('請輸入頁籤名稱', true);
    if (tabs.some((t) => t.name === name && (!tab || t.id !== tab.id))) return toast('已經有同名的頁籤', true);
    if (kind === 'newtab') {
      const id = 'tab-' + newId();
      tabs = tabs.concat([{ id, name, words }]);
      wordTab = id;
    } else tabs = tabs.map((t) => (t.id === tab.id ? { ...t, name, words } : t));
  }
  await saveWordTabs(tabs);
  $('#word-dialog').close();
  toast('已儲存');
});
$('#wd-del').addEventListener('click', async () => {
  const { tab } = wordMode || {};
  if (!tab || !confirm(`確定要刪除整個「${tab.name}」頁籤（${tab.words.length} 個詞）？`)) return;
  await saveWordTabs(wordTabs().filter((t) => t.id !== tab.id));
  wordTab = null;
  $('#word-dialog').close();
});
$('#btn-word-restore').addEventListener('click', async () => {
  const n = await run(() => window.api.restoreWordTabs());
  toast(n ? '已把內建的頁籤與詞加回來' : '內建的頁籤與詞都還在，不需要還原');
});

/* ───────── 上下兩區的分隔線可拖曳 ───────── */

(function setupSplit() {
  const sec = $('#fav-msg-sec');
  const split = $('#fav-split');
  try {
    const h = Number(localStorage.getItem('favSplit'));
    if (h > 0) sec.style.flexBasis = h + 'px';
  } catch { /* 無法讀取就用預設 */ }
  split.addEventListener('pointerdown', (e) => {
    split.setPointerCapture(e.pointerId);
    split.classList.add('dragging');
    const top = sec.getBoundingClientRect().top;
    const total = $('#fav').getBoundingClientRect().height;
    const move = (ev) => {
      const h = Math.max(90, Math.min(total - 170, ev.clientY - top));
      sec.style.flexBasis = h + 'px';
    };
    const up = () => {
      split.classList.remove('dragging');
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', up);
      try { localStorage.setItem('favSplit', parseInt(sec.style.flexBasis, 10)); } catch { /* 略過 */ }
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
  });
}());
