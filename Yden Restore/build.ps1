$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$fw = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"
$wpf = "$fw\WPF"
$csc = "$fw\csc.exe"
$out = Join-Path $root "out"; New-Item -ItemType Directory -Force $out | Out-Null
$ico = Join-Path $out "app.ico"
$refs = @("$wpf\PresentationFramework.dll","$wpf\PresentationCore.dll","$wpf\WindowsBase.dll","$fw\System.Xaml.dll","$fw\System.Web.Extensions.dll","$fw\System.Windows.Forms.dll","$fw\System.Drawing.dll","$fw\System.Core.dll","$fw\System.dll") | % { "/r:$_" }
$srcs = Get-ChildItem "$root\src\*.cs" | % FullName
function Build($exe, $withIcon) {
  $a = @("/nologo","/target:winexe","/optimize+","/out:$exe","/resource:$root\src\main.xaml,main.xaml") + $refs
  if ($withIcon) { $a += "/win32icon:$ico" }
  & $csc @a @srcs
  if ($LASTEXITCODE -ne 0) { throw "compile failed" }
}
$tmp = Join-Path $out "stage1.exe"
Build $tmp $false
Start-Process $tmp -ArgumentList "--make-icon","`"$ico`"" -Wait
Build (Join-Path $out "Yden Restore.exe") $true
Remove-Item $tmp -ErrorAction SilentlyContinue
Write-Host "BUILD OK"
