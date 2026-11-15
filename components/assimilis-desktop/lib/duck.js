// "Mute other sound while I talk" (optional, off by default): the speakers are muted while Jarvis listens, and
// unmuted afterwards only if Assimilis muted them (if you had muted them yourself, they stay muted).
// Windows: the Core Audio endpoint through a tiny PowerShell/C# shim. Mac: AppleScript. Linux: not available.
const WIN = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume { int f(); int g(); int h(); int i(); int j(); int k(); int l(); int m(); int n(); int o(); int p();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid ctx); int GetMute(out bool pbMute); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
public static class AssimilisMute {
  static IAudioEndpointVolume Vol() { var e = (IMMDeviceEnumerator)(new MMDeviceEnumerator()); IMMDevice d; e.GetDefaultAudioEndpoint(0, 1, out d);
    var id = typeof(IAudioEndpointVolume).GUID; object o; d.Activate(ref id, 23, IntPtr.Zero, out o); return (IAudioEndpointVolume)o; }
  public static bool Get() { bool m; Vol().GetMute(out m); return m; }
  public static void Set(bool m) { var g = Guid.Empty; Vol().SetMute(m, ref g); }
}
"@
if ($env:ASSIMILIS_MUTE -eq 'get') { [AssimilisMute]::Get() } else { [AssimilisMute]::Set($env:ASSIMILIS_MUTE -eq '1'); 'ok' }
`;
function args(platform, what) {           // what: 'get' | 'mute' | 'unmute'
  if (platform === 'win32') return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WIN], env: { ASSIMILIS_MUTE: what === 'get' ? 'get' : what === 'mute' ? '1' : '0' } };
  if (platform === 'darwin') {
    if (what === 'get') return { file: 'osascript', args: ['-e', 'output muted of (get volume settings)'], env: {} };
    return { file: 'osascript', args: ['-e', 'set volume ' + (what === 'mute' ? 'with' : 'without') + ' output muted'], env: {} };
  }
  return null;
}
const isMuted = (out) => /^\s*true\s*$/i.test(String(out || ''));
module.exports = { args, isMuted };
