// Eden Apps: the apps ElevEden makes, with who made them, how to install them and a download.
// Every downloadable file is a fixed path in this file - nothing in a request picks a path on disk.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO_ROOT = path.resolve(__dirname, '../../../..');

const APPS = [
  {
    id: 'yden-restore',
    name: 'Yden Restore',
    tagline: 'A glass cloud media vault for Windows.',
    description: 'Drag media into your cloud-synced vault folder (Google Drive, OneDrive, Dropbox), free local disk space, and restore any file to its original place with one click.',
    madeBy: 'Russell (GitHub @wearecyberrock) for ElevEden',
    builtWith: 'C# and WPF on .NET Framework 4.x, written with Claude Sonnet 5.5 as the AI pair-programmer',
    basedOn: 'A rebuild of the original Yuhden Restorer. It still reads the vaults that app made (locations.json).',
    released: '2026-10-18',
    commit: '3b3451a',
    platform: 'Windows 10 or 11 (64-bit) with .NET Framework 4.x, which Windows already includes',
    category: 'Utility',
    os: 'Windows 10/11',
    features: [
      'Verified copies: each file is size-checked in the vault before the original is removed, with progress, cancel and undo',
      'Library with search, filters, an inspector and image preview',
      'Smart Scan finds big media files in the folders you watch',
      'Insights, an activity log, a floating orb, a tray icon and Ctrl+K quick actions',
      'Light and dark theme, accent colours, Acrylic/Mica glass'
    ],
    install: [
      'Click Download to get Yden Restore.exe. To check the file, run Get-FileHash ".\\Yden Restore.exe" in PowerShell and compare it with the SHA-256 shown here.',
      'Move the file to any folder you like, for example Documents\\Apps. There is no installer and nothing else to install.',
      'Double-click Yden Restore.exe. The app is not code-signed yet, so Windows SmartScreen may say "Windows protected your PC". Click More info, then Run anyway.',
      'In Settings, choose your vault folder inside your Google Drive, OneDrive or Dropbox sync folder. If Google Drive is set up, Yden suggests "CapCut Media Vault" in it.',
      'Drag media onto the window (or use Add Files / Add Folder in the Library, or Ctrl+O). Yden copies each file to the vault, checks it, then frees the space on your PC. Restore puts a file back where it came from.'
    ],
    uninstall: 'Restore any files you still need on this PC first, then delete Yden Restore.exe. Settings and the activity log are in %LOCALAPPDATA%\\YdenRestore; delete that folder to reset. Files already in your vault stay in your cloud folder.',
    build: {
      source: 'Yden Restore/ in the ElevEden repository (src/App.cs, Core.cs, Program.cs, Shot.cs, main.xaml)',
      steps: [
        { label: 'Build (uses the C# compiler that ships with Windows)', command: 'powershell -ExecutionPolicy Bypass -File build.ps1' },
        { label: 'Output', command: 'out\\Yden Restore.exe' },
        { label: 'Engine self-test', command: '"Yden Restore.exe" --selftest result.log' }
      ]
    },
    download: { file: path.join(REPO_ROOT, 'Yden Restore', 'Yden Restore.exe'), name: 'Yden Restore.exe', type: 'application/vnd.microsoft.portable-executable' }
  }
];

const hashes = new Map(); // file -> { mtimeMs, size, sha256 }
function fileInfo(file) {
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  if (!st.isFile()) return null;
  const known = hashes.get(file);
  if (known && known.mtimeMs === st.mtimeMs && known.size === st.size) return known;
  const info = { mtimeMs: st.mtimeMs, size: st.size, sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') };
  hashes.set(file, info);
  return info;
}

function publicApp(app) {
  const { download, ...rest } = app;
  const info = download ? fileInfo(download.file) : null;
  return { ...rest, download: info ? { name: download.name, size: info.size, sha256: info.sha256, url: '/api/apps/' + app.id + '/download' } : null };
}

function list() { return APPS.map(publicApp); }

function mount(app) {
  app.get(['/apps', '/apps/'], (req, res) => res.sendFile(path.join(__dirname, 'public', 'apps.html')));
  app.get('/api/apps', (req, res) => res.json({ apps: list() }));
  app.get('/api/apps/:id/download', (req, res) => {
    const entry = APPS.find((a) => a.id === req.params.id);
    if (!entry || !entry.download || !fileInfo(entry.download.file)) return res.status(404).json({ error: 'This app has no download on this server' });
    res.type(entry.download.type);
    res.download(entry.download.file, entry.download.name);
  });
}

module.exports = { APPS, list, mount, fileInfo };
