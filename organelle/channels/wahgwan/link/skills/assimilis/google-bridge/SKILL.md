---
name: google-bridge
description: "Assimilis Google Bridge: the user's own Gmail, Sheets, Docs, Slides, Drive and Calendar through their Apps Script. Use when GOOGLE_BRIDGE_URL is set."
version: 1.0.0
author: Assimilis
license: MIT
platforms: [linux]
required_environment_variables:
  - name: GOOGLE_BRIDGE_URL
    prompt: Google Bridge web app URL
    help: "Assimilis dashboard -> Connect -> Google Bridge"
  - name: GOOGLE_BRIDGE_TOKEN
    prompt: Google Bridge secret
    help: "The SECRET in the user's Apps Script"
metadata:
  hermes:
    tags: [Google, Gmail, Sheets, Docs, Slides, Drive, Calendar, Assimilis]
---

# Assimilis Google Bridge

The user installed a small Apps Script in their own Google account. It acts as them, so
everything you do appears in their Gmail, Drive and Calendar. Prefer it over the
google-workspace skill when `GOOGLE_BRIDGE_URL` is set.

Call it with the helper (prints JSON):

```bash
python3 "$HERMES_HOME/skills/assimilis/google-bridge/scripts/gbridge.py" ACTION '{"arg": "value"}'
```

| Action | Arguments | Returns |
|---|---|---|
| `ping` | — | the Google account email |
| `gmail.search` | `query` (Gmail search, e.g. `from:bank newer_than:30d`), `max` | messages with id, from, subject, date, snippet |
| `gmail.get` | `id` | full plain-text body |
| `gmail.messages` | `query`, optional `after` (ISO date), `max` threads | every message in the matching threads since `after`, with bodies (needs the updated script) |
| `gmail.send` | `to`, `subject`, `body`, optional `cc`, `html` | sent |
| `gmail.reply` | `id`, `body` | sent |
| `gmail.draft` | `to`, `subject`, `body` | draft id |
| `sheets.create` | `title`, optional `rows` (list of lists, first row = headers) | id, url |
| `sheets.read` | `id`, optional `sheet`, `range` (A1) | values |
| `sheets.append` | `id`, `rows`, optional `sheet` | count |
| `sheets.write` | `id`, `range`, `values` | written |
| `docs.create` | `title`, `text` | id, url |
| `docs.read` / `docs.append` | `id` (+ `text`) | text / appended |
| `slides.create` | `title`, `slides`: [{`title`, `body`}] | id, url |
| `drive.search` | `query` (Drive query, e.g. `title contains 'invoice'`), `max` | files with url |
| `calendar.list` | `days` | upcoming events |
| `calendar.create` | `title`, `start`, `end` (ISO 8601), optional `description`, `location` | id |

Rules:
- Ask before sending email or creating calendar events for someone else, unless the user
  already told you to.
- Give the user the `url` of anything you create.
- For a spending sheet from receipts: `gmail.search` (e.g. `subject:(receipt OR invoice) newer_than:30d`),
  `gmail.get` each, then `sheets.create` with the rows.
- `{"ok": false, "error": "not allowed"}` means the secret does not match: ask the user to check
  Connect -> Google Bridge.
