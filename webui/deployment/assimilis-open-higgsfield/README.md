# Open Higgsfield · assimilated: its own app

Open Higgsfield (`components/open-higgsfield`, https://github.com/wide-trace/open-higgsfield, no licence file; see
`NOTICE.md`) is a Next.js app. This folder runs that app, unchanged, on the server, so the Open Higgsfield card in
the World can show its real screen, as the Open Design card shows Open Design's.

**Partly run.** The steps `install.sh` does (copy, base path, install, build, start, the key as a cookie) were done
by hand on a Mac on 2026-11-17, and the app worked from the card. The script itself, the systemd units and the
nginx rules have not been run. What was seen is in `components/open-higgsfield/ASSIMILIS.md`.

## How it fits together
| Piece | What it does |
|---|---|
| `install.sh` | Copies `components/open-higgsfield` to `/opt/assimilis-open-higgsfield`, sets `basePath: "/higgsfield"` in the copy, installs the app's dependencies, builds it, writes the nginx key snippet, installs the units |
| `assimilis-open-higgsfield.socket` | Holds `127.0.0.1:7466`. Costs nothing while nobody uses the app. The World's server looks at this port to know the app is installed |
| `assimilis-open-higgsfield-proxy.service` | Starts the app on the first request and stops it after 20 idle minutes |
| `assimilis-open-higgsfield.service` | The app (`next start` on 7467), sealed: its own user, loopback only, 700 MB at most |
| `run.sh` | Starts `next start` from the built copy |
| `nginx-open-higgsfield.conf` | `/higgsfield` behind the owner gate. Sets the app's one cookie (its key) and lets the World frame it |

## Why no Higgsfield key is needed
The app sends every run to the address in `HF_API_BASE_URL`. The service sets that to the World's own server,
`http://127.0.0.1:8790/api/public/higgsfield`, where `webui/api/open_higgsfield/platform.py` answers Higgsfield's
platform calls from the Assimilis studio. The key it checks is this server's own, made once and kept in the World's
state folder (`open-higgsfield-platform-key.json`, mode 600). nginx sends it to the app as the `api_key` cookie.

That route is for the app's server only, on loopback. **Don't add an nginx location for it.**

## What it needs
* Node 20 or newer and `corepack` on the server, and the npm registry for the app's own packages (next, react,
  zustand, about 400 MB, free).
* For real pictures and videos: the agent's FAL key on this server, as the studio already needs. Each run costs
  what FAL charges for that model.
* Not needed: a Higgsfield account or key.

## Not working yet
* Starting from a picture, video or sound: the app uploads to Vercel Blob, which needs a Vercel token, and the
  studio takes words only so far.
* The 20 catalog models FAL doesn't have. Their runs fail at once, and the tile says the model isn't on this server.
* The app also sets a device cookie for its uploads. nginx drops it, like every cookie the app sets; nothing else
  uses it.
* The desktop app carries the app itself and serves it from its own World server (no nginx there):
  `components/open-higgsfield/ASSIMILIS.md`, "On the desktop app".
