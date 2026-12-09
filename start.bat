@echo off
setlocal
set "ROOT=%~dp0"
if /I "%~1"=="--mcp" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%start.ps1" -Mcp %2 %3 %4 %5 %6 %7 %8 %9
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%start.ps1" %*
)
exit /b %ERRORLEVEL%
