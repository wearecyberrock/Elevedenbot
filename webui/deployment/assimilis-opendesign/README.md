# Open Design · assimilated

Open Design (assimilated) is [OpenDesign](https://github.com/nexu-io/open-design) (Apache-2.0), an agent design workspace, kept under its own name, with the Assimilis appearance and roaming live logo added on top by nginx (`webui/deployment/assimilated/`). It is running on this server at `/design/` behind the same owner sign-in as the rest of Assimilis.

It is embedded whole, not copied from: briefs, design systems, design templates, the plugin runtime and the agent runtimes all work. OpenDesign already knows how to drive local agent CLIs (Claude Code, Codex, OpenCode and others), and this box has them, so Assimilis and any agent you point at it can use it with its own abilities rather than a cut-down version.

## Why it starts and stops by itself
This server is small (2 CPUs, and Wha Gwan, Chappa, Quantgent, Notes and the webui already live here). A design workspace that idles all day would take memory from them, so it is **socket-activated**:

- `assimilis-opendesign.socket` holds `127.0.0.1:7456` and costs nothing while nobody is using it.
- The first request starts `assimilis-opendesign-proxy.service`, which starts the workspace and proxies to it.
- After 20 minutes with no connection the proxy exits and `StopWhenUnneeded=yes` stops the workspace.

So the first visit after a quiet spell takes a few seconds, and an unused workspace costs nothing.

## Files
| File | What it is |
| --- | --- |
| `assimilis-opendesign.socket` | The loopback front door (7456). Enable this, not the service. |
| `assimilis-opendesign-proxy.service` | `systemd-socket-proxyd` with `--exit-idle-time=20min`: starts the workspace on first use, stops it when idle. |
| `assimilis-opendesign.service` | The workspace itself on 7457, capped at 2 GB and 120% CPU so a busy run cannot starve the live services. |
| `run.sh` | Starts the daemon with `--serve-web --no-open`: the web UI over the same port, no electron, no browser. |
| `nginx-opendesign.conf` | The owner gate in front of it. Include above `location /assimilis/`. |
| `install.sh` | Copies the built tree to `/opt/assimilis-opendesign`, installs the units and enables the socket. |

## ACP attachment compatibility

The pinned OpenDesign 0.25.1 daemon omitted ACP's required `name` on
`resource_link` blocks, so Hermes rejected image-attached prompts before inference.
`patch-acp-resources.py` adds the attachment basename without changing the URI,
ordering, duplicates, prompt text or credentials. It accepts only the recorded
original or patched SHA-256; a different upstream build blocks startup pending
review. Both install and startup apply it idempotently. Upstream Apache-2.0
notices remain unchanged. Rebuilds/upgrades require reviewing and repinning this
compatibility patch, not weakening the hash check.

Tests:
- `node --test webui/tests/test_opendesign_acp_resources.mjs` exercises the installed
  builder; `OD_SESSION_PARAMS_MODULE` selects an isolated candidate module.
- `python3 -m unittest controlplane.tests.test_opendesign_acp_patch` checks unknown
  build rejection, symlink rejection, idempotency and metadata preservation.
- Validate candidate blocks with the installed Hermes ACP `PromptRequest` schema,
  then run a fresh disposable project with a synthetic image through `/api/runs`.
  A text-only connection check does not prove attachment handling.

Model selection uses native `/api/app-config`: `agentId: "hermes"` and
`agentModels.hermes.model: "openai-codex:gpt-6.1-sol"`. This is the subscription
provider, not Nous/OpenRouter's similarly named models. Personal preferences
remain server-local and are not baked into the installer. Read back after changes;
existing conversations or stale tabs can retain their own model selection.

Activate only while `/api/runs/active-count` is zero. Preserve the original module
and an SQLite online backup before the idle-only Design restart. For rollback,
stop Design when idle, restore its preserved module and revert the startup patch
hook together; do not restore the DB merely to undo a code compatibility change.
Do not replay a failed personal prompt as a diagnostic.

Verified on the installed build: the original resource-name regression failed
before repair and passed afterward; 8 Python adapter/patch/surface tests passed.
The actual Hermes ACP `PromptRequest` accepted the patched blocks. A fresh
synthetic-image run through the live `/api/runs` endpoint, using
`openai-codex:gpt-6.1-sol`, completed with one `index.html` artifact and
`deliverableValid: true`. Its rendered heading correctly identified the image as
red and included the diagnostic marker. The disposable project was deleted via
its native API and its absence read back. Existing failed user runs were not
replayed or changed. This is live API/artifact verification, not a signed-in
public-browser test.

## Build and install
Needs Node 24 and pnpm 10.33.x (via corepack). From a checkout of OpenDesign:

```bash
corepack enable
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @open-design/daemon build
corepack pnpm --filter @open-design/web build
sudo ASSIMILIS_OPENDESIGN_SRC=<checkout> ./install.sh
```

Then add `nginx-opendesign.conf` to the server block above `location /assimilis/` and reload nginx.

## The origin-root paths
OpenDesign is a Next.js static export with no `basePath` support, and its bundle hard-codes `/_next/`, `/api/`, `/artifacts/`, `/frames/` and `/reference-assets/` at the **origin root**. Serving it only under `/design/` gives a white screen: the HTML loads and every asset 404s. Rewriting those would mean editing upstream source in dozens of places, so instead `nginx-opendesign.conf` claims those roots and gates them exactly like `/design/`.

This is safe here because the site's catch-all is `location / { return 404; }` — nothing else answers on those roots. The collision to watch for is the main app ever wanting a root `/api/`.

## Why `/design/` and not `/assimilis/design/`
The Tools menu only links same-origin **single-segment** paths (`assimilis.js`: `/^\/[a-z0-9-]+$/`), which is why the other tools are `/wahgwan`, `/hes` and `/quantgent`. A nested path would show a tile that never opens.

## Boundaries
- **Owner only.** The gate is the same `auth_request` the rest of `/assimilis/` uses. nginx strips Assimilis's cookies, `Authorization` and the owner header before proxying, so the workspace never sees them.
- **Loopback only.** The socket binds `127.0.0.1`; `OD_BIND_HOST` is pinned so the upstream default of `0.0.0.0` cannot expose it.
- **Deliberately less sealed than Notes.** Its job is to run the owner's agent CLIs against the owner's projects, so it is not confined to one directory. It is still capped, non-privileged and owner-gated.
- **Owner Hermes adapter.** `HERMES_BIN` selects `hermes-owner.py`, which uses the installed Hermes launcher with `HERMES_HOME=/root/.hermes` for that child only. Design keeps `HOME=/var/lib/assimilis-opendesign`; other agents are unchanged. Without this boundary, `hermes acp` selects an empty managed dependency store under Design's home and fails with `ModuleNotFoundError: No module named 'ruamel'`. Do not fix that by globally installing packages, copying credentials, or borrowing another Python's site-packages. This adapter is for the owner-only Design service, never client workspaces. Regression: `python3 -m unittest controlplane.tests.test_opendesign_hermes_adapter -v`; same-environment smoke: `env -i HOME=/var/lib/assimilis-opendesign PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/snap/bin ./hermes-owner.py acp --check` from this directory. Activation requires reinstalling the service unit and an idle-only Design restart; ordinary WebUI deploys do not install systemd unit edits.
- **Owner Antigravity (`agy` v1.5.0) profile.** Links `/var/lib/assimilis-opendesign/.gemini/antigravity-cli/antigravity-oauth-token` and `/var/lib/assimilis-opendesign/.gemini/config/skills` to the owner's `/root/.gemini` installation with an isolated `settings.json` and the 13 live `agy` v1.5.0 models (`Gemini 4 Argon`, `Claude Opus 5.5`, `Claude Sonnet 5.5`, `Gemini 3.8 Flash`, `GPT-OSS 120B`).
- Licences: OpenDesign is Apache-2.0; the notice and `LICENSE` stay with the tree.
