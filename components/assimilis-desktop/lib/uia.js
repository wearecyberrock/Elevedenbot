// Reading the front window's controls on Windows (UI Automation, built into Windows; no extra install).
// One PowerShell call returns JSON: the app's process name, the window title, and up to 300 visible controls with
// their kind, name, value, and position in screen pixels. Nothing from the model goes into this script.
const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @"
using System; using System.Runtime.InteropServices;
public class AssimilisFront { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); }
"@
$h = [AssimilisFront]::GetForegroundWindow(); $procId = 0; [void][AssimilisFront]::GetWindowThreadProcessId($h, [ref]$procId)
$app = (Get-Process -Id $procId).ProcessName
$out = [ordered]@{ app = $app; title = ''; controls = @() }
if ($env:ASSIMILIS_ONLY_APP -ne '1') {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
  $out.title = $root.Current.Name
  $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $keep = 'Button','Edit','ComboBox','CheckBox','RadioButton','Hyperlink','MenuItem','TabItem','ListItem','TreeItem','Document','Text','Image','SplitButton'
  $list = New-Object System.Collections.ArrayList; $i = 0
  foreach ($e in $all) {
    if ($i -ge 300) { break }
    $c = $e.Current
    if ($c.IsOffscreen) { continue }
    $t = ($c.ControlType.ProgrammaticName -replace 'ControlType.', '')
    if ($keep -notcontains $t) { continue }
    $n = [string]$c.Name; if (-not $n -and $t -ne 'Edit' -and $t -ne 'ComboBox') { continue }
    if ($t -eq 'Text' -and $n.Length -lt 2) { continue }
    $r = $c.BoundingRectangle; if ($r.Width -le 1 -or $r.Height -le 1) { continue }
    $v = ''; $vp = $null
    if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) { $v = [string]$vp.Current.Value }
    if ($c.IsPassword) { $v = '(hidden)' }
    [void]$list.Add([ordered]@{ i = $i; type = $t; name = $n.Substring(0, [Math]::Min(80, $n.Length)); value = $v.Substring(0, [Math]::Min(40, $v.Length)); x = [int]$r.X; y = [int]$r.Y; w = [int]$r.Width; h = [int]$r.Height })
    $i++
  }
  $out.controls = $list
}
$out | ConvertTo-Json -Depth 4 -Compress
`;

// Acting on a control WITHOUT moving your mouse (background mode): find control number $env:AI again with the
// same filters, check its kind and name still match, then press it (Invoke / Toggle / Select / Expand) or set its
// text (Value). Prints ok, nopattern (needs the real mouse) or stale (the window changed). The text comes in
// through an environment variable, never the script.
const ACT_SCRIPT = SCRIPT.replace(/\$out \| ConvertTo-Json -Depth 4 -Compress\s*$/, '') + `
$want = [int]$env:AI; $hit = $null; $j = 0
foreach ($e in $all) {
  $c = $e.Current
  if ($c.IsOffscreen) { continue }
  $t = ($c.ControlType.ProgrammaticName -replace 'ControlType.', '')
  if ($keep -notcontains $t) { continue }
  $n = [string]$c.Name; if (-not $n -and $t -ne 'Edit' -and $t -ne 'ComboBox') { continue }
  if ($t -eq 'Text' -and $n.Length -lt 2) { continue }
  $r = $c.BoundingRectangle; if ($r.Width -le 1 -or $r.Height -le 1) { continue }
  if ($j -eq $want) { $hit = $e; break }
  $j++
}
if (-not $hit) { 'stale'; exit }
$hc = $hit.Current; $ht = ($hc.ControlType.ProgrammaticName -replace 'ControlType.', '')
if ($ht -ne $env:ATYPE -or ([string]$hc.Name).Substring(0, [Math]::Min(80, ([string]$hc.Name).Length)) -ne $env:ANAME) { 'stale'; exit }
$p = $null
if ($env:AMODE -eq 'fill') {
  if ($hit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$p) -and -not $p.Current.IsReadOnly) { $p.SetValue($env:ATEXT); 'ok' } else { 'nopattern' }
  exit
}
if ($hit.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke(); 'ok'; exit }
if ($hit.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$p)) { $p.Toggle(); 'ok'; exit }
if ($hit.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select(); 'ok'; exit }
if ($hit.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) { $p.Expand(); 'ok'; exit }
'nopattern'
`;

function actArgs(control, mode, text) {
  return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ACT_SCRIPT],
    env: { AI: String(control.i), ATYPE: control.type, ANAME: control.name, AMODE: mode, ATEXT: mode === 'fill' ? String(text || '') : '' } };
}

// Your mouse position, so a borrowed cursor can be put back.
const CURSOR_SCRIPT = 'Add-Type -AssemblyName System.Windows.Forms; $p=[System.Windows.Forms.Cursor]::Position; "$($p.X),$($p.Y)"';

function args(onlyApp) {
  return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], env: onlyApp ? { ASSIMILIS_ONLY_APP: '1' } : {} };
}

// The JSON back from PowerShell, cleaned (PowerShell turns a one-item list into an object).
function parse(stdout) {
  let d;
  try { d = JSON.parse(String(stdout || '').trim()); } catch (_) { return null; }
  if (!d || typeof d !== 'object') return null;
  let controls = d.controls == null ? [] : (Array.isArray(d.controls) ? d.controls : [d.controls]);
  controls = controls.filter((c) => c && Number.isInteger(c.i)).map((c) => ({
    i: c.i, type: String(c.type || ''), name: String(c.name || ''), value: String(c.value || ''),
    x: Number(c.x) || 0, y: Number(c.y) || 0, w: Number(c.w) || 0, h: Number(c.h) || 0
  }));
  return { app: String(d.app || ''), title: String(d.title || ''), controls };
}

// The front app on a Mac (System Events), for the never-touch check.
const MAC_FRONT = ['-e', 'tell application "System Events" to get name of first application process whose frontmost is true'];

module.exports = { SCRIPT, ACT_SCRIPT, CURSOR_SCRIPT, args, actArgs, parse, MAC_FRONT };
