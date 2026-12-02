/* global fmtSize, el, linkify, fmtTime, PRIORITY, SNOOZE_STEPS, snoozeLabel, targetLabel, roleLabel, statusLabel */
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

let S = null;                 // 目前狀態（主程式送來的快照）
let currentTab = 'inbox';
let openPanel = null;         // { id, type: 'snooze' | 'at', value }
let directory = null;         // 可選的人員名單
let adminUsers = [];
let settingsDirty = false;
let attachments = [];         // 發送訊息時選好的附件 { token, name, size }

// 錯誤已用 toast 顯示，不需要再丟到主控台
window.addEventListener('unhandledrejection', (e) => e.preventDefault());

/* ───────────────────────── 共用 ───────────────────────── */

function toast(text, isError) {
  const t = $('#toast');
  t.textContent = text;
  t.className = 'toast' + (isError ? ' error' : '');
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 3000);
}

async function run(fn, okText) {
  try {
    const r = await fn();
    if (okText) toast(okText);
    return r;
  } catch (e) {
    toast(e.message, true);
    throw e;
  }
}

const role = () => (S && S.user && S.user.role) || 'reader';
const canPost = () => ['admin', 'poster'].includes(role());
const isAdmin = () => role() === 'admin';

/* ───────────────────────── 畫面切換 ───────────────────────── */

function showView(name) {
  for (const v of ['config', 'login', 'pending', 'app']) $('#view-' + v).hidden = v !== name;
}

function render(state) {
  S = state;
  if (!S.configOk) return showView('config');
  if (!S.signedIn) {
    showView('login');
    $('#login-msg').textContent = S.lastError || '';
    return;
  }
  if (!S.user || S.user.status !== 'active') {
    showView('pending');
    const disabled = S.user && S.user.status === 'disabled';
    $('#pending-title').textContent = disabled ? '帳號已停用' : '等待管理者核准';
    $('#pending-text').textContent = `${S.account || ''}` +
      (disabled ? ' 已被管理者停用，如有疑問請洽管理者。' : ' 已完成登入，請通知管理者到「管理」頁核准。') +
      (S.lastError ? `\n（${S.lastError}）` : '');
    return;
  }
  showView('app');

  // 依角色顯示分頁
  $$('[data-role]').forEach((n) => {
    const need = n.dataset.role;
    n.hidden = need === 'admin' ? !isAdmin() : !canPost();
  });
  if ((currentTab === 'compose' && !canPost()) || (currentTab === 'admin' && !isAdmin())) gotoTab('inbox');

  $('#badge-unread').hidden = !S.unread;
  $('#badge-unread').textContent = S.unread;
  $('#me-name').textContent = S.user.name || S.account;
  $('#me-role').textContent = roleLabel[S.user.role] + (S.user.groups.length ? '・' + S.user.groups.join('、') : '');
  $('#conn').textContent = S.online ? '🟢 已連線' : '🔴 離線' + (S.lastError ? '：' + S.lastError : '');
  $('#conn').title = S.lastError || '';
  $('#quiet-flag').hidden = !S.quiet;

  renderInbox();
  renderDeleted();
  if (!settingsDirty) renderSettings();
}

function gotoTab(tab) {
  currentTab = tab;
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.panel').forEach((p) => { p.hidden = p.id !== 'tab-' + tab; });
  if (tab === 'compose') loadCompose();
  if (tab === 'admin') loadAdmin();
  if (tab === 'settings') { settingsDirty = false; renderSettings(); }
}

/* ───────────────────────── 收件匣 ───────────────────────── */

