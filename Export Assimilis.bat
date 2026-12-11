@echo off
setlocal
cd /d "%~dp0"

set "PY_EXE="
if exist "%~dp0.venv\Scripts\python.exe" set "PY_EXE=%~dp0.venv\Scripts\python.exe"
if "%PY_EXE%"=="" where py >nul 2>&1 && set "PY_EXE=py"
if "%PY_EXE%"=="" set "PY_EXE=python"

if not "%~1"=="" (
  "%PY_EXE%" "%~dp0scripts\export_portable.py" %*
  exit /b %ERRORLEVEL%
)

echo ========================================================
echo   ASSIMILIS 3 - ZERO-REBUILD DEVICE EXPORTER
echo ========================================================
echo.
echo   [1] Full Portable Export ZIP  (move to another PC - zero agent rebuilds)
echo   [2] Prebuilt Agents Pack ZIP  (overlay for GitHub Releases / git clone)
echo   [3] Refresh Prebuilt Manifest (.assimilis-prebuilt-manifest.json only)
echo.
set /p CHOICE="Choose 1, 2, or 3 [1]: "
if "%CHOICE%"=="" set "CHOICE=1"

if "%CHOICE%"=="1" (
  "%PY_EXE%" "%~dp0scripts\export_portable.py" --mode portable
) else if "%CHOICE%"=="2" (
  "%PY_EXE%" "%~dp0scripts\export_portable.py" --mode prebuilt-pack
) else if "%CHOICE%"=="3" (
  "%PY_EXE%" "%~dp0scripts\export_portable.py" --stamp-only
) else (
  echo Invalid choice: %CHOICE%
  exit /b 1
)

echo.
pause
