@echo off
REM ==============================================================================
REM Assimilis Local Workstation Launcher (Windows CMD)
REM ==============================================================================
title Assimilis Local Workstation

echo ========================================================
echo           ASSIMILIS LOCAL WORKSTATION LAUNCHER          
echo ========================================================

where python >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [!] Error: Python is not installed or not in your PATH.
    echo     Please install Python 3.10+ from https://www.python.org/
    pause
    exit /b 1
)

set HERMES_WEBUI_HOST=127.0.0.1
set HERMES_WEBUI_PORT=8790
set HERMES_WEBUI_STATE_DIR=%~dp0data\state
set HERMES_WEBUI_BOT_NAME=Assimilis
set HERMES_WEBUI_COOKIE_NAME=assimilis_session
set HERMES_WEBUI_MAX_UPLOAD_MB=50

if not exist "%~dp0data\state" mkdir "%~dp0data\state"

if not exist "%~dp0webui\.env" (
    if exist "%~dp0webui\.env.example" (
        echo [*] Creating default local .env file...
        copy "%~dp0webui\.env.example" "%~dp0webui\.env" >nul
    )
)

if exist "%~dp0webui\.venv\Scripts\activate.bat" (
    echo [*] Activating local virtual environment...
    call "%~dp0webui\.venv\Scripts\activate.bat"
)

echo.
echo --------------------------------------------------------
echo   Starting Assimilis WebUI & Object World...
echo   URL: http://127.0.0.1:8790/
echo   Object World: http://127.0.0.1:8790/static/notes.html
echo --------------------------------------------------------
echo Press Ctrl+C to stop.
echo.

cd /d "%~dp0webui"
python server.py
pause
