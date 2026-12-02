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
  pollNow: () => call('poll:now'),
  markRead: (id) => call('msg:read', id),
  markAllRead: () => call('msg:readAll'),
  deleteMsg: (id) => call('msg:delete', id),
  restoreMsg: (id) => call('msg:restore', id),
  remind: (id, at) => call('msg:remind', id, at),
  send: (payload) => call('msg:send', payload),
  pickFiles: () => call('file:pick'),
  forgetFile: (token) => call('file:forget', token),
  downloadFile: (msgId, fileId) => call('file:download', msgId, fileId),
  directory: () => call('directory'),
  adminUsers: () => call('admin:users'),
  adminUpdateUser: (u) => call('admin:updateUser', u),
  adminMessages: () => call('admin:messages'),
  forceDelete: (id) => call('admin:forceDelete', id),
  saveSettings: (s) => call('settings:save', s),
  openExternal: (url) => call('open:external', url),
  openMain: (tab) => call('open:main', tab),
  closePopup: () => call('popup:close'),
  onState: listen('state'),
  onGoto: listen('goto'),
  onPopup: listen('popup'),
  onFlasher: listen('flasher')
});
