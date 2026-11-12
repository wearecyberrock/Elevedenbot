# Assimilis Memory

Assimilis Memory is the one memory that Hermes, the Assimilis agents, the Wha Gwan bots and Notes all read.
It keeps the best part of each older memory instead of running them side by side: facts are kept once, per
account, with trust levels, approval and undo; long notes stay as human-readable Markdown; and the specialised
indexes (code graph, skill memory) stay where they are fastest.

## What each part does

| Part | Came from | Best at | Where it lives | Who writes it |
| --- | --- | --- | --- | --- |
| **Facts** (the core) | Assimilis workspace memory (`controlplane/assimilis_memory.py`) | Short facts about the person, their business, people, decisions and standing instructions. One memory per account, so a client never sees another's. Trust levels, approval, undo, an audit trail, merging by meaning, and refusal of keys and passwords | `/var/lib/assimilis-controlplane/` (per account) | Only the accounts service. Agents propose with a `remember` block; imports go through its memory socket |
| **Notes** | The Obsidian vault (`assimilis-memory/`) | Long-form notes the person writes and edits anywhere: Obsidian, Notes, phone through Syncthing, offline | `assimilis-memory/` | The person. Passages matching a message are recalled (`notes_recall.py`); notes never become facts by themselves |
| **Note language** | Assimilis (`note_language.py`) | `remember(...)` keeps a fact at once, `due(...)` goes to the HES calendar, `private(...)` never reaches memory | In the person's messages and notes | The person |
| **Server notepad** | Hermes (`~/.hermes/memories/MEMORY.md`) | How this server and the agent's tools work | Hermes home | Hermes. Stays in Hermes on purpose |
| **Person profile** | Hermes (`~/.hermes/memories/USER.md`) | What Hermes learned about the person | Hermes home | Hermes. The memory provider also proposes it to the facts; `memory_unify.py` imports what is already there |
| **Old Eden memory** | The old ElevEden bot (`hermes/MEMORY.md`) | The operator profile and procedures Eden learned | Imported into the facts, then retired with the old bot | `memory_unify.py`, once |
| **Business playbooks** | Wha Gwan hub; old bot playbooks | What each business bot may say, with approved versions | Wha Gwan hub, per business | Owners approve; old playbooks arrive as drafts (`legacy_import.py`) |
| **Agent conventions** | Angel board (`components/angel`) | Notes the coding agents share ("tests need Chrome...") | Angel board file | Agents. Stays on Angel; importable with `--include-angel` |
| **Code knowledge** | Graphify (`controlplane/graphify_memory_adapter.py`) | Answering questions about the codebase from a graph instead of reading files | `controlplane/graphify-out/` | Rebuilt from the code |
| **Skill memory** | ANANSI | Finding the right skill cheaply (55-60% less input per task in its benchmark) | ANANSI's own store | ANANSI |

## How each reader reaches it

- **Hermes (the owner's main chat, self chat, gateway):** the `assimilis` memory provider
  (`controlplane/hermes_plugins/assimilis`) recalls matching facts and note passages every turn and proposes
  new facts. Activate it with `controlplane/install_owner_memory.sh`.
- **Wha Gwan agents:** the same facts, for their own account only.
- **Notes and Object World:** the vault is the notes; kept facts are shown read-only there.
- **The old Eden bot:** until it is retired it still writes its own `hermes/MEMORY.md`. Run the import again just
  before retiring it.

## Bringing the older memories in (on the server, as root)

```bash
python3 controlplane/legacy_import.py archive --source "/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean" --out /root/old-bot-archive.tar.gz
```

```bash
python3 controlplane/memory_unify.py --eden "/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/hermes/MEMORY.md" --hermes-home /root/.hermes
```

That is a dry run: it prints how many facts each source gives and a sample. When it looks right, run it again
with `--apply`. Facts arrive through the accounts service, tagged `imported` with their source, and like the
agent's own learning they are kept unless review is switched on for the workspace. Each can be forgotten or
undone on the Memory page. A rerun merges identical facts instead of duplicating them.

## What is deliberately not merged

- Hermes's server notepad stays in Hermes: it describes the machine, not the person.
- Angel's agent conventions stay on Angel: they are for coding agents.
- Graphify and ANANSI keep their own indexes: they are built for speed on one kind of question.
