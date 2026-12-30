# 更新紀錄

版本號規則：主版號.次版號.修訂號
- 主版號：架構重寫、資料格式不相容、需要轉換舊資料
- 次版號：新增功能或頁面
- 修訂號：修正錯誤、文字、樣式微調

## v0.19.0 — 2026-12-30
新增
- 有新使用者登入、等待審核時，管理者的電腦會主動跳出對話框（螢幕中央、最上層、有提示音），不用自己去管理頁查看
  - 對話框列出姓名與 email，可選角色後直接按「核准」；「前往管理頁」可設定群組、刪除或停用；全部處理完會自動關閉
  - 按「1 小時後再提醒」或 ✕：1 小時後仍有人待審核就再跳一次；期間若又有新的人登入，會立刻跳出
  - 靜音時段與螢幕鎖定時不跳，結束後才跳；跳出時不搶走鍵盤，避免打字時誤按
  - 所有管理者的電腦都會跳；其中一人處理後，其他人的對話框自動更新或關閉。核准前會先確認最新狀態，不會蓋掉別人已設定的角色
為什麼：使用者要求；原本新老師登入後，管理者不會知道，要對方另外通知
測試：用真正的 Electron 程式（Linux）加模擬後台測試 21 項通過；尚未在 Windows 與真正的後台實測
後台：這個功能不需要更新（用原有的 adminListUsers、adminUpdateUser）；但 v0.18.1 的後台修正若還沒貼上，仍需要更新
影響檔案：app/src/pending.js（新）、app/src/renderer/pending.html（新）、app/src/renderer/pending.js（新）、app/src/main.js、app/src/preload.js、app/src/renderer/app.js、README.md、app/package.json、VERSION、HANDOFF.md

## v0.18.1 — 2026-12-30
修正（只改後台）
- 選項調查的選項若是「12/25」「10:30」「=…」這類文字，試算表會自動改成日期時間或公式，造成回覆統計對不起來（顯示 0 人）。現在一律以純文字保存；訊息內容、收件對象、發送者姓名與分機（例如「012」）也一併處理
- 預約發送的附件：原本從「上傳那天」起算 3 天就刪，預約超過 3 天後的訊息，送出時附件已經不見。改為從訊息送出的時間起算
- 每天凌晨清理重寫工作表時，保留文字格式
測試：模擬試算表比對修正前後，修正前會出錯、修正後正常；尚未在真正的試算表上實測
後台：需要更新（貼上 gas/Code.gs 並發佈新版本；不需要重跑 setup）
桌面程式：沒有變動，老師電腦不需要重新安裝
影響檔案：gas/Code.gs、app/package.json、VERSION、CHANGELOG.md、HANDOFF.md

## v0.18.0 — 2026-12-04
新增
- 自訂群組（每位老師自己的收件名單，只存在自己電腦的 data.json，別人看不到；發送時等於「指定人員」）
  - 發送頁「接收對象」新增第四種「自訂群組」：點一個群組，下方列出成員（依筆畫）供確認；取消勾選＝這次不寄給他（不會改動群組）；已不在全校名單的人以刪除線顯示、不會寄送
  - 「指定人員」下方、「立即更新名單」左邊新增「＋ 將選取的人員加入自訂群組」：輸入新名稱＝建立新群組；選既有名稱＝把勾選的人加進去（原成員保留）；可按「放棄」
  - 右側「常用詞」下方新增「👥 自訂群組」區塊（有群組才出現）：點群組名稱＝改用這個群組發送；✎＝改名稱、從全校名單勾選或移除成員；✕＝刪除群組；「＋ 新增」可建立空群組再勾選成員；上方搜尋框也能找群組或成員
後台：不需要更新
影響檔案：app/src/renderer/mygroups.js（新）、app/src/renderer/app.js、app/src/renderer/fav.js、app/src/renderer/index.html、app/src/renderer/style.css、app/src/main.js、app/src/store.js、app/src/preload.js、README.md、app/package.json、VERSION

## v0.17.0 — 2026-12-04
新增
- 回覆按鈕取代「知道了」：通知卡片與收件匣都改成可點選的回覆按鈕（同一色系，第一個最大）
  - 預設：「✓ 知道囉」（最大、Enter 鍵）／🏃 馬上到／🕘 下課後處理
  - 發送時可改成：👍 要／👎 不要／📞 電話討論
  - 回覆後顯示「✔ 你回覆了：…」，可按「更改」重選（過期後不能改）
- 發送頁新增「💬 一般訊息／📊 選項調查」切換：選項調查時，訊息框變成「調查的標題說明」，下方出現選項一～四的輸入欄（可新增到 10 個、可移除；空白與重複的自動略過）；收件人只看到這些選項按鈕（①②③…）
- 我發送的：每則訊息顯示各回覆選項的人數長條圖，以及「已回覆／只看過沒點／還沒看」人數；「👥 回覆名單」依選項依序列出回覆者與時間、「👀 看過，沒有點選」、「⏳ 還沒看」
  - 要不要、調查類的「再提醒」與「改發給…」包含看過但還沒回覆的人；「改發給…」會沿用原本的回覆方式與選項
