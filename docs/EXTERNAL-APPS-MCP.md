# External apps over MCP: Carmic V3 and Assimilis Design

Both apps stay outside Assimilis (AGENTS.md rule 1). They connect only through MCP and External Objects.
No code of theirs lives in this repo.

| App | Repo / folder | MCP server | What Hermes uses it for |
|---|---|---|---|
| Carmic V3 | `carmic-v2` (the repo kept its old name) | `node C:/Users/shaki/Desktop/carmic-v2/mcp/server.mjs` | References, style packs, video and reel renders |
| Assimilis Design | `Assimilis-Design` | `node C:\Users\shaki\Desktop\Assimilis-Design\mcp\server.mjs` | Logos, decks, pages and posters (`generate_design`), exports (`export_png/pdf/pptx/html`), brand extraction |

## Assimilis → apps (Hermes calls them)

`data/home/config.yaml` (not in git), working config:

```yaml
mcp_servers:
  carmic-v2:
    command: C:/Program Files/nodejs/node.exe   # full path: a bare `node` makes Hermes fetch its own Node, which hangs on Windows
    args:
    - C:/Users/shaki/Desktop/carmic-v2/mcp/server.mjs
    connect_timeout: 60
  assimilis-design:
    command: C:/Program Files/nodejs/node.exe   # full path: a bare `node` makes Hermes fetch its own Node, which hangs on Windows
    args:
    - C:\Users\shaki\Desktop\Assimilis-Design\mcp\server.mjs
    connect_timeout: 60
    timeout: 600        # a 5-slide deck takes about 3 minutes; the default 120 s would cut it off
```

After editing, run `/reload-mcp` or restart Assimilis. Check with `GET /api/mcp/servers` and `GET /api/mcp/tools`
(expect 94 tools: 51 Carmic, 43 Design).

**Use the full path to `node.exe`.** For a bare `node`, `npx` or `npm`, Hermes swaps in its own managed Node
(`tools/mcp_tool_config.py` `_resolve_stdio_command` → `pm.ensure`). On Windows that package-manager worker
fails, so the connect hangs until its 120 s timeout and the server stays "unavailable" with no tools. A full
path is used as written. If a connect hung once, restart Assimilis: the stuck attempt blocks later reloads.

Checked 2026-12-12 in a World chat: Hermes called `mcp__assimilis_design__studio_status` and
`mcp__carmic_v2__list_references` and reported both results.

## Apps → Assimilis

* **Assimilis Design → Assimilis models.** The Design MCP calls `http://127.0.0.1:8780/api/public/assimilis/v1`
  (`/models`, `/chat/completions`). It reads the Bearer key from `ASSIMILIS_PROVIDER_KEY` or from
  `data/home/webui/assimilis-provider-key.json`, at call time and never into git.
* **Any MCP client → Assimilis agents.** `server/mcp/assimilis_hub_mcp.py` (tools `list_agents`, `delegate`,
  `recall`, `remember`, `vault_*`, …). It defaults to `http://127.0.0.1:8780/api/public/agents/hub` and the key file
  above, so Claude Code needs no extra settings:

```powershell
claude mcp add assimilis -e ASSIMILIS_HUB_AGENT=claude -- C:\Users\shaki\Desktop\Assimilis\.venv\Scripts\python.exe C:\Users\shaki\Desktop\Assimilis\server\mcp\assimilis_hub_mcp.py
```

* **Carmic → Assimilis.** Carmic has no MCP client of its own. It hands finished images to Assimilis through
  the `.assimilis-library` folder (see `carmic.py`).

## On the World canvas

The "Assimilis Design" External Object points at the Design gallery
`http://127.0.0.1:4181/api/projects/assimilis-design-gallery/raw/index.html?view=world` (health path `/`). The MCP
refreshes that page after every generate or export. The World page allows saved External Object origins in its
`frame-src` (`_serve_world_home` in `api/routes.py`), so the hologram iframe can show them.

## Should design tasks go to the Design MCP?

Yes, for designs that need files (logo sheet, deck, poster, landing page) or brand extraction. A "Designer"
brain is Hermes, so routing stays the same: Hermes picks the `assimilis-design` tools when they are loaded.
Quick visual advice with no files needs no MCP call.
