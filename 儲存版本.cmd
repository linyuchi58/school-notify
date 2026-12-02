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
set /p VER=<VERSION
for /f "tokens=* delims= " %%a in ("%VER%") do set VER=%%a
echo Saving version v%VER% ...
git add -A
git commit -m "v%VER% (details in CHANGELOG.md)"
git rev-parse -q --verify "refs/tags/v%VER%" >nul
if errorlevel 1 (
  git tag -a "v%VER%" -m "v%VER%"
) else (
  echo Tag v%VER% already exists, skipped.
)
git push
git push --tags
echo.
echo Done. Check the messages above for any errors.
pause