- 預約發送：發送頁「發送時間」可選「⏰ 預約時間」（1 分鐘後～30 天內；晚上 6 點後預設明天 7:50），送出鈕變「⏰ 預約送出」；「通知有效到」的各選項改從預約時間起算
  - 我發送的：預約中的訊息以虛線框顯示「⏰ 預約 … 發送」，可「✕ 取消預約」；送出後保留「⏰ 預約發送」標籤
  - 後台：時間到時自動換版本號（Script Properties 的 nextDue），各電腦約 20 秒內收到
後台：需要更新
  - Messages 新增欄位 reply（回覆設定 JSON；預設類型留白）、postedAt（實際建立時間）；預約訊息的 createdAt＝預約時間，poll 不回傳還沒到時間的訊息
  - Acks 新增欄位 answer；ack 接受 answers（id → 回覆），可更改；poll 回傳 myAnswers；mySent／adminMessages 的 ack 加 answered、counts；ackStatus 的 acked 加 answer，並回傳 reply
  - 已用模擬試算表測過：選項去重、回覆更改、非選項的回覆不記、預約時間到才出現並換版本號
影響檔案：gas/Code.gs、app/src/main.js、app/src/store.js、app/src/preload.js、app/src/renderer/app.js、app/src/renderer/common.js、app/src/renderer/popup.js、app/src/renderer/popup.html、app/src/renderer/index.html、app/src/renderer/style.css、README.md、app/package.json、VERSION

## v0.16.0 — 2026-12-04
新增
- 管理 → 使用者名單：每一列新增「刪除」（不能刪自己、也不能刪 Config 的 adminEmails 固定管理者）。刪除後若對方又登入，會重新出現在待審核（自動核准網域則直接啟用）；要禁止使用請用「已停用」
- 管理頁上方按鈕改成分頁樣式：👥 使用者名單／📋 全部訊息／🕘 上課時間／⚙️ 系統設定；「↻ 重新載入」移到標題右邊
- 新分頁「⚙️ 系統設定」：自訂程式名稱（最多 20 字）與程式圖示（上傳圖片，自動縮成 64×64 PNG；照片類太大改 JPEG），全校同步
  - 套用到：左上角、登入畫面、視窗標題（含「（N 則未讀）」）、工作列圖示、右下角系統匣圖示與提示文字（有未讀時自訂圖示右下角加紅點）、更新提醒視窗
  - 名稱與圖示存在後台 Config 的 appTitle、appLogo，隨 poll 的 config 傳給桌面端
- 發送訊息：訊息框下方新增常用符號列（、，。；！…「」（）【】①～⑤ ⑴～⑶ ㈠～㈢ 與常用表情符號），點一下放到游標位置；成對括號會把游標放在中間（有選取文字時把文字包起來）
- 左下角「⏻ 結束程式」左邊顯示「版本：vX.Y.Z」，有新版時變黃色閃爍並加 ⬆，按一下開更新說明（沒有新版時按一下會檢查）
- 左下角最下方以小字淡色顯示「程式開發：林裕集老師」
後台：需要更新（新增 adminDeleteUser、setBranding；clientConfig_ 加 appTitle、appLogo）
影響檔案：gas/Code.gs、app/src/main.js、app/src/preload.js、app/src/renderer/app.js、app/src/renderer/index.html、app/src/renderer/style.css、README.md、app/package.json、VERSION

## v0.15.7 — 2026-12-04
修正
- 有未讀訊息時（例如發送重要訊息後），每隔約 10 秒畫面會出現視窗「瞬間縮小」的動畫：為了在工作列放一個縮小的按鈕，程式每 10 秒檢查視窗是否看得見；但 Windows 上已縮小的視窗也算「看不見」，於是每 10 秒又縮小一次。改成已經縮小就不再處理
影響檔案：app/src/main.js、app/package.json、VERSION

## v0.15.6 — 2026-12-04
修正
- 下載頁發佈新版後仍顯示舊版本：原本把查到的最新版記住 1 小時才再查；改成先顯示上次的結果，同時每次都向 GitHub 查最新版並更新
- 只改網頁（docs/index.html），程式沒變；用「儲存版本.cmd」上傳即可，不需要發佈新版
- v0.15.5 已於 14:49 發佈成功（GitHub Release v0.15.5）
影響檔案：docs/index.html、app/package.json、VERSION

## v0.15.5 — 2026-12-04
修正
- v0.15.4 改的「發佈新版.cmd」反而讓發佈失敗：用 *>&1 | Tee-Object 記錄時，git push 寫在錯誤輸出的正常訊息（To https://github.com/…）被 PowerShell 當成錯誤而中斷
  - 「發佈新版.cmd」改回直接執行 publish.ps1；改由 publish.ps1 自己用 Start-Transcript 記錄到 publish-log.txt
