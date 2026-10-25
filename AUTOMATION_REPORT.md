# Automation report: 2026-10-25

Unattended run by Claude Code on the production VPS. Short version: **Hermes' work is saved and pushed, and one test fix was added. Main was NOT merged and the server was NOT restarted, because not every test suite passes. Some of the failures already exist on `main` and aren't Hermes' changes. About 2.4 GB of caches were cleared.**

## 0. Where things actually were (differs from the plan)

- `/opt/assimilis` is **not a git checkout of the project**. It has local branch `master` with *no commits*, and every file is untracked. It's the live deploy tree: `assimilis-accounts` and `assimilis-webui` run from it. I committed nothing there.
- Hermes' uncommitted work was in the worktree **`/opt/assimilis-reviews/release-finishing`** (branch `hermes/release-finishing-bcc145d2`, based on `bcc145d2`). The plan's steps were applied there instead.
- `HERMES_NEXT_STEPS.md` lives in that worktree, not in `/opt/assimilis`.

## 1. Backups

| Backup | Size |
|---|---|
| `/opt/assimilis-backup-2026-10-25-1811` (as instructed) | 4.8 GB |
| `/opt/assimilis-reviews-release-finishing-backup-2026-10-25-1811` (Hermes' worktree, before any change) | 443 MB |

## 2. Hermes' work

**What Hermes was doing** (handoff section 4 items 3, 4 and 9). All of it is offline or staged: no HTTP routes, no egress-broker changes, nothing enabled.
- **Worker supervision** (`controlplane/wahgwan_worker.py`). A bounded scheduler around `SendCoordinator` / `MediaFetcher`: one scope per pass, no retry of `delivery_unknown`, scheduled `recover_expired` / `purge_retention`. It refuses to run without a broker-only adapter. It also comes with a **template** systemd unit, `controlplane/worker-deployment/`, which is not installed and is disabled by default.
- **Gmail token refresh** (`controlplane/wahgwan_gmail_refresh.py`, plus `ConnectorVault.refresh_if_current` and a hook in `wahgwan_sender.py`). The refresh grant saves with revision fencing (CAS), checks scope and mailbox, and the deployment supplies no refresher.
- **R16 hub backup/restore** (`controlplane/wahgwan_backup.py`). Operator-only snapshots of `hub.sqlite3` and the media blobs.

**Branch `hermes/wip-2026-10-25`** (pushed):
| Commit | What |
|---|---|
| `95e9bb0b` | Hermes' work committed verbatim, as found |
| `677270be` | Test fix: the worker config fixture moved to a server-owned directory |

- **Merging `origin/main`:** it was already up to date (`origin/main` = `bcc145d2`).
- **The fix:** `test_server_owned_configuration_is_disabled_by_default_and_has_no_adapter_fallback` failed. The loader correctly refuses config files with any group/world-writable ancestor, but the fixture lived under `TMPDIR=/tmp/wg`, and `/tmp` is mode 1777. I changed the **test fixture**, not the security check. The 0666 and symlink refusals are still asserted.
- **Not done:** the rest of Hermes' work list. Broker routes, enabling workers and real accounts need Shakir's approval (handoff section 3). The other items are larger than a safe unattended run.

## 3. Test results (`TMPDIR=/tmp/wg`, handoff section 2 commands)

| Suite | `bcc145d2` (main, clean) | `95e9bb0b` (Hermes as found) | `677270be` (branch head) |
|---|---|---|---|
| controlplane unittest | 89 OK | 138 run, **1 fail** | **138 OK** |
| wahgwan unittest | n/a | 117 OK | **117 OK** |
| runtime: authority_ipc, broker_artifact, egress_broker, license_closure, reduced_dependencies, reduced_rootfs, tenant_worker, wheel_unpack | n/a | all OK | all OK |
| runtime: `test_wheel_plan.py` | 3 errors | 3 errors | **3 errors**: `ModuleNotFoundError: packaging` (environment) |
| runtime: `test_containment.py` | n/a | fails | **fails**: needs the excluded `runtime/hermes-release` tree (expected per handoff) |
| node (hub_ui, setup, owner_gate) | **48/58, 10 fail** | 48/58 | **48/58, 10 fail** |

The 10 Node failures are all in `webui/tests/test_wahgwan_hub_ui.cjs`: Puppeteer assertion failures and timeouts such as "staff readiness has no hidden creator grants", "owner customer directory…" and "workspace sending controls…". **They fail the same way on clean `main`**, and Hermes didn't touch `webui/`. Someone needs to investigate them, probably alongside the UI redesign.

Note: the handoff expected 89 controlplane tests and 113 wahgwan tests. The higher counts come from Hermes' new tests.

## 4. Merge and deploy

- **Main merged:** NO. The rule was "only if every suite passes", and Node, `wheel_plan` and `containment` don't.
- **Server restarted:** NO.
- **How the service runs (recorded for later):** systemd units `assimilis-webui` (`/opt/assimilis/webui`), `assimilis-accounts` (`/opt/assimilis/controlplane`), `assimilis-webui-gate`, `eleveden` (`/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean`), `hermes-dashboard`, `hermes-gateway` and `eden-terminal`. PM2 runs `eleveden-bot` from `/root/Elevedenbot`. Nginx sits in front.
- **Deploy blocker even once tests pass:** `/opt/assimilis` has no git history, so "pull main" can't work there. It would collide with every untracked file. Deploying needs a decision: either convert it to a proper checkout or deploy a release copy.
- **Read-only health check (current live state):** `https://elevedenbot.tech/` returns 302 (to login) and `/v1/me` returns 302 / 403 without a session. Both are normal unauthenticated responses.

## 5. Disk

- **Before:** 61 GB used. My backups added about 5.2 GB, to 66 GB.
- **After:** 64 GB used, 33 GB free. About 2.4 GB freed.

**Deleted (regenerable only):**
- apt cache (`apt-get clean`, about 515 MB)
- npm cache (`npm cache clean --force`)
- `/root/.cache/pip` (47 MB; pip isn't installed, so I removed the folder directly)
- dangling docker images (382.5 MB)
- docker builder cache (0 B)
- 60 files in `/tmp` older than 7 days (0.4 MB, from stale Puppeteer profiles I checked weren't in use)
- `journalctl --vacuum-size=500M` freed 0 B (the journal is only 122 MB)
- no rotated logs older than 14 days existed

**Deliberately not run:** `docker image prune -a`. It would have deleted the locally built `vigil-backend:local` and `vigil-mcp-runner:local` images (listed below). Docker volumes were not touched.

### Needs my OK (nothing below was deleted)

| Path | Size | Notes |
|---|---|---|
| `/root/.local/state/eden-orchestrator/anansi-expanded-evaluation-v2` | 8.5 GB | Anansi evaluation run, 23 Oct |
| `/root/.local/state/eden-orchestrator/anansi-pilot`, `-pilot-admitted`, `-pilot-free` | 1.5 GB each (4.5 GB) | Anansi pilot runs |
| docker `vigil-mcp-runner:local` + `vigil-backend:local` | 2.62 + 1.26 GB | Built 3 days ago, not running; removed by `image prune -a` |
| `/opt/assimilis-backup-2026-10-25-1811` | 4.8 GB | Today's backup; delete once you're happy |
| `/opt/assimilis-reviews-release-finishing-backup-2026-10-25-1811` | 443 MB | Today's backup of Hermes' worktree |
| `/var/lib/snapd` | 2.2 GB | Snaps include chromium and cups; old revisions may be removable |
| `/root/archive` | 1.2 GB | Archive |
| `/root/.hermes/cache` | 1.2 GB | Hermes cache; `hermes-gateway` runs from `/root/.hermes` |
| `/root/.local/state/assimilis-build` | 732 MB | Build state |
| `/root/.cache/puppeteer` | 626 MB | Chrome used by the Node UI tests |
| `/root/.local/state/assimilis-git-publish` | 441 MB | |
| `/opt/assimilis-reviews/bcc145d2` | 442 MB | Clean review checkout of main |
| `/opt/assimilis-milestones` | 440 MB | Old copy |
| `/opt/anansi-agent-upgrade` | 399 MB | Old copy |
| `/opt/unname-agent-production` | 394 MB | Old copy |
| `/opt/eden-current-system-baseline` | 392 MB | Baseline copy |
| `/opt/unname-webui` | 244 MB | Old copy |
| `/opt/assimilis-engine` | 116 MB | |

**Off limits, never touched:** `/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/sessions` (3.6 GB) and `sessions_backup` (7.4 GB) are WhatsApp session folders. `sessions_backup` is the single biggest item, but deciding what to do with it is up to you. The `/opt/assimilis/runtime` folder (4.4 GB) and `/opt/Elevedenbot` are live service directories.

## 6. Skipped, and why

- **Merge to main and restart:** test gate failed (section 4).
- **Fixing the 10 Node UI failures:** they already fail on `main` and are unrelated to Hermes' work; the UI redesign is next anyway.
- **`wheel_plan`:** needs the Python `packaging` module. I didn't install it system-wide on production.
- **Hermes' remaining items:** gated on Shakir's approval or too large to do unattended.
- **`docker image prune -a`:** would delete the Vigil images.
- **No changes to:** the egress broker, `.env`, vault, account/hub DBs, customer data or WhatsApp sessions. No real sending or accounts.
