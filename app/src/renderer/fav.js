/* 常用訊息與常用名單（發送訊息頁右側）
   與 app.js 共用全域：$, $$, el, S, run, toast, directory, renderUserPick, updateTargetUi */
/* global $, $$, el, S, run, toast, directory, renderUserPick, updateTargetUi, isFindPerson, setExpiry */

let dialogMode = null;  // { kind: 'tpl' | 'list', item }

const favQuery = () => $('#fav-search').value.trim().toLowerCase();
const pinnedFirst = (arr) => arr.map((x, i) => [x, i]).sort((a, b) => (b[0].pinned - a[0].pinned) || (a[1] - b[1])).map((x) => x[0]);

function listSummary(l) {
  if (l.targetType === 'groups') return '群組：' + l.targets.join('、');
  const names = l.targets.map((email) => {
    const u = (directory || []).find((x) => x.email === email);
    return u ? (u.name || email) : email;
  });
  return `${names.length} 人：` + names.slice(0, 6).join('、') + (names.length > 6 ? '…' : '');
}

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

  const lists = pinnedFirst(S.lists).filter((l) => !q || l.name.toLowerCase().includes(q) || listSummary(l).toLowerCase().includes(q));
  $('#fav-list-count').textContent = `(${S.lists.length})`;
  $('#fav-list-list').replaceChildren(...(lists.length ? lists.map((l) =>
    el('div', { class: 'fav-row' + (l.pinned ? ' pinned' : '') },
      el('span', { class: 'fav-text', title: listSummary(l) + '\n\n（點一下套用為接收對象）', onclick: () => applyList(l) },
        l.name, el('span', { class: 'fav-sub' }, l.targetType === 'groups' ? `${l.targets.length} 群組` : `${l.targets.length} 人`)),
      el('button', { class: 'fav-ic star' + (l.pinned ? ' on' : ''), title: l.pinned ? '取消置頂' : '置頂', onclick: () => togglePin('list', l.id) }, l.pinned ? '★' : '☆'),
      el('button', { class: 'fav-ic', title: '改名稱', onclick: () => openDialog('list', l) }, '✎'),
      el('button', { class: 'fav-ic', title: '刪除', onclick: () => removeItem('list', l) }, '✕')
    )) : [el('div', { class: 'fav-empty' }, q ? '找不到符合的名單' : '先在左邊選好「群組」或「指定人員」，再按「＋ 存目前對象」')]));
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
        el('datalist', { id: listId }, (hist[label] || []).map((v) => el('option', { value: v }))))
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

function applyList(l) {
  $(`input[name="c-target"][value="${l.targetType}"]`).checked = true;
  updateTargetUi();
  let missing = 0;
  if (l.targetType === 'groups') {
    const want = new Set(l.targets);
    const boxes = $$('#c-groups input');
    boxes.forEach((b) => { b.checked = want.has(b.value); });
    missing = l.targets.filter((g) => !boxes.some((b) => b.value === g)).length;
  } else {
    $('#c-user-search').value = '';
    renderUserPick();
    const want = new Set(l.targets);
    const boxes = $$('#c-users input');
    boxes.forEach((b) => { b.checked = want.has(b.value); });
    missing = l.targets.filter((e) => !boxes.some((b) => b.value === e)).length;
  }
  toast(`已套用名單「${l.name}」` + (missing ? `（其中 ${missing} 個已不在名單中，已略過）` : ''), !!missing);
}

// 在訊息框按 Tab 跳到下一個【】
$('#c-text').addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.shiftKey) return;
  const ta = e.target;
  if (selectNextPlaceholder(ta, ta.selectionEnd)) e.preventDefault();
});

/* ───────── 新增、編輯、刪除、置頂 ───────── */

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

async function saveAll(kind, arr) {
  if (kind === 'tpl') await run(() => window.api.saveTemplates(arr));
  else await run(() => window.api.saveLists(arr));
}

function togglePin(kind, id) {
  const arr = (kind === 'tpl' ? S.templates : S.lists).map((x) => (x.id === id ? { ...x, pinned: !x.pinned } : x));
  saveAll(kind, arr);
}

function removeItem(kind, item) {
  const label = kind === 'tpl' ? `常用訊息：\n「${item.text.slice(0, 40)}${item.text.length > 40 ? '…' : ''}」` : `名單「${item.name}」`;
  if (!confirm(`確定要刪除這個${label}？`)) return;
  const arr = (kind === 'tpl' ? S.templates : S.lists).filter((x) => x.id !== item.id);
  saveAll(kind, arr);
}

function currentTargets() {
  const targetType = $('input[name="c-target"]:checked').value;
  const targets = targetType === 'groups' ? $$('#c-groups input:checked').map((i) => i.value)
    : targetType === 'users' ? $$('#c-users input:checked').map((i) => i.value) : [];
  return { targetType, targets };
}

function openDialog(kind, item, preset) {
  dialogMode = { kind, item: item || null, preset: preset || null };
  const isTpl = kind === 'tpl';
  $('#fd-title').textContent = isTpl ? (item ? '編輯常用訊息' : '新增常用訊息') : (item ? '修改名單名稱' : '儲存為常用名單');
  $('#fd-text').hidden = !isTpl;
  $('#fd-name').hidden = isTpl;
  $('#fd-summary').hidden = isTpl;
  if (isTpl) {
    $('#fd-text').value = item ? item.text : (preset || '');
  } else {
    const l = item || preset;
    $('#fd-name').value = item ? item.name : '';
    $('#fd-summary').textContent = listSummary(l);
  }
  $('#fav-dialog').showModal();
  (isTpl ? $('#fd-text') : $('#fd-name')).focus();
}

$('#fd-cancel').addEventListener('click', () => $('#fav-dialog').close());
$('#fd-ok').addEventListener('click', async () => {
  const { kind, item, preset } = dialogMode || {};
  if (kind === 'tpl') {
    const text = $('#fd-text').value.trim();
    if (!text) return toast('請輸入訊息內容', true);
    const arr = item ? S.templates.map((t) => (t.id === item.id ? { ...t, text } : t))
      : [{ id: newId(), text, pinned: false }].concat(S.templates);
    await saveAll('tpl', arr);
  } else {
    const name = $('#fd-name').value.trim();
    if (!name) return toast('請輸入名單名稱', true);
    const arr = item ? S.lists.map((l) => (l.id === item.id ? { ...l, name } : l))
      : [{ id: newId(), name, targetType: preset.targetType, targets: preset.targets, pinned: false }].concat(S.lists);
    await saveAll('list', arr);
  }
  $('#fav-dialog').close();
  toast('已儲存');
});

$('#btn-tpl-add').addEventListener('click', () => openDialog('tpl'));
$('#btn-tpl-save').addEventListener('click', () => {
  const text = $('#c-text').value.trim();
  if (!text) return toast('左邊訊息內容是空的', true);
  openDialog('tpl', null, text);
});
$('#btn-list-save').addEventListener('click', () => {
  const cur = currentTargets();
  if (cur.targetType === 'all') return toast('「全體」不需要存成名單；請先選「群組」或「指定人員」', true);
  if (!cur.targets.length) return toast('請先勾選接收對象', true);
  openDialog('list', null, cur);
});
$('#btn-tpl-restore').addEventListener('click', async () => {
  const n = await run(() => window.api.restoreBuiltins());
  toast(n ? `已加回 ${n} 則內建範本` : '內建範本都還在，不需要還原');
});
$('#fav-search').addEventListener('input', renderFav);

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
