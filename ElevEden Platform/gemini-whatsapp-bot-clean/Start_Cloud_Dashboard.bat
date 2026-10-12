@echo off
setlocal
echo Starting Instant Auto-Authenticating Encrypted SSH Tunnel...
node "%~dp0auto_tunnel.js"
if errorlevel 1 pause
