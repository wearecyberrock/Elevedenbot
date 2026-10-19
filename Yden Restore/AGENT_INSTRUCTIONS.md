# ⚡ Betta File Explorer (BFE) — Agent Integration & Protocol Specification

> **Version:** 2.0.0  
> **Target OS:** Windows 10 / 11 (64-bit)  
> **Global CLI Names:** `betta.exe`, `bfe.exe`, `yden.exe`  
> **GUI Application:** `Betta File Explorer.exe`  
> **Default Cloud Vault:** `C:\Users\<user>\Google Drive Streaming\My Drive\CapCut Media Vault`

---

## 1. What is Betta File Explorer?

**Betta File Explorer** is a high-performance, agent-native file management and cloud vault system designed to bridge AI coding agents (Antigravity, Claude, Cursor, LLMs) and human creative workflows (CapCut, Premiere, DaVinci Resolve, school coursework, brand assets).

### The Core Problem It Solves:
1. **Token Exhaustion:** AI agents executing `dir`, `Get-ChildItem`, or custom Python discovery scripts burn **800 to 3,000 tokens** per turn just parsing raw directory output.
2. **Local C: Drive Bloat:** Video editors and creators accumulate 50GB–200GB+ of 4K clips, WhatsApp videos, and AI-generated image downloads that choke the primary SSD.
3. **"Media Offline" Disasters:** Manually moving clips into Google Drive breaks absolute file paths in CapCut and Premiere Pro project files (`.cpk`, `.prproj`).
4. **Messy Browser Downloads:** AI image downloads (e.g., `Gemini_Generated_Image_twqpi5twqpi5twqp.png`) and WhatsApp videos clutter `Downloads` and `Desktop` with random hashes.

---

## 2. Token-Optimized Agent Protocol (<100 Tokens)

All Betta File Explorer CLI commands output **pure, machine-readable JSON** directly to standard out with zero ANSI escaping or unnecessary noise.

| Command | Purpose | Average Output Tokens |
| :--- | :--- | :--- |
| `betta status` | Free C: drive space, vault path, active project, and vault count | ~70 tokens |
| `betta set-project <id>` | Switches active project tag (e.g. `DRL`, `LNR`, `RKB`, `BND`, `EVS`, `JLT`, `EED`) | ~40 tokens |
| `betta get-project` | Returns active project and recent project history | ~35 tokens |
| `betta clear-project` | Clears project tag to route via 7 company profiles or rules | ~30 tokens |
| `betta auto-route-on` | Activates real-time background watcher on Downloads/Desktop | ~35 tokens |
| `betta auto-route-off` | Pauses background watcher | ~30 tokens |
| `betta keep-local-on` | Enables Safe Tether (files kept local for editing while backing up) | ~35 tokens |
| `betta keep-local-off` | Enables Direct Move (files moved directly to vault to free disk) | ~35 tokens |
| `betta route [dir] [--keep-local]` | Batches and routes files into company/category cloud folders | ~80 tokens |
| `betta stash <path> [--keep-local]` | Formats name, backs up to cloud, optionally frees space, saves tether | ~60 tokens |
| `betta restore <key>` | Restores file byte-for-byte to original local path | ~45 tokens |
| `betta list [filter]` | Lists files in vault filtered by keyword/category | ~15 tokens / item |
| `betta clean` | Scans Desktop & Downloads for total reclaimable bytes | ~75 tokens |
| `betta search <query>` | Simultaneous dual-search across cloud vault & local disk | ~80 tokens |

---

## 3. 2-Stage Hybrid Auto-Routing Architecture

### Stage 1: Fuzzy Trigger Matching Layer (Aliases & Delimiters)
Editors and clients export files with messy, inconsistent names (e.g. `lnr11v3`, `dre lord`, `drellard`, `decor vs bendeani`).
Betta matches against regex patterns and word boundaries (`\b` or `(^|[\s\-_0-9\(\)\[\]\.])`) so short acronyms never trigger false matches (e.g., words like `children` will not trigger `dre`, `address` will not trigger `eed`).

