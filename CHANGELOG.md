# 更新紀錄

版本號規則：主版號.次版號.修訂號
- 主版號：架構重寫、資料格式不相容、需要轉換舊資料
- 次版號：新增功能或頁面
- 修訂號：修正錯誤、文字、樣式微調

## v0.3.2 — 2026-12-02
修正
- 儲存版本.cmd：從 GitHub 下載的新副本沒有設定作者名稱，git 拒絕存檔（Please tell me who you are）。現在會自動設定為 linyuchi58。
- 儲存版本.cmd：存檔或上傳失敗時會停下來顯示 FAILED，不再顯示 Done 誤導；沒有新修改時略過存檔。

影響檔案：儲存版本.cmd、app/package.json、VERSION、CHANGELOG.md、HANDOFF.md

## v0.3.1 — 2026-12-02
修正
- 後台 setup() 完成時不再跳出需要按「確定」的對話框。原本從 Apps Script 編輯器執行時，對話框出現在試算表分頁裡，編輯器會一直顯示「執行中」轉圈，看起來像當掉。
  現在改為在執行記錄寫出完成訊息，並在試算表右下角顯示幾秒鐘的提示。
- 說明：v0.3.0 的 git 標籤只包含程式部分；之後補上的「儲存版本.cmd」「搬到本機.cmd」與交接文件更新，併入本版記錄。

影響檔案：gas/Code.gs、app/package.json、VERSION、CHANGELOG.md、HANDOFF.md

## v0.3.0 — 2026-12-02
新增
- 傳送檔案（附件）：管理者與「可張貼」老師發送訊息時可附加檔案。
  - 每個檔案 10 MB 以內、一則訊息最多 3 個，保留 30 天後自動移到垃圾桶（可在 Config 的 maxFileMB、maxFiles、fileDays 調整）
  - 不能傳執行檔與腳本（exe、msi、bat、cmd、vbs、ps1、js 等），避免帳號被盜時散播病毒
  - 檔案存放在部署者雲端硬碟的「校園訊息通知_附件」資料夾，不使用公開分享連結；下載時後台會確認此人是收件對象
  - 收件人按下附件才下載（不自動下載，避免上課時間占用頻寬），存檔後自動打開所在資料夾
  - 可以只傳檔案、不寫文字
  - 通知卡片會顯示「附件 N 個」
  - 管理者強制刪除訊息時，附件一併刪除；上傳後沒送出的檔案隔天清除
- 後台 setup() 會補上 Messages 的 files 欄位、建立附件資料夾、建立每天凌晨 3 點的清理排程
- 工具：「儲存版本.cmd」雙擊即可依 VERSION 建立 git 存檔點、打標籤、上傳 GitHub
- 工具：「搬到本機.cmd」把專案從 Google 雲端硬碟改放到本機 %USERPROFILE%\Projects\school-notify（避免雲端同步損毀 git 紀錄）

部署注意
- 後台需要更新：貼上新版 gas/Code.gs → 執行一次 setup（同意雲端硬碟權限）→ 管理部署作業發佈新版本。
- 桌面程式需要更新到 v0.3.0 才看得到附件。舊版程式仍能收到附件訊息的文字，但看不到附件。

影響檔案：gas/Code.gs、app/src/main.js、app/src/api.js、app/src/preload.js、app/src/renderer/app.js、app/src/renderer/index.html、app/src/renderer/common.js、app/src/renderer/popup.js、app/src/renderer/style.css、app/package.json、README.md、CLAUDE.md、儲存版本.cmd、搬到本機.cmd

## v0.2.0 — 2026-12-02
新增
- 設定頁新增「常駐在右下角系統匣」選項。關掉後不顯示系統匣圖示，程式改為縮小在工作列。
- 按視窗右上角 ✕ 時跳出詢問：「縮小待命」或「結束程式」，可勾選「記住我的選擇」。
- 設定頁新增「按視窗右上角 ✕ 時」選項：每次詢問／縮小待命／結束程式。

修正
- 沒有設定檔時，關閉視窗會真的結束程式，不再留在背景看不到。
- 打包流程：預先準備 winCodeSign 工具，一般帳號（沒有建立符號連結權限）也能產生 Setup 安裝檔。
- 打包失敗時會明確報錯，並把紀錄存成 build-log.txt。

新增檔案
- 打包安裝檔.cmd：雙擊即可打包，安裝檔放在 installer 資料夾。
- CLAUDE.md、VERSION、CHANGELOG.md、HANDOFF.md：版本與交接紀錄。

影響檔案：app/src/main.js、app/src/store.js、app/src/renderer/index.html、app/src/renderer/app.js、app/package.json、dev.ps1、.gitignore

## v0.1.0 — 2026-12-01
- 第一版：Google 登入、角色與審核、發送訊息（全體／群組／指定人員）、重要程度、通知卡片、靜音時段與閃爍小圖示、延後與指定時間提醒、刪除與還原、強制刪除、開機自動啟動、自動更新。