- 程式本身與 v0.15.3 相同；v0.15.4 已 commit／tag，但沒有 Release
影響檔案：發佈新版.cmd、publish.ps1、app/package.json、VERSION

## v0.15.4 — 2026-12-04
變更
- 「發佈新版.cmd」執行過程同時存到 publish-log.txt（已加入 .gitignore），發佈中途失敗、視窗被關掉時，也能讀紀錄找原因
- 為什麼：發佈 v0.15.3 時程式碼已上傳 GitHub（有 v0.15.3 標籤），但安裝檔沒有做出來、也沒有建立 Release，黑色視窗已關閉，無法得知原因
- 程式本身與 v0.15.3 相同；改發佈 v0.15.4（v0.15.3 沒有 Release，老師電腦不會收到 v0.15.3）
影響檔案：發佈新版.cmd、.gitignore、app/package.json、VERSION

## v0.15.3 — 2026-12-04
修正
- 登入卡住：按「使用 Google 帳號登入」後，若在瀏覽器選錯帳號、關掉了瀏覽器分頁，或 Google 顯示錯誤頁（例如學校帳號限制），程式會一直等待最多 5 分鐘、按鈕無法再按
  - 等待期間顯示說明框與兩個按鈕：「✕ 取消，重新登入」（立刻停止等待，可再按藍色按鈕）、「↻ 重新開啟登入頁」（瀏覽器分頁被關掉時再開一次）
  - 說明提醒在 Google 頁面按「使用其他帳戶」換帳號
  - 再按一次登入時，會自動取消上一次還在等待的登入
- 登入後才發現帳號不對：原本的「等待管理者核准」畫面已有「改用其他帳號」，不變
影響檔案：app/src/auth.js、app/src/main.js、app/src/preload.js、app/src/renderer/app.js、app/src/renderer/index.html、app/src/renderer/style.css、app/package.json、VERSION

## v0.15.2 — 2026-12-04
修正（重要）
- 幾台電腦突然出現「整個螢幕黃色、關不掉」：那是上課靜音時段左上角的黃色閃爍小圖示（44×44），被 Windows 撐成整個螢幕；它設定在最上層（比工作管理員還高），點它打開的訊息中心又在它後面，只能重新開機
  - 小圖示建立時加上最小／最大尺寸 44×44、不可放大、不可全螢幕；一旦被放大、改變大小或移動，立刻改回 44×44；若仍改不回來就整個關掉重建，絕不留下大視窗
  - 每 10 秒檢查一次、螢幕解析度或縮放改變（例如螢幕休眠醒來）時也重新校正
  - 點小圖示：先把小圖示收起來，再打開訊息中心；之後要等有「新的」未讀訊息才會再出現（以前點了會把訊息中心開在小圖示後面）
- 通知卡片（含即時通知）同樣加上保護：不可放大、不可全螢幕，大小被改變就改回原本大小（拖曳移動位置不受影響）
- 已安裝舊版的電腦若又遇到：按 Ctrl＋Alt＋Delete →「登出」再登入，比重新開機快
影響檔案：app/src/main.js、app/src/preload.js、app/src/renderer/flasher.js、app/package.json、VERSION

## v0.15.1 — 2026-12-04
修正
- 打包失敗（Invalid command: "${GetProcessInfo}"）：自訂 customCheckAppRunning 後，electron-builder 不會載入 getProcessInfo.nsh、也不宣告 $pid，installer.nsh 不能使用它們。已移除（安裝檔、解除安裝程式檔名都和主程式不同，不會關到自己）
- 順便拿掉「只關目前 Windows 帳號」的篩選：安裝到所有使用者時，以系統管理員身分執行的安裝程式要能關掉老師帳號開著的程式
- 已用 electron-builder 25.1.8 原本的 allowOnlyOneInstallerInstance.nsh 搭配 makensis 編譯測試，安裝程式與解除安裝程式都能編譯
影響檔案：app/build/installer.nsh、app/package.json、VERSION

## v0.15.0 — 2026-12-04
新增
- 安裝檔會自動關閉舊版：安裝或更新時，若校園訊息通知還開著（包含縮在右下角的），安裝程式直接強制關閉它再安裝，老師不用先自己結束程式
  - 新增 app/build/installer.nsh（customCheckAppRunning），package.json 的 nsis.include 指向它
  - 為什麼：electron-builder 內建的檢查用「tasklist | find」比對中文檔名「校園訊息通知.exe」，在中文 Windows 常找不到或關不掉，造成「無法關閉」或安裝失敗；改成直接呼叫 taskkill /F /T（只關目前 Windows 帳號開的），試 3 次
  - 只對 v0.15.0 以後打包的安裝檔有效（安裝時執行的是「新」安裝檔，所以從舊版更新到 v0.15.0 也會自動關）
