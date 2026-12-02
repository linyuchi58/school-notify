@echo off
rem Double-click to sync and start the dev build (bypasses the script policy for this run only).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0dev.ps1" %*
if errorlevel 1 pause
