; 校園飛鴿 — 安裝程式自訂腳本（electron-builder 會自動載入 app/build/installer.nsh）
; 安裝或更新時，若舊版「校園訊息通知」還開著（包含縮在右下角的），直接強制關閉，老師不用自己先結束程式。
; 取代 electron-builder 內建的檢查：內建檢查用 tasklist | find 找中文檔名，在中文 Windows 常找不到或關不掉。
; 注意：自訂這個巨集後，electron-builder 不會載入 getProcessInfo.nsh，也不會宣告 $pid，這裡不能用 ${GetProcessInfo}。
; 安裝檔與解除安裝程式的檔名都和主程式不同，不會關到自己。

!macro customCheckAppRunning
  DetailPrint "正在關閉執行中的校園訊息通知…"
  ; 最多試 3 次；沒有開著時 taskkill 只會回報找不到，不影響安裝
  StrCpy $R1 0
  ${Do}
    nsExec::Exec `"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R0
    IntOp $R1 $R1 + 1
    Sleep 700
  ${LoopUntil} $R1 >= 3
!macroend
