@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\cloud-dashboard.ps1" -Menu
if errorlevel 1 pause
