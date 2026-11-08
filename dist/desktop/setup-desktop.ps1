<#
.SYNOPSIS
    Assimilis Desktop Setup Launcher (Windows PowerShell)
#>
[CmdletBinding()]
param()

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

if (Get-Command python -ErrorAction SilentlyContinue) {
    python setup_wizard.py
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
    py setup_wizard.py
} else {
    Write-Host "[ERROR] Python 3.10+ was not found in PATH. Please install Python from https://www.python.org/" -ForegroundColor Red
    Pause
}
