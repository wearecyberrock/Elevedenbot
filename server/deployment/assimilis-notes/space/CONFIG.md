#meta

# Assimilis Notes settings
SilverBullet reads its settings from this page. It stays on the server, so Obsidian on your phone and laptop never sees it.

Your notes are always kept on each device for offline use. The settings below also keep the Assimilis add-ons there (maths fonts, graphs, Python), so maths draws and code runs with no connection. They download once per device. PDFs, slides and videos are fetched when you open them.

```space-lua
-- assimilis-notes-config: v1
config.set("sync.documents", true)
config.set("sync.ignore", { "*.pdf", "*.ppt", "*.pptx", "*.doc", "*.docx", "*.xls", "*.xlsx", "*.zip", "*.mp4", "*.mov", "*.mp3", "*.m4a" })
```
