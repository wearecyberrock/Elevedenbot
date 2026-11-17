# Plugin objects

DAOP phase 5. A plugin object is software Assimilis runs as a World object. Each one is named after the software plus
"assimilated", like `AppFlowy · assimilated`, and works like every other object: ports, wires and the canvas card.
**Full view** opens the plugin's own GUI.

## The rules (AGENTS.md section 7)

- **AGPL or GPL software comes in only as a plugin.** It runs as its own program, and Assimilis talks to it only over a
  connection: HTTP, MCP, the command line or IPC. Its code is never imported, linked or loaded inside Assimilis. Our
  changed version is published in its own public repo under its own licence.
- **Base Assimilis works without any plugin.** Removing one breaks nothing.
- **MIT and Apache software may be coded in directly**, keeping its copyright notice and licence file. Until it is, it
  runs as a plugin.
- Licences come from each repo's LICENSE file, not from a summary. The catalog records the date they were read.

## Where things are

| Part | File |
|---|---|
| The catalog: every plugin, its licence, how it connects | `webui/static/assimilis-plugins.json` |
| Health checks and protocol runs (the World's own server) | `webui/api/plugin_objects.py`, `POST /api/world/plugins` |
| Who may use each plugin (decided on the server) | `controlplane/business.py`, `GET` and `POST business/plugins` |
| The plugin gate: plugin GUIs behind Assimilis's sign-in | `webui/deployment/assimilis-plugin-gate/`, `GET business/plugins/<id>/access` |
| The object in the World | `webui/static/assimilis-notes.js`, section "Plugin objects (DAOP phase 5)" |

The health checks run on the World's own server because it sits next to the plugins: on the desktop, or on the VPS for
hosted ones. The accounts service has no network of its own.

## Assimilis versions: a card that works with nothing else running
A card used to show nothing until the owner ran the original somewhere and typed its address. A catalog entry may now
name its Assimilis version (`"native"`):
* **Until the owner says where their own copy runs,** the card is that Assimilis version.
* **With an address,** it's the original again, and Full view opens the original's GUI.
* **Clearing the address** brings the Assimilis version back.

Each version is one entry in `PLUG_NATIVE` (in `assimilis-notes.js`) plus that catalog field, so adding or removing one
touches nothing else. An Assimilis version makes things only when its own button is pressed: a flow's Run never
starts a paid run.

### The studio (Open Higgsfield · assimilated)
* **What it is.** One prompt bar, Image or Video, the shape, and one gallery. Each result can be placed on the canvas
  as an Image or Video object, or taken out of the gallery.
* **How it makes things.** `POST /api/world/studio` (`webui/api/world_studio.py`) calls the agent's own image and video
  tools, so it uses whatever backend the owner set up for the agent (FAL, or a provider plugin). The key never
  reaches the browser.
* **What it costs.** Each run costs what that backend charges, and the card says so. At most two runs go at once.
* **The gallery** is kept on the server (`<STATE_DIR>/assimilis-studio.json`, 200 runs). A file made on this server
  is shown through `/api/media`.
* **With no image model set up,** the card says how to set one up and its button is off.
* **The Image object's Generate** uses the same route. With no model, or no prompt, it draws a sketch and says it's a
  sketch. When the agent edits an Image object, it only gets the sketch: the agent makes real images with its own
  tool.
* **Checked:** in the built-in browser, on a scratch server running the real module with stand-in tools. An image was
  made, shown and kept in the gallery, then placed on the canvas. The Video tab said no video model was set up, and
  the Image object showed "Making…" and then the image. **Not checked:** a paid image or video model.
* **Open Higgsfield has no licence file,** so none of its code is used; the studio follows its idea in our own code
  (`NOTICE.md`).

### The SEO checks (Open SEO · assimilated)
* **Site audit.** It crawls one site from the address given and runs 53 checks on every page and on the site. It
  stays on that host and follows robots.txt, starts from the links and then the sitemap, and stops at the page
  limit (10, 30 or 100) or at 40 seconds. Findings come by importance (errors, warnings, notices), each with how to
  fix it and the pages it's on, plus a health score:
  * a page scores 100 − 15 per error − 5 per warning − 1 per notice;
  * the site's score is the pages' average, less 10 for a site error and 3 for a site warning.
* **One page.** The same checks on one page, with its headings, links, and the words and phrases it uses most.
* **Speed.** Google's Lighthouse, through the free PageSpeed Insights API. The address goes to Google. Without a key,
  every keyless caller shares one daily quota, and on 2026-11-17 it was used up. A free key from Google in
  `PAGESPEED_API_KEY` gives the server its own quota. The key stays on the server.
* **Only public addresses are fetched.** `POST /api/world/seo` (`webui/api/world_seo.py`) resolves each host and
  refuses it if any of its addresses is private, loopback, link-local, multicast or reserved. It then connects to
  the address it checked, and checks every redirect the same way. One audit runs at a time, and three page or speed
  checks.
* **Past checks** are kept on the server (`<STATE_DIR>/assimilis-seo.json`, 20 at most) under Earlier. The card's
  output port carries the last result as plain text.
* **Not here:** keyword volumes, backlinks, rank tracking, traffic and authority. They need a paid SEO data source,
  which the original asks for.
* **Checked:** in the built-in browser, on a scratch server running the real module.
  * The site audit and the one-page check ran against a sample site on this machine.
  * One live Lighthouse call reached Google and was refused for quota.
* **Neither Open SEO is copied.** Both are MIT, but this is our own code, following their idea (`NOTICE.md`).

### The booking pages (Cal.com · assimilated)
* **Event types.** On the card the owner makes event types, each with:
  * a title, one or more lengths, a description, and where it happens;
  * weekly hours in its own time zone, and days off or other hours, one date a line;
  * gaps before and after, minimum notice, how far ahead, the slot step, the most a day and a week, and the most minutes a day;
  * seats per time, "I confirm each booking first", and up to 10 questions.
* **The link.** Each event type has a secret link, `https://<server>/book/<token>`.
  * "New link" replaces it, and the old one stops at once.
  * Switching the type off makes its link show nothing.
* **The page people book on** is served by the server, with no sign-in (`webui/api/world_booking.py`, `public_get` and
  `public_post`).
  * It shows the free times in the booker's time zone. A tiny script picks the zone, under a nonce CSP; everything
    else is plain HTML and forms.
  * After booking, the page redirects to the booker's own link, where they can cancel, move it, or get a calendar
    file.
* **Nothing is emailed.** This server has no mail set up for it, and the page tells the booker to keep their link.
* **Free times:** a time is free when it's inside the hours, clear of every other booking the owner has (with the
  gaps), and within the limits. A booking that waits for the owner's confirmation holds its time too.
