# ANANSI: a living skill memory for the Consumer harness

Status: **built and measured** (see "Measured" below and bench/RESULTS.md). Auto-install of green items is not built (blocked, pending the owner).

## The problem
An agent that keeps consuming tools and learning from every conversation never stops growing. If everything is
loaded or scanned every time, it gets slower, costs more tokens, and fills up with duplicates. ANANSI fixes this the
way a brain does: the cheap and familiar stays near the surface, rare and complex things sit deeper and load only
when needed, similar things are grouped and linked, and unused things fade without being lost.

## 1. One kind of node for everything
Skills, tools, code blocks, past cases, groups and references all use the **same small header**. That gives one
format, one ranker, and one duplicate check across skills *and* memories.

```markdown
---
id: video.cut-silence
kind: skill              # skill | tool | code | case | group | ref
group: video
summary: Cut silent gaps from a talking-head clip with ffmpeg.
when: [remove silence, tighten talking head, jump cut]   # triggers, matched against the input
done_when: output plays, no gap over 0.4s, shorter than input  # what "good enough" means
cost: { tokens: 600, secs: 20 }
uses: [tool:ffmpeg, code:lib/video.mjs#silence]   # connected: needed to run it
else: video.auto-editor  # not good enough or failed -> go one level deeper
parts: []                # sub-skills, if this one was split up
see: [carmic.cuts]       # related but not connected (a reference, never auto-run)
extends: null            # local changes to a consumed skill live here, not in the original
source: consumed:auto-editor@a1b2c3d (Unlicense)
trust: reviewed          # untrusted | reviewed | owner
score: { uses: 14, ok: 13, last: 2026-10-21 }
---
Short steps. Detail goes in child nodes (parts), not here.
```

**Links are typed:** `uses` (needs), `else` (fallback, deeper), `parts` (split pieces), `see` (related, not
connected), `extends` (local overlay), `source` (where it came from). The typed links are your if / then / else
chain, written down where the agent can read it.

**Storage:** markdown files are the source of truth, readable by people and tracked in git (history doubles as undo).
A compiled `index.json` (the graph) is rebuilt from them, the same way Carmic rebuilds summary.md from scene.yaml.

## 2. Four layers, from the surface down

| Layer | Name | What it holds | Loaded | Budget |
|---|---|---|---|---|
| L0 | **Surface** (skillmaster hot list) | The top 40 by score, checked by code; only the top 12 *names* sit in the prompt | Always | ~50 tokens |
| L1 | **Relation memory** | Past cases: input → what was done → outcome, compact | When the input looks familiar | 1 line per case |
| L2 | **Group memory** | Topic folders (email, docs, video, swe, cyber…), each with a one-line-per-member index | When the topic is known | 50 entries per index, then split |
| L3 | **Reference memory** | harnessDNA.md: every node → its code → its links | Only when building, changing or morphing | Generated |

### Recall: go down only until it's good enough
1. **Surface.** If an L0 node's `when` matches the input and its `done_when` can be met, use it and stop.
2. **Relation.** Find the most similar past case. If it worked, replay its chain (cheap) and stop.
3. **Group.** Classify the topic, read that group's index, pick a member, follow its `else` / `parts` links.
4. **Reference.** Search harnessDNA. If the capability exists but isn't loaded, **morph** (section 5).
5. **Missing.** Go to skillmaster's need gate (section 3): extend, consume, or create.

After every task: write or bump a relation case, update scores, and promote or demote if the ranking changed.
Most tasks should end at step 1 or 2. That's where the token savings come from.

### Relation memory stays compact
A case is one line, not a transcript:
`{"in":"make 9:16 promo from clip","do":["video.reframe","video.captions"],"out":"ok","tok":2100,"n":5,"last":"2026-10-21","like":["c-0412"]}`
When a new case is close enough to an old one, the old one gets `n+1` instead of a new line being added. Similar
cases are linked with `like`. That's how similar conversations map onto each other.

## 3. skillmaster.md: the gatekeeper and the ranking
skillmaster has two jobs.

**A. The need gate (no duplicates).** Before anything is consumed or created:

| Best existing match | Decision |
|---|---|
| Strong (same triggers, meets done_when) | **Reuse.** Nothing new is made. |
| Partial (covers most of it) | **Extend.** Add a `parts` child or an `extends` overlay to the existing node. |
| Exists in harnessDNA but cold | **Wake it.** Promote it; no new node. |
| Nothing local, but a known open-source option | **Consume** it through the Consumer (licence + security scan + owner approval). |
| Nothing anywhere | **Create** a new node, starting as `trust: untrusted` until it proves itself. |

Matching starts simple: overlap between the input and each node's `when` and `summary` (word and trigram overlap,
no extra software). Embeddings can be added later if that turns out not to be good enough.

