<#
.SYNOPSIS
  Build or rebuild bundled Assimilis agent components on Windows.
.EXAMPLE
  .\scripts\build_components.ps1
  .\scripts\build_components.ps1 --only botkit openmausbot
  .\scripts\build_components.ps1 --force
#>
param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$BuildArgs
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Py = Join-Path $Root '.venv\Scripts\python.exe'
if (-not (Test-Path $Py)) {
  $Py = 'python'
}

& $Py (Join-Path $Root 'scripts\build_components.py') @BuildArgs
exit $LASTEXITCODE