### Stage 2: Canonical Output Standardization Layer
Once detected, files are automatically renamed according to the standardized formula:
$$\text{[CLIENT\_ID]\_[FORMAT]\_[DATE]\_[ORIGINAL\_NAME].[ext]}$$
- *Example:* `lnr11v3.mp4` $\rightarrow$ `LNR_VID_20261018_V11-Certified-Operator.mp4`
- **Format Codes:** `VID` (Video), `AUD` (Audio), `IMG` (Image), `PRJ` (Projects/Edits), `DOC` (Documents), `AST` (Assets/Other).

### The 7 Client Company Profiles & Target Subfolders:
1. **DRL (DreLorde Distributors)**: `Clients\DreLorde Distributors\` (`Videos`, `Project Files`, `Audio`)
2. **LNR (LNR Equipment & Haulage)**: `Clients\LNR Equipment & Haulage\` (`Reels & Videos`, `Raw Footage`, `Approved Exports`)
3. **RKB (RKB Couriers)**: `Clients\RKB Couriers\` (`Social Exports`, `Brand Assets`)
4. **BND (Bendeani's Events)**: `Clients\Bendeanis Events\` (`Edited Reels`, `Audio`)
5. **EVS (Evolve Signs)**: `Clients\Evolve Signs\` (`Mockups & Videos`)
6. **JLT (Jamark Luxury Transport)**: `Clients\Jamark Luxury Transport\` (`VIP Transport Reels`)
7. **EED (ElevEden Brand)**: `Internal\ElevEden Brand\` (`Docs`, `Content`)
8. **Catch-All / Unmatched**: `Downloads\_Unsorted\` (prefixed `UNKNOWN_` for easy manual review)

---

## 4. App & Installer Safety Shield

Betta File Explorer includes a hardened Safety Shield. It **NEVER** hijacks, renames, or routes application installers, setup files, drivers, or system lock files:
- **Protected Extensions:** `.exe`, `.msi`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.reg`, `.dll`, `.sys`, `.ini`, `.lnk`, `.iso`, `.dmg`, `.pkg`, `.appx`, `.msix`, `.torrent`, `.crdownload`, `.tmp`, `.part`, `.opdownload`.
- **Protected Installer Keywords:** `setup`, `installer`, `install`, `update`, `patch`, `driver`, `chrome`, `firefox`, `vlc`, `antigravity`.
- **Protected Lock Files:** `~$*` (Office lock files) and `.*` (hidden Unix files).

---

## 4. The CapCut 100% Zero-Offline-Media Guarantee

Every file routed or stashed through Betta File Explorer updates the cloud manifest located at:
`...\CapCut Media Vault\locations.json`

```json
{
  "vault_created_at": "2026-03-24 14:20:00",
  "files": {
    "LNR\\LNR - Gemini_Image_twqpi5.png": {
      "original_path": "C:\\Users\\shaki\\Downloads\\LNR - Gemini_Image_twqpi5.png",
      "size_bytes": 4829104,
      "stashed_at": "2026-10-18 22:15:30",
      "status": "Stashed"
    }
  }
}
```

### The Two-Way Tether:
1. **Stash to Cloud:** The local file is renamed cleanly, copied to Google Drive with byte verification (`.yden-part`), recorded in `locations.json`, and the local file is removed. C: drive space is freed immediately.
2. **1-Click Restore:** When editing in CapCut, running `betta restore "LNR - Gemini_Image_twqpi5.png"` (or clicking *Restore* in the GUI) copies the file back to `C:\Users\shaki\Downloads\LNR - Gemini_Image_twqpi5.png`.
3. **Result:** CapCut never displays a red "Media Offline" warning because the exact local path and byte checksum match 100%. When editing is finished, clicking *Free Local Copy* (`betta stash`) frees the C: drive space again.

---

## 5. Agent Workflow Recipes

