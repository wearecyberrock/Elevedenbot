<#
.SYNOPSIS
    Assimilis Local Workstation Launcher (Windows PowerShell)
#>

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$WebuiDir = Join-Path $ScriptDir "webui"

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "          ASSIMILIS LOCAL WORKSTATION LAUNCHER          " -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

# 1. Check Python
$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $PythonCmd) {
    $PythonCmd = Get-Command python3 -ErrorAction SilentlyContinue
}

if (-not $PythonCmd) {
    Write-Host "[!] Error: Python 3.10+ is required but not found in your PATH." -ForegroundColor Red
    Write-Host "    Download and install Python from https://www.python.org/" -ForegroundColor Yellow
    exit 1
}

$PyVersion = & $PythonCmd.Source --version
Write-Host "[*] Found $PyVersion" -ForegroundColor Green

# 2. Environment Configuration
$env:HERMES_WEBUI_HOST = if ($env:HERMES_WEBUI_HOST) { $env:HERMES_WEBUI_HOST } else { "127.0.0.1" }
$env:HERMES_WEBUI_PORT = if ($env:HERMES_WEBUI_PORT) { $env:HERMES_WEBUI_PORT } else { "8790" }
$env:HERMES_WEBUI_STATE_DIR = if ($env:HERMES_WEBUI_STATE_DIR) { $env:HERMES_WEBUI_STATE_DIR } else { (Join-Path $ScriptDir "data\state") }
$env:HERMES_WEBUI_BOT_NAME = "Assimilis"
$env:HERMES_WEBUI_COOKIE_NAME = "assimilis_session"
$env:HERMES_WEBUI_MAX_UPLOAD_MB = "50"

if (-not (Test-Path $env:HERMES_WEBUI_STATE_DIR)) {
    New-Item -ItemType Directory -Path $env:HERMES_WEBUI_STATE_DIR -Force | Out-Null
}

$EnvFile = Join-Path $WebuiDir ".env"
$EnvExample = Join-Path $WebuiDir ".env.example"
if ((-not (Test-Path $EnvFile)) -and (Test-Path $EnvExample)) {
    Write-Host "[*] Initializing local .env from .env.example..." -ForegroundColor Gray
    Copy-Item $EnvExample $EnvFile
}

$VenvActivate = Join-Path $WebuiDir ".venv\Scripts\Activate.ps1"
if (Test-Path $VenvActivate) {
    Write-Host "[*] Activating virtual environment ($VenvActivate)..." -ForegroundColor Gray
    & $VenvActivate
}

Write-Host ""
Write-Host "--------------------------------------------------------" -ForegroundColor White
Write-Host "  Starting Assimilis WebUI & Object World..." -ForegroundColor Green
Write-Host "  URL: http://$($env:HERMES_WEBUI_HOST):$($env:HERMES_WEBUI_PORT)/" -ForegroundColor Cyan
Write-Host "  Object World: http://$($env:HERMES_WEBUI_HOST):$($env:HERMES_WEBUI_PORT)/static/notes.html" -ForegroundColor Cyan
Write-Host "--------------------------------------------------------" -ForegroundColor White
Write-Host "Press Ctrl+C to terminate." -ForegroundColor Gray
Write-Host ""

Set-Location $WebuiDir
& $PythonCmd.Source server.py