- 更新提醒視窗改成「只要兩步：下載 → 雙擊安裝檔」，關閉程式的方法改成備用說明
- 下載頁新增「更新新版時，舊版要先關掉嗎？」區塊：三種關閉方法（右下角圖示、視窗左下角「⏻ 結束程式」、工作管理員），附示意圖；常見問題同步修改
後台：不需要更新
影響檔案：app/build/installer.nsh（新）、app/package.json、app/src/renderer/update.html、docs/index.html、README.md、VERSION

## v0.14.1 — 2026-12-04
修正
- 常用詞：頁籤列旁的「＋」容易被誤認成「新增名字」（使用者在學生頁籤按「＋」輸入姓名，結果變成新頁籤）：
  - 改成虛線小字「＋頁籤」，滑鼠移上去說明用途
  - 上方按鈕改名「＋ 新增詞」；新增頁籤的視窗標題改為「新增一個頁籤分類」，並提醒「要加名字請按＋ 新增詞」
  - 頁籤按右鍵也能改名或刪除（原本只能點兩下），下方說明文字一併更新
新增
- 左下角（姓名、連線狀態下方）新增低調的小字「⏻ 結束程式」：確認後完全結束程式；3 秒內沒結束就強制關閉
影響檔案：app/src/main.js、app/src/preload.js、app/src/renderer/app.js、app/src/renderer/fav.js、app/src/renderer/index.html、app/src/renderer/style.css、app/package.json、VERSION

## v0.14.0 — 2026-12-04
新增／變更
- 發送頁右下「常用名單」改為「🏷️ 常用詞」頁籤：
  - 內建「教師、學生、地點、班級」四個頁籤；班級內建一甲～一戊……六甲～六戊共 30 班，地點內建各處室與常用場所
  - 點一下詞就放進訊息；先選取訊息裡的【班級】等空格會直接取代，並自動選到下一個【】，可以連續點（例如點「三乙」再點「健康中心」）
  - 頁籤可新增（＋）、點兩下改名或刪除；「＋ 新增」可一次貼上很多個詞（逗號、頓號或換行分開，可從 Excel 貼一整欄）；「✎ 整頁編輯」一次修改整頁；詞按右鍵可刪除
  - 「教師」頁籤是空的時候，可按「從全校名單帶入老師姓名」
  - 「還原內建詞」可把刪掉的內建頁籤、地點、班級加回來
  - 常用訊息的填寫表：【班級】【處室】【姓名】等欄位的下拉選單也會列出對應頁籤的詞
  - 原本的「＋ 存目前對象」移除（接收對象用全體／群組／指定人員就能快速挑選）；舊的常用名單資料仍保留在 data.json，只是不再顯示
- 「指定人員」改為列出全校名單：一列 8 個名字、依筆畫排列、方框勾選；名字超過 4 個字只顯示前 4 個字（滑鼠移上去看全名與 email）
  - 搜尋時已勾選的人不會被取消（以前搜尋後再清除搜尋，勾選會不見）
  - 新增「全選列出的人」「清除」按鈕，下方顯示「已選 N 人／全校 N 人」
- 全校名單改成在背景更新：開機 15 秒後先抓一次，之後每 30 分鐘自動更新並存在這台電腦，打開發送頁不用等；下方「🔄 立即更新名單」可馬上更新（剛加入的老師找不到時使用），並顯示名單更新時間
- 下載頁（docs/index.html）新增「安裝檔被『智慧型應用程式控制』擋住，無法安裝？」區塊：8 張照片依序說明 開始 → 設定 → 隱私權與安全性 → Windows 安全性 → 應用程式與瀏覽器控制 → 智慧型應用程式控制設定 → 關閉 → 按「是」；照片放在 docs/img/sac-1～8.jpg
- 為什麼：使用者回報常用名單用處不大、希望能挑選全校人員；部分 Windows 11 電腦因智慧型應用程式控制無法安裝

後台：不需要更新（沿用原本的 directory 功能）

影響檔案：app/src/main.js、app/src/store.js、app/src/preload.js、app/src/templates.js、app/src/renderer/app.js、app/src/renderer/fav.js、app/src/renderer/index.html、app/src/renderer/style.css、docs/index.html、docs/img/sac-1.jpg～sac-8.jpg、README.md、app/package.json、VERSION

## v0.13.0 — 2026-12-04
變更
- 所有訊息只保留最近 3 天（原本 30 天），避免資料越積越多拖慢程式：
  - 後台每天凌晨 3 點自動從試算表 Messages 工作表刪除超過 3 天的訊息，並刪掉多餘的空白列；「知道了」紀錄保留 3＋1 天
  - 附件保留天數也改為 3 天（不會超過訊息保留天數）
  - 桌面程式：收件匣、已刪除區、「我發送的」都只顯示最近 3 天；本機 data.json 裡超過 3 天的訊息自動移除（程式連續開好幾天也會在每次檢查時移除）
  - 「通知有效到」最遠只能設到 3 天後（「下一節課的上課前」週五設到下週一約 2.7 天，不受影響）
  - Config 的 messageDays、fileDays 改成最多 3 天；填更大的數字也只會保留 3 天
