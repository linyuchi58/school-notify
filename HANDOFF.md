# 交接狀態

最後更新：2026-12-04　目前版本：v0.18.0（未發佈；不需要更新後台）。✔ v0.17.0 已於 2026-12-04 22:02 發佈。v0.15.7 已於 15:24 發佈。✔ v0.15.5 已於 2026-12-04 14:49 發佈到 GitHub Releases。v0.15.2 已發佈到 GitHub Releases；v0.15.3 已 commit／tag 但安裝檔與 Release 沒做出來（原因不明）；v0.15.4 發佈時 git push 被誤判失敗（沒有 Release）；v0.15.5 待發佈。⚠ v0.15.2 修正「黃色大畫面蓋住整個螢幕」，請盡快發佈。v0.10.0 已有 tag 與安裝檔，請到 GitHub Releases 確認是否已發佈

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
- v0.18.0 自訂群組（mygroups.js；store.data.myGroups；發送時以 targetType users 送出）。瀏覽器模擬測試通過
- v0.17.0 回覆按鈕（知道囉／馬上到／下課後處理；要／不要／電話討論）、選項調查模式、我發送的回覆統計與依選項名單、預約發送（可取消）。瀏覽器模擬與後台模擬試算表測試通過，尚未在 Windows 實測
- v0.16.0 刪除使用者、管理頁分頁（含新的「系統設定」：自訂程式名稱與圖示，全校同步）、訊息框常用符號列、左下角版本號（有新版閃爍）與開發者署名。已在瀏覽器模擬確認畫面；系統匣自訂圖示與紅點尚未在 Windows 實測
- v0.15.7 修正有未讀時每 10 秒出現視窗縮小動畫（updateTaskbar 排除已縮小的視窗）
- v0.15.6 下載頁每次都向 GitHub 查最新版（原本記住 1 小時）
- v0.15.5 改由 publish.ps1 的 Start-Transcript 記錄 publish-log.txt（v0.15.4 的 Tee-Object 寫法會讓 git push 被當成錯誤）
- v0.15.4 發佈新版.cmd 會把過程存到 publish-log.txt（有問題，已在 v0.15.5 改掉）
- v0.15.3 登入等待中可「取消，重新登入」與「重新開啟登入頁」（auth.js 的 pending／cancelSignIn／reopenSignIn）
- v0.15.2 修正左上角黃色閃爍小圖示被撐成整個螢幕、關不掉（尺寸鎖定 44×44＋自動校正＋點了先收起）；通知卡片同樣加尺寸保護
- v0.15.1 修正 v0.15.0 打包失敗（installer.nsh 不能用 ${GetProcessInfo}）；已用 electron-builder 真正的範本編譯測試通過
- v0.15.0 安裝檔自動強制關閉舊版（app/build/installer.nsh，已在 Linux 用 makensis 編譯測試過語法，尚未在 Windows 實測）；更新提醒視窗簡化為兩步；下載頁新增三種關閉程式的方法
- v0.14.1 「＋」改為「＋頁籤」避免誤用、頁籤右鍵可改名或刪除；左下角小字「⏻ 結束程式」（3 秒內沒結束就強制關閉）
- v0.14.0 常用詞頁籤（教師、學生、地點、班級，可自行增刪修改，班級內建 30 班）取代常用名單；指定人員列出全校名單（一列 8 人、筆畫排序）；全校名單背景每 30 分鐘更新＋立即更新按鈕；下載頁新增「智慧型應用程式控制」關閉教學（8 張照片）。已在瀏覽器模擬環境截圖確認；後台不需更新
- v0.13.0 所有訊息只保留最近 3 天：後台每天凌晨刪除試算表裡更舊的訊息，桌面程式也移除本機超過 3 天的訊息（含已刪除區）；附件也只留 3 天；後台需更新並執行 setup
- v0.12.0 通知有效到（截止時間：下一節課的上課前等）、過期變灰停止提醒、已處理不用再通知、改發給還沒按的人、管理者設定全校上課時間；後台需更新
- v0.11.0 螢幕鎖定時聲音提醒（每 10 分鐘、最多 5 次；即時通知＝引導音樂＋「有新訊息通知」）、已按「知道了」名單與再提醒、工作列紅色數字與閃動；後台需更新
- v0.10.0 即時通知語音：10 秒引導音樂＋中文朗讀，卡片上「關閉語音」大按鈕（倒數），設定可關閉
- v0.9.0 「緊急」改名「即時通知」：螢幕正中央最上層、亮黃底、32px 大字，顯示期間持續確保在最上層
- v0.8.0 可張貼者強制刪除自己的訊息＋「我發送的」分頁、附件點一下直接開啟（含通知卡片）、常用訊息填寫表（記住班級等）、補回另存附件

