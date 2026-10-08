@echo off
TITLE ElevEden WhatsApp Bot Setup and Launcher
color 0A

echo ==========================================
echo      ElevEden WhatsApp Bot Launcher
echo ==========================================
echo.

node -v >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js is not installed!
    echo Please install it from https://nodejs.org/
    pause
    exit /b
)

if not exist node_modules (
    echo [INFO] Installing dependencies, please wait...
    call npm install --strict-ssl=false
    echo.
)

if not exist .env (
    echo [INFO] No API Key found.
    set /p "apikey=Please paste your Gemini API Key: "
    echo GEMINI_API_KEY=%apikey%>.env
    echo [SUCCESS] API Key saved to .env file!
    echo.
)

echo [INFO] Booting up ElevEden Bot...
echo.
node index.js
pause
