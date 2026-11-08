@echo off
REM Assimilis Desktop Setup Launcher (Windows)
setlocal
cd /d "%~dp0"
python setup_wizard.py %*
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo If Python is not in PATH, please install Python 3.10+ from python.org
    pause
)
