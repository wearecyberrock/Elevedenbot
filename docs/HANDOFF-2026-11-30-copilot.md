# Handoff for GitHub Copilot, 2026-11-30 (HES split and Wha Gwan alerts)

Read `AGENTS.md` first. Assimilis **V2 is `main`**. V1 (branch `assimilis-v1`, and any branch with V1 history) is
retired: never build on it. Deploy only through git (`deploy/vps/deploy.sh` on the server). Never SSH, SCP or tar.

## What the owner asked for

1. **HES is its own app.** It is no longer part of Assimilis Mobile.
   - HES Mobile: private repo `wearecyberrock/hes-mobile`, app id `com.assimilis.hes`.
   - Assimilis Mobile: `wearecyberrock/Assimilis-mobile`, app id `com.assimilis.mobile`.
   - Assimilis V2 (this repo) stays the server and the source of truth for HES data.
2. **Wha Gwan alerts reach the phone reliably**: WhatsApp first, with Gmail and Web Push as fallbacks.
3. **No phantom XP** from imported money (Gmail or statements).

## Update (later on 2026-11-30)

- The repos are public now, so the mobile CI runs.
- `Assimilis-mobile`: `chore/remove-hes` is merged to `main`. Every green `main` build publishes a release
  `build-N` with `assimilis-mobile-N-arm64.apk`.
- `hes-mobile`: ported to the real V2 routes, with releases the same way (`hes-mobile-N-arm64.apk`).
- agentsar (`wearecyberrock/agentsar`): "Assimilis Mobile" and "HES Mobile" cards. Their passkey downloads take the
  newest `*-arm64.apk` from each repo's releases.
- **This PR still needs the owner to merge it**, then a `deploy/vps/deploy.sh` on the server.

## State at handoff

| Repo / branch | State | Next step |
|---|---|---|
| `Elevedenbot` `fix/hes-wahgwan-v2` (draft PR) | Antigravity's fix ported from a V1-history branch to V2, with the corrections listed below. Tests pass locally. | Review, merge to `main`, then deploy on the VPS with `deploy/vps/deploy.sh`. |
| `Assimilis-mobile` `chore/remove-hes` | HES code, data, AI tools (`hes_log`, `hes_status`, `hes_quests`), Core graph ring and screenshot test removed. | Merge when its APK build is green. |
| `hes-mobile` `main` | Standalone app plus `HANDOFF.md`. | Read its `HANDOFF.md`. In short, the app calls `/v1/hes/state`, `/event`, `/pings` and `/ack`, **which V2 does not serve**. Port it to the real routes in `controlplane/hes_api.py`. The table is in its handoff. |

### Corrections made to Antigravity's commit `6958b1b6c`

- `GET /v1/wahgwan/status` already existed, and the Wha Gwan page reads `transports_active` from it. The new check
  had replaced it, which broke that page, so it moved to **`GET /v1/wahgwan/alert-health`**.
- The new check:
  - is per user: it shows only the asking person's QR lines, through `hub.accounts(actor)` and `hub.link_status`;
  - reads the real link state (the old version always said offline);
  - checks Gmail by saved key *names*, without decrypting secrets.
- The WhatsApp retry now covers `engine_context`, so a failure there still lets the email fallback run. The owner's
  number routing (`dest_number`) is kept.
- Wealth XP now uses the same "made by the person" rule as the other money quests (`PERSON_MONEY_SOURCES`:
  manual, agent, photo). Antigravity's version also excluded receipt photos.
- Tests added:
  - `controlplane/tests/test_wahgwan_api.py`: alert-health is scoped, and status keeps its contract.
  - `controlplane/tests/test_hes_alert_channels.py`: the retry, and the fallback when setup fails.
  - `organelle/hes/tests/test_money.py`: imported income shows but earns no XP.

## Waiting on Shakir

- **GitHub billing.** GitHub will not start Actions jobs on private repos: "recent account payments have failed or
  your spending limit needs to be increased". This blocks the HES Mobile APK and the desktop installers. Public repos
  (Assimilis Mobile) still build.
- **Deploy to the VPS** after the PR merges: `deploy/vps/deploy.sh` on the server.
- **WhatsApp line:** scan the QR on the Wha Gwan page if `alert-health` reports `whatsapp_online: false`.

## Not done / not verified

- HES Mobile has never been compiled since the split (CI is blocked by billing, and there is no Flutter SDK in the
  agent container).
- Android background alerts in HES Mobile: the app polls only while it is open. Use FCM, or a WorkManager poll of
  `GET /v1/hes/alerts`.
- `alert-health` has no UI yet. A small badge on the Wha Gwan page (`server/deployment/wahgwan.js`) is the obvious
  next slice.
