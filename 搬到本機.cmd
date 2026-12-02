@echo off
rem Copy this project from Google Drive (G:) to a local folder by cloning it from GitHub.
rem Run "儲存版本.cmd" first so GitHub has the latest version.
setlocal
cd /d "%~dp0"
set "DEST=%USERPROFILE%\Projects\school-notify"
set "REPO=https://github.com/linyuchi58/school-notify.git"

where git >nul 2>nul
if errorlevel 1 ( echo Git is not installed or not in PATH. & pause & exit /b 1 )

rem 1. Make sure everything here is saved and uploaded
git fetch origin >nul 2>nul
set DIRTY=
for /f %%i in ('git status --porcelain') do set DIRTY=1
set AHEAD=
for /f %%i in ('git rev-list origin/main..HEAD 2^>nul') do set AHEAD=1
if defined DIRTY goto notsaved
if defined AHEAD goto notsaved

rem 2. Clone (or update) the local copy
if exist "%DEST%\.git" (
  echo Local copy already exists, updating it...
  git -C "%DEST%" pull
) else (
  echo Downloading the project to %DEST% ...
  git clone "%REPO%" "%DEST%"
  if errorlevel 1 ( echo Clone failed. & pause & exit /b 1 )
)

rem 3. config.json is not on GitHub (it holds the login settings), copy it over
if exist "app\config.json" copy /y "app\config.json" "%DEST%\app\config.json" >nul && echo config.json copied.

echo.
echo Done. The project is now at:
echo   %DEST%
echo From now on, open and edit the project there, not on G:.
explorer "%DEST%"
pause
exit /b 0

:notsaved
echo.
echo There are changes that are not saved to GitHub yet.
echo Please double-click "儲存版本.cmd" first, then run this again.
pause
exit /b 1
