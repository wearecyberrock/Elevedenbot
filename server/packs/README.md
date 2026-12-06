# Packs

A pack is a folder of skills and process notes (an ICM workspace: folder structure as agent architecture) that any
agent can follow: Hermes in Assimilis, Claude Code, Codex, Gemini CLI. Plain files, no vendor lock-in.

| Pack | What it does | Source |
|---|---|---|
| `client-delivery/` | Agentsar client delivery: take a client from first call to running software and support (intake brief, SRS, proposal, build, handover, support), each stage ending at a check | `wearecyberrock/agentsar` `business/client-delivery/` |

## The format

- `pack.json`: `id` (the folder's name), `name`, `version`, `author`, `licence`, `source`, `summary`, `entry`
  (normally `AGENTS.md`), and for packs that make records, `new_record: {tool, folder, label}`.
- `AGENTS.md` (with `CLAUDE.md` and `GEMINI.md` pointing to it), `CONTEXT.md` files, `_shared/`, `_templates/`,
  `_tools/`. No secrets, no client data.

## In Assimilis

- `api/packs.py` installs a pack on first use into this machine's state folder (`<state>/packs/<id>/`). Records
  (client folders) and the owner's settings stay on that machine. A newer Assimilis adds the pack's new files to the
  installed copy and never overwrites one that is there.
- Delegation Hub > Board > **New client** runs the pack's `new_record` tool and puts a card on the Board that works in
  the new client's folder. Each run does the next stage and stops at its check; once the check passes (the client
  confirmed the brief, signed the proposal...), press **Again** on the card for the next stage.
- API: `POST /api/packs` with `{op: "list"}`, `{op: "install", id}` or `{op: "new", id, name, about?, agent?}`.

## Updating a pack

Edit it in its source repository first, then copy it here and update `source` in `pack.json` and the row in
`docs/SOURCES.md`.
