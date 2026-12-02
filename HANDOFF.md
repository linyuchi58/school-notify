# 交接狀態

最後更新：2026-12-02　目前版本：v0.10.0（尚未 commit／發佈；GitHub Release 最新為 v0.7.1）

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
- v0.3.0 附件（10 MB、最多 3 個、保留 30 天、可張貼老師可傳、擋執行檔、點了才下載）
- v0.3.1 setup() 不再用會卡住的 alert
- v0.3.2 儲存版本.cmd 自動設定作者名稱、失敗時明確提示（已 commit、tag v0.3.2、push）
- v0.4.0 圖片看圖視窗（紅筆／螢光筆／橡皮擦／複製／下載）、訊息複製鈕、發送頁常用區（常用訊息＋常用名單、24 則內建廣播範本、【】填空與 Tab 跳位）
  - 已在瀏覽器模擬環境測過：套用範本、Tab 跳【】、置頂、存名單與套用、看圖標註、複製與下載呼叫；尚未在真正的 Electron 程式中測試

- v0.5.0 我的分機（設定頁輸入，訊息上醒目顯示）；後台需更新
- v0.6.0 通知卡片與收件匣重新設計（類型色彩標題列、頭像、分機、篩選、日期分組、檔案方塊）；已在瀏覽器模擬環境截圖確認
- v0.7.0 新版本檢查與更新提醒視窗（後台 Config 或 GitHub Releases；引導先從系統匣結束程式再安裝）
- v0.7.1 「發佈新版.cmd」一鍵發佈到 GitHub Releases（publish.ps1）
- v0.7.2 中文下載頁 docs/index.html（GitHub Pages：https://linyuchi58.github.io/school-notify/）
- v0.10.0 即時通知語音：10 秒引導音樂＋中文朗讀，卡片上「關閉語音」大按鈕（倒數），設定可關閉
- v0.9.0 「緊急」改名「即時通知」：螢幕正中央最上層、亮黃底、32px 大字，顯示期間持續確保在最上層
- v0.8.0 可張貼者強制刪除自己的訊息＋「我發送的」分頁、附件點一下直接開啟（含通知卡片）、常用訊息填寫表（記住班級等）、補回另存附件

## 進行中／待辦
- [ ] 後台更新到 v0.8.0：貼上 gas/Code.gs → 管理部署作業發佈新版本（可張貼者強制刪除、我發送的）
- [ ] 試用 v0.10.0 後雙擊「發佈新版.cmd」發佈（請實際測試即時通知的音樂、朗讀與關閉語音）（v0.6.0～v0.7.x 的非圖片附件無法另存，建議盡快發佈）
- [x] v0.7.2 已 commit、push（中文下載頁已上線）
- [ ] 後台更新到 v0.5.0：貼上 gas/Code.gs → 執行 setup → 發佈新版本
- [ ] 實際測試 v0.4.0（雙擊「啟動校園飛鴿.cmd」）：開圖片附件並標註、複製後貼到 Word、下載；訊息複製鈕；常用區各功能
- [ ] 確認後台 v0.3.0 已部署新版本（setup 已執行；需確認「管理部署作業」已發佈新版本），附件功能才能用
- [ ] 把 G: 上的 school-notify 改名為 school-notify_舊
- [ ] 另一台電腦執行一次「搬到本機.cmd」
- [ ] 打包 v0.4.0 安裝檔並到其他電腦測試

- [x] 「發佈新版.cmd」已於 2026-12-02 12:30 成功發佈 v0.7.1（權杖已存在 pc11406）
- [ ] 已安裝舊版的老師電腦需手動安裝一次 v0.7.1（給老師的網址：https://linyuchi58.github.io/school-notify/），之後才會自動提醒
- [ ] 下次改程式：先把 VERSION 與 app/package.json 加一號，再雙擊「發佈新版.cmd」

## 已知問題／注意事項
- 發佈用的 GitHub 權杖加密存在 %APPDATA%\school-notify-publish\github-token.dat（DPAPI，只有該 Windows 使用者能解開）；換電腦要重新輸入。
- 新版提醒：GitHub 查詢用 api.github.com/repos/linyuchi58/school-notify/releases/latest（repo 需公開、且要有發佈的 Release）；查不到時只看後台 Config。
- 常用訊息與常用名單只存在本機（data.json），不會跨電腦同步；若需要全校共用範本，未來可改存到後台。
- 看圖視窗的標記不會存回雲端，只影響複製與下載的結果；GIF 動圖在標註模式下只顯示第一格。
- 附件透過 GAS 以 base64 傳輸，10 MB 檔案約 13 MB；上傳與下載逾時 3 分鐘。附件下載後在記憶體暫存最近 5 個。
- 附件存在部署者雲端硬碟「校園訊息通知_附件」資料夾，每天凌晨 3 點清理；保留天數由 Config 的 fileDays 控制。
- 打包時 winCodeSign 需要符號連結權限，dev.ps1 已改為預先解壓並略過 darwin 資料夾。
- 安裝檔包含 app/config.json，不要公開分享。
- 修改 gas/Code.gs 後要到 Apps Script「管理部署作業」發佈新版本才生效。
- Electron 啟動時出現 safeStorage deprecated 的英文提醒，不影響使用。
