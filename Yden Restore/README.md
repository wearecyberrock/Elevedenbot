# Betta File Explorer (Next-Gen Cloud File Explorer & Agent Vault)

A modern, Apple-inspired acrylic glass File Explorer and elastic cloud vault built for Windows, designed for creators, students, and autonomous AI agents.

Betta File Explorer solves the fundamental flaw of standard File Explorer ("Move to Drive" breaks video editors like CapCut with "Media Offline" errors) by maintaining **elastic two-way location tethers** (`locations.json`). Files live in your Google Drive cloud vault to free up local disk space, and can be restored to their exact original location or re-stashed with a single click.

---

## ⚡ Key Highlights & Supercharged Explorer Features

### 1. ⚡ 2-Stage Hybrid Auto-Routing & Clean
- **Stage 1: Fuzzy Trigger Matching Layer (Delimiters & Word Boundaries)**:
  - Inconsistent, messy export names (e.g. `lnr11v3`, `dre lord`, `drellard`, `decor vs bendeani`, `nvtty`) are detected via regex patterns with word boundary / delimiter matching (`\b`) so short acronyms never trigger false positives (e.g., words like `children` will not trigger `dre`, `address` will not trigger `eed`).
- **Stage 2: Canonical Output Standardization Layer**:
  - Automatically renames files according to the clean standard formula:
    `[CLIENT_ID]_[FORMAT]_[DATE]_[ORIGINAL_NAME].[ext]`
    *(e.g. `lnr11v3.mp4` -> `LNR_VID_20261018_V11-Certified-Operator.mp4`)*
  - Formats: `VID` (Video), `AUD` (Audio), `IMG` (Images), `PRJ` (Projects/Edits), `DOC` (Documents), `AST` (Assets/Other).
- **The 7 Client Company Profiles & Dedicated Subfolders**:
  1. **DRL (DreLorde Distributors)**: `Clients\DreLorde Distributors\` (`Videos`, `Project Files`, `Audio`)
  2. **LNR (LNR Equipment & Haulage)**: `Clients\LNR Equipment & Haulage\` (`Reels & Videos`, `Raw Footage`, `Approved Exports`)
  3. **RKB (RKB Couriers)**: `Clients\RKB Couriers\` (`Social Exports`, `Brand Assets`)
  4. **BND (Bendeani's Events)**: `Clients\Bendeanis Events\` (`Edited Reels`, `Audio`)
  5. **EVS (Evolve Signs)**: `Clients\Evolve Signs\` (`Mockups & Videos`)
  6. **JLT (Jamark Luxury Transport)**: `Clients\Jamark Luxury Transport\` (`VIP Transport Reels`)
  7. **EED (ElevEden Brand)**: `Internal\ElevEden Brand\` (`Docs`, `Content`)
  8. **Catch-All / Unmatched**: `Downloads\_Unsorted\` (prefixed `UNKNOWN_` for easy manual review)
- **Safe Local Tethering (`keep_local_on_route`)**:
  - Files are backed up to Google Drive and tethered in `locations.json` with state `"Both"`. The clean file remains directly in `Downloads` for immediate editing in CapCut or Premiere until you choose to click "Free local copy".
- **Hardened App & Installer Safety Shield**:
  - Automatically shields all application installers and executables: `.exe`, `.msi`, `.iso`, `.bat`, `.cmd`, `.ps1`, `.dll`, `.sys`, `.ini`, `.lnk`, temporary downloads (`.crdownload`, `.part`), lock files (`~$*`, `.*`), and packages matching installer keywords (`setup`, `installer`, `install`, `update`, `patch`, `driver`, `vlc`, `chrome`, `antigravity`).

### 2. Supercharged File Explorer Capabilities
- **Direct Execution & Preview**: Double-click to restore if vaulted, or open with native Windows app if local.
- **Glass Context Menu**:
  - `▶ Open file`
  - `Restore to original place`
  - `Free local copy (re-stash)`
  - `Show in vault folder`
  - `Show original folder`
  - `Copy file name`
  - `Copy original path` / `Copy vault path`
  - `⚡ Rule inspection`
  - `Remove entry…`
- **Dedicated In-App Help & Guide (`F1` / `Ctrl+6`)**: Complete reference for the 7 client companies, keyboard shortcuts, safety rules, and agent commands.
- **Live C: Drive Storage Bar**: Real-time free disk space monitor and lifetime freed space tracker.
- **Floating Drop Orb**: Always-on-top glass drop widget with badge counters and radial progress rings.
- **Command Palette (`Ctrl+K`)**: Quick fuzzy command execution.
- **Global Hotkeys**:
  - `Ctrl+R`: ⚡ Auto-Route & Clean
  - `Ctrl+O`: Add files to vault
  - `Ctrl+F`: Search library
  - `Ctrl+Z`: Undo last action
  - `F5`: Refresh
  - `F1` or `Ctrl+6`: Help & Guide page
  - `Ctrl+1` - `Ctrl+5`: Page navigation

---

## 🤖 Headless Agent Integration (`betta.exe` / `bfe.exe`)

`betta.exe` is a high-speed CLI and JSON API engineered specifically for AI agents (Antigravity, Claude, Python scripts, batch workers) to inspect, route, stash, and restore files in **under 100 tokens** without burning context windows on recursive directory scans.

Installed globally in your Windows PATH (run `betta` or `bfe` from any terminal):

| Command | Purpose | Token Cost |
|---|---|---|
| `betta --status` | C: drive free space, vault path, vaulted count & size in JSON | ~40 tokens |
| `betta --list [filter]` | List vaulted files, categories, states, and restore locations | Compact JSON |
| `betta --clean` | Scan Desktop/Downloads for clutter and calculate reclaimable bytes | Compact JSON |
| `betta --browse [dir]` | Browse directory files with size, routing category, and vault status | ~60 tokens |
| `betta --search <query>` | Instant cross-vault and local file search | Compact JSON |
| `betta --route [folder]` | Auto-route cluttered files to Google Drive subfolders | Compact JSON |
| `betta --stash <file>` | Stash file to vault, verify copy, and free local disk space | Compact JSON |
| `betta --restore <key\|-a>`| Restore files back to exact original paths with size check | Compact JSON |
| `betta --rules` | View all active pattern/keyword routing rules | Compact JSON |
| `betta --add-rule <args>` | Dynamically register a new custom routing rule | Compact JSON |
| `betta --open <file>` | Open file in default Windows app or reveal in Explorer | Compact JSON |

### Example Agent Usage:
```powershell
# 1. Check disk health and vault status
betta --status

# 2. Search for any CapCut project footage
betta --search "Crane"

# 3. Clean and auto-route cluttered desktop files
betta --route

# 4. Restore a file for editing in CapCut
betta --restore "T1 - Crane vs Boom Lift.mp4"
```

---

## 🛠️ Build & Architecture
- **GUI Binary**: `out\Betta File Explorer.exe` (WPF / C# 4.0, zero external runtime dependencies)
- **CLI Binary**: `out\betta.exe` / `out\bfe.exe` (Console Subsystem, native stdout for PowerShell / CMD)
- **Build Script**:
  ```powershell
  powershell -ExecutionPolicy Bypass -File build.ps1
  ```
