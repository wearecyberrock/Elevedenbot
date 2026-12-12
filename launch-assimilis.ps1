# Assimilis v4.5 Windows Launcher
# Checks if Assimilis is already running on 127.0.0.1:8780; if not, starts start.bat
# in a minimized window, waits up to 20s for /world, then opens an app window.
$ErrorActionPreference = 'Stop'

$Root      = 'C:\Users\shaki\Desktop\Assimilis'
$HealthUrl = 'http://127.0.0.1:8780/api/health/agent'
$WorldUrl  = 'http://127.0.0.1:8780/world'

function Test-Endpoint([string]$Url) {
    try {
        $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
        return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400)
    } catch {
        return $false
    }
}

function Open-AppWindow([string]$Target) {
    $candidates = @(
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
    )
    foreach ($browser in $candidates) {
        if ($browser -and (Test-Path $browser)) {
            Start-Process -FilePath $browser -ArgumentList "--app=$Target"
            return
        }
    }
    Start-Process -FilePath $Target
}

if (-not (Test-Endpoint $HealthUrl)) {
    $startBat = Join-Path $Root 'start.bat'
    Start-Process -FilePath $startBat -WorkingDirectory $Root -WindowStyle Minimized

    $deadline = (Get-Date).AddSeconds(20)
    while (-not (Test-Endpoint $WorldUrl)) {
        if ((Get-Date) -gt $deadline) {
            break
        }
        Start-Sleep -Milliseconds 500
    }
}

Open-AppWindow $WorldUrl
