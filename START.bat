@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
start "" cmd /c "timeout /t 3 >nul && start http://localhost:5181"
npm run dev
