@echo off
rem Double-click to build the Windows installer.
rem The installer is copied to .\installer and the build log to .\build-log.txt
set "DIST=%LOCALAPPDATA%\school-notify-dev\dist"
set "OUT=%~dp0installer"
if exist "%DIST%\*.exe" del /q "%DIST%\*.exe"
powershell -NoProfile -ExecutionPolicy Bypass -Command "& '%~dp0dev.ps1' dist *>&1 | Tee-Object -FilePath '%~dp0build-log.txt'"
if exist "%DIST%\builder-debug.yml" copy /y "%DIST%\builder-debug.yml" "%~dp0build-debug.yml" >nul
if not exist "%DIST%\*.exe" (
  echo.
  echo Build failed: no installer was produced. Log saved to build-log.txt
  echo Tell Claude "build failed" and it can read the log.
  pause
  exit /b 1
)
if not exist "%OUT%" mkdir "%OUT%"
copy /y "%DIST%\*.exe" "%OUT%\" >nul
echo Done. Installer copied to %OUT%
explorer "%OUT%"
