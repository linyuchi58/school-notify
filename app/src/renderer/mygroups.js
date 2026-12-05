/* 自訂群組：老師自己建立的收件名單（只存在這台電腦的 data.json，不經過後台）
   發送時等於「指定人員」勾選這些人。
   與 app.js 共用全域：$, $$, el, S, run, toast, directory, pickedUsers, strokeCollator, shortName, renderUserPick */
/* global $, $$, el, S, run, toast, directory, pickedUsers, strokeCollator, shortName, renderUserPick */

let mgSelected = null;        // 發送頁目前選的自訂群組 id
const mgUnchecked = new Set(); // 這次發送暫時不寄的人（只影響這一次）
let mgMode = null;            // 對話框：{ kind: 'add' | 'edit' | 'new', group }
const mgPicked = new Set();   // 對話框裡勾選的成員

const myGroups = () => (S && S.myGroups) || [];
const mgFind = (id) => myGroups().find((g) => g.id === id) || null;

/** email → 名單上的資料；找不到（例如已刪除的帳號）回傳 null */
function dirUser(email) {
  return (directory || []).find((u) => u.email === email) || null;
}
function mgName(email) {
  const u = dirUser(email);
  return (u && u.name) || email.split('@')[0];
}
function mgSorted(emails) {
  return emails.slice().sort((a, b) => strokeCollator.compare(mgName(a), mgName(b)));
}

async function saveMyGroups(groups, okMsg) {
  await run(() => window.api.saveMyGroups(groups), okMsg);
}

/* ───────── 右側「👥 自訂群組」區塊（有群組才出現） ───────── */

function renderMyGroups() {
  const groups = myGroups();
  const sec = $('#mygroups-sec');
  sec.hidden = !groups.length;
  $('#mg-count').textContent = groups.length ? `(${groups.length})` : '';
  const q = ($('#fav-search').value || '').trim().toLowerCase();
  const list = groups.filter((g) => !q || g.name.toLowerCase().includes(q) ||
    g.members.some((e) => e.includes(q) || mgName(e).toLowerCase().includes(q)));
  $('#mg-list').replaceChildren(...(list.length ? list.map((g) => el('div', {
    class: 'fav-row mg-row' + (mgSelected === g.id && targetIsMyGroup() ? ' on' : '')
  },
    el('span', {
      class: 'fav-text', onclick: () => useMyGroup(g.id),
      title: `點一下：發送給「${g.name}」\n成員：${mgSorted(g.members).map(mgName).join('、') || '（沒有成員）'}`
    }, `👥 ${g.name}`, el('span', { class: 'mg-n' }, `${g.members.length} 人`)),
    el('button', { class: 'fav-ic', title: '管理成員、改名稱', onclick: () => openMgDialog('edit', g) }, '✎'),
    el('button', { class: 'fav-ic', title: '刪除這個自訂群組', onclick: () => deleteMyGroup(g) }, '✕')
  )) : [el('div', { class: 'fav-empty' }, '找不到符合的群組')]));
  renderMgChooser();
}

async function deleteMyGroup(g) {
  if (!confirm(`確定要刪除自訂群組「${g.name}」（${g.members.length} 人）？\n只會刪除這個名單，不會影響任何老師的帳號。`)) return;
  if (mgSelected === g.id) mgSelected = null;
  await saveMyGroups(myGroups().filter((x) => x.id !== g.id), `已刪除「${g.name}」`);
}

/* ───────── 發送頁：接收對象選「自訂群組」 ───────── */

const targetIsMyGroup = () => (($('input[name="c-target"]:checked') || {}).value) === 'mygroup';

function useMyGroup(id) {
  const r = $('input[name="c-target"][value="mygroup"]');
  r.checked = true;
  r.dispatchEvent(new Event('change', { bubbles: true }));
  if (mgSelected !== id) mgUnchecked.clear();
  mgSelected = id;
  renderMyGroups();
}

