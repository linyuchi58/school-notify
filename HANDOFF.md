# 交接狀態

最後更新：2026-12-02　目前版本：v0.3.0（v0.2.0、v0.3.0 都尚未 git commit，見「待辦」）

## 專案概要
「校園飛鴿」= 校園訊息通知桌面程式（Electron），後台是 Google Apps Script 搭配 Google 試算表。
- 程式碼：app/src；後台：gas/Code.gs；說明：README.md
- 原始碼目前還在 Google 雲端硬碟（G:），正在搬到本機 %USERPROFILE%\Projects\school-notify（見待辦）。
- dev.ps1 會先把 app 同步到 %LOCALAPPDATA%\school-notify-dev 再執行（原本是因為 G: 不能裝 npm 套件；搬到本機後仍可照用）。
- 開發測試：雙擊「啟動校園飛鴿.cmd」；打包：雙擊「打包安裝檔.cmd」→ 安裝檔在 installer 資料夾。
- GitHub：linyuchi58/school-notify（發佈安裝檔與自動更新用）。

## 已完成
- v0.1.0 第一版功能
- v0.2.0 系統匣常駐選項、按 ✕ 詢問縮小待命或結束
- v0.3.0 附件（10 MB、最多 3 個、保留 30 天、可張貼老師可傳、擋執行檔、點了才下載）

## 進行中／待辦
- [ ] 後台更新 v0.3.0：貼上 gas/Code.gs → 執行 setup（同意雲端硬碟權限）→ 管理部署作業發佈新版本
- [ ] git commit 與打 tag：v0.2.0 和 v0.3.0 的修改尚未 commit，雙擊「儲存版本.cmd」會合併存成 v0.3.0。
- [ ] 搬家：雙擊「儲存版本.cmd」→ 雙擊「搬到本機.cmd」→ 之後改用 %USERPROFILE%\Projects\school-notify；
      確認新位置能啟動、能打包後，把 G: 的 school-notify 改名為 school-notify_舊。
      Claude 對話要改連新資料夾（桌面版「+」→ Add folder）。另一台電腦也執行一次「搬到本機.cmd」。
- [ ] 重新打包 v0.3.0 安裝檔，到其他電腦測試：系統匣選項、按 ✕ 詢問、上傳與下載附件、擋 .exe、超過 10 MB 的提示

## 已知問題／注意事項
- 附件透過 GAS 以 base64 傳輸，10 MB 檔案約 13 MB 傳輸量；上傳與下載逾時設為 3 分鐘。
- 附件存在部署者（管理者）雲端硬碟，會占用其空間；保留天數由 Config 的 fileDays 控制。
- 打包時 electron-builder 解壓 winCodeSign 需要符號連結權限，dev.ps1 已改為預先解壓並略過 darwin 資料夾。
- 安裝檔會包含 app/config.json（後台網址與 Google 登入設定），不要公開分享安裝檔。
- 修改 gas/Code.gs 後，要到 Apps Script「管理部署作業」發佈新版本才會生效。