function messageCard(m, opts) {
  const s = m.state || {};
  const p = PRIORITY[m.priority] || PRIORITY.normal;
  const unread = !s.read && !s.deleted;

  const actions = [];
  if (opts.deleted) {
    actions.push(el('button', { class: 'btn small', onclick: () => run(() => window.api.restoreMsg(m.id), '已還原') }, '還原'));
  } else {
    if (unread) actions.push(el('button', { class: 'btn small', onclick: () => run(() => window.api.markRead(m.id)) }, '標為已讀'));
    actions.push(el('button', { class: 'btn small', onclick: () => togglePanel(m.id, 'snooze') }, '⏰ 延後提醒'));
    actions.push(el('button', { class: 'btn small', onclick: () => togglePanel(m.id, 'at') }, '📅 指定時間提醒'));
    if (s.remindAt) actions.push(el('button', { class: 'btn small ghost', onclick: () => run(() => window.api.remind(m.id, null), '已取消提醒') }, '取消提醒'));
    actions.push(el('button', { class: 'btn small ghost', onclick: () => run(() => window.api.deleteMsg(m.id), '已移到「已刪除」') }, '刪除'));
  }
  if (isAdmin()) {
    actions.push(el('button', {
      class: 'btn small danger',
      onclick: () => forceDelete(m)
    }, '強制刪除'));
  }

  const card = el('article', { class: `card ${p.cls}` + (unread ? ' unread' : '') },
    el('div', { class: 'card-head' },
      m.priority !== 'normal' ? el('span', { class: 'prio' }, p.label) : null,
      el('strong', {}, m.senderName || m.senderEmail),
      el('span', { class: 'muted small' }, fmtTime(m.createdAt)),
      el('span', { class: 'chip small' }, targetLabel(m)),
      unread ? el('span', { class: 'dot', title: '未讀' }) : null
    ),
    m.text ? el('div', { class: 'card-body', onclick: () => { if (unread) window.api.markRead(m.id); } }, linkify(m.text)) : null,
    m.files && m.files.length ? el('div', { class: 'file-list' }, m.files.map((f) =>
      el('button', {
        class: 'file-chip',
        title: '下載並儲存到電腦',
        onclick: (e) => downloadFile(m, f, e.currentTarget)
      }, `📎 ${f.name}`, el('span', { class: 'muted small' }, ` ${fmtSize(f.size)}`), ' ⬇'))) : null,
    s.remindAt ? el('div', { class: 'remind-info' }, `⏰ 將於 ${fmtTime(s.remindAt)} 再次提醒`) : null,
    opts.deleted ? el('div', { class: 'muted small' }, `刪除於 ${fmtTime(s.deletedAt)}`) : null,
    el('div', { class: 'card-actions' }, actions),
    openPanel && openPanel.id === m.id ? remindPanel(m) : null
  );
  return card;
}

async function downloadFile(m, f, btn) {
  if (!m.state || !m.state.read) window.api.markRead(m.id);
  btn.disabled = true;
  const old = btn.lastChild.textContent;
  btn.lastChild.textContent = ' 下載中…';
  try {
    const saved = await run(() => window.api.downloadFile(m.id, f.id));
    if (saved) toast('已儲存：' + saved);
  } catch { /* 已顯示錯誤 */ } finally {
    btn.disabled = false;
    btn.lastChild.textContent = old;
  }
}

function togglePanel(id, type) {
  if (openPanel && openPanel.id === id && openPanel.type === type) openPanel = null;
  else openPanel = { id, type, value: type === 'snooze' ? 3 : defaultAt() };
  renderInbox();
}

