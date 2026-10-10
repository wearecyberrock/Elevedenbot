@echo off
title AI Companion Server
echo Starting AI Companion Server...
cd /d "%~dp0"
py -3 server.py
pause
