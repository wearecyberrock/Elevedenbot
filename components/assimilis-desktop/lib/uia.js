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
if ($env:ASSIMILIS_ONLY_APP -eq '1') { $out.title = [string](Get-Process -Id $procId).MainWindowTitle }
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

// Choosing an option in a dropdown or list (Windows): expand the control, then select the list item named
// $env:AOPT (SelectionItem or Invoke). Prints ok, nopattern or stale.
const SELECT_SCRIPT = ACT_SCRIPT.replace(/\$p = \$null\s*\nif \(\$env:AMODE -eq 'fill'\)[\s\S]*$/, '') + `
$p = $null
if ($hit.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) { $p.Expand(); Start-Sleep -Milliseconds 300 }
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $env:AOPT)
$item = $hit.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
if (-not $item) { $item = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond) }
if (-not $item) { 'nopattern'; exit }
$q = $null
if ($item.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$q)) { $q.Select(); 'ok'; exit }
if ($item.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$q)) { $q.Invoke(); 'ok'; exit }
'nopattern'
`;
function selectArgs(control, option) {
  return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SELECT_SCRIPT],
    env: { AI: String(control.i), ATYPE: control.type, ANAME: control.name, AMODE: 'select', ATEXT: '', AOPT: String(option || '') } };
}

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

// ---- Mac: the same controls list and the same no-mouse actions through the Accessibility API (System Events,
// JavaScript for Automation). Needs Accessibility permission for Assimilis. Values come in through environment
// variables ($.getenv), never the script text. ----
const MAC_COMMON = `
ObjC.import('stdlib');
const se = Application('System Events');
const proc = se.applicationProcesses.whose({ frontmost: true })[0];
const KEEP = { AXButton: 'Button', AXTextField: 'Edit', AXTextArea: 'Edit', AXSearchField: 'Edit', AXCheckBox: 'CheckBox', AXRadioButton: 'RadioButton',
  AXLink: 'Hyperlink', AXMenuItem: 'MenuItem', AXMenuButton: 'Button', AXPopUpButton: 'ComboBox', AXComboBox: 'ComboBox', AXTab: 'TabItem', AXStaticText: 'Text', AXImage: 'Image' };
function each(fn) {
  let i = 0; const win = proc.windows[0]; const els = win.entireContents();
  for (const e of els) {
    if (i >= 300) break;
    let role; try { role = e.role(); } catch (_) { continue; }
    const t = KEEP[role]; if (!t) continue;
    let name = ''; try { name = String(e.title() || e.description() || e.name() || ''); } catch (_) {}
    if (!name && t !== 'Edit' && t !== 'ComboBox') continue;
    if (t === 'Text' && name.length < 2) continue;
    let pos, size; try { pos = e.position(); size = e.size(); } catch (_) { continue; }
    if (!pos || !size || size[0] <= 1 || size[1] <= 1) continue;
    if (fn(e, i, t, name.slice(0, 80), pos, size) === false) return;
    i++;
  }
}
`;
const MAC_READ = MAC_COMMON + `
const out = { app: proc.name(), title: '', controls: [] };
try {
  out.title = String(proc.windows[0].name() || '');
  each((e, i, t, name, pos, size) => {
    let v = ''; let secure = false;
    try { secure = e.subrole() === 'AXSecureTextField'; } catch (_) {}
    if (t === 'Edit' || t === 'ComboBox') { try { v = secure ? '(hidden)' : String(e.value() || ''); } catch (_) {} }
    out.controls.push({ i, type: t, name, value: v.slice(0, 40), x: pos[0], y: pos[1], w: size[0], h: size[1] });
  });
} catch (_) {}
JSON.stringify(out);
`;
const MAC_ACT = MAC_COMMON + `
const want = Number($.getenv('AI')); let res = 'stale';
try {
  each((e, i, t, name) => {
    if (i !== want) return true;
    if (t !== $.getenv('ATYPE') || name !== $.getenv('ANAME')) { res = 'stale'; return false; }
    try {
      if ($.getenv('AMODE') === 'fill') { e.value = $.getenv('ATEXT'); res = 'ok'; }
      else { e.actions.byName('AXPress').perform(); res = 'ok'; }
    } catch (_) { res = 'nopattern'; }
    return false;
  });
} catch (_) { res = 'nopattern'; }
res;
`;
function macReadArgs() { return { file: 'osascript', args: ['-l', 'JavaScript', '-e', MAC_READ], env: {} }; }
function macActArgs(control, mode, text) {
  return { file: 'osascript', args: ['-l', 'JavaScript', '-e', MAC_ACT],
    env: { AI: String(control.i), ATYPE: control.type, ANAME: control.name, AMODE: mode, ATEXT: mode === 'fill' ? String(text || '') : '' } };
}

// The front app and its window title on a Mac (focus mode).
const MAC_FRONT_TITLE = ['-e', 'tell application "System Events" to set p to first application process whose frontmost is true', '-e', 'tell application "System Events" to return (name of p) & "|" & (name of front window of p)'];

// The front app's name, bundle id and window title on a Mac (dictation's kind of app: OpenWhispr's classifier reads
// "name bundle.id", and a browser by its window title). Each part is '' when the app doesn't give it.
const MAC_FRONT_ID = ['-e', 'tell application "System Events"', '-e', 'set p to first application process whose frontmost is true',
  '-e', 'set b to ""', '-e', 'try', '-e', 'set b to bundle identifier of p', '-e', 'end try',
  '-e', 'set t to ""', '-e', 'try', '-e', 'set t to name of front window of p', '-e', 'end try',
  '-e', 'return (name of p) & "|" & b & "|" & t', '-e', 'end tell'];

// The front app on a Mac (System Events), for the never-touch check.
const MAC_FRONT = ['-e', 'tell application "System Events" to get name of first application process whose frontmost is true'];

module.exports = { MAC_FRONT_ID, MAC_FRONT_TITLE, SELECT_SCRIPT, selectArgs, SCRIPT, ACT_SCRIPT, CURSOR_SCRIPT, MAC_READ, MAC_ACT, args, actArgs, macReadArgs, macActArgs, parse, MAC_FRONT };