### Recipe 1: Pre-Flight Check Before Generating Media
Before generating high-resolution images or videos, an agent checks storage health:
```bash
betta status
```
**Response (<80 tokens):**
```json
{
  "ok": true,
  "vault_path": "C:\\Users\\shaki\\Google Drive Streaming\\My Drive\\CapCut Media Vault",
  "active_project": "LNR",
  "auto_route_downloads": true,
  "total_vaulted_files": 142,
  "total_vaulted_bytes": 48192039120,
  "total_vaulted_formatted": "44.88 GB",
  "c_drive_free_bytes": 118274910208,
  "c_drive_free_gb": 110.15,
  "google_drive_online": true
}
```

### Recipe 2: Setting Active Project for a Client Video
When starting a session for "LNR":
```bash
betta set-project LNR
```
**Response (<40 tokens):**
```json
{
  "ok": true,
  "active_project": "LNR",
  "message": "Active project set to: LNR",
  "vault_folder": "C:\\Users\\shaki\\Google Drive Streaming\\My Drive\\CapCut Media Vault\\LNR"
}
```
Now, any image or clip the user downloads or drops into `Downloads` will automatically be tagged `LNR - ` and moved into `CapCut Media Vault\LNR\`.

### Recipe 3: One-Shot Route & Clean Desktop / Downloads
When Desktop or Downloads is cluttered with project assets:
```bash
betta route
```
**Response (<80 tokens):**
```json
{
  "ok": true,
  "active_project": "LNR",
  "routed_count": 8,
  "freed_bytes": 3418291040,
  "freed_formatted": "3.18 GB",
  "actions": [
    { "file": "LNR - Gemini_Image_91a0c2.png", "project": "LNR", "subfolder": "LNR", "bytes": 4192004 },
    { "file": "LNR - WhatsApp_Video_20261015.mp4", "project": "LNR", "subfolder": "LNR", "bytes": 89201940 }
  ]
}
```

### Recipe 4: Restore Media for CapCut Timeline
When the user wants to export or render their CapCut project:
```bash
betta restore LNR
```
All LNR files are restored to their exact original disk locations with a single fast command.

---

## 6. Smart Keyword Routing Categories (Fallback Rules)

When no active project is specified (`active_project = null`), Betta File Explorer falls back to regex and pattern rules stored in `routes.json`:

1. **CapCut & Equipment Videos (`Videos\CapCut Media Vault`)**:
   - Patterns: `*.mp4`, `*.mov`, `*.mkv`, `*.avi`, `T1`, `T2`, `e-T3`, `Crane`, `Bucket`, `Scissor`, `Rent vs Own`, `B-roll`, `CapCut`
2. **School & UWI Coursework (`School\UWI Coursework`)**:
   - Patterns: `620181663`, `Lab`, `comp2130`, `fund1014`, `IA`, `Internal Assessment`, `.c`, `.cpp`, `uwipossible`
3. **ElevEden Platform & Brand Assets (`ElevEden\Brand Assets`)**:
   - Patterns: `Eden`, `ElevEden`, `EdenPulse`, `Adriel`, `Valuation`, `Dossier`, `Manual`
4. **Images & Visual Assets (`Images\Vault`)**:
   - Patterns: `*.png`, `*.jpg`, `*.jpeg`, `*.webp`, `*.psd`, `*.svg`, `lnr`, `Gemini_Generated`
5. **Archives & Packages (`Archives\Vault`)**:
   - Patterns: `*.zip`, `*.rar`, `*.7z`, `*.tar.gz`

---

## 7. Adding Custom Rules via Agent CLI

Agents can dynamically add new routing patterns for their own workflows:
```bash
betta add-rule "Podcast Audio" "*.wav;*.flac;*.mp3" "Audio\Podcasts" "Audio"
```

---

## 8. Summary Checklist for Agents
- Use `betta status` instead of directory walking commands.
- Use `betta set-project <id>` when switching contexts or client projects.
- Keep `auto_route_downloads = true` so the user never has to manually organize downloads.
- Restore files with `betta restore` before CapCut rendering; restash with `betta stash` afterwards.
- Check `betta instructions` at any time for the full schema.
