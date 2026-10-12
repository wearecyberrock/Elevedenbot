$ErrorActionPreference = 'Stop'
$temporary = Join-Path ([IO.Path]::GetTempPath()) ('eleveden-launcher-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $temporary | Out-Null
try {
    $key = Join-Path $temporary 'test key'
    Set-Content -LiteralPath $key -Value 'fixture, not a private key'
    $config = Join-Path $temporary 'connection.json'
    . (Join-Path $PSScriptRoot '../scripts/cloud-dashboard.ps1') -ConfigFile $config
    function Assert($condition, $message) { if (-not $condition) { throw $message } }
    $c = [pscustomobject]@{ host='179.236.72.118';user='root';key=$key;sshPort=22;localPort=3001;appPort=3000;appPath='/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean';repositoryPath='/opt/Elevedenbot';service='eleveden' }
    Assert-Config $c
    foreach ($case in @(@('host','evil;command'),@('host','-oProxyCommand=evil'),@('user','root;evil'),@('localPort','0'),@('appPath','/tmp/$(evil)'),@('appPath','/tmp/../escape'),@('service','bot;evil'))) {
        $copy = $c | ConvertTo-Json | ConvertFrom-Json
        $copy.($case[0]) = $case[1]
        $rejected = $false
        try { Assert-Config $copy } catch { $rejected = $true }
        Assert $rejected ('Unsafe setting accepted: ' + $case[0])
    }
    $c | ConvertTo-Json | Set-Content -LiteralPath $config
    $loaded = Get-Configuration
    Assert ($loaded.host -eq $c.host) 'Saved host not restored'
    Assert (-not ((Get-Content $config -Raw) -match 'password|passphrase')) 'Secrets entered saved settings'
    function ssh.exe { $script:captured = @($args); $global:LASTEXITCODE = 0 }
    Invoke-Remote $c "systemctl status eleveden --no-pager"
    Assert ($script:captured -contains $key) 'SSH key path with spaces was not passed intact'
    Assert ($script:captured -contains 'StrictHostKeyChecking=ask') 'Host verification was disabled'
    Assert ($script:captured[-1] -eq 'systemctl status eleveden --no-pager') 'Remote command changed'
    Start-Tunnel $c
    Assert ($script:captured -contains '127.0.0.1:3001:127.0.0.1:3000') 'Forward is not loopback-bound'
    Assert ($script:captured[-1] -eq 'systemctl start eleveden && exec sleep infinity') 'New connection did not start the cloud bot'
    Assert ($script:captured -contains 'ExitOnForwardFailure=yes') 'Forward failure not checked'
    function Get-CimInstance { [pscustomobject]@{CommandLine='ssh -L 127.0.0.1:3001:127.0.0.1:3000 root@179.236.72.118';ProcessId=777} }
    function Get-NetTCPConnection { [pscustomobject]@{OwningProcess=888} }
    $rejected = $false
    try { Open-Dashboard $c } catch { $rejected = $_.Exception.Message -match 'another program' }
    Assert $rejected 'Unrelated local listener was reused'
    function Get-NetTCPConnection { [pscustomobject]@{OwningProcess=777} }
    function Invoke-WebRequest { [pscustomobject]@{StatusCode=200;Content='<script>fetch("/api/auth/login")</script>'} }
    function Start-Process { $script:opened = $args[0] }
    Open-Dashboard $c
    Assert ($script:opened -eq 'http://127.0.0.1:3001/login') 'Existing tunnel did not open dashboard'
    function Get-NetTCPConnection { }
    function Start-Process {
        param([string]$FilePath, [string]$ArgumentList, [switch]$PassThru)
        if ($FilePath -eq 'powershell.exe') {
            Assert ($ArgumentList -match 'cloud-dashboard.ps1" -TunnelOnly') 'Child launcher script path was lost'
            Assert ($ArgumentList.Contains($config)) 'Child settings path was lost'
            return [pscustomobject]@{HasExited=$false}
        }
        $script:opened = $FilePath
    }
    Open-Dashboard $c
    Assert ($script:opened -eq 'http://127.0.0.1:3001/login') 'New tunnel did not open dashboard'
    function Start-Process { return [pscustomobject]@{HasExited=$true} }
    $rejected = $false
    try { Open-Dashboard $c } catch { $rejected = $_.Exception.Message -match 'window exited' }
    Assert $rejected 'Exited SSH window was ignored'
    Write-Host 'PASS: launcher settings, hostile input rejection, SSH argument handling, host verification, loopback forwarding, port collision protection and dashboard reuse.'
} finally { Remove-Item -LiteralPath $temporary -Recurse -Force }
