@echo off
echo ===================================================
echo     Starting BURMONTE ElevEden AI WhatsApp Bot
echo ===================================================
echo.
cd /d "%~dp0"

echo [1/2] Checking dependencies...
call npm install --no-audit --no-fund

echo.
echo [2/2] Booting up the bot and dashboard...
node index.js

echo.
echo Bot process ended or crashed.
pause