- 為什麼：使用者回報訊息保留太久會影響效能；後台每次都要讀整張 Messages 工作表，訊息越多越慢

後台
- 需要更新：貼上新版 gas/Code.gs → 執行一次 setup（會把 Config 的 30 天改成 3 天，並立刻清掉超過 3 天的舊訊息）→ 到「管理部署作業」發佈新版本
- 後台還沒更新時，桌面程式自己也只顯示 3 天內的訊息，但試算表裡的舊訊息不會被刪除，後台速度不會變快

影響檔案：gas/Code.gs、app/src/store.js、app/src/main.js、app/src/renderer/app.js、app/src/renderer/index.html、README.md、app/package.json、VERSION

## v0.12.0 — 2026-12-03
新增
- 發送時可設定「通知有效到」（截止時間）：
  - 選項：不限（預設）、下一節課的上課前（橘框，第二醒目，並顯示時間）、10／15／20／30 分鐘、1／2 小時、今天放學前（依課表的放學時間）、自訂
  - 自訂：拖曳滑桿選未來 5 分鐘～24 小時，顯示的是「截止時間：今天 14:35」而不是倒數
  - 即時通知自動設為「下一節課的上課前」；套用「找人廣播」類常用訊息（請【姓名】老師到…、回電、導師到處室、家長接孩子、健康中心等）也自動設為「下一節課的上課前」
- 收件端過了截止時間：還沒跳出的不再跳出、顯示中的卡片自動收起、稍後提醒取消、鎖定畫面的聲音提醒停止、工作列與系統匣的未讀數不再計算；早上才開機的電腦不會跳出昨天已過期的訊息
  - 訊息保留在收件匣但變成灰色，標示「⌛ 已過期（… 截止）」；仍可按「知道了」
  - 還有效的訊息顯示「⏳ … 前有效」；通知卡片上也顯示截止時間
- 「✔ 已處理，不用再通知」：發送者（或管理者）在「我發送的」按下後，所有人的電腦停止提醒，訊息與名單保留並標示「已處理」
- 「我發送的」名單新增「📨 改發給還沒按的 N 人」：自動到發送頁、接收對象改為指定人員並勾好還沒按的人、帶入原訊息與重要程度；原訊息已過期或已處理時，「🔔 再提醒」按鈕也會改走這個方式
- 管理 → 「上課時間」：設定週一到週五每一節的上課／下課時間與每天放學時間，全校共用，可張貼的老師自動套用
- 設定頁新增「📅 依學校上課時間設定」：一鍵把學校上課時間設為自己的靜音時段

後台
- 需要更新：Messages 新增 expiresAt、closedAt、closedBy 欄；Config 新增 schedule；新增 closeMsg、setSchedule 操作；過期或已處理的訊息不能用「再提醒」。貼上新版 gas/Code.gs 後發佈新版本（建議執行一次 setup，Config 會出現 schedule 列）
- 後台未更新時，發送端選的截止時間會被忽略（訊息變成不限）

影響檔案：gas/Code.gs、app/src/main.js、app/src/store.js、app/src/preload.js、app/src/renderer/common.js、app/src/renderer/app.js、app/src/renderer/fav.js、app/src/renderer/popup.js、app/src/renderer/index.html、app/src/renderer/style.css、README.md、app/package.json、VERSION

## v0.11.0 — 2026-12-03
新增
- 螢幕鎖定時的聲音提醒（螢幕保護要輸入密碼的電腦）：
  - 鎖定期間收到訊息，不再把通知卡片顯示在鎖定畫面後面（以前一般訊息會在看不到的地方 30 秒後自動收起，解鎖後什麼都沒看到）
  - 即時通知：先播 10 秒引導音樂，再說「有新訊息通知」（不唸訊息內容，避免經過的人聽到）
  - 一般與重要訊息：播放提示音
  - 每 10 分鐘再響一次，最多 5 次；鎖定期間又來新訊息會重新計算
  - 靜音時段內只有即時通知會響；「通知時播放提示音」關閉時不出聲
  - 解鎖後立刻跳出通知卡片，即時通知此時才完整朗讀；一般訊息的 30 秒倒數從解鎖後才開始
- 已按「知道了」名單（已讀回條）：
  - 按「知道了」（含在訊息中心點成已讀、全部標為已讀、刪除）會回報後台；沒網路時先存著，下次連線再送
  - 「我發送的」分頁與管理頁每則訊息顯示「✔ 已知道 N／總數」，點開分兩欄列出已按（含時間）與還沒按的人
  - 「🔔 再提醒還沒按的 N 人」：還沒按的人電腦會再跳出一次通知，標示「再次提醒」；同一則至少間隔 5 分鐘
  - 同一帳號在別台電腦按過「知道了」，這台也會變成已讀
  - 更新前已讀的訊息，第一次執行新版時會自動補回報為已按