## 進行中／待辦
- [ ] 後台更新到 v0.13.0：貼上 gas/Code.gs → 執行一次 setup（會把 Config 的 messageDays、fileDays 改成 3，並立刻刪除超過 3 天的舊訊息）→ 管理部署作業發佈新版本（含 v0.8.0、v0.11.0、v0.12.0 的後台變更）
- [ ] 管理者到「管理 → 上課時間」依學校作息修改並儲存（目前為預設值）
- [ ] 實際測試 v0.11.0：①鎖定螢幕（Win+L）後從另一台發訊息，確認聲音與 10 分鐘重複；解鎖後跳卡片 ②「我發送的」看名單、再提醒 ③常駐右下角時工作列按鈕、紅色數字、閃動、全部已讀後消失
- [ ] 實際測試 v0.12.0：發送時選截止時間（下一節課、自訂滑桿）、過期後收件端變灰不再跳出、已處理、改發給還沒按的人、上課時間設定
- [ ] 使用者測試時誤建了「王小名」「王大名」兩個頁籤：在頁籤上按右鍵 → 刪除這個頁籤（存在本機 data.json，程式無法遠端清）
- [ ] 實際測試 v0.15.0 安裝檔：舊版開著（縮在右下角）時直接雙擊新安裝檔，確認會自動關閉並裝好；打包若出現 installer.nsh 相關錯誤，把錯誤訊息給 Claude
- [ ] 盡快發佈 v0.15.2（黃色大畫面問題）；確認原因：何時發生（上課時段、螢幕休眠醒來後？）、哪幾台電腦、Windows 縮放比例
- [ ] 實際測試 v0.15.3：登出後按登入，關掉瀏覽器分頁 → 按「取消，重新登入」→ 再登入成功
- [x] v0.15.5 已發佈
- [x] v0.15.7 已發佈
- [ ] 把 gas/Code.gs 貼到 Apps Script 並「部署 → 管理部署 → 編輯 → 新版本」（v0.16.0 的刪除使用者、系統設定需要）
- [ ] 測試 v0.16.0 後發佈
- [x] 使用者選了 A（快速回覆／選項調查）與 D（預約發送；不要定時提醒）→ v0.17.0 完成
- [ ] 其他候選（未決定）：B 依班級找導師、C 空堂老師、E 防災回報、F 每日早晨摘要
- [x] v0.15.2 已發佈（含黃色大畫面修正）：測試後雙擊「發佈新版.cmd」（下載頁的智慧型應用程式控制說明也要 push 後才會出現在網頁上）
- [ ] 實際測試 v0.14.0：發送頁「指定人員」名單排列與勾選、「立即更新名單」；常用詞點選、選取【】後點詞取代、新增／整頁編輯／刪除頁籤、還原內建詞
- [ ] 實際測試 v0.13.0：後台執行 setup 後，到試算表 Messages 確認只剩 3 天內的訊息；AuditLog 會有一筆 cleanupMessages 紀錄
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
- 自訂群組只存在本機（換電腦不會跟著走，也不會同步到後台）；若之後要跨電腦同步，需要在後台新增個人設定的儲存。
- 回覆：store.state[id].answer 記本機選的回覆，pendingAcks 有它就會連同 answers 送出；預設類型（ack）點卡片看過＝已讀但沒有 answer（統計顯示「看過，沒有點選」）。
- 預約發送：createdAt＝預約時間；後台 poll_ 不回傳 createdAt 在未來的訊息；checkScheduledDue_ 用 nextDue 在時間到時 bumpVersion_。取消預約＝forceDelete。
- 自訂圖示存在 Config 的 appLogo（data URL，上限 40000 字）；nativeImage 只支援 PNG／JPEG，所以桌面端只會上傳這兩種。
- 主視窗標題由 main.js 管理（page-title-updated 已攔下），網頁的 document.title 只影響開發者工具。
- 不要用 *>&1 重新導向執行 publish.ps1：git push 會把正常訊息寫到錯誤輸出，在 $ErrorActionPreference='Stop' 下會被當成錯誤中斷。
- 左上角小圖示（flasherWin）曾被 Windows 撐成整個螢幕；main.js 的 fixFlasherBounds 鎖定 44×44，fixPopupBounds 鎖定卡片大小。不要移除這些保護。真正觸發原因尚未確認（推測與螢幕休眠醒來或縮放比例改變有關）。
- 安裝時自動關閉舊版靠 app/build/installer.nsh 的 customCheckAppRunning（taskkill /F /T /IM 校園訊息通知.exe；不可使用 ${GetProcessInfo} 或 $pid，自訂巨集時 electron-builder 不會載入它們）；強制關閉時最後 0.3 秒內的設定變更可能沒存到。
- 常用詞存在本機 data.json 的 wordTabs；全校名單快取存在 data.json 的 directory（{ at, users }），換帳號時清除。只有管理者與可張貼者會在背景抓名單。
- 筆畫排序用 Intl.Collator('zh-Hant-TW-u-co-stroke')；名字超過 4 個字只顯示前 4 個（app.js 的 shortName）。
- 舊的常用名單（data.json 的 lists）已不再顯示，資料保留沒刪；fav:lists 處理程式也還在。
- 截止時間以各台電腦的時鐘判斷；電腦時間不準會提早或延後停止提醒。
- 「找人廣播」判斷：內建常用訊息 builtin-1～4、16、17，或自訂訊息以「請【」開頭且含「到」或「回電」（app.js 的 isFindPerson）。
- 「下一節課的上課前」＝現在之後（至少 1 分鐘）最近一節的上課時間；週五最後一節後會是下週一第一節。課表存在後台 Config 的 schedule（JSON）。
- 鎖定偵測用 Electron powerMonitor 的 lock-screen／unlock-screen 事件，並每 5 秒用 getSystemIdleState 補強；電腦睡眠時無法提醒。
- 工作列閃動用 flashFrame：閃 8 秒後停止，每 5 分鐘或有新未讀時再閃；紅色數字為程式繪製的 overlay icon。
- 已讀名單：Acks 工作表；「總數」= 已啟用且看得到該訊息的使用者（不含發訊者）加上已按但不在名單的人。快取 10 分鐘，有人按時清除。
- 發佈用的 GitHub 權杖加密存在 %APPDATA%\school-notify-publish\github-token.dat（DPAPI，只有該 Windows 使用者能解開）；換電腦要重新輸入。
- 新版提醒：GitHub 查詢用 api.github.com/repos/linyuchi58/school-notify/releases/latest（repo 需公開、且要有發佈的 Release）；查不到時只看後台 Config。
- 常用訊息與常用名單只存在本機（data.json），不會跨電腦同步；若需要全校共用範本，未來可改存到後台。
- 看圖視窗的標記不會存回雲端，只影響複製與下載的結果；GIF 動圖在標註模式下只顯示第一格。
- 附件透過 GAS 以 base64 傳輸，10 MB 檔案約 13 MB；上傳與下載逾時 3 分鐘。附件下載後在記憶體暫存最近 5 個。
- 訊息保留上限寫死在程式：Code.gs 的 KEEP_DAYS 與 store.js 的 KEEP_DAYS（都是 3）。Config 的 messageDays 只能調得更短；要放寬必須兩處一起改。
- 每天凌晨 3 點的 cleanupFiles 觸發器同時做三件事：刪舊訊息（cleanupMessages_，會重寫 Messages 工作表並刪多餘空白列）、附件移到垃圾桶、刪舊的「知道了」紀錄。
- 附件存在部署者雲端硬碟「校園訊息通知_附件」資料夾，每天凌晨 3 點清理；保留天數由 Config 的 fileDays 控制（不超過訊息保留天數）。
- 打包時 winCodeSign 需要符號連結權限，dev.ps1 已改為預先解壓並略過 darwin 資料夾。
- 安裝檔包含 app/config.json，不要公開分享。
- 修改 gas/Code.gs 後要到 Apps Script「管理部署作業」發佈新版本才生效。
- Electron 啟動時出現 safeStorage deprecated 的英文提醒，不影響使用。
