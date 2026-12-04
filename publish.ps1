# 校園飛鴿 — 一鍵發佈新版
# 雙擊「發佈新版.cmd」執行。會依序：
#   1. 讀取 VERSION 的版本號
#   2. 存檔並上傳程式碼到 GitHub（commit、tag、push）
#   3. 打包 Windows 安裝檔
#   4. 在 GitHub 建立 Release，附上安裝檔與 CHANGELOG 中這一版的說明
# 之後老師電腦上的程式就會跳出更新提醒，並從 GitHub 下載。

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = $PSScriptRoot
Set-Location $root
# 把這次的步驟與錯誤記錄到 publish-log.txt（給 Claude 查原因用）。
# 注意：不要在「發佈新版.cmd」用 *>&1 | Tee-Object 記錄，那會讓 git push 的正常訊息被當成錯誤而中斷（v0.15.4 發生過）。
try { Start-Transcript -Path (Join-Path $root 'publish-log.txt') -Force | Out-Null } catch { }

$Owner = 'linyuchi58'
$Repo = 'school-notify'
$tokenDir = Join-Path $env:APPDATA 'school-notify-publish'
$tokenFile = Join-Path $tokenDir 'github-token.dat'

function Step($n, $text) { Write-Host ''; Write-Host "【$n】$text" -ForegroundColor Cyan }
function Fail($text) { Write-Host ''; Write-Host "✖ $text" -ForegroundColor Red; exit 1 }

# ───────── 0. 版本號 ─────────
$ver = (Get-Content (Join-Path $root 'VERSION') -Raw).Trim()
if ($ver -notmatch '^\d+\.\d+\.\d+$') { Fail "VERSION 檔的內容「$ver」不是版本號格式（例如 0.7.1）" }
$pkg = Get-Content (Join-Path $root 'app\package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($pkg.version -ne $ver) { Fail "VERSION（$ver）和 app\package.json 的 version（$($pkg.version)）不一致，請先改成一樣" }
$tag = "v$ver"
Write-Host "準備發佈 $tag" -ForegroundColor Green

# ───────── 1. GitHub 存取權杖（第一次才需要輸入，之後自動讀取）─────────
Step 1 '確認 GitHub 存取權杖'
$token = $null
if (Test-Path $tokenFile) {
  try {
    $sec = Get-Content $tokenFile | ConvertTo-SecureString
    $token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
  } catch { $token = $null }
}
if (-not $token) {
  Write-Host '第一次使用，需要一組 GitHub 存取權杖（token）。即將開啟 GitHub 建立頁面，請照下面設定：' -ForegroundColor Yellow
  Write-Host '  ・Token name：校園飛鴿發佈'
  Write-Host '  ・Expiration：可選 1 年（到期後再執行一次本程式重新輸入）'
  Write-Host '  ・Repository access：Only select repositories → 選 school-notify'
  Write-Host '  ・Permissions → Repository permissions → Contents：Read and write'
  Write-Host '  ・按 Generate token，複製產生的那串文字（github_pat_ 開頭）'
  Start-Process 'https://github.com/settings/personal-access-tokens/new'
  $sec = Read-Host '請貼上權杖後按 Enter（畫面不會顯示）' -AsSecureString
  $token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
  if (-not $token) { Fail '沒有輸入權杖' }
  $script:newToken = $sec
}
$headers = @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'school-notify-publish'; 'X-GitHub-Api-Version' = '2022-11-28' }
try {
  Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo" -Headers $headers | Out-Null
} catch {
  if (Test-Path $tokenFile) { Remove-Item $tokenFile -Force }
  Fail '權杖無效、已過期或沒有 school-notify 的權限。請再執行一次重新輸入。'
}
if ($script:newToken) {
  # 用 Windows 帳號加密保存，只有這台電腦的這個使用者能解開
  New-Item -ItemType Directory -Force -Path $tokenDir | Out-Null
  $script:newToken | ConvertFrom-SecureString | Set-Content $tokenFile
  Write-Host '權杖已加密保存在這台電腦，下次不用再輸入。'
}