function defaultAt() {
  const d = new Date(Date.now() + 3600000);
  d.setSeconds(0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function remindPanel(m) {
  if (openPanel.type === 'snooze') {
    const label = el('strong', {}, snoozeLabel(SNOOZE_STEPS[openPanel.value]));
    const when = el('span', { class: 'muted small' });
    const updateWhen = () => {
      when.textContent = `（約 ${fmtTime(Date.now() + SNOOZE_STEPS[openPanel.value] * 60000)}）`;
    };
    updateWhen();
    return el('div', { class: 'remind-panel' },
      el('div', {}, '拖曳設定延後時間：', label, ' ', when),
      el('input', {
        type: 'range', min: 0, max: SNOOZE_STEPS.length - 1, step: 1, value: openPanel.value, class: 'slider',
        oninput: (e) => { openPanel.value = Number(e.target.value); label.textContent = snoozeLabel(SNOOZE_STEPS[openPanel.value]); updateWhen(); }
      }),
      el('div', { class: 'slider-scale muted small' }, el('span', {}, '10 分鐘'), el('span', {}, '24 小時')),
      el('div', { class: 'row gap' },
        el('button', {
          class: 'btn small primary',
          onclick: async () => {
            const at = Date.now() + SNOOZE_STEPS[openPanel.value] * 60000;
            openPanel = null;
            await run(() => window.api.remind(m.id, at), '已設定延後提醒');
          }
        }, '確定'),
        el('button', { class: 'btn small ghost', onclick: () => { openPanel = null; renderInbox(); } }, '取消')
      )
    );
  }
  const input = el('input', { type: 'datetime-local', value: openPanel.value, oninput: (e) => { openPanel.value = e.target.value; } });
  return el('div', { class: 'remind-panel' },
    el('div', {}, '在這個時間再次提醒我：'),
    el('div', { class: 'row gap' },
      input,
      el('button', {
        class: 'btn small primary',
        onclick: async () => {
          const at = new Date(openPanel.value).getTime();
          if (!at || at <= Date.now()) return toast('請選擇未來的時間', true);
          openPanel = null;
          await run(() => window.api.remind(m.id, at), '已設定提醒時間');
        }
      }, '確定'),
      el('button', { class: 'btn small ghost', onclick: () => { openPanel = null; renderInbox(); } }, '取消')
    )
  );
}

async function forceDelete(m) {
  const preview = m.text.length > 40 ? m.text.slice(0, 40) + '…' : m.text;
  if (!confirm(`確定要強制刪除這則訊息？\n\n「${preview}」\n\n所有人的電腦都會直接刪除，不會保留在已刪除區，且無法復原。`)) return;
  await run(() => window.api.forceDelete(m.id), '已強制刪除');
  if (currentTab === 'admin') loadAdminMessages();
}

function renderInbox() {
  if (!S || !S.inbox) return;
  // 正在拖曳滑桿或選時間時不要重繪，避免中斷操作
  if (openPanel && document.activeElement && document.activeElement.closest('.remind-panel')) return;
  const list = $('#inbox-list');
  list.replaceChildren(...(S.inbox.length
    ? S.inbox.map((m) => messageCard(m, {}))
    : [el('div', { class: 'empty' }, '目前沒有訊息')]));
}

function renderDeleted() {
  const list = $('#deleted-list');
  list.replaceChildren(...(S.deleted.length
    ? S.deleted.map((m) => messageCard(m, { deleted: true }))
    : [el('div', { class: 'empty' }, '沒有已刪除的訊息')]));
}

/* ───────────────────────── 發送訊息 ───────────────────────── */

async function loadCompose() {
  const groups = (S.serverConfig && S.serverConfig.groups) || [];
  const box = $('#c-groups');
  const checked = new Set($$('#c-groups input:checked').map((i) => i.value));
  box.replaceChildren(...groups.map((g) =>
    el('label', { class: 'check inline' }, el('input', { type: 'checkbox', value: g, checked: checked.has(g) }), ' ' + g)));
  if (!directory) {
    try { directory = await window.api.directory(); } catch (e) { directory = []; toast(e.message, true); }
  }
  renderUserPick();
  renderAttachments();
}

function fileLimits() {
  const c = (S && S.serverConfig) || {};
  return { maxFileMB: c.maxFileMB || 10, maxFiles: c.maxFiles || 3, fileDays: c.fileDays || 30 };
}

function renderAttachments() {
  const l = fileLimits();
  $('#c-file-hint').textContent = `— 每個檔案 ${l.maxFileMB} MB 以內，最多 ${l.maxFiles} 個，保留 ${l.fileDays} 天；不能傳執行檔`;
  $('#c-files').replaceChildren(...attachments.map((f) =>
    el('span', { class: 'file-chip' }, `📎 ${f.name}`, el('span', { class: 'muted small' }, ` ${fmtSize(f.size)}`),
      el('button', { class: 'btn small ghost', title: '移除', onclick: () => removeAttachment(f.token) }, '✕'))));
  $('#btn-attach').disabled = attachments.length >= l.maxFiles;
}

function removeAttachment(token) {
  attachments = attachments.filter((f) => f.token !== token);
  window.api.forgetFile(token);
  renderAttachments();
}

async function pickFiles() {
  const l = fileLimits();
  const r = await run(() => window.api.pickFiles());
  let added = r.accepted;
  const room = l.maxFiles - attachments.length;
  if (added.length > room) {
    added.slice(room).forEach((f) => window.api.forgetFile(f.token));
    r.rejected.push({ name: `另外 ${added.length - room} 個檔案`, reason: `一則訊息最多 ${l.maxFiles} 個附件` });
    added = added.slice(0, room);
  }
  attachments = attachments.concat(added);
  renderAttachments();
  if (r.rejected.length) toast(r.rejected.map((x) => `${x.name}：${x.reason}`).join('\n'), true);
}

function renderUserPick() {
  const q = $('#c-user-search').value.trim().toLowerCase();
  const checked = new Set($$('#c-users input:checked').map((i) => i.value));
  const list = (directory || []).filter((u) => !q || u.email.includes(q) || (u.name || '').toLowerCase().includes(q));
  $('#c-users').replaceChildren(...list.map((u) =>
    el('label', { class: 'check' },
      el('input', { type: 'checkbox', value: u.email, checked: checked.has(u.email) }),
      ` ${u.name || u.email} `, el('span', { class: 'muted small' }, u.email))));
}

function updateTargetUi() {
  const t = $('input[name="c-target"]:checked').value;
  $('#c-groups').hidden = t !== 'groups';
  $('#c-users-wrap').hidden = t !== 'users';
}

async function sendMessage() {
  const text = $('#c-text').value.trim();
  const targetType = $('input[name="c-target"]:checked').value;
  let targets = [];
  if (targetType === 'groups') targets = $$('#c-groups input:checked').map((i) => i.value);
  if (targetType === 'users') targets = $$('#c-users input:checked').map((i) => i.value);
  if (!text && !attachments.length) return toast('請輸入訊息內容或附加檔案', true);
  if (targetType !== 'all' && !targets.length) return toast('請選擇接收對象', true);
  const priority = $('#c-priority').value;
  const who = targetType === 'all' ? '全體' : targetType === 'groups' ? targets.join('、') : `${targets.length} 位指定人員`;
  if (priority === 'urgent' && !confirm(`確定以「緊急」發送給 ${who}？\n緊急訊息會在所有對象電腦上立即跳出。`)) return;

  const btn = $('#btn-send');
  btn.disabled = true;
  $('#c-status').textContent = attachments.length ? `上傳 ${attachments.length} 個附件並傳送中，請稍候…` : '傳送中…';
  try {
    const fileTokens = attachments.map((f) => f.token);
    await run(() => window.api.send({ text, targetType, targets, priority, fileTokens }), `已發送給 ${who}`);
    attachments = [];
    renderAttachments();
    $('#c-text').value = '';
    $('#c-priority').value = 'normal';
    $('#c-status').textContent = '';
  } catch {
    $('#c-status').textContent = '傳送失敗，請再試一次';
  } finally {
    btn.disabled = false;
  }
}

/* ───────────────────────── 設定 ───────────────────────── */

const DAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

function quietRow(r) {
  const row = el('div', { class: 'quiet-row' },
    el('div', { class: 'days' }, DAY_NAMES.map((n, i) =>
      el('label', { class: 'day' }, el('input', { type: 'checkbox', value: i, checked: (r.days || []).includes(i) }), el('span', {}, n)))),
    el('input', { type: 'time', class: 'q-start', value: r.start || '08:00' }),
    el('span', {}, '～'),
    el('input', { type: 'time', class: 'q-end', value: r.end || '08:40' }),
    el('button', { class: 'btn small ghost', title: '移除', onclick: () => { row.remove(); settingsDirty = true; } }, '✕')
  );
  row.addEventListener('change', () => { settingsDirty = true; });
  return row;
}

function renderSettings() {
  if (!S || !S.settings) return;
  $('#quiet-list').replaceChildren(...S.settings.quietRanges.map(quietRow));
  $('#s-sound').checked = !!S.settings.sound;
  $('#s-autostart').checked = !!S.settings.autoStart;
  $('#s-tray').checked = S.settings.trayMode !== false;
  $('#s-close').value = S.settings.closeAction || 'ask';
  $('#s-account').textContent = S.user
    ? `${S.user.name}（${S.account}）・${roleLabel[S.user.role]}` + (S.user.groups.length ? '・群組：' + S.user.groups.join('、') : '')
    : S.account || '';
  $('#s-version').textContent = `版本 ${S.appVersion}`;
}

async function saveSettings() {
  const quietRanges = $$('#quiet-list .quiet-row').map((row) => ({
    days: Array.from(row.querySelectorAll('.days input:checked')).map((i) => Number(i.value)),
    start: row.querySelector('.q-start').value,
    end: row.querySelector('.q-end').value
  }));
  const bad = quietRanges.find((r) => !r.days.length || !r.start || !r.end || r.start >= r.end);
  if (bad) return toast('每個時段都要勾選星期，且結束時間要晚於開始時間', true);
  await run(() => window.api.saveSettings({
    quietRanges,
    sound: $('#s-sound').checked,
    autoStart: $('#s-autostart').checked,
    trayMode: $('#s-tray').checked,
    closeAction: $('#s-close').value
  }), '設定已儲存');
  settingsDirty = false;
}

/* ───────────────────────── 管理 ───────────────────────── */

function loadAdmin() {
  const sub = $('.subtab.active').dataset.sub;
  if (sub === 'users') loadAdminUsers(); else loadAdminMessages();
}

async function loadAdminUsers() {
  $('#a-status').textContent = '載入中…';
  try {
    adminUsers = await window.api.adminUsers();
    $('#a-status').textContent = `共 ${adminUsers.length} 人，待審核 ${adminUsers.filter((u) => u.status === 'pending').length} 人`;
    renderAdminUsers();
  } catch (e) {
    $('#a-status').textContent = e.message;
  }
}

function renderAdminUsers() {
  const q = $('#a-search').value.trim().toLowerCase();
  const f = $('#a-filter').value;
  const groups = (S.serverConfig && S.serverConfig.groups) || [];
  const order = { pending: 0, active: 1, disabled: 2 };
  const rows = adminUsers
    .filter((u) => (!f || u.status === f) && (!q || u.email.includes(q) || (u.name || '').toLowerCase().includes(q)))
    .sort((a, b) => order[a.status] - order[b.status] || a.email.localeCompare(b.email));

  $('#a-users').replaceChildren(...rows.map((u) => {
    const name = el('input', { value: u.name, class: 'a-name' });
    const roleSel = el('select', {}, ...['reader', 'poster', 'admin'].map((r) => el('option', { value: r, selected: u.role === r }, roleLabel[r])));
    const statusSel = el('select', {}, ...['pending', 'active', 'disabled'].map((s) => el('option', { value: s, selected: u.status === s }, statusLabel[s])));
    const extra = u.groups.filter((g) => !groups.includes(g));
    const groupBox = el('details', { class: 'groups-pick' },
      el('summary', {}, u.groups.length ? u.groups.join('、') : '（未設定）'),
      ...[...groups, ...extra].map((g) => el('label', { class: 'check' },
        el('input', { type: 'checkbox', value: g, checked: u.groups.includes(g) }), ' ' + g)));
    const save = el('button', {
      class: 'btn small primary',
      onclick: async () => {
        const updated = {
          email: u.email,
          name: name.value.trim(),
          role: roleSel.value,
          status: statusSel.value,
          groups: Array.from(groupBox.querySelectorAll('input:checked')).map((i) => i.value)
        };
        await run(() => window.api.adminUpdateUser(updated), `已更新 ${u.email}`);
        Object.assign(u, updated);
        renderAdminUsers();
      }
    }, '儲存');
    const approve = u.status === 'pending' ? el('button', {
      class: 'btn small',
      onclick: () => { statusSel.value = 'active'; save.click(); }
    }, '核准') : null;
    return el('tr', { class: 'st-' + u.status },
      el('td', {}, el('div', { class: 'small' }, u.email), name),
      el('td', {}, roleSel),
      el('td', {}, statusSel),
      el('td', {}, groupBox),
      el('td', { class: 'muted small' }, u.lastSeen ? fmtTime(u.lastSeen) : '—'),
      el('td', { class: 'nowrap' }, approve, ' ', save));
  }));
}

async function loadAdminMessages() {
  const box = $('#a-messages');
  box.replaceChildren(el('div', { class: 'empty' }, '載入中…'));
  try {
    const list = await window.api.adminMessages();
    box.replaceChildren(...(list.length ? list.map((m) => {
      const p = PRIORITY[m.priority] || PRIORITY.normal;
      return el('article', { class: `card ${p.cls}` + (m.forceDeleted ? ' removed' : '') },
        el('div', { class: 'card-head' },
          m.priority !== 'normal' ? el('span', { class: 'prio' }, p.label) : null,
          el('strong', {}, m.senderName || m.senderEmail),
          el('span', { class: 'muted small' }, fmtTime(m.createdAt)),
          el('span', { class: 'chip small' }, targetLabel(m)),
          m.forceDeleted ? el('span', { class: 'chip small danger' }, `已強制刪除（${m.forceDeletedBy}）`) : null),
        el('div', { class: 'card-body' }, linkify(m.text)),
        m.forceDeleted ? null : el('div', { class: 'card-actions' },
          el('button', { class: 'btn small danger', onclick: () => forceDelete(m) }, '強制刪除')));
    }) : [el('div', { class: 'empty' }, '沒有訊息')]));
  } catch (e) {
    box.replaceChildren(el('div', { class: 'empty' }, e.message));
  }
}

/* ───────────────────────── 事件綁定 ───────────────────────── */

$('#btn-signin').addEventListener('click', async () => {
  const btn = $('#btn-signin');
  btn.disabled = true;
  $('#login-msg').textContent = '已開啟瀏覽器，請在瀏覽器中完成 Google 登入…';
  try {
    render(await window.api.signIn());
  } catch (e) {
    $('#login-msg').textContent = e.message;
  } finally {
    btn.disabled = false;
  }
});

$('#btn-pending-refresh').addEventListener('click', () => run(() => window.api.pollNow()));
$('#btn-pending-signout').addEventListener('click', () => run(() => window.api.signOut()));
$('#btn-signout').addEventListener('click', () => {
  if (confirm('確定要登出？登出後這台電腦將不再接收訊息。')) run(() => window.api.signOut());
});

$$('.tab').forEach((b) => b.addEventListener('click', () => gotoTab(b.dataset.tab)));
$('#btn-readall').addEventListener('click', () => run(() => window.api.markAllRead()));
$('#btn-refresh').addEventListener('click', () => run(() => window.api.pollNow(), '已更新'));

$$('input[name="c-target"]').forEach((r) => r.addEventListener('change', updateTargetUi));
$('#c-user-search').addEventListener('input', renderUserPick);
$('#btn-send').addEventListener('click', sendMessage);
$('#btn-attach').addEventListener('click', pickFiles);

$('#btn-add-quiet').addEventListener('click', () => {
  $('#quiet-list').append(quietRow({ days: [1, 2, 3, 4, 5], start: '08:00', end: '08:40' }));
  settingsDirty = true;
});
$('#btn-save-settings').addEventListener('click', saveSettings);
['#s-sound', '#s-autostart', '#s-tray', '#s-close'].forEach((q) => $(q).addEventListener('change', () => { settingsDirty = true; }));

$$('.subtab').forEach((b) => b.addEventListener('click', () => {
  $$('.subtab').forEach((x) => x.classList.toggle('active', x === b));
  $('#admin-users').hidden = b.dataset.sub !== 'users';
  $('#admin-messages').hidden = b.dataset.sub !== 'messages';
  loadAdmin();
}));
$('#btn-admin-reload').addEventListener('click', loadAdmin);
$('#a-search').addEventListener('input', renderAdminUsers);
$('#a-filter').addEventListener('change', renderAdminUsers);

window.api.onState(render);
window.api.onGoto((tab) => { if (S && S.user && S.user.status === 'active') gotoTab(tab); });
window.api.getState().then(render);
