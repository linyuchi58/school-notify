# 校園飛鴿 — 工作規則（所有帳號、所有工作階段都必須遵守）

本專案可能由不同的 Claude 帳號輪流維護，不能依賴先前對話的記憶。專案狀態一律以本資料夾的檔案為準。
請用繁體中文和使用者溝通。

## 開始工作時
1. 先讀 HANDOFF.md，以及 CHANGELOG.md 最新 3 筆，了解目前版本與進度。
2. 能執行 git 時，先 git pull 取得最新版本。

## 每完成一次修改（不論大小）都必須立即：
1. 依版本號規則更新版本，同時改 VERSION 與 app/package.json 的 "version"：
   - 主版號：架構重寫、資料格式不相容、需要轉換舊資料
   - 次版號：新增功能或頁面
   - 修訂號：修正錯誤、文字、樣式微調
2. 在 CHANGELOG.md 最上方新增一筆：版本號、日期（台北時間）、改了什麼、為什麼、影響哪些檔案。
3. 覆寫 HANDOFF.md：目前版本、已完成、進行中／待辦、已知問題、注意事項。
4. 能執行 git 時：git commit（訊息開頭寫版本號，例如「v0.2.1 修正…」）、打 tag（例如 v0.2.1）、push。
   不能執行 git 時，在 HANDOFF.md 的待辦寫明哪個版本尚未 commit。

不要等到工作結束才一次記錄：使用額度可能隨時用完。

## 回復版本
使用者說「回復到 vX.Y.Z」時，從該 tag 建立新分支，確認後再合併；不要刪除歷史紀錄。

## 專案注意事項
- app/config.json 含後台網址與 Google 登入設定，不可上傳 GitHub（已在 .gitignore）。
- 專案正式位置：每台電腦的本機資料夾 %USERPROFILE%\Projects\school-notify（由 GitHub clone 而來）。
  不要在 Google 雲端硬碟 G: 上修改程式；G: 的舊資料夾只作為過渡，搬家完成後會改名為 school-notify_舊。
- 不同電腦之間靠 GitHub 同步：開始工作先 git pull，結束前 commit、push。
- app/config.json 不在 GitHub 上，新電腦要另外複製（「搬到本機.cmd」會自動從 G: 複製）。
- 發佈新版到 GitHub Releases 前，必須先更新版本號，老師電腦才會自動更新。
