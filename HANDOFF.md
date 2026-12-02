# 交接狀態

最後更新：2026-12-02　目前版本：v0.3.2（尚未 git commit，見待辦）

## 專案概要
「校園飛鴿」= 校園訊息通知桌面程式（Electron），後台是 Google Apps Script 搭配 Google 試算表。
- 專案位置：C:\Users\ok\Projects\school-notify（各電腦皆為 %USERPROFILE%\Projects\school-notify，從 GitHub clone）
- G: 上的舊資料夾已不再使用（待改名為 school-notify_舊）
- 程式碼：app/src；後台：gas/Code.gs；說明：README.md
- 開發測試：雙擊「啟動校園飛鴿.cmd」；打包：雙擊「打包安裝檔.cmd」→ installer 資料夾
- 存版本並上傳 GitHub：雙擊「儲存版本.cmd」（依 VERSION 建 commit 與 tag）
- 換電腦前抓最新版：在那台電腦雙擊「搬到本機.cmd」或在專案資料夾執行 git pull
- GitHub：linyuchi58/school-notify

## 已完成
- v0.1.0 第一版功能
- v0.2.0 系統匣常駐選項、按 ✕ 詢問縮小待命或結束
- v0.3.0 附件（10 MB、最多 3 個、保留 30 天、可張貼老師可傳、擋執行檔、點了才下載）；已 commit、tag v0.3.0、push
- 專案已搬到本機 C:\Users\ok\Projects\school-notify
- v0.3.1 setup() 不再用會卡住的 alert
- v0.3.2 儲存版本.cmd 自動設定作者名稱、失敗時明確提示

## 進行中／待辦
- [ ] v0.3.1、v0.3.2 尚未 commit：雙擊「儲存版本.cmd」（會存成 v0.3.2；v0.3.1 第一次存檔因缺作者名稱失敗，沒有建立標籤）
- [ ] 後台更新：把 gas/Code.gs（v0.3.1）貼到 Apps Script → 執行 setup（同意雲端硬碟權限）→ 管理部署作業發佈新版本
      （使用者 10:20 左右執行 v0.3.0 的 setup 時，因 alert 對話框一直顯示轉圈；需確認 Users/Config/附件資料夾/觸發條件是否都已建立）
- [ ] 把 G: 上的 school-notify 改名為 school-notify_舊
- [ ] 另一台電腦執行一次「搬到本機.cmd」
- [ ] 打包 v0.3.1 安裝檔並到其他電腦測試：系統匣選項、按 ✕ 詢問、附件上傳下載、擋 .exe、超過 10 MB 提示

## 已知問題／注意事項
- 附件透過 GAS 以 base64 傳輸，10 MB 檔案約 13 MB；上傳與下載逾時 3 分鐘。
- 附件存在部署者雲端硬碟「校園訊息通知_附件」資料夾，每天凌晨 3 點清理；保留天數由 Config 的 fileDays 控制。
- 打包時 winCodeSign 需要符號連結權限，dev.ps1 已改為預先解壓並略過 darwin 資料夾。
- 安裝檔包含 app/config.json，不要公開分享。
- 修改 gas/Code.gs 後要到 Apps Script「管理部署作業」發佈新版本才生效。
- Electron 啟動時出現 safeStorage deprecated 的英文提醒，不影響使用。
