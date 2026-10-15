@echo off
cd /d "%~dp0.."
echo Starting Angel dashboard at http://127.0.0.1:4777
start "" http://127.0.0.1:4777
node angel\server.js
