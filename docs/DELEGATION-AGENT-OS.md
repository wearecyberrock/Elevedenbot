# Delegation Hub: the Agent OS upgrade (2026-12)

The Delegation Hub is where the owner hands work to agents. This upgrade makes it work like an agent OS:
agents take tasks from a queue by themselves, every engine's state shows at a glance, and the coding CLIs
on the machine join the team.

## One Command Office

The Command Office used to appear twice: in the Main Object and in the Delegation Hub. It now lives only in the
Delegation Hub. The Main Object opens on its Overview; its "Command Office ↗" button opens the hub. A canvas saved
with the old office view opens on the Overview.

### Any number of agents, and the subagents they spawn

The office no longer has a fixed seat per agent:

* **The floor** holds up to 12 pods in rows round the Manager Core (back row, one each side, front row), spaced for
  however many there are. With more than 12 agents, the floor shows who matters now: a pinned pod, the Manager, the
  agents waiting on approval, then the agents at work; free spots go to idle agents in roster order. Pods glide to
  their new place (no glide with reduced motion).
* **The Standby dock** (top of the stage) lists every agent off the floor as a small chip, grouped by category,
  with its status colour. It scrolls, so a hundred agents stay readable, and collapses with its "Standby N" button.
  Click a chip to bring that agent onto the floor (pinned, hologram open, composer routed to it). The dock header
  always shows the counts: agents, active, subagents.
* **Subagents are satellites.** A worker that is not an agent of its own (a Hermes subagent, a Bot HQ bot) or a
  handed-on run of the same agent orbits its parent's pod as a filled orb in its status colour; past 8, a "+N"
  shows. The pod's label says "· N sub", and its hologram lists each one ("↳ sub Researcher · WORKING").
* **Crews.** A multi-bot agent at work (Bot HQ, OpenMausBot, Bot Kit, T3 Code) shows its bots as hollow orbs.
* **Spawn links.** When one agent hands work to another (agent hub child runs), a violet "SPAWN" beam runs from the
  parent's pod to the child's, instead of the Manager's beam.

Where this comes from: a delegation step now carries `parent_step`, `parent_agent`, `subagent`, `subagents` and
`depth`. The agent hub fills them for every run it starts (its parent run, the agent that handed it on, its bots).
Any chat can report a subagent through the telemetry bridge (`POST /api/agents/delegation/event`, the same body as
before plus `parent_agent` and `subagent`); an `agent` that is not a registered agent becomes a subagent of
`parent_agent`. `GET /api/agents/delegation/state` includes `crews` (each multi-bot agent's bot roles).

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

## Every Board card is an ICM workspace

ICM (Interpretable Context Methodology, Van Clief & McDermott: folder structure as agent architecture) is built in.
The icm-architect skill ships with Hermes (`hermes-agent/skills/autonomous-ai-agents/icm-architect/`), so any agent
can be asked to "ICM this" or "build me a workspace for X".

Each Board card gets its own folder in the delegation state folder (`agent_hub/board/<card>/`):

| File | What |
|---|---|
| `AGENTS.md` | Where am I, where is everything (and where the ICM method is) |
| `CONTEXT.md` | The contract: inputs, process, outputs, check |
| `status.md` | The state, first line `done`, `in progress` or `blocked: <why>`; agents update it |
| `rounds/round-NN.md` | What each run did, written by the Board |
| `output/` | The deliverables |

Every agent on the card (Hermes, Claude Code, Codex, Antigravity...) works in that folder, so a goal's next round
starts from the files rather than from memory, and a person can open the folder and see where things stand. The
Board writes these files once and never overwrites what an agent or a person changed.

## API

* `GET /api/agents/delegation/state` now includes `engines`.
* `GET /api/agents/delegation/board`: the Board.
* `POST /api/agents/delegation/board`: `{op: "add", title, agent, goal}` or `{op: "move", id, status: todo|done|delete}`.

The Board is a JSON file in the delegation state folder, local to each machine (Desktop and VPS share nothing).

## Tests

`server/tests/test_cli_engines.py`, `server/tests/test_delegation_board.py`,
`server/tests/test_office_scale_and_subagents.py`, and the updated
`test_world_main_dashboard.py`, `test_holographic_command_office.py`, `test_delegation_hub.py`,
`test_object_taxonomy_and_external.py`.
