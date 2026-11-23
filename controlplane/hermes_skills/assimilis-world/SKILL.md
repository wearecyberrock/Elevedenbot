---
name: assimilis-world
description: Build, read, tune and improve the owner's Assimilis World canvases (systems made of objects, wires and sub-canvases) from any channel — WhatsApp, Gmail, scheduled tasks. Use when the owner asks to build, change or check a system, tracker, workflow or business tool, or when reviewing how a system is used.
---
# Assimilis World (canvases you can build from anywhere)

The owner's systems live on canvases in Assimilis World (also saved on the server). Use
`python3 /opt/assimilis/controlplane/world_canvas_cli.py`:

* `list` — the canvases. `show <id>` — every object (id, type, title, which sub-canvas it is in), wires and open proposals.
* `patch <id> --file changes.json` — tune existing objects at once: `[{"id": "obj-…", "set": {"title": "…", "expr": "…",
  "content": "<p>…</p>", "rolePrompt": "…", "data": {…}, "prompt": "…", "schedule": "…"}}]`. Only those fields.
* `propose <id> --title "…" --reason "…" --file mutations.json` — anything that adds or removes objects. It appears in the
  World as a proposal the owner applies with one click. Mutations are World actions, normally one build:
  `[{"action": "build", "title": "Booking system", "description": "…", "objects": [{"key": "bookings", "type": "records",
  "title": "Bookings", "fields": [{"key": "name", "label": "Name", "type": "text"}, …]}, {"key": "howto", "type": "note",
  "content": "<p>How to use…</p>"}], "wires": [{"from": "bookings", "to": "…"}], "outputs": [{"name": "today", "from": "…"}]}]`
  Or start from a recipe: `{"action": "build", "recipe": "inventory" | "sales" | "budget" | "study" | "crm" | "content"}`.
  New kinds of objects: `{"action": "define_object", "name": "…", "inputs": ["in"], "outputs": ["out"], "html": "…",
  "js": "assimilis.onInput(function(i){ assimilis.output('out', …); });"}` (sandboxed, no network).

Rules
1. Prefer one build with a sub-canvas, named inputs and outputs, records for data people add, a "How to use" note.
2. Tune freely; never remove or restructure without a proposal. Say in plain words what you changed or proposed.
3. Weekly review (when asked or scheduled): `show` each canvas, look for parts never wired, empty outputs, repeated
   manual steps the owner mentioned, and propose at most three improvements with a one-line reason each.
4. Never put secrets, passwords or full account numbers on a canvas.

## Your owner's devices (the agent link)
The owner's computers and phone are linked to this server. You can see them and send them commands:
```bash
python3 /opt/assimilis/controlplane/device_link_cli.py devices
```
```bash
python3 /opt/assimilis/controlplane/device_link_cli.py send <device> open_url https://...
```
```bash
python3 /opt/assimilis/controlplane/device_link_cli.py send <device> notify "text"
```
```bash
python3 /opt/assimilis/controlplane/device_link_cli.py send <device> shell "command"
```
```bash
python3 /opt/assimilis/controlplane/device_link_cli.py wait <message id>
```
* **Every command waits for the owner's OK on that device** (Ask mode). In Auto mode links, files and messages run
  at once, but running a program always asks.
* Say plainly what you sent and that it is waiting for their OK. Never send a command the owner did not ask for.
* Never try to get around a "declined".