* **Safety:**
  * nginx rate limits the page (30 a minute per address), allows GET and POST only, takes bodies up to 16 KB, and
    forwards no cookies or owner header;
  * the page sends a strict CSP, `no-referrer` and `no-store`;
  * there's a hidden field that only bots fill in;
  * a cap of 200 new bookings a day and 500 open ones;
  * every value is escaped;
  * the owner's list never shows a booker's secret.
* **Not here:** calendar sign-ins (Google, Outlook), team scheduling, payments, reminders, webhooks and embedding.
* **Checked:** the tests (DST, overrides, buffers, limits, seats, the booking flow, escaping), then in the built-in
  browser on a scratch server running the real module:
  * the owner made an event type;
  * the booker's page picked the browser's zone under the CSP;
  * two sample bookings went through and redirected to their own links;
  * both showed on the owner's card.
* **Cal.com is MIT, but none of its code is copied** (`NOTICE.md`).

## Health checks

- The owner says where each plugin runs, on the plugin's card. The address is saved in
  `<STATE_DIR>/assimilis-plugins.json`.
- A check asks that address, and only that address, for the plugin's health page.
  - Any answer below 500 means up. A redirect counts as an answer, and it is never followed.
  - Assimilis reads at most 2 KB of the answer, and never passes it on.