- 工作列提醒：只要有沒按「知道了」的訊息，即使設定常駐右下角，螢幕下方工作列也會出現本程式按鈕，圖示右下角顯示紅色未讀數字；有新訊息時與每 5 分鐘閃動約 8 秒；全部按完後自動回到右下角

說明
- 「還沒按」名單只包含已啟用、且安裝並登入過的老師
- 工作列閃動是 Windows 的標準橘色閃動，閃完不會一直保持橘色，但紅色數字會一直顯示

後台
- 需要更新：新增 Acks 工作表（第一次有人按「知道了」時自動建立，也可執行 setup 建立）、Messages 新增 nudgedAt 欄，新增 ack、ackStatus、nudge 操作。貼上新版 gas/Code.gs 後到「管理部署作業」發佈新版本

影響檔案：gas/Code.gs、app/src/main.js、app/src/store.js、app/src/preload.js、app/src/renderer/announce.js、app/src/renderer/sound.html（新）、app/src/renderer/sound.js（新）、app/src/renderer/app.js、app/src/renderer/index.html、app/src/renderer/style.css、README.md、app/package.json、VERSION

## v0.10.0 — 2026-12-02
新增
- 即時通知語音播報：
  - 跳出時先播放約 10 秒的引導音樂（程式即時合成的原創鐘聲旋律，最後漸弱），再用電腦的中文語音朗讀「即時通知。發訊者，分機…。訊息內容」（網址會唸成「網址」）
  - 訊息下方新增醒目的黑底黃字大按鈕「🔇 關閉語音（N 秒後開始朗讀訊息）」，會倒數；正在上課的老師可在 10 秒內按下，就不會唸出訊息
  - 朗讀中按鈕變成「🔇 停止朗讀」；結束或關閉後變成「🔊 朗讀訊息」，可再聽一次
  - 按「知道了」、稍後提醒、關閉、開啟訊息中心，或卡片收起時，聲音一律立即停止
  - 每則即時通知只自動播報一次
- 設定頁新增「即時通知：先播 10 秒引導音樂，再朗讀訊息內容」（預設開啟；需同時開啟「通知時播放提示音」）
- 即時通知會排到通知佇列的最前面，不會被其他訊息擋住

說明
- 朗讀使用 Windows 內建的中文語音（例如 Microsoft Hanhan／Yating／Zhiwei），台灣版 Windows 通常已內建；若電腦沒有中文語音，會改用其他可用的語音

影響檔案：app/src/renderer/announce.js（新）、app/src/renderer/popup.html、app/src/renderer/popup.js、app/src/renderer/index.html、app/src/renderer/app.js、app/src/main.js、app/src/store.js、app/package.json

## v0.9.0 — 2026-12-02
變更
- 「緊急」改名為「⚡ 即時通知」（用於需要幾分鐘內立即處理的事），發送選項、收件匣標籤、篩選、確認視窗、說明文字一併更新
- 即時通知的通知卡片：
  - 紅底標題「⚡ 即時通知・請立即處理」
  - 訊息文字改為亮黃色底、字體加大一倍（32 px 粗體）
  - 卡片放大為約 720×520，並顯示在螢幕正中央
  - 務必在螢幕最上層：每次顯示都重新設為最上層並移到最前面；顯示期間每 1.5 秒再確認一次，避免被簡報放映、全螢幕影片等蓋住
- 一般與重要訊息的卡片每次顯示時也會重新確認在最上層
- 收件匣中的即時通知也以亮黃底、大字顯示

後台（可選）
- 只改了非管理者發送即時通知時的錯誤訊息文字；不更新也不影響使用

影響檔案：app/src/main.js、app/src/store.js、app/src/renderer/common.js、app/src/renderer/app.js、app/src/renderer/index.html、app/src/renderer/popup.html、app/src/renderer/style.css、gas/Code.gs、README.md、app/package.json

## v0.8.0 — 2026-12-02
新增
- 可張貼者可以強制刪除「自己發出的」訊息（管理者仍可刪除所有訊息）：
  - 收件匣中自己發的訊息會出現「強制刪除」
  - 新增「我發送的」分頁：列出自己最近 30 天發出的訊息與是否已被強制刪除，可在這裡強制刪除
  - 後台會檢查發訊者，不能刪別人的訊息
- 附件點一下直接開啟：
  - 收件匣：點附件方塊即開啟（圖片開看圖視窗；PDF、Word、Excel 等用電腦預設程式開啟），旁邊小「⬇」按鈕可另存
  - 右下角通知卡片：附件改成可點的按鈕，點一下直接開啟，不用先開訊息中心
  - 不能開啟執行檔類型（與上傳限制相同）
- 常用訊息「填寫表」：點有【】的範本時跳出表單，每個【】一個欄位（例如 班級、姓名、地點），即時預覽；
  會記住最近填過的內容，下次可從下拉選單直接挑（例如常用的班級）。Enter 跳下一格、最後一格按 Enter 套用；
  也可按「直接放進訊息框」沿用原本的 Tab 填寫方式

