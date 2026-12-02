@echo off
rem Double-click to save the current version to git (commit + tag) and upload to GitHub.
rem The version number is read from the VERSION file.
cd /d "%~dp0"
where git >nul 2>nul
if errorlevel 1 (
  echo Git is not installed or not in PATH.
  pause
  exit /b 1
)

rem A fresh copy (clone) has no author name yet; use the project's GitHub account
git config user.name >nul 2>nul || git config user.name "linyuchi58"
git config user.email >nul 2>nul || git config user.email "linyuchi58@users.noreply.github.com"

set /p VER=<VERSION
for /f "tokens=* delims= " %%a in ("%VER%") do set VER=%%a
echo Saving version v%VER% ...
git add -A
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "v%VER% (details in CHANGELOG.md)"
  if errorlevel 1 goto failed
) else (
  echo No new changes to save.
)
git rev-parse -q --verify "refs/tags/v%VER%" >nul
if errorlevel 1 (
  git tag -a "v%VER%" -m "v%VER%"
  if errorlevel 1 goto failed
) else (
  echo Tag v%VER% already exists, skipped.
)
git push
if errorlevel 1 goto failed
git push --tags
if errorlevel 1 goto failed
echo.
echo Done. v%VER% is saved and uploaded to GitHub.
pause
exit /b 0

:failed
echo.
echo FAILED. Please send a screenshot of the messages above to Claude.
pause
exit /b 1