**B. The ranking (plastic memory).**
`score = recent uses (fades with a 30-day half-life) × success rate ÷ (1 + tokens/1000)`
- Used often, works, cheap → rises to the surface.
- Unused or failing → sinks.
- There's a gap between the promote and demote cutoffs (promote at rank 35 or better, demote below 45), so nodes
  don't flip back and forth every day.

The top of skillmaster.md is generated (the hot list). The rules section is hand-written.

## 4. Growth control: "sleep"
A consolidation pass runs on a schedule (nightly, or every N tasks):
- **Merge** near-duplicate cases and nodes; links move to the survivor.
- **Promote patterns.** The same chain of skills succeeding 3+ times becomes a new composite skill. That's how it
  learns new skills from its own work.
- **Split** any skill longer than ~150 lines into a short parent (summary + routing) and deeper `parts`. The parent
  stays near the surface; the detail loads only when it's needed.
- **Archive** nodes unused for 90 days into `archive/`. They're still searchable but never auto-loaded. Nothing is
  ever deleted.
- **Rebuild** index.json, the group indexes and harnessDNA.md.

Most of this is plain code with no model calls. Only merging and summarising need the model, and those run rarely
and in small batches.

## 5. Morphing: adapting to the input
"Morph" means the agent changes **which skills and tools are active** to fit the task. Its code stays the same.
- Each group defines a **loadout**: its tools (mapped to Hermes toolsets), its hot skills, and a short role note.
  A video task loads the ffmpeg and Carmic skills; a cyber task loads the Vigil/SOC skills.
- If harnessDNA has the capability, morphing is instant, automatic and reversible. It's like switching hats.

### Two speeds of change
| | Learning (plastic) | Evolution (genetic) |
|---|---|---|
| What changes | Scores, ranks, cases, groups, loadouts | Code, installed skills, tools, MCP servers |
| How | Automatically, every task | Consumer → skillmaster gate → scan → **installs itself when green** |
| Undo | git history | Previous version is kept in trash; logged in evolution.md |

The harness upgrades itself without waiting:
- **Always:** memory and loadouts.
- **When they scan green:** new skills, CLI skills and MCP snippets. _Not built yet: pending the owner's decision on permissions. Until then, these wait for approval too._
- **Still waits for the owner:**
  - anything that scans yellow or red
  - plugins and vendored code, which run inside the agent with all its access
  - anything that changes the Hermes engine or a server

## 6. evolution.md: updates from upstream
Every consumed node remembers its source (repo, pinned commit, licence at the time).
1. **Check:** `git fetch` the upstream (fetch, not pull, so nothing on disk changes).
2. **Re-intake** the new version into quarantine and diff it against what's installed.
3. **Re-scan:** risk before vs after, licence changes (an MIT project switching to a non-free licence is a hard
   stop), new install scripts, new env vars.
4. **Local changes are safe:** you never edit consumed files directly; your changes live in `extends` overlays, so
   an update can't wipe them.
5. **Proposal:** for example, "update video.cut-silence 1.2 → 1.3: 4 files changed, risk 12 → 14, licence
   unchanged."
6. **Approve → install → log.** Each evolution.md entry records date, node, from → to commit, risk change, who
   approved, and where the old version went (for rollback).

evolution.md is the genome's changelog. It also records new composite skills from "sleep" and anything retired.

## 7. Safety (memory can be attacked too)
- **Memory poisoning.** Anything learned from untrusted input (web pages, emails, consumed repos) is stored as
  `trust: untrusted`. It can't reach L0 or become a skill without passing the Consumer's injection scan and getting
  owner approval.
- **No secrets in memory.** The scanner masks keys before anything is written. Values live only in the agent's .env.
- **Risk-tiered approval (planned).** Green skills, CLI skills and MCP snippets would install themselves. Yellow, red, plugins and vendored code wait for the owner at a real terminal. Memory changes never wait.
- **Drift check.** `verify` flags installed files that changed after approval.