function renderMgChooser() {
  const groups = myGroups();
  if (mgSelected && !mgFind(mgSelected)) mgSelected = null;
  if (!mgSelected && groups.length === 1) mgSelected = groups[0].id;
  $('#c-mygroups').replaceChildren(...(groups.length ? groups.map((g) => el('button', {
    type: 'button', class: 'mg-chip' + (g.id === mgSelected ? ' on' : ''),
    onclick: () => { if (mgSelected !== g.id) mgUnchecked.clear(); mgSelected = g.id; renderMyGroups(); }
  }, `👥 ${g.name}`, el('small', {}, ` ${g.members.length}`))) : [el('div', { class: 'muted small mg-empty' },
    '還沒有自訂群組。先選「指定人員」勾選老師，再按下方「＋ 將選取的人員加入自訂群組」；或在右邊「👥 自訂群組」按「＋ 新增」。')]));

  const g = mgFind(mgSelected);
  $('#c-mg-edit').hidden = !g;
  $('#c-mg-members').hidden = !g;
  if (!g) { $('#c-mg-count').textContent = groups.length ? '請點一個群組' : ''; return; }
  // 成員列出來給發送者確認；取消勾選＝這次不寄給他（不會改動群組）
  $('#c-mg-members').replaceChildren(...(g.members.length ? mgSorted(g.members).map((email) => {
    const gone = directory && !dirUser(email);
    const on = !gone && !mgUnchecked.has(email);
    const name = mgName(email);
    return el('label', { class: 'pick-name' + (on ? ' on' : '') + (gone ? ' gone' : ''),
      title: gone ? `${email}\n已不在全校名單（帳號可能已刪除），不會寄送` : `${name}\n${email}\n取消勾選＝這次不寄給他` },
    el('input', { type: 'checkbox', checked: on, disabled: gone, onchange: (e) => {
      if (e.target.checked) mgUnchecked.delete(email); else mgUnchecked.add(email);
      renderMgChooser();
    } }),
    el('span', {}, shortName(name)));
  }) : [el('div', { class: 'muted small pick-empty' }, '這個群組還沒有成員，按「✎ 管理這個群組」加入')]));
  const n = mgTargets().emails.length;
  const off = g.members.length - n;
  $('#c-mg-count').textContent = `「${g.name}」將發送給 ${n} 人` + (off ? `（${off} 人這次不寄）` : '');
}

/** 發送用：目前選的自訂群組與這次要寄的 email */
function mgTargets() {
  const g = mgFind(mgSelected);
  if (!g) return { name: '', emails: [] };
  return { name: g.name, emails: g.members.filter((e) => (!directory || dirUser(e)) && !mgUnchecked.has(e)) };
}

/* ───────── 對話框：加入自訂群組／管理群組 ───────── */

function openMgDialog(kind, group) {
  mgMode = { kind, group: group || null };
  mgPicked.clear();
  const add = kind === 'add';
  if (add) [...pickedUsers].forEach((e) => mgPicked.add(e));
  else if (group) group.members.forEach((e) => mgPicked.add(e));
  $('#mg-title').textContent = add ? `把勾選的 ${mgPicked.size} 人加入自訂群組` : group ? `管理自訂群組「${group.name}」` : '新增自訂群組';
  $('#mg-hint').textContent = add
    ? '輸入新名稱＝建立新的群組；選既有的名稱（點輸入框會列出）＝把這些人加進那個群組（原有成員保留）。'
    : '可以改名稱；下面勾選＝群組成員，取消勾選＝移出群組。自訂群組只存在這台電腦，別人看不到。';
  $('#mg-name').value = group ? group.name : '';
  $('#mg-names').replaceChildren(...(add ? myGroups().map((g) => el('option', { value: g.name })) : []));
  $('#mg-members-wrap').hidden = add;
  $('#mg-del').hidden = kind !== 'edit';
  $('#mg-search').value = '';
  renderMgPick();
  $('#mg-dialog').showModal();
  $('#mg-name').focus();
}

