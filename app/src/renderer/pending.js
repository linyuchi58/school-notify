/* global el, avatar, roleLabel */
// 新使用者等待審核的對話框
const $ = (s) => document.querySelector(s);
let users = [];
const roles = new Map();   // 還沒按核准前選的角色（名單更新時保留）
const busy = new Set();    // 正在核准的人

function showError(text) {
  $('#err').textContent = text || '';
  $('#err').hidden = !text;
}

function render() {
  $('#title').textContent = users.length ? `有 ${users.length} 位新使用者等待審核` : '新使用者審核';
  $('#list').hidden = !users.length;
  $('#done').hidden = !!users.length;
  $('#list').replaceChildren(...users.map((u) => {
    const working = busy.has(u.email);
    const role = roles.get(u.email) || u.role;
    const sel = el('select', { title: '核准後的角色', onchange: () => roles.set(u.email, sel.value) },
      ...['reader', 'poster', 'admin'].map((r) => el('option', { value: r, selected: r === role }, roleLabel[r])));
    sel.disabled = working;
    const btn = el('button', { class: 'btn primary', onclick: () => approve(u, sel.value) }, working ? '核准中…' : '核准');
    btn.disabled = working;
    return el('div', { class: 'person' },
      avatar(u.name, u.email),
      el('div', { class: 'who' }, el('b', {}, u.name || '（沒有姓名）'), el('div', { class: 'muted small' }, u.email)),
      sel, btn);
  }));
}

async function approve(u, role) {
  showError('');
  roles.set(u.email, role);
  busy.add(u.email);
  render();
  try {
    await window.api.pendingApprove(u.email, role);   // 成功後主程式會送來新名單
  } catch (e) {
    showError(`「${u.name || u.email}」沒有核准成功：${e.message}`);
  } finally {
    busy.delete(u.email);
    render();
  }
}

window.api.onPending((p) => { users = p.users; render(); });
$('#btn-admin').addEventListener('click', () => window.api.pendingAction('admin'));
$('#btn-later').addEventListener('click', () => window.api.pendingAction('later'));
