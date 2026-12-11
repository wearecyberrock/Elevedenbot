<#
.SYNOPSIS
  Start Assimilis Desktop directly from source on Windows (PowerShell).
  Creates/reuses a local .venv (hash-stamped so repeat boots skip pip/uv in 0ms),
  stores all runtime state in ./data, and opens on a stable port (default 127.0.0.1:8780).

.EXAMPLE
  .\start.ps1
  .\start.ps1 -Mcp
  .\start.ps1 -Port 9000
#>
param(
  [switch]$Mcp,
  [int]$Port = 0,
  [switch]$SyncOnly,
  [switch]$NoAccounts,
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$ExtraArgs
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Venv = Join-Path $Root '.venv'
$Py = Join-Path $Venv 'Scripts\python.exe'
$Stamp = Join-Path $Venv '.assimilis-deps.sha256'

function Write-Info([string]$Msg) {
  if ($Mcp) { [Console]::Error.WriteLine($Msg) } else { Write-Host $Msg }
}

function Find-SysPython {
  if ($env:PYTHON -and (Test-Path $env:PYTHON)) { return @($env:PYTHON) }
  foreach ($c in @('py', 'python', 'python3')) {
    $cmd = Get-Command $c -ErrorAction SilentlyContinue
    if ($cmd) {
      if ($c -eq 'py') { return @($cmd.Source, '-3') }
      return @($cmd.Source)
    }
  }
  throw 'Python 3.12+ is required. Install Python (https://python.org) or uv (https://docs.astral.sh/uv/).'
}

$UvCmd = Get-Command uv -ErrorAction SilentlyContinue

if (-not (Test-Path $Py)) {
  Write-Info '[assimilis] Creating local .venv...'
  if ($UvCmd) {
    & $UvCmd.Source venv $Venv | Out-Null
  } else {
    $sys = Find-SysPython
    if ($sys.Length -gt 1) { & $sys[0] $sys[1] -m venv $Venv } else { & $sys[0] -m venv $Venv }
  }
  if (-not (Test-Path $Py)) { throw "Failed to create .venv at $Venv" }
}

$WantHash = (& $Py (Join-Path $Root 'scripts\bootstrap_local.py') --print-deps-hash).Trim()
$HaveHash = if (Test-Path $Stamp) { (Get-Content $Stamp -Raw).Trim() } else { '' }

if ($WantHash -ne $HaveHash) {
  Write-Info '[assimilis] Installing/updating Python dependencies into .venv (one-time)...'
  $ReqTmp = Join-Path $Venv '.hermes-reqs.txt'
  $OvrTmp = Join-Path $Venv '.hermes-overrides.txt'
  $extractCode = @'
import re, sys, tomllib
data = tomllib.load(open(sys.argv[1], "rb"))
reqs = []
for raw in data.get("project", {}).get("dependencies", []):
    if raw.startswith("ruamel.yaml.clib"):
        continue
    cleaned = re.sub(r";\s*python_version\s*>=\s*['\"]3\.14['\"]\s*$", "", raw)
    cleaned = re.sub(r"python_version\s*>=\s*['\"]3\.14['\"]\s+and\s+", "", cleaned)
    cleaned = re.sub(r"\s+and\s+python_version\s*>=\s*['\"]3\.14['\"]", "", cleaned)
    reqs.append(cleaned)
open(sys.argv[2], "w", encoding="utf-8").write("\n".join(reqs) + "\n")
overrides = data.get("tool", {}).get("uv", {}).get("override-dependencies", [])
open(sys.argv[3], "w", encoding="utf-8").write("\n".join(overrides) + "\n")
'@
  $extractCode | & $Py - (Join-Path $Root 'hermes-agent\pyproject.toml') $ReqTmp $OvrTmp
  if ($LASTEXITCODE -ne 0) { throw "Failed to extract Hermes requirements (exit $LASTEXITCODE)" }
  $UvBin = if ($UvCmd) { $UvCmd.Source } else { Join-Path $Venv 'Scripts\uv.exe' }
  if (-not (Test-Path $UvBin)) {
    & $Py -m pip install --disable-pip-version-check -q uv
    if ($LASTEXITCODE -ne 0) { throw "Failed to bootstrap uv inside .venv" }
  }
  & $UvBin pip install --python $Py -q -r (Join-Path $Root 'server\requirements.txt')
  if ($LASTEXITCODE -ne 0) { throw "Failed to install server requirements" }
  & $UvBin pip install --python $Py -q --override $OvrTmp -r $ReqTmp
  if ($LASTEXITCODE -ne 0) { throw "Failed to install hermes-agent requirements" }
  Set-Content -Path $Stamp -Value $WantHash -Encoding utf8
}

$HermesExe = Join-Path $Venv 'Scripts\hermes.exe'
if (-not (Test-Path $HermesExe) -and (Test-Path (Join-Path $Root 'hermes-agent\pyproject.toml'))) {
  Write-Info '[assimilis] Registering bundled hermes console entry in .venv...'
  $UvBin = if ($UvCmd) { $UvCmd.Source } else { Join-Path $Venv 'Scripts\uv.exe' }
  if (Test-Path $UvBin) {
    & $UvBin pip install --python $Py -q --no-deps -e (Join-Path $Root 'hermes-agent')
  } else {
    & $Py -m pip install --disable-pip-version-check -q --no-deps -e (Join-Path $Root 'hermes-agent')
  }
}

$LaunchArgs = @((Join-Path $Root 'scripts\bootstrap_local.py'))
if ($Mcp) { $LaunchArgs += '--mcp' }
if ($Port -gt 0) { $LaunchArgs += @('--port', "$Port") }
if ($SyncOnly) { $LaunchArgs += '--sync-only' }
if ($NoAccounts) { $LaunchArgs += '--no-accounts' }
if ($ExtraArgs) { $LaunchArgs += $ExtraArgs }

& $Py @LaunchArgs
exit $LASTEXITCODE
