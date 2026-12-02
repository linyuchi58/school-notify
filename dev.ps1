# 校園飛鴿 — 開發用啟動腳本
# Google 雲端硬碟（G:）不支援 npm 安裝套件，所以把 app 同步到本機資料夾再執行。
# 用法：
#   .\dev.ps1           同步並啟動程式
#   .\dev.ps1 dist      同步並打包安裝檔（輸出到本機資料夾的 dist）
#   .\dev.ps1 release   同步、打包並發佈到 GitHub Releases（需先設定 $env:GH_TOKEN）

param([string]$Task = 'start')

$ErrorActionPreference = 'Stop'
$src = Join-Path $PSScriptRoot 'app'
$dst = Join-Path $env:LOCALAPPDATA 'school-notify-dev'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  $env:Path = "C:\Program Files\nodejs;" + $env:Path
}

# 同步原始碼（不含 node_modules 與 dist）
robocopy $src $dst /MIR /XD node_modules dist /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "同步失敗（robocopy 代碼 $LASTEXITCODE）" }

Push-Location $dst
try {
  if (-not (Test-Path 'node_modules\electron')) {
    Write-Host '第一次執行：安裝套件中…'
    npm install --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw 'npm install 失敗' }
  }
  # 新版 npm 預設不執行套件的安裝腳本，Electron 主程式要另外下載
  if (-not (Test-Path 'node_modules\electron\dist\electron.exe')) {
    Write-Host '下載 Electron 主程式中…'
    Push-Location 'node_modules\electron'
    try { node install.js } finally { Pop-Location }
    if (-not (Test-Path 'node_modules\electron\dist\electron.exe')) { throw 'Electron 下載失敗' }
  }
  # 打包前先準備 winCodeSign 工具：
  # electron-builder 解壓它時要建立符號連結，一般帳號沒有這個權限會失敗。
  # 這裡改成自己下載並略過不需要的 macOS 檔案（darwin），解壓到它的快取位置，打包時就會直接使用。
  if ($Task -ne 'start') {
    $wcs = Join-Path $env:LOCALAPPDATA 'electron-builder\Cache\winCodeSign\winCodeSign-2.6.0'
    if (-not (Test-Path (Join-Path $wcs 'rcedit-x64.exe'))) {
      Write-Host '準備打包工具 winCodeSign 中…'
      $zip = Join-Path $env:TEMP 'winCodeSign-2.6.0.7z'
      $ProgressPreference = 'SilentlyContinue'
      Invoke-WebRequest 'https://github.com/electron-userland/electron-builder-binaries/releases/download/winCodeSign-2.6.0/winCodeSign-2.6.0.7z' -OutFile $zip -UseBasicParsing
      New-Item -ItemType Directory -Force -Path $wcs | Out-Null
      & (Join-Path $dst 'node_modules\7zip-bin\win\x64\7za.exe') x $zip "-o$wcs" '-xr!darwin' -y | Out-Null
      if (-not (Test-Path (Join-Path $wcs 'rcedit-x64.exe'))) { throw 'winCodeSign 準備失敗' }
    }
  }
  switch ($Task) {
    'start'   { npm start }
    'dist'    { npm run dist; if ($LASTEXITCODE -ne 0) { throw '打包失敗' }; Write-Host "安裝檔在：$dst\dist" }
    'release' { npm run release; if ($LASTEXITCODE -ne 0) { throw '發佈失敗' } }
    default   { throw "未知的指令：$Task" }
  }
} finally {
  Pop-Location
}
