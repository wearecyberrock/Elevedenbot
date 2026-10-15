@echo off
cd /d "%~dp0.."
set ANGEL_OPEN=1
echo Angel is running. Close this window to stop it.
node angel\server.js
pause
