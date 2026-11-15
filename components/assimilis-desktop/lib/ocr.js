// Finding words on the screen with Windows' own OCR (Windows.Media.Ocr, built into Windows 10/11): for buttons
// and text that UI Automation does not name. One PowerShell call reads a screenshot file (path in $env:OCRIMG) and
// prints JSON lines: each word with its box in screenshot pixels. Nothing from the model goes into the script.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:OCRIMG)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$out = New-Object System.Collections.ArrayList
foreach ($line in $result.Lines) {
  $ws = @($line.Words)
  if ($ws.Count -eq 0) { continue }
  $x1 = ($ws | ForEach-Object { $_.BoundingRect.X } | Measure-Object -Minimum).Minimum
  $y1 = ($ws | ForEach-Object { $_.BoundingRect.Y } | Measure-Object -Minimum).Minimum
  $x2 = ($ws | ForEach-Object { $_.BoundingRect.X + $_.BoundingRect.Width } | Measure-Object -Maximum).Maximum
  $y2 = ($ws | ForEach-Object { $_.BoundingRect.Y + $_.BoundingRect.Height } | Measure-Object -Maximum).Maximum
  [void]$out.Add([ordered]@{ text = $line.Text; x = [int]$x1; y = [int]$y1; w = [int]($x2 - $x1); h = [int]($y2 - $y1) })
}
$out | ConvertTo-Json -Compress
`;

function args(imagePath) {
  return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], env: { OCRIMG: String(imagePath) } };
}

// Lines of text with boxes (screenshot pixels); a one-line result comes back as an object.
function parse(stdout) {
  let d; try { d = JSON.parse(String(stdout || '').trim()); } catch (_) { return []; }
  const list = Array.isArray(d) ? d : d ? [d] : [];
  return list.filter((l) => l && typeof l.text === 'string').map((l) => ({ text: l.text, x: Number(l.x) || 0, y: Number(l.y) || 0, w: Number(l.w) || 0, h: Number(l.h) || 0 }));
}

// The line that best matches the words (exact, then contains); its centre in screenshot pixels.
function find(lines, text) {
  const want = String(text || '').trim().toLowerCase();
  if (!want) return null;
  const hit = lines.find((l) => l.text.trim().toLowerCase() === want) || lines.find((l) => l.text.toLowerCase().includes(want));
  return hit ? { x: hit.x + hit.w / 2, y: hit.y + hit.h / 2 } : null;
}

module.exports = { SCRIPT, args, parse, find };