- Results are kept for 15 seconds. Check now asks again.
- A plugin with no address to check (a desktop app, a command-line tool, an MCP server) shows why.

## Who may use each plugin

- The owner ticks the tiers on each plugin's card. Until then, only admins may use it.
- A member is told only the plugins their tier may use. The World refuses to add the others, and the + menu leaves
  them out.
- A member with no position, or with a role that can't be read, gets none.
- **Strix** is the owner's alone, and only against systems the owner runs.
- Every change is in the business audit log (`plugin.allow`).

## The plugin gate

On the hosted World, a plugin runs on the server's own loopback, where no browser can reach it. Its GUI is reached
through the gate at `/assimilis-plugins/<id>/` instead, and only by people the owner allows.

- **How it decides.** nginx asks the accounts service `GET /v1/business/plugins/<id>/access` (`auth_request`) before
  every request.
  - `200` means this person may use the plugin, so nginx passes the request on.
  - `403` means they may not. An unknown plugin is a `403` too, never a `404`, so nginx refuses rather than fails.
  - Someone not signed in is sent to the sign-in page.
- **What the plugin gets.** Only the request. Assimilis's cookies, the `Authorization` header and the owner header are
  removed, and any cookie the plugin tries to set is dropped.
- **Why the sandbox.** Through the gate a plugin page shares Assimilis's address, so its scripts could otherwise call
  the Assimilis API as the person signed in.
  - The gate sends `Content-Security-Policy: sandbox` without `allow-same-origin`, so the page runs in an opaque
    origin. The accounts API refuses those, because it checks `Origin` on every change.
  - The World's Full view frame leaves out `allow-same-origin` for gated plugins as well.
  - A plugin that needs its own sign-in or its own cookies won't work through the gate. It needs a subdomain of its
    own; that is Shakir's call.
- **Where the World sends Full view.** When the World is hosted and the plugin's address is on loopback, Full view and
  Own window open `/assimilis-plugins/<id>/<gui>`. On the desktop, they open the plugin's address directly.
- **Turning it on (the server).** Include the gate inside the `elevedenbot.tech` server block, above
  `location /assimilis/`, then check and reload:

  ```nginx
  include /opt/assimilis/webui/deployment/assimilis-plugin-gate/nginx-plugin-gate.conf;
  ```

  ```bash
  sudo nginx -t && sudo systemctl reload nginx
  ```

- **Adding a hosted plugin.** Copy the Roamies block in `nginx-plugin-gate.conf`, then change the id and the loopback
  port. The id must be in the catalog; `tests/test_plugin_gate.py` checks that each block is gated and matches it.

## The Assimilis plugin protocol

A plugin we change to fit Assimilis (Roamies first) speaks this small protocol on its own address, loopback by default:

| Request | Answer |
|---|---|
| `GET /assimilis/health` | `200` with `{"ok": true, "name": "...", "version": "..."}` |
| `POST /assimilis/run` with `{"port": "in", "input": "<text>"}` | `200` with `{"output": "<text>"}` |
| `GET /assimilis/panel` | The plugin's full GUI, for Full view |

- When the object runs, the text on its IN port goes to `/assimilis/run`, and the answer goes out of OUT.
- Answers are at most 64 KB, and a run waits up to 30 seconds.
- Plugins that don't speak the protocol are checked by asking for their own page. Running one only checks it again.

Roamies' default address is `http://127.0.0.1:47811`. The fork (`wearecyberrock/Roamies`) needs this protocol added
to its sidecar before its object can do more than show that it isn't running.

## Adding a plugin

1. Read the repo's LICENSE file. AGPL or GPL means `"comes_in": "plugin"`; MIT or Apache means `"comes_in": "code"`.
2. Add an entry to the catalog. Give it an `id`, a `software` name and the matching `name` "<software> · assimilated".
   Fill in `repo`, `licence`, `connect` (`protocol`, `url`, `health`, `gui`, `hint`) and `does`.
3. Run `tests/test_plugin_objects.py`. It checks the licence rules and the names.
