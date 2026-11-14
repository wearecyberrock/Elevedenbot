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

**Clean-up candidates** (tracked files that no package needs). They are archived to a separate branch only with the
owner's OK, never deleted from history:
* `EDEN NODE PROJECT/node_budding/dist/*.exe`: built programs committed to git (~8 MB);
* `assimilis-memory/.copilot/model-catalog-cache.json` and `.smart-env/` caches (~10 MB, they rebuild
  themselves);
* `hackingtools/sources/*.tar.gz`: downloaded third-party source archives (~12 MB, can be fetched again).

**Next in Step 0:** the one-codebase layout (`core/` plus `shells/`), the Docker manifest (what goes in the image),
and the model layer (Ollama first, fallback chains).
