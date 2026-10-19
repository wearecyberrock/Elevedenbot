# Yden Restore

A glass, Apple-style cloud media vault for Windows. Drag media into your cloud-synced vault folder (Google Drive, OneDrive, Dropbox), free local disk space, and restore any file to its original place with one click.

- Verified copies (size-checked before the original is removed), progress, cancel and undo
- Library with search, filters, inspector and image preview
- Smart Scan for big media in watched folders
- Insights, activity log, floating orb, tray icon, Ctrl+K quick actions
- Light/dark theme, accent colours, Acrylic/Mica glass
- Reads vaults made by the original Yuhden Restorer (`locations.json`)

## Run
Double-click `Yden Restore.exe` (Windows 10/11, .NET Framework 4.x - already installed).

## Build
```
powershell -ExecutionPolicy Bypass -File build.ps1
```
Output goes to `out\Yden Restore.exe`. Engine self-test: `"Yden Restore.exe" --selftest result.log`.