修正
- v0.6.0 介面改版時誤刪「另存附件」功能，導致非圖片附件點了沒反應；已補回
- 強制刪除只有附件、沒有文字的訊息時會出錯

後台
- 需要更新：forceDelete 開放給可張貼者（只限自己的訊息）、新增 mySent 操作。貼上新版 gas/Code.gs 後發佈新版本即可（不需重跑 setup）

影響檔案：gas/Code.gs、app/src/main.js、app/src/preload.js、app/src/renderer/app.js、app/src/renderer/fav.js、app/src/renderer/index.html、app/src/renderer/popup.html、app/src/renderer/popup.js、app/src/renderer/style.css、app/package.json

## v0.7.2 — 2026-12-02
新增
- 中文下載頁（GitHub Pages）：https://linyuchi58.github.io/school-notify/
  - 改寫 docs/index.html 為下載與安裝說明頁，網址固定，可直接提供給老師
  - 大型「⬇ 下載校園飛鴿」按鈕：自動向 GitHub 查詢最新版並直接下載安裝檔，顯示版本、發佈日期、大小；查不到時改開 GitHub 版本頁面
  - 五步驟安裝說明，含「Windows 已保護您的電腦」畫面示意（其他資訊 → 仍要執行）
  - 常見問題：如何更新（先從右下角圖示結束程式）、安裝失敗、等待核准、找不到圖示、可否裝在家用電腦
  - 保留原本的程式介紹與隱私權政策連結（Google 登入同意畫面需要）；手機開啟時提示改用 Windows 電腦
- 本版只改網頁，程式本身與 v0.7.1 相同，不需要發佈新的安裝檔

影響檔案：docs/index.html、app/package.json、VERSION、CHANGELOG.md、HANDOFF.md、README.md

## v0.7.1 — 2026-12-02
新增
- 「發佈新版.cmd」一鍵發佈：依序存檔上傳程式碼（commit、tag、push）→ 打包安裝檔 → 在 GitHub 建立 Release（說明取自 CHANGELOG 這一版的內容）→ 上傳安裝檔（檔名 school-notify-setup-版本.exe）
  - 第一次執行會開啟 GitHub 建立存取權杖的頁面並說明怎麼設定；權杖以 Windows 帳號加密保存在 %APPDATA%\school-notify-publish，不在專案資料夾、不會上傳 GitHub
  - 權杖無效或過期會自動清除並請你重新輸入
  - 同一版本已發佈過時會提醒先把版本號加一號，避免老師收不到更新提醒
- 發佈後老師電腦（v0.7.0 以上）會自動跳出更新提醒並從 GitHub 下載

影響檔案：publish.ps1（新）、發佈新版.cmd（新）、README.md、app/package.json、VERSION、CHANGELOG.md、HANDOFF.md

## v0.7.0 — 2026-12-02
新增
- 新版本自動檢查與提醒：
  - 程式啟動 30 秒後檢查一次，之後每 6 小時檢查；也可以在「設定」頁按「🔄 檢查新版本」，或在右下角圖示按右鍵選「檢查新版本」
  - 版本來源有兩個，取較新的：①學校後台 Config 的 latestVersion＋downloadUrl（管理者可自行指定，例如放在雲端硬碟）②GitHub Releases 最新版
  - 有新版時跳出「更新提醒」視窗：顯示目前版本與新版本、更新說明，並以醒目的黃框列出安裝步驟——
    先到螢幕右下角常駐程式區找到本程式圖示（附圖示樣子），按右鍵選「結束程式」，並確認工作列沒有開著本程式，再執行安裝檔
  - 視窗按鈕：⬇ 下載新版安裝檔、現在結束程式（下載完直接關閉本程式）、明天再提醒、略過此版本
  - 設定為「不常駐右下角」的電腦，會改提示從工作列關閉
- 後台 Config 新增 latestVersion、downloadUrl、updateNotes 三個設定（需更新後台並執行 setup 才會出現；不填就只看 GitHub）

變更
- 移除原本的背景自動下載更新（electron-updater 的 checkForUpdatesAndNotify），改由上述提醒視窗引導，避免程式未關閉導致安裝失敗

影響檔案：app/src/updater.js（新）、app/src/renderer/update.html（新）、app/src/renderer/update.js（新）、app/src/main.js、app/src/preload.js、app/src/renderer/app.js、app/src/renderer/index.html、gas/Code.gs、README.md、app/package.json

## v0.6.0 — 2026-12-02
改善（訊息顯示介面重新設計，參考校園即時無聲廣播軟體）
- 右下角通知卡片：
  - 改為圓角浮動卡片並有陰影，新訊息從右側滑入
  - 標題列依重要程度換色並標示類型：藍色「📢 校園公告」、橘色「❗ 重要通知」、紅色「🚨 緊急廣播」（緊急會有紅框閃爍光暈）
  - 發訊者頭像（姓名第一個字）、姓名、☎ 分機、時間與發送對象
  - 訊息內容放大（16 px，緊急 17 px 粗體），以淡色底框標示，容易一眼看清楚
  - 附件以一行摘要顯示；一般訊息底部有 30 秒自動收起的倒數條
  - 按鈕改為「✓ 知道了」「⏰ 稍後提醒」，複製與開啟訊息中心改成小圖示；Enter＝知道了、Esc＝先關閉
  - 卡片加大為約 440×300
