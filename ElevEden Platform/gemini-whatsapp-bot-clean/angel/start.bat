@echo off
cd /d "%~dp0.."
set ANGEL_OPEN=1
echo Starting Angel at http://localhost:3000/angel  (close this window to stop it)
node angel\server.js
pause
