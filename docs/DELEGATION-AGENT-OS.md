# Delegation Hub: the Agent OS upgrade (2026-12)

The Delegation Hub is where the owner hands work to agents. This upgrade makes it work like an agent OS:
agents take tasks from a queue by themselves, every engine's state shows at a glance, and the coding CLIs
on the machine join the team.

## One Command Office

The Command Office used to appear twice: in the Main Object and in the Delegation Hub. It now lives only in the
Delegation Hub. The Main Object opens on its Overview; its "Command Office ↗" button opens the hub. A canvas saved
with the old office view opens on the Overview.

## Claude Code, Codex and Antigravity in the loop

`server/api/cli_engines.py` looks for the owner's own coding CLIs on the machine the server runs on:

| Agent | Executable | Signed in when |
|---|---|---|
| Claude Code (`claude`) | `claude` | `~/.claude/.credentials.json`, `ANTHROPIC_API_KEY`, or Claude OAuth in Assimilis |
| Codex (`codex`) | `codex` | `~/.codex/auth.json`, `OPENAI_API_KEY`, or ChatGPT OAuth in Assimilis |
| Antigravity (`antigravity`) | `agy` | the Antigravity Google token |

An engine that is installed **and** signed in becomes a delegation agent: it shows in the roster and the office,
the Manager can plan work for it, a task that names it goes to it, and a Board card can be given to it.
It runs headless in the run's own folder (`claude -p`, `codex exec`, `agy` stream-json), with the assimilis-hub MCP
server so it can hand work on to other agents. Nothing is installed or signed in for the owner: install and sign
in once (Settings → Agent CLIs), and within a minute the engine turns green.

On the VPS: if Claude Code, Codex or Antigravity are installed and signed in there, they join that server's loop.
On the Desktop: the same, for the Desktop's own CLIs. Each machine shows what it has.

## The hub's views

* **Engines bar:** Hermes, OpenCode, Claude Code, Codex, Antigravity. Green = can work now, amber = installed but
  not signed in, grey = not installed.
* **Swarm counter:** agents working · runs live · done today · tasks waiting.
* **Office / Feed:** as before (the live thoughts and summaries of every run).
* **Board:** To do, Working, Done, Needs you. Add a task (Manager picks, or one agent). The Board starts up to two
  tasks at a time and the next one when a run ends. "Again" puts a card back in the queue.
* **Goal mode:** a goal card keeps going, round after round, carrying the last result forward, until the agent ends
  with `GOAL MET` (at most 5 rounds, then it waits for the owner). Tick "Goal" in the Feed's composer or "Goal mode"
  on the Board.
* **Missions:** one-tap starters (Build, Fix, Research, Make money, Study, Ship) that fill the task box.
* **Routines:** the scheduled jobs, with Idle / Running / Paused / Broken, last and next run, and Run now.
  "Add or change" opens the Jobs object.

## API

* `GET /api/agents/delegation/state` now includes `engines`.
* `GET /api/agents/delegation/board`: the Board.
* `POST /api/agents/delegation/board`: `{op: "add", title, agent, goal}` or `{op: "move", id, status: todo|done|delete}`.

The Board is a JSON file in the delegation state folder, local to each machine (Desktop and VPS share nothing).

## Tests

`server/tests/test_cli_engines.py`, `server/tests/test_delegation_board.py`, and the updated
`test_world_main_dashboard.py`, `test_holographic_command_office.py`, `test_delegation_hub.py`,
`test_object_taxonomy_and_external.py`.
