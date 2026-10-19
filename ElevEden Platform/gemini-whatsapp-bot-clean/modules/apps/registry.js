// Eden Apps: the apps ElevEden makes, with who made them, how to install them and a download.
// Every downloadable file is a fixed path in this file - nothing in a request picks a path on disk.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const YDEN = path.join(REPO_ROOT, 'Yden Restore');

const APPS = [
  {
    id: 'yden-restore',
    name: 'Betta File Explorer',
    aka: 'Yden Restore',
    tagline: 'Betta File Explorer: a glass file explorer and cloud media vault for Windows.',
    description: 'Stash media in your Google Drive vault to free disk space, auto-route messy exports into the right client folders, and restore any file to its original place in one click. Two-way location tethers mean editors like CapCut never lose track of a file ("Media Offline"). Built for creators, students and AI agents.',
    madeBy: 'Russell (GitHub @wearecyberrock) for ElevEden',
    builtWith: 'C# and WPF on .NET Framework 4.x. First version written with Claude Sonnet 5.5; this version (routing, client profiles, agent CLI) added with Antigravity',
    basedOn: 'A rebuild of the original Yuhden Restorer. It still reads the vaults that app made (locations.json).',
    released: '2026-10-18',
    commit: 'f66d912',
    platform: 'Windows 10 or 11 (64-bit) with .NET Framework 4.x, which Windows already includes',
    category: 'Utility',
    os: 'Windows 10/11',
    features: [
      'Auto-Route & Clean (Ctrl+R): matches messy export names, renames them to CLIENT_FORMAT_DATE_NAME and files them into each client\'s folders. Anything it can\'t match goes to Downloads\\_Unsorted with an UNKNOWN_ prefix for review',
      'Client profiles with their own vault subfolders (videos, raw footage, audio, project files and more)',
      'Safe local tether: routed files are backed up to Drive and stay on your PC for editing until you choose Free local copy',
      'Safety shield: installers, programs, scripts, system files, unfinished downloads and lock files are never moved',
      'Verified copies: each file is size-checked in the vault before the original is removed, with cancel and undo',
      'Explorer tools: glass right-click menu, search, live C: drive bar, floating drop orb, Ctrl+K command palette and an in-app Help & Guide (F1)',
      'betta command-line tool for AI agents and scripts: status, list, search, route, stash and restore with short JSON answers'
    ],
    install: [
      'Click Download app to get Betta File Explorer.exe. To check the file, run Get-FileHash ".\\Betta File Explorer.exe" in PowerShell and compare it with the SHA-256 shown here.',
      'Move the file to any folder you like, for example Documents\\Apps. There is no installer and nothing else to install.',
      'Double-click Betta File Explorer.exe. The app is not code-signed yet, so Windows SmartScreen may say "Windows protected your PC". Click More info, then Run anyway.',
      'In Settings, choose your vault folder inside your Google Drive sync folder. If Google Drive is set up, the app suggests "CapCut Media Vault" in it.',
      'Drag media onto the window, or press Ctrl+O. Press Ctrl+R to auto-route and clean your Downloads. F1 opens the full guide.',
      'Optional, for agents and scripts: download betta.exe, put it in a folder on your PATH (for example %USERPROFILE%\\bin), then run betta --status in any terminal.'
    ],
    uninstall: 'Restore any files you still need on this PC first, then delete Betta File Explorer.exe (and betta.exe if you added it). Settings and the activity log are in %LOCALAPPDATA%\\BettaFileExplorer (older installs: %LOCALAPPDATA%\\YdenRestore); delete that folder to reset. Files already in your vault stay in your cloud folder.',
    build: {
      source: 'Yden Restore/ in the ElevEden repository (src/*.cs and main.xaml)',
      steps: [
        { label: 'Build the app and the betta tool (uses the C# compiler that ships with Windows)', command: 'powershell -ExecutionPolicy Bypass -File build.ps1' },
        { label: 'Output', command: 'out\\Betta File Explorer.exe  out\\betta.exe' },
        { label: 'Engine self-test', command: '"Betta File Explorer.exe" --selftest result.log' }
      ],
      note: 'After building, build.ps1 copies the exes to the maker\'s own Desktop and bin folders. On another PC, remove the two "Deploy" sections at the end of the script first.'
    },
    downloads: [
      { key: 'app', label: 'Download app', file: path.join(YDEN, 'Yden Restore.exe'), name: 'Betta File Explorer.exe' },
      { key: 'cli', label: 'Download betta.exe (command-line tool)', file: path.join(YDEN, 'betta.exe'), name: 'betta.exe' }
    ]
  }
];

const EXE = 'application/vnd.microsoft.portable-executable';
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
  const { downloads = [], ...rest } = app;
  const files = [];
  downloads.forEach((d, i) => {
    const info = fileInfo(d.file);
    if (info) files.push({ key: d.key, label: d.label, name: d.name, size: info.size, sha256: info.sha256, url: '/api/apps/' + app.id + '/download' + (i ? '/' + d.key : '') });
  });
  return { ...rest, downloads: files, download: (downloads[0] && files.find((f) => f.key === downloads[0].key)) || null };
}

function list() { return APPS.map(publicApp); }

function mount(app) {
  app.get(['/apps', '/apps/'], (req, res) => res.sendFile(path.join(__dirname, 'public', 'apps.html')));
  app.get('/api/apps', (req, res) => res.json({ apps: list() }));
  app.get(['/api/apps/:id/download', '/api/apps/:id/download/:key'], (req, res) => {
    const entry = APPS.find((a) => a.id === req.params.id);
    const d = entry && entry.downloads && (req.params.key ? entry.downloads.find((x) => x.key === req.params.key) : entry.downloads[0]);
    if (!d || !fileInfo(d.file)) return res.status(404).json({ error: 'This app has no such download on this server' });
    res.type(EXE);
    res.download(d.file, d.name);
  });
}

module.exports = { APPS, list, mount, fileInfo };