## 8. Two people, one brain (built: lib/users.mjs, userid.md, userbridge.md, hermes-plugin/anansi)
Every node has a `scope: shared | owner | partner`. Shared skills are used by both. Personal cases (your inbox
habits, your partner's editing style) stay with their person but can still be promoted to shared.

## 9. Files
```
anansi/
  ANANSI.md         this design (entry point for any agent)
  skillmaster.md   L0 hot list (generated) + the need-gate rules
  evolution.md     genome changelog + update protocol
  harnessDNA.md    L3: every node -> code -> links (generated)
  index.json       compiled graph (generated)
  memory/
    relations/     L1 cases (JSONL, consolidated)
    groups/<topic>/index.md + nodes   L2
    archive/       cold, never auto-loaded
```
Inside Hermes this lives under its own skills and home folder, through Hermes's extension points; the engine isn't
modified.

## 10. How to tell it works
Measure from the first day: tokens per task; how often recall stops at L0 or L1 (target: most tasks); duplicates
blocked by the gate; average depth reached; time to recall.

## 11. Honest limits
- Word-overlap matching misses paraphrases. Embeddings fix that but cost setup and disk; add them only if the
  numbers show they're needed.
- "Good enough" can't be judged reliably by the model alone. Hence explicit `done_when` checks, plus your feedback
  feeding the success rate.
- Sleep's merging uses the model, so it's kept rare and batched.
- Seamless self-upgrade covers memory and loadouts. Code changes stay approval-gated on purpose.

## Skills that point at code: rules
This is the Carmic pattern (TOOLBLUEPRINT.md). It's what lets an agent change one known function instead of
searching the whole codebase. To keep it working at a much bigger scale:
1. **Point at symbols, never line numbers:** `lib/scan.mjs#RULES.pipe-to-shell`. Better still, the code tags itself
   (`// @skill scan.pipe-to-shell`) and harnessDNA is built by reading the tags, so moving a function can't break
   the map.
2. **Two kinds of reference.** `run:` is what executes; it's pinned by hash, so a skill can never silently run code
   that changed after approval. `edit:` is where to change it, used by self-upgrades.
3. **One reference per capability**, at its entry point, not one per helper function. Otherwise harnessDNA grows as
   big as the code and saves nothing.
4. **Reverse links:** "changing `scan.mjs#RULES` affects these 6 skills". Self-upgrades then re-test exactly those.
5. **Code blocks are real files with a test**, never snippets pasted into markdown, which can't be tested and go
   stale.
6. **`anansi check`** runs on every change: dead links, missing symbols, loops in `else` chains, orphan nodes,
   duplicate triggers.

## Build on Hermes, don't duplicate it
Hermes v0.22.2 (vendored in eden-agent) already has a learning loop. ANANSI uses these parts instead of rebuilding
them:

| Hermes already has | ANANSI uses it for |
|---|---|
| `tools/skill_usage.py`: per-skill usage counts; lifecycle active → stale → archived; `pinned` | Ranking signals. Archiving uses Hermes's own `.archive/`. |
| `agent/curator.py`: maintenance while idle (pin, archive, consolidate, patch the skills it made itself; never deletes) | Runs as part of sleep. ANANSI adds the cases, groups and harnessDNA rebuild. |
| `tools/skills_guard.py`: regex scan + trust policy for hub skills | A second scanner next to the Consumer's own. |
| `tools/skill_ledger.py`: audit log of every skill edit, with rollback | The rollback behind evolution.md. |
| `agent/learning_graph.py` + `related_skills` | The `see` links. |
| `memory_tool` (MEMORY.md / USER.md) + FTS5 `session_search` | Kept as they are. Relation memory sits beside them. |

**What ANANSI adds:**
- Relation memory: compact cases you can replay, instead of searching raw transcripts.
- Typed links, with `else` chains and recall that stops at the first good-enough answer.
- A surface list ranked with cost taken into account.
- The code map (harnessDNA).
- The Consumer, for MCP servers, CLIs, plugins and code, with a licence gate and provenance pinned to a commit.
- Upstream evolution with a re-scan and protected overlays.

Some of this may partly exist in Hermes already; check each part against its code before building it.

## Name
**ANANSI**: the spider of West African and Caribbean stories, who won the sky god's stories and keeps them in his
web. The web of linked nodes is the memory; the stories are the skills. The parts keep plain names: **Consumer**
(intake), **skillmaster** (gate and ranking), **evolution** (updates), **harnessDNA** (the map).

## Build order
1. Node format + index.json + harnessDNA.md generator (the Consumer describes its own parts as nodes).
2. skillmaster: need gate (wired into `consume`) and ranking.
3. Relation memory (record and recall) + group indexes.
4. Recall router (L0 → L3) as a Hermes skill, plus loadouts.
5. Sleep pass.
6. evolution: upstream check → diff → re-scan → proposal.

## Measured (2026-10-22, bench/run.mjs on Hermes's own 211 skills, 50 labelled tasks)
Input tokens per task, estimated at 4 characters per token. Full details are in bench/RESULTS.md.

| | Finding the skill | Total (whole skill file) | Total (sliced) | Right skill shown / top pick |
|---|---|---|---|---|
| Hermes today (every skill listed in every prompt) | 4,094 | 6,934 | n/a | assumed 100% |
| ANANSI, cold start | 269 | 3,109 (-55%) | 1,342 (-81%) | 96% / 78% |
| ANANSI, cold start, reworded tasks | 572 | 3,412 (-51%) | 1,649 (-76%) | 82% / 58% |
| ANANSI, 4th week of use | 73 | 2,967 (-58%) | 1,210 (-83%) | 100% / 99% |

What changed after measuring:
- The surface list in the prompt cost more than it saved, so only 12 names sit there now; code checks the rest.
- Most of what's left is the skill file itself, so `read` gives the model the header plus the 2 best-matching
  sections. Whether that keeps answers as good is **not yet measured**; it needs a live A/B test.
