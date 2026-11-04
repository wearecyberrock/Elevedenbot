# Assimilis Notes

Assimilis Notes is [SilverBullet](https://silverbullet.md) 2.12.1, pinned by checksum, running on the notes vault (`/root/workspace/assimilis-memory`). It lives at `/assimilis/notes/`, behind the same owner sign-in as the rest of Assimilis.

The vault is plain Markdown, so the same files also work in:
- Obsidian, through Syncthing (`assimilis-notes-sync.service`);
- Assimilis memory (`controlplane/notes_recall.py`).

## Files
| File | What it is |
| --- | --- |
| `run.sh` | Starts SilverBullet with the Assimilis settings. Shell and server-side browser are off, Obsidian and Syncthing folders are hidden, and it listens on loopback only. |
| `assimilis-notes.service` | The systemd unit. Sandboxed like notes-sync: only the vault is visible, and it has no internet. |
| `nginx-notes.conf` | The owner gate in front of it, Assimilis icons, and SilverBullet's `/.proxy`, `/.shell` and `/.runtime` closed. |
| `install.sh` | Downloads and verifies the binary, copies `space/_assimilis` into the vault, and installs and starts the service. |
| `space/_assimilis/` | The Assimilis add-ons as SilverBullet pages, so they work offline on every device. |
| `space/CONFIG.md` | SilverBullet's settings page: keeps the add-ons on each device for offline use. Copied once; your edits are kept. |
| `assimilis-notes-directives.service` / `.timer` | Every 5 minutes, applies new `remember(...)` (kept fact) and `due(...)` (HES reminder) calls written in notes, each once (`controlplane/notes_directives.py`). |
| `lab/` | Source of the maths lens, graphs, runnable code, diagrams and equation editor. `install.sh` builds it into `_assimilis/lib` and fetches Pyodide, checking every file against `lab/pyodide.sha256`. |

The add-ons in `space/_assimilis/`:
- `Maths.md`: `$…$` and `$$…$$` drawn with KaTeX; money like "$20 and $30" is left alone.
- `Callouts.md`: Obsidian `> [!NOTE]` callouts.
- `Theme.md`: the Assimilis dark look.
- `Links.md`: top-bar buttons for Devices (pairing phones and laptops, `/assimilis/devices`), the live map and the chat.
- `Directives.md`: the note language (`remember`, `private`, `compact`, `plan`, `reason`, `quiz`, `explain`, `present`, `generate`, `due`) drawn as coloured chips. The parser is `controlplane/note_language.py`, shared by the owner chat and notes recall.
- `Tools.md`: the quick-tools circle (top-bar button or `/tools`): maths lens, equation keyboard, graph, runnable code, diagram, table, attachment, **drawing** and `quiz(...)`. Keyboard and thumb friendly; becomes a grid on a phone. Also registers `/js`, `/diagram`, `/table`, `/attach`, `/drawing`, `/relations`, `/quiz`, `/explain`, `/present` and `/generate`, and the ` ```drawing ` and ` ```relations ` blocks.
- `Lab.md`: ` ```math ` (every form, roots, graph and the named rules step by step), ` ```graph `, ` ```python ` and ` ```js ` with a Run button, ` ```mermaid `, and the `/equation` maths keyboard.

`_assimilis` and `CONFIG.md` are in the vault's `.stignore`: they run only in Assimilis Notes, so Syncthing keeps them off phones, laptops and Obsidian.

## Install (owner server)
1. `sudo webui/deployment/assimilis-notes/install.sh`
2. Add `include /opt/assimilis/webui/deployment/assimilis-notes/nginx-notes.conf;` to the elevedenbot.tech server block, above `location /assimilis/`.
3. Back up the site file first, then run `nginx -t && systemctl reload nginx`.

Undo: remove the include line, reload nginx, and `systemctl disable --now assimilis-notes`. The vault is unchanged apart from `_assimilis/`.

## Safety notes
- A note can hold Space Lua, which runs in your browser like any script. Anything that can write into the vault can therefore run code there: your devices through Syncthing, and Assimilis itself.
- Because of that, Assimilis must never write `space-lua` or `space-style` blocks into notes it creates or imports.
- nginx closes SilverBullet's server proxy, so such code cannot reach the server's loopback services.
- Code blocks only run when you press Run. JS runs in an iframe with an opaque origin: it can't read the page, your session or your notes. Python runs in a worker on the notes origin, so treat a Python block like any script: run only code you trust.

## Tests
`TMPDIR=/tmp node --test webui/tests/test_assimilis_notes_silverbullet.cjs webui/tests/test_assimilis_notes_lab.cjs`, and the maths answers with `node --test test/*.test.mjs` in `lab/`.

The lab test needs a built lab: `npm ci && npm run build` in `lab/`, plus the Pyodide files in `space/_assimilis/lib/pyodide` (see `install.sh`).

Set `ASSIMILIS_NOTES_BIN` to a SilverBullet binary if it is not installed yet. The tests cover:
- maths, money, callouts and the dark look;
- the owner gate through a throwaway nginx, the icons, and the closed proxy, shell and runtime;
- hidden folders;
- an edit made while the server was down being saved once it is back.

## Licences
- SilverBullet: MIT, © Zef Hemel and contributors. It runs unmodified, as the released binary.
- KaTeX 0.19.0: MIT, © Khan Academy and contributors. Licence in `space/_assimilis/katex/LICENSE`.
- The maths add-on is based on Silverbullet Math by MrMugame (MIT, © 2025 MrMugame).
- The lab bundles Algebrite, Compute Engine, function-plot, highlight.js (BSD-3), mathjs (Apache-2.0), mathsteps (Apache-2.0), MathLive and Mermaid (the rest MIT); their licences are copied into `_assimilis/lib/LICENSES`. Pyodide 314.0.7 is MPL-2.0, used unmodified from https://github.com/pyodide/pyodide.
