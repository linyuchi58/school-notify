@echo off
rem Double-click to publish a new version: save to GitHub, build the installer, create a GitHub Release.
rem Everything shown on screen is also saved to publish-log.txt, so Claude can read it if something goes wrong.
powershell -NoProfile -ExecutionPolicy Bypass -Command "& '%~dp0publish.ps1' *>&1 | Tee-Object -FilePath '%~dp0publish-log.txt'"
echo.
echo The full record is saved in publish-log.txt. If it failed, tell Claude "publish failed".
pause
