<#
.SYNOPSIS
  Assimilis 3 — Native Standalone Desktop App Launcher (zero browser tabs, zero terminal popups, live editable source folder).
.DESCRIPTION
  1. Ensures the local Assimilis 3 server is listening on http://127.0.0.1:8780 (silently starts it in the background if not).
  2. Launches Assimilis in a dedicated standalone frameless app window (Chrome/Edge --app mode with isolated profile),
     with its own taskbar window, zero address bar, and zero browser tabs — while reading live editable files & hot-load addons!
  3. Use -CreateShortcut to place a native Assimilis icon on your Windows Desktop.
#>
param(
    [ValidateSet("world", "delegation")]
    [string]$Page = "world",
    [int]$Port = 8780,
    [switch]$CreateShortcut,
    [switch]$NoWindow
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$TargetUrl = "http://127.0.0.1:$Port/$Page"
$HealthUrl = "http://127.0.0.1:$Port/api/auth/status"
$DataDir = Join-Path $RepoRoot "data"
$ProfileDir = Join-Path $DataDir "app-window-profile"
$LogFile = Join-Path $DataDir "desktop_app_server.log"
$IconPath = Join-Path $RepoRoot "server\static\favicon.ico"
$VbsLauncher = Join-Path $RepoRoot "Assimilis App.vbs"

if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }

if ($CreateShortcut) {
    $desktop = [Environment]::GetFolderPath("Desktop")
    $lnkPath = Join-Path $desktop "Assimilis.lnk"
    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut($lnkPath)
    $sc.TargetPath = "$env:SystemRoot\System32\wscript.exe"
    $sc.Arguments = "`"$VbsLauncher`""
    $sc.WorkingDirectory = $RepoRoot
    if (Test-Path $IconPath) { $sc.IconLocation = "$IconPath,0" }
    $sc.Description = "Assimilis 3 — Native Desktop AI OS (Live Editable Source + Hot-Load Holograms & Addons)"
    $sc.Save()
    Write-Output "[ok] Created Desktop App shortcut: $lnkPath"
    if ($NoWindow) { exit 0 }
}

function Test-AssimilisUp {
    param([string]$Url)
    try {
        $req = [System.Net.WebRequest]::Create($Url)
        $req.Proxy = $null
        $req.Timeout = 2000
        $resp = $req.GetResponse()
        $code = [int]$resp.StatusCode
        $resp.Close()
        return ($code -eq 200)
    } catch {
        return $false
    }
}

# 1. Silently boot Assimilis server in background if not already running
if (-not (Test-AssimilisUp -Url $HealthUrl)) {
    $startScript = Join-Path $RepoRoot "start.ps1"
    $manifestPath = Join-Path $RepoRoot ".assimilis-prebuilt-manifest.json"
    $fastFlag = if (Test-Path $manifestPath) { " --no-build" } else { "" }
    $psArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`" -NoAccounts -Port $Port --non-interactive$fastFlag"
    Start-Process -FilePath "powershell.exe" -ArgumentList $psArgs -WorkingDirectory $RepoRoot -WindowStyle Hidden | Out-Null
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Milliseconds 600
        if (Test-AssimilisUp -Url $HealthUrl) { break }
    }
}

if ($NoWindow) { exit 0 }

# 2. Launch dedicated frameless standalone app window (zero browser tabs, zero address bar)
$appHosts = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$hostExe = $appHosts | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($hostExe) {
    if (-not (Test-Path $ProfileDir)) { New-Item -ItemType Directory -Path $ProfileDir -Force | Out-Null }
    # Clear inherited proxy env vars so localhost 127.0.0.1 never stalls or shows a blank window
    $env:HTTP_PROXY = ""
    $env:HTTPS_PROXY = ""
    $env:http_proxy = ""
    $env:https_proxy = ""
    $winArgs = @(
        "--app=$TargetUrl",
        "--user-data-dir=$ProfileDir",
        "--window-size=1280,760",
        "--window-position=40,20",
        "--proxy-bypass-list=127.0.0.1;localhost",
        "--class=AssimilisDesktop",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-features=TranslateUI"
    )
    Start-Process -FilePath $hostExe -ArgumentList $winArgs -WorkingDirectory $RepoRoot | Out-Null
    Write-Output "[ok] Launched Assimilis 3 Desktop App window: $TargetUrl"
} else {
    Start-Process $TargetUrl | Out-Null
}
