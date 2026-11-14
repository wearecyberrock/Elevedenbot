# Step 0.1: slim-down audit (2026-11-14)

**Finding:** the `ElevEden Platform` folder cannot be archived. All four of its parts are in use:

| Part | Size | Used by |
| --- | --- | --- |
| `eden-agent` | 173 MB (66 MB of it tests) | **The Hermes agent itself**: the runtime probes, owner-tools and the multiplatform plan |
| `gods-eye-view` | 48 MB | Chappa / Vigil (map data and Red Eye) |
| `gemini-whatsapp-bot-clean` | 18 MB | 73 files: memory-workspace, Quantgent, Vigil plans |
| `anansi` | 0.4 MB | the engine and CI tests |

**What this means for size:** the repo size (~540 MB) is not what users download. Each package ships only what it
needs:
* the desktop .exe ships only `components/assimilis-desktop` plus the brand files (≈121 MB, mostly Electron itself);
* the phone app ships the World UI and the phone shell (target 30–60 MB);
* the Docker image will ship only the server parts, chosen by a `.dockerignore` and a list of what goes in. Tests,
  the Obsidian vault, hacking-tool sources and old builds are left out.

**Clean-up done (owner OK, 2026-11-14):** removed from the repo; still in git history (before commit `dfe19020`):
* `EDEN NODE PROJECT/node_budding/dist/`: built programs and their copied data;
* `assimilis-memory/.copilot/` and `assimilis-memory/.smart-env/`: plugin caches (they rebuild themselves).
Both are now in `.gitignore`.

**Kept:** `hackingtools/sources/*.tar.gz` is listed in `hackingtools/collection.json` (the toolbox's pinned
sources), so it is in use.

**Next in Step 0:** the one-codebase layout (`core/` plus `shells/`), the Docker manifest (what goes in the image),
and the model layer (Ollama first, fallback chains).