- 訊息中心收件匣：
  - 上方新增篩選：全部／未讀／重要・緊急（附數量）
  - 依日期分組：今天、昨天、12月1日（一）
  - 每則訊息改為頭像＋姓名＋分機＋重要程度標籤＋時間（滑鼠停留顯示完整日期時間）＋發送對象
  - 未讀訊息以淡藍底、左側色條、藍色時間與圓點標示；重要為橘色、緊急為紅色
  - 附件改為檔案方塊，依類型顯示圖示（PDF、Word、Excel、簡報、圖片…）與大小
  - 操作按鈕改為較低調的文字按鈕，刪除與強制刪除放右側，避免誤按
  - 點一下未讀訊息的空白處即可標為已讀

影響檔案：app/src/main.js、app/src/renderer/common.js、app/src/renderer/app.js、app/src/renderer/index.html、app/src/renderer/popup.html、app/src/renderer/popup.js、app/src/renderer/style.css、app/package.json

## v0.5.0 — 2026-12-02
新增
- 「設定」頁新增「我的分機」欄位（只有可張貼與管理者看得到）。
- 發出的訊息會帶上發訊者當時的分機，以黃底「☎ 分機 123」醒目顯示在：訊息中心每則訊息的發訊者旁、右下角通知卡片、管理頁訊息列表。
- 發送訊息頁下方顯示「收件人會看到：☎ 分機 123」；還沒設定時提醒並可一鍵前往設定。
- 分機只能包含數字與 # * - 符號，最多 12 個字（前後端都會檢查）。

後台
- Users 工作表新增 ext 欄（第 9 欄）、Messages 工作表新增 senderExt 欄（第 13 欄）；新增 setExt 操作。
- 需要更新後台：貼上新版 gas/Code.gs → 執行 setup（補欄位標題）→ 管理部署作業發佈新版本。後台未更新時，儲存分機會提示「後台尚未更新」。
- 分機是在送出當下記錄在訊息上；之後改分機，不會改到舊訊息。

影響檔案：gas/Code.gs、app/src/main.js、app/src/preload.js、app/src/renderer/app.js、app/src/renderer/common.js、app/src/renderer/index.html、app/src/renderer/popup.html、app/src/renderer/popup.js、app/src/renderer/style.css、app/package.json

## v0.4.0 — 2026-12-02
新增
- 圖片附件（jpg、png、gif、webp、bmp）點一下直接開啟看圖視窗：
  - 紅筆、螢光筆、橡皮擦（只擦標記，不會擦到圖片），筆的粗細分細／中／粗
  - 復原（Ctrl+Z）、清除全部標記
  - 複製（含標記，可直接貼到 Word、LINE）、下載（有標記時存成「原檔名_標註.png」，沒標記時存原檔）、關閉（Esc）
  - 非圖片附件維持原本的下載方式
- 文字訊息加上「📋 複製」按鈕（訊息中心的每則訊息、右下角通知卡片都有）
- 發送訊息頁右側新增「常用區」，參考剪貼簿工具的版面：
  - 上方「常用訊息」、下方「常用名單」，中間分隔線可上下拖曳調整大小，會記住位置
  - 搜尋、☆ 置頂、✎ 編輯、✕ 刪除；點一下就套用
  - 常用訊息：可新增，或把目前輸入的內容「存目前內容」
  - 常用名單：在左邊選好群組或指定人員後「＋ 存目前對象」，之後點一下就套用為接收對象
  - 內建 24 則台灣國小校園常見廣播範本（找學生、找導師、研習、會議、雨天備案、抬餐、路隊、家長送東西、防災演練、停電停水…）
  - 範本中要填的地方用【】標示；套用後自動選取第一個【】，直接打字取代，按 Tab 跳到下一個【】
  - 送出時若還有【】沒填，會先提醒
  - 「還原內建範本」可把刪掉的內建範本加回來，自己新增的不受影響
- 主視窗預設加寬，讓常用區可以放在右側；視窗太窄時常用區改到上方

說明
- 常用訊息與常用名單存在各自的電腦上（data.json），換帳號登入也會保留；不會同步到其他電腦。

影響檔案：app/src/main.js、app/src/store.js、app/src/preload.js、app/src/templates.js（新）、app/src/renderer/app.js、app/src/renderer/fav.js（新）、app/src/renderer/viewer.html（新）、app/src/renderer/viewer.js（新）、app/src/renderer/index.html、app/src/renderer/popup.html、app/src/renderer/popup.js、app/src/renderer/style.css、app/package.json、README.md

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
