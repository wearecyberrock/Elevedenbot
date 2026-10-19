$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$fw = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"
$wpf = "$fw\WPF"
$csc = "$fw\csc.exe"
$out = Join-Path $root "out"; New-Item -ItemType Directory -Force $out | Out-Null
$ico = Join-Path $out "app.ico"
$refs = @("$wpf\PresentationFramework.dll","$wpf\PresentationCore.dll","$wpf\WindowsBase.dll","$fw\System.Xaml.dll","$fw\System.Web.Extensions.dll","$fw\System.Windows.Forms.dll","$fw\System.Drawing.dll","$fw\System.Core.dll","$fw\System.dll","$fw\System.IO.Compression.dll","$fw\System.IO.Compression.FileSystem.dll") | % { "/r:$_" }
$srcs = Get-ChildItem "$root\src\*.cs" | % FullName
function Build($exe, $withIcon) {
  $a = @("/nologo","/target:winexe","/main:YdenRestore.Program","/optimize+","/out:$exe","/resource:$root\src\main.xaml,main.xaml") + $refs
  if ($withIcon) { $a += "/win32icon:$ico" }
  & $csc @a @srcs
  if ($LASTEXITCODE -ne 0) { throw "compile failed" }
}
$tmp = Join-Path $out "stage1.exe"
Build $tmp $false
Start-Process $tmp -ArgumentList "--make-icon","`"$ico`"" -Wait
$guiExe = Join-Path $out "Betta File Explorer.exe"
Build $guiExe $true
Copy-Item $guiExe (Join-Path $out "Yden Restore.exe") -Force
Remove-Item $tmp -ErrorAction SilentlyContinue

# Build CLI tool (betta.exe, bfe.exe, yden.exe)
$cliExe = Join-Path $out "betta.exe"
$cliA = @("/nologo","/target:exe","/main:YdenRestore.CliProgram","/optimize+","/out:$cliExe") + $refs
& $csc @cliA @srcs
if ($LASTEXITCODE -ne 0) { throw "CLI compile failed" }
Copy-Item $cliExe (Join-Path $out "bfe.exe") -Force
Copy-Item $cliExe (Join-Path $out "yden.exe") -Force

# Copy to repo root and Desktop
try { Copy-Item $guiExe (Join-Path $root "Yden Restore.exe") -Force } catch { }
try { Copy-Item $cliExe (Join-Path $root "betta.exe") -Force } catch { }
try { Copy-Item $guiExe "C:\Users\shaki\Desktop\Betta File Explorer.exe" -Force } catch { }
try { Copy-Item $cliExe "C:\Users\shaki\Desktop\betta.exe" -Force } catch { }
try { Copy-Item (Join-Path $out "bfe.exe") "C:\Users\shaki\Desktop\bfe.exe" -Force } catch { }

# Deploy to global PATH
$binDir = "C:\Users\shaki\bin"
if (Test-Path $binDir) {
  Copy-Item $cliExe (Join-Path $binDir "betta.exe") -Force
  Copy-Item (Join-Path $out "bfe.exe") (Join-Path $binDir "bfe.exe") -Force
  Copy-Item (Join-Path $out "yden.exe") (Join-Path $binDir "yden.exe") -Force
}
$winApps = "C:\Users\shaki\AppData\Local\Microsoft\WindowsApps"
if (Test-Path $winApps) {
  Copy-Item $cliExe (Join-Path $winApps "betta.exe") -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $out "bfe.exe") (Join-Path $winApps "bfe.exe") -Force -ErrorAction SilentlyContinue
}

Write-Host "BUILD OK - Built & Deployed Betta File Explorer.exe and CLI tools (betta.exe, bfe.exe, yden.exe)"
