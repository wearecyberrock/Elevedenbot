param([switch]$Menu, [switch]$Configure, [switch]$TunnelOnly, [string]$ConfigFile)
$ErrorActionPreference = 'Stop'
$script:LauncherScriptPath = $PSCommandPath
if (-not $ConfigFile) { $ConfigFile = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'ElevEdenCloud\connection.json' }

function Read-Setting([string]$Label, [string]$Default) {
    $value = Read-Host "$Label [$Default]"
    if ([string]::IsNullOrWhiteSpace($value)) { return $Default }
    return $value.Trim()
}
function Assert-Config($c) {
    if ($c.host -notmatch '^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$') { throw 'Enter a server IPv4 address or DNS hostname, without spaces or options.' }
    if ($c.user -notmatch '^[A-Za-z_][A-Za-z0-9_-]{0,47}$') { throw 'Invalid SSH username.' }
    foreach ($field in @('sshPort','localPort','appPort')) {
        $number = 0
        if (-not [int]::TryParse([string]$c.$field, [ref]$number) -or $number -lt 1 -or $number -gt 65535) { throw "$field must be 1-65535." }
    }
    foreach ($field in @('appPath','repositoryPath')) {
        if ($c.$field -notmatch '^/[A-Za-z0-9_ /.-]+$' -or $c.$field -match '/\.\.(?:/|$)') { throw "Use an absolute Linux $field without shell symbols or parent traversal." }
    }
    if ($c.service -notmatch '^[A-Za-z0-9][A-Za-z0-9_.@-]{0,80}$') { throw 'Invalid service name.' }
    if (-not (Test-Path -LiteralPath $c.key -PathType Leaf)) { throw 'SSH key file not found. Select your existing private-key path; do not upload the key.' }
    if ($c.key -match '["\r\n]') { throw 'Key paths cannot contain double quotes or line breaks.' }
}
function Get-Configuration([switch]$Edit) {
    $old = $null
    if (Test-Path -LiteralPath $ConfigFile) { $old = Get-Content -LiteralPath $ConfigFile -Raw | ConvertFrom-Json }
    if ($old -and -not $Edit) { Assert-Config $old; return $old }
    Write-Host 'Enter connection settings. Press Enter to keep each default.'
    Write-Host 'Only addresses, ports and file paths are saved. Passwords and key contents are never saved.'
    $keyDefault = Join-Path $env:USERPROFILE '.ssh\id_ed25519'
    $c = [ordered]@{
        host = Read-Setting 'VPS public IP or hostname' $(if ($old) {$old.host} else {'179.236.72.118'})
        user = Read-Setting 'SSH username' $(if ($old) {$old.user} else {'root'})
        key = Read-Setting 'Private SSH key file on this laptop' $(if ($old) {$old.key} else {$keyDefault})
        sshPort = Read-Setting 'SSH port' $(if ($old) {$old.sshPort} else {'22'})
        localPort = Read-Setting 'Laptop browser port' $(if ($old) {$old.localPort} else {'3001'})
        appPort = Read-Setting 'Bot port on the VPS' $(if ($old) {$old.appPort} else {'3000'})
        repositoryPath = Read-Setting 'Repository folder on VPS' $(if ($old) {$old.repositoryPath} else {'/opt/Elevedenbot'})
        appPath = Read-Setting 'Application folder on VPS' $(if ($old) {$old.appPath} else {'/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean'})
        service = Read-Setting 'Systemd service name' $(if ($old) {$old.service} else {'eleveden'})
    }
    $result = [pscustomobject]$c
    Assert-Config $result
    New-Item -ItemType Directory -Path (Split-Path $ConfigFile) -Force | Out-Null
    $result | ConvertTo-Json | Set-Content -LiteralPath $ConfigFile -Encoding UTF8
    return $result
}
function Get-SshArguments($c) {
    return @('-i', $c.key, '-p', [string]$c.sshPort, '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=ask', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3')
}
function Invoke-Remote($c, [string]$Command) {
    $arguments = @(Get-SshArguments $c) + @('-t', "$($c.user)@$($c.host)", $Command)
    & ssh.exe @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Remote command failed. Check the message above; no passwords should be pasted into chat.' }
}
function Start-Tunnel($c) {
    $sudo = if ($c.user -eq 'root') {''} else {'sudo '}
    $command = $sudo + 'systemctl start ' + $c.service + ' && exec sleep infinity'
    $arguments = @(Get-SshArguments $c) + @('-t', '-o', 'ExitOnForwardFailure=yes', '-L', "127.0.0.1:$($c.localPort):127.0.0.1:$($c.appPort)", "$($c.user)@$($c.host)", $command)
    Write-Host 'Leave this tunnel window open. Ctrl+C closes only your connection, not the VPS bot.'
    & ssh.exe @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Tunnel failed. Key passphrase, VPS password and dashboard password are separate.' }
}
function Open-Dashboard($c) {
    $url = "http://127.0.0.1:$($c.localPort)/login"
    $matching = @(Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" | Where-Object {
        $_.CommandLine -like "*127.0.0.1:$($c.localPort):127.0.0.1:$($c.appPort)*" -and $_.CommandLine -like "*$($c.user)@$($c.host)*"
    })
    $listener = @(Get-NetTCPConnection -LocalPort ([int]$c.localPort) -State Listen -ErrorAction SilentlyContinue)
    if ($listener.Count -and -not @($listener | Where-Object { $matching.ProcessId -contains $_.OwningProcess }).Count) {
        throw 'This laptop port belongs to another program. Use Manage Cloud Server to choose a different local port.'
    }
    $tunnel = $null
    if (-not $listener.Count) {
        # Start another copy of this trusted script; SSH handles all secret prompts itself.
        $args = '-NoProfile -ExecutionPolicy Bypass -File "' + $script:LauncherScriptPath + '" -TunnelOnly -ConfigFile "' + $ConfigFile + '"'
        $tunnel = Start-Process powershell.exe -ArgumentList $args -PassThru
    }
    for ($attempt=0; $attempt -lt 90; $attempt++) {
        if ($tunnel -and $tunnel.HasExited) { throw 'SSH tunnel window exited. Check the SSH error and key passphrase.' }
        try {
            $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -eq 200 -and $response.Content -match 'api/auth/login') {
                Start-Process $url
                Write-Host 'Dashboard opened. Use your DASHBOARD_USER and dashboard password.'
                return
            }
        } catch { }
        Start-Sleep -Seconds 1
    }
    throw 'Dashboard did not respond. Check the SSH window, then use Manage Cloud Server to check/start the service.'
}
function Main {
    if (-not (Get-Command ssh.exe -ErrorAction SilentlyContinue)) { throw 'Install the Windows OpenSSH Client optional feature first.' }
    $c = Get-Configuration -Edit:$Configure
    if ($TunnelOnly) { Start-Tunnel $c; return }
    if (-not $Menu) { Open-Dashboard $c; return }
    while ($true) {
        Write-Host "`nElevEden Cloud - $($c.host)"
        Write-Host '1 Open dashboard | 2 Check/start bot | 3 Pull updates from GitHub & restart (deploy_cloud.sh)'
        Write-Host '4 Reset dashboard admin login | 5 Check admin login | 6 Connection settings | 0 Exit'
        $choice = Read-Host 'Choose [1]'
        $sudo = if ($c.user -eq 'root') {''} else {'sudo '}
        switch ($choice) {
            {$_ -eq '' -or $_ -eq '1'} { Open-Dashboard $c }
            '2' { Invoke-Remote $c ($sudo + 'systemctl start ' + $c.service + ' && systemctl status ' + $c.service + ' --no-pager -n 8') }
            '3' { Invoke-Remote $c ("cd -- '" + $c.appPath + "' && " + $sudo + "bash scripts/deploy_cloud.sh && systemctl status " + $c.service + " --no-pager -n 8") }
            '4' { Invoke-Remote $c ("cd -- '$($c.appPath)' && " + $sudo + "python3 scripts/cloud-admin.py --reset --service $($c.service) --username shakiradmin") }
            '5' { Invoke-Remote $c ("cd -- '$($c.appPath)' && " + $sudo + "python3 scripts/cloud-admin.py --check") }
            '6' { $c = Get-Configuration -Edit }
            '0' { return }
            default { Write-Host 'Choose a listed option.' }
        }
    }
}
if ($MyInvocation.InvocationName -ne '.') {
    try { Main } catch { Write-Host ('Launcher stopped: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }
}
