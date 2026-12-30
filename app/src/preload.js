// 畫面與主程式之間的安全橋接
const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.result;
}

const listen = (channel) => (cb) => {
  const fn = (_e, data) => cb(data);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('api', {
  getState: () => call('state:get'),
  signIn: () => call('auth:signIn'),
  signOut: () => call('auth:signOut'),
  cancelSignIn: () => call('auth:cancel'),
  reopenSignIn: () => call('auth:reopen'),
  pollNow: () => call('poll:now'),
  markRead: (id) => call('msg:read', id),
  markAllRead: () => call('msg:readAll'),
  answer: (id, answer) => call('msg:answer', id, answer),
  deleteMsg: (id) => call('msg:delete', id),
  restoreMsg: (id) => call('msg:restore', id),
  remind: (id, at) => call('msg:remind', id, at),
  send: (payload) => call('msg:send', payload),
  pickFiles: () => call('file:pick'),
  forgetFile: (token) => call('file:forget', token),
  downloadFile: (msgId, fileId) => call('file:download', msgId, fileId),
  viewFile: (msgId, fileId) => call('file:view', msgId, fileId),
  viewerCopy: (pngDataUrl) => call('viewer:copy', pngDataUrl),
  viewerSave: (msgId, fileId, pngDataUrl) => call('viewer:save', msgId, fileId, pngDataUrl),
  copyText: (text) => call('clip:text', text),
  setExt: (ext) => call('me:setExt', ext),
  checkUpdate: () => call('update:check'),
  updateAction: (action, version) => call('update:action', action, version),
  saveTemplates: (list) => call('fav:templates', list),
  saveLists: (list) => call('fav:lists', list),
  restoreBuiltins: () => call('fav:restoreBuiltins'),
  directory: () => call('directory'),
  refreshDirectory: () => call('directory:refresh'),
  saveWordTabs: (tabs) => call('fav:wordTabs', tabs),
  saveMyGroups: (groups) => call('fav:myGroups', groups),
  restoreWordTabs: () => call('fav:restoreWordTabs'),
  adminUsers: () => call('admin:users'),
  adminUpdateUser: (u) => call('admin:updateUser', u),
  adminDeleteUser: (email) => call('admin:deleteUser', email),
  pendingApprove: (email, role) => call('pending:approve', email, role),
  pendingAction: (action) => call('pending:action', action),
  setBranding: (b) => call('admin:setBranding', b),
  adminMessages: () => call('admin:messages'),
  mySent: () => call('msg:mySent'),
  ackStatus: (id) => call('msg:ackStatus', id),
  nudge: (id) => call('msg:nudge', id),
  closeMsg: (id) => call('msg:close', id),
  setSchedule: (schedule) => call('admin:setSchedule', schedule),
  openFile: (msgId, fileId) => call('file:open', msgId, fileId),
  forceDelete: (id) => call('admin:forceDelete', id),
  saveSettings: (s) => call('settings:save', s),
  openExternal: (url) => call('open:external', url),
  openMain: (tab) => call('open:main', tab),
  flasherClick: () => call('flasher:click'),
  closePopup: () => call('popup:close'),
  quitApp: () => call('app:quit'),
  onState: listen('state'),
  onGoto: listen('goto'),
  onPopup: listen('popup'),
  onFlasher: listen('flasher'),
  onSound: listen('sound'),
  onViewer: listen('viewer'),
  onUpdate: listen('update'),
  onDirectory: listen('directory'),
  onPending: listen('pending')
});
