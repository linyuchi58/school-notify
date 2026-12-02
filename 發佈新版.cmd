@echo off
rem Double-click to publish a new version: save to GitHub, build the installer, create a GitHub Release.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publish.ps1"
echo.
pause
