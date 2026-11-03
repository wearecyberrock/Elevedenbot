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

The add-ons in `space/_assimilis/`:
- `Maths.md`: `$…$` and `$$…$$` drawn with KaTeX; money like "$20 and $30" is left alone.
- `Callouts.md`: Obsidian `> [!NOTE]` callouts.
- `Theme.md`: the Assimilis dark look.

## Install (owner server)
1. `sudo webui/deployment/assimilis-notes/install.sh`
2. Add `include /opt/assimilis/webui/deployment/assimilis-notes/nginx-notes.conf;` to the elevedenbot.tech server block, above `location /assimilis/`.
3. Back up the site file first, then run `nginx -t && systemctl reload nginx`.

Undo: remove the include line, reload nginx, and `systemctl disable --now assimilis-notes`. The vault is unchanged apart from `_assimilis/`.

## Safety notes
- A note can hold Space Lua, which runs in your browser like any script. Anything that can write into the vault can therefore run code there: your devices through Syncthing, and Assimilis itself.
- Because of that, Assimilis must never write `space-lua` or `space-style` blocks into notes it creates or imports.
- nginx closes SilverBullet's server proxy, so such code cannot reach the server's loopback services.

## Tests
`TMPDIR=/tmp node --test webui/tests/test_assimilis_notes_silverbullet.cjs`

Set `ASSIMILIS_NOTES_BIN` to a SilverBullet binary if it is not installed yet. The tests cover:
- maths, money, callouts and the dark look;
- the owner gate through a throwaway nginx, the icons, and the closed proxy, shell and runtime;
- hidden folders;
- an edit made while the server was down being saved once it is back.

## Licences
- SilverBullet: MIT, © Zef Hemel and contributors. It runs unmodified, as the released binary.
- KaTeX 0.19.0: MIT, © Khan Academy and contributors. Licence in `space/_assimilis/katex/LICENSE`.
- The maths add-on is based on Silverbullet Math by MrMugame (MIT, © 2025 MrMugame).