# 檢查這一版是否已經發佈過
$existing = $null
try { $existing = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases/tags/$tag" -Headers $headers } catch { $existing = $null }
if ($existing) {
  Write-Host "GitHub 上已經有 $tag 的 Release。" -ForegroundColor Yellow
  Write-Host '如果這次有改程式，應該先把 VERSION 與 app\package.json 的版本號加一號再發佈，老師電腦才會收到提醒。'
  $ans = Read-Host "仍要重新上傳 $tag 的安裝檔嗎？（輸入 Y 繼續，其他鍵取消）"
  if ($ans -ne 'Y' -and $ans -ne 'y') { Fail '已取消' }
}

# ───────── 2. 存檔並上傳程式碼 ─────────
Step 2 '存檔並上傳程式碼到 GitHub'
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail '找不到 git，請先安裝 Git for Windows' }
git config user.name *> $null; if ($LASTEXITCODE -ne 0) { git config user.name $Owner }
git config user.email *> $null; if ($LASTEXITCODE -ne 0) { git config user.email "$Owner@users.noreply.github.com" }
git add -A
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
  git commit -m "$tag (details in CHANGELOG.md)"
  if ($LASTEXITCODE -ne 0) { Fail 'git commit 失敗' }
} else { Write-Host '沒有新的修改需要存檔。' }
git rev-parse -q --verify "refs/tags/$tag" *> $null
if ($LASTEXITCODE -ne 0) { git tag -a $tag -m $tag; if ($LASTEXITCODE -ne 0) { Fail '建立標籤失敗' } }
git push; if ($LASTEXITCODE -ne 0) { Fail 'git push 失敗（可能需要先登入 GitHub）' }
git push --tags; if ($LASTEXITCODE -ne 0) { Fail 'git push --tags 失敗' }

# ───────── 3. 打包安裝檔 ─────────
Step 3 '打包安裝檔（需要幾分鐘）'
$dist = Join-Path $env:LOCALAPPDATA 'school-notify-dev\dist'
if (Test-Path $dist) { Get-ChildItem $dist -Filter '*.exe' | Remove-Item -Force }
& (Join-Path $root 'dev.ps1') dist
$exe = Get-ChildItem $dist -Filter "*$ver*.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) { Fail "打包失敗：找不到 $ver 的安裝檔" }
$out = Join-Path $root 'installer'
New-Item -ItemType Directory -Force -Path $out | Out-Null
Copy-Item $exe.FullName $out -Force
Write-Host "安裝檔：$($exe.Name)（$([math]::Round($exe.Length / 1MB, 1)) MB）"

# ───────── 4. 建立 GitHub Release 並上傳 ─────────
Step 4 '在 GitHub 建立 Release 並上傳安裝檔'
# 取出 CHANGELOG 中這一版的說明
$cl = Get-Content (Join-Path $root 'CHANGELOG.md') -Raw -Encoding UTF8
$notes = ''
$m = [regex]::Match($cl, "(?ms)^## v$([regex]::Escape($ver))[^\n]*\n(.*?)(?=^## v|\z)")
if ($m.Success) { $notes = $m.Groups[1].Value.Trim() }
if (-not $notes) { $notes = "校園飛鴿 $tag" }

function SendJson($method, $uri, $obj) {
  $bytes = [Text.Encoding]::UTF8.GetBytes(($obj | ConvertTo-Json -Depth 5))
  Invoke-RestMethod -Method $method -Uri $uri -Headers $headers -Body $bytes -ContentType 'application/json; charset=utf-8'
}

if ($existing) {
  $rel = SendJson 'Patch' "https://api.github.com/repos/$Owner/$Repo/releases/$($existing.id)" @{ name = $tag; body = $notes; draft = $false; prerelease = $false }
} else {
  $rel = SendJson 'Post' "https://api.github.com/repos/$Owner/$Repo/releases" @{ tag_name = $tag; name = $tag; body = $notes; draft = $false; prerelease = $false }
}

# GitHub 的檔名不支援中文，上傳時改用英文檔名
$assetName = "school-notify-setup-$ver.exe"
foreach ($a in $rel.assets) {
  if ($a.name -eq $assetName) { Invoke-RestMethod -Method Delete -Uri "https://api.github.com/repos/$Owner/$Repo/releases/assets/$($a.id)" -Headers $headers | Out-Null }
}
Write-Host '上傳中（約 110 MB，視網路速度需要幾分鐘）…'
$up = Invoke-RestMethod -Method Post -Uri "https://uploads.github.com/repos/$Owner/$Repo/releases/$($rel.id)/assets?name=$assetName" `
  -Headers $headers -InFile $exe.FullName -ContentType 'application/octet-stream' -TimeoutSec 3600

Write-Host ''
Write-Host "✔ 發佈完成：$tag" -ForegroundColor Green
Write-Host "  Release 頁面：$($rel.html_url)"
Write-Host "  安裝檔下載：$($up.browser_download_url)"
Write-Host '  老師電腦上的程式會在 6 小時內跳出更新提醒（按「檢查新版本」可立即看到）。'
Start-Process $rel.html_url
