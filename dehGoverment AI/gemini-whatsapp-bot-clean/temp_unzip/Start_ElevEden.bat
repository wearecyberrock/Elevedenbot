@echo off
TITLE ElevEden WhatsApp Bot Setup & Launcher
color 0A

echo ==========================================
echo      ElevEden WhatsApp Bot Launcher
echo ==========================================
echo.

:: Check if Node.js is installed
node -v >nul 2>&1
IF %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js is not installed! 
    echo Please download and install it from https://nodejs.org/
    echo Press any key to exit...
    pause >nul
    exit
)

:: Install dependencies if missing
IF NOT EXIST "node_modules" (
    echo [INFO] First time setup detected. Installing dependencies (this may take a minute)...
    call npm install --strict-ssl=false
    echo.
)

:: Ask for API Key if .env is missing
IF NOT EXIST ".env" (
    echo [INFO] No API Key found. Let's set it up!
    set /p apikey="Please paste your Gemini API Key: "
    echo GEMINI_API_KEY=%apikey% > .env
    echo [SUCCESS] API Key saved to .env file!
    echo.
)

echo [INFO] Booting up ElevEden Bot...
echo.
node index.js
pause
