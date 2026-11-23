# The switch: Assimilis V1 is retired, V2 is `main`

**Date:** 2026-11-23. **Decided by:** Shakir (owner): "push v2 and retire v1. v2 should be the only thing on the server."

## What happened in git

| Where | What |
|---|---|
| `main` | **Assimilis V2.** Everything new starts here. |
| branch `assimilis-v1` | Assimilis V1 exactly as `main` was before the switch. Read-only: copy from it on purpose (see `docs/SOURCES.md`), never build on it. |

V2's history does not continue V1's (it was started clean). A clone of the old `main` must be reset, not merged:

```bash
git fetch origin
git checkout main
git reset --hard origin/main
```

## Status

**Done, 2026-11-23.** V2 is live on elevedenbot.tech. The first attempt stopped at `nginx -t` (two regex locations
needed quotes, fixed in `3aa56c5c5`); the script's own rollback kept V1 running until then.

## What had to happen on the server (once)

Pushing V2 to `main` does **not** change the live site by itself: the old deploy script (`controlplane/deploy_live.sh`,
V1) runs V1's tests first and refuses V2. The owner (or the agent he puts on the server) runs, as root:

```bash
git -C /opt/assimilis fetch origin
git -C /opt/assimilis show origin/main:deploy/vps/switch-to-v2.sh | sudo bash
```

`deploy/vps/switch-to-v2.sh`:

1. backs up the accounts state, the V1 commit, every `assimilis-*` unit and the nginx sites, and writes
   `/var/backups/assimilis-v1-*/rollback.sh`;
2. puts `/opt/assimilis` on V2. Data folders are untouched: same login, HES, Wha Gwan, Hermes home, engine state;
3. retires the V1-only services: Chappa, Sekki, Quantgent, hacking tools, Open Design, the old notes app, the old owner
   gate, desktop updates. Services whose files moved from `webui/` to `server/` are repointed; any service whose program is
   not in V2 is retired;
4. installs `deploy/vps/assimilis-webui.service` (the V2 engine, port 8790) and `deploy/vps/nginx-site.conf`;
5. restarts and checks health, and **rolls back to V1 by itself** if V2 is not healthy.

After that, later updates: `sudo bash /opt/assimilis/deploy/vps/deploy.sh`.

## What V2 is

See `README.md`, `AGENTS.md` (the rules) and `docs/PLAN.md` (stage 1 done; stage 2 next). In short: the Assimilis Core
is the home screen; HES and Wha Gwan are agents on it; hologram panels show media; the engine checks the one Assimilis
login itself.

## Not carried over (stay in `assimilis-v1` until they are added back, one at a time)

Chappa (God's Red Eye, Sekki), Quantgent, UWI Academic, Agent Reach, Carmic, the business apps (ERPNext, HRMS, Chatwoot,
Superset, OpenProject, OpenSEO, Open Notebook, Cal.com, AppFlowy, book-to-skill), the hacking tools, the old ElevEden
platform and its bots.
