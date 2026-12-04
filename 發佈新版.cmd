@echo off
rem Double-click to publish a new version: save to GitHub, build the installer, create a GitHub Release.
rem publish.ps1 records its steps in publish-log.txt, so Claude can read it if something goes wrong.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publish.ps1"
echo.
echo If it failed, tell Claude "publish failed" (the record is in publish-log.txt).
pause
