@echo off
setlocal
title ElevEden Cloud Control Center

:MENU
cls
echo ==============================================================
echo              ELEVEDEN CLOUD CONTROL CENTER
echo ==============================================================
echo.
echo   [1] Secure SSH Tunnel Dashboard (RECOMMENDED)
echo       - Encrypted via your private SSH key
echo       - Opens http://localhost:3001 in browser
echo.
echo   [2] Manage Cloud Server & Diagnostics
echo       - Service Status, Live Logs, Restart Bot, Recovery
echo.
echo   [3] Direct Web Dashboard (Public IP)
echo       - Opens http://179.236.72.118 directly
echo.
echo   [4] Close Public Port 80 on VPS (Maximum Security Lockdown)
echo.
echo   [5] Exit
echo.
echo ==============================================================
set /p choice="Select an option [1-5]: "

if "%choice%"=="1" goto OPTION1
if "%choice%"=="2" goto OPTION2
if "%choice%"=="3" goto OPTION3
if "%choice%"=="4" goto OPTION4
if "%choice%"=="5" goto EXIT
goto MENU

:OPTION1
cls
echo Starting Secure Encrypted SSH Tunnel...
echo (Enter your SSH key passphrase when prompted)
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "& '%~dp0scripts\cloud-dashboard.ps1' -TunnelOnly"
pause
goto MENU

:OPTION2
cls
echo Opening Cloud Management Menu...
call "%~dp0Manage_Cloud_Server.bat"
pause
goto MENU

:OPTION3
cls
echo Opening Direct Public Dashboard in default browser...
start http://179.236.72.118
goto MENU

:OPTION4
cls
echo Locking down Public Port 80 on VPS...
powershell -Command "ssh -i $env:USERPROFILE\.ssh\id_ed25519 root@179.236.72.118 'systemctl stop nginx && systemctl disable nginx && echo Public port 80 closed successfully.'"
pause
goto MENU

:EXIT
exit /b 0