function renderMgPick() {
  if ($('#mg-members-wrap').hidden) return;
  const q = $('#mg-search').value.trim().toLowerCase();
  // 全校名單＋群組裡已不在名單的人
  const all = (directory || []).map((u) => u.email);
  [...mgPicked].forEach((e) => { if (!all.includes(e)) all.push(e); });
  const list = mgSorted(all).filter((e) => !q || e.includes(q) || mgName(e).toLowerCase().includes(q));
  $('#mg-members').replaceChildren(...(list.length ? list.map((email) => {
    const name = mgName(email);
    const on = mgPicked.has(email);
    return el('label', { class: 'pick-name' + (on ? ' on' : '') + (directory && !dirUser(email) ? ' gone' : ''), title: `${name}\n${email}` },
      el('input', { type: 'checkbox', checked: on, onchange: (e) => {
        if (e.target.checked) mgPicked.add(email); else mgPicked.delete(email);
        e.target.parentElement.classList.toggle('on', e.target.checked);
        $('#mg-sel-count').textContent = `已選 ${mgPicked.size} 人`;
      } }),
      el('span', {}, shortName(name)));
  }) : [el('div', { class: 'muted small pick-empty' }, directory ? '找不到符合的人' : '名單載入中…')]));
  $('#mg-sel-count').textContent = `已選 ${mgPicked.size} 人`;
}

$('#mg-search').addEventListener('input', renderMgPick);
$('#mg-cancel').addEventListener('click', () => $('#mg-dialog').close());
$('#mg-ok').addEventListener('click', async () => {
  const { kind, group } = mgMode || {};
  const name = $('#mg-name').value.trim();
  if (!name) return toast('請輸入群組名稱', true);
  let groups = myGroups().map((g) => ({ ...g, members: g.members.slice() }));
  let msg = '';
  if (kind === 'add') {
    const same = groups.find((g) => g.name === name);
    if (same) {
      const before = same.members.length;
      same.members = Array.from(new Set(same.members.concat([...mgPicked])));
      msg = `已把 ${same.members.length - before} 人加入「${name}」（共 ${same.members.length} 人）`;
      mgSelected = same.id;
    } else {
      const g = { id: 'g' + Date.now().toString(36), name, members: [...mgPicked] };
      groups.push(g);
      msg = `已建立自訂群組「${name}」（${g.members.length} 人）`;
      mgSelected = g.id;
    }
  } else {
    if (groups.some((g) => g.name === name && (!group || g.id !== group.id))) return toast('已經有同名的自訂群組', true);
    if (group) {
      groups = groups.map((g) => (g.id === group.id ? { ...g, name, members: [...mgPicked] } : g));
      msg = `已儲存「${name}」（${mgPicked.size} 人）`;
    } else {
      const g = { id: 'g' + Date.now().toString(36), name, members: [...mgPicked] };
      groups.push(g);
      mgSelected = g.id;
      msg = `已建立自訂群組「${name}」（${g.members.length} 人）`;
    }
  }
  mgUnchecked.clear();
  await saveMyGroups(groups, msg);
  $('#mg-dialog').close();
});
$('#mg-del').addEventListener('click', async () => {
  const { group } = mgMode || {};
  if (!group) return;
  $('#mg-dialog').close();
  await deleteMyGroup(group);
});

$('#c-pick-to-group').addEventListener('click', () => {
  if (!pickedUsers.size) return toast('請先在上面勾選要加入的人', true);
  openMgDialog('add');
});
$('#btn-mg-new').addEventListener('click', () => openMgDialog('new'));
$('#c-mg-edit').addEventListener('click', () => { const g = mgFind(mgSelected); if (g) openMgDialog('edit', g); });
$('#fav-search').addEventListener('input', renderMyGroups);
