# The parts of an agent: what each does, how it's built, and where yours stands

An agent is a **loop**: a model looks at the situation, picks an action, a tool carries it out, the result goes back
to the model, and this repeats until the job is done. Everything else exists to feed that loop, give it hands, keep
it safe, or let it learn.

```
 TRIGGERS ──┐                      ┌──> HANDS (tools: terminal, files, web, email, MCP servers)
 (cron,     │                      │         │ results
 webhooks)  ▼                      │         ▼
 SENSES ──> IDENTITY + MEMORY ──> LOOP (BRAIN = the model) ──> VOICE (reply on WhatsApp, Telegram…)
 (chats)    (who am I, who is      ▲   │
            this, what works)      │   └──> SAFETY (approve risky actions)  ──> FEEDBACK (did it work?) ──┐
                                   └──────────────────────────── learning (ANANSI record / sleep) <────┘
 Around it all: GROWTH (Consumer, evolution) · SELF-KNOWLEDGE (harnessDNA) · OBSERVABILITY (logs, cost)
```

Status: ✅ you have it · 🟡 partly · ❌ missing.

---

## 1. Brain: the model 🟡
**What it does.** Reads the situation and decides the next step: answer, or call a tool with arguments.

**How it's built.** An API client (Anthropic, OpenAI, OpenRouter, local) plus three decisions:
- **Which model for which job.** A cheap, fast model for triage and routine tasks; a strong one for code and hard
  reasoning.
- **Fallbacks:** when a provider fails, try another.
- **Limits:** maximum tokens, timeouts, a budget.

**Yours.** Hermes supports many providers, and your keys live on the VPS.

**To build.** Per-task model choice. An ANANSI loadout could carry a `model:` field (inbox triage → small model,
debugging → strong model). That is where money is saved after tokens.

## 2. Loop: the agent loop ✅ (Hermes) + hooks ✅ (ANANSI plugin)
**What it does.** Runs think → act → observe until the task is done or a limit is reached.

**How it's built.**
```
messages = [system prompt, user message]
repeat up to max_turns:
    reply = model(messages, available tools)
    if reply has no tool calls: return reply.text            # done
    for each tool call: result = run the tool (after safety checks)
                        add the result to messages
    if the context is nearly full: compress older messages
```
The hard parts are the edges:
- stop conditions (done, stuck, out of budget)
- retries on errors
- compressing a long context without losing the thread
- hooks, so other code can step in at each stage

**Yours.** Hermes's loop (run_agent.py, turn_context.py, turn_finalizer.py), with hooks such as pre_llm_call,
pre_tool_call, post_tool_call, on_session_end and on_skill_lifecycle.

**Built today.** `hermes-plugin/anansi`. It hooks into the loop: recall before the model thinks, record when the turn
ends, users linked by chat.

## 3. Hands: tools ✅ (Hermes) + growth ✅ (Consumer)
**What they do.** Let the agent act: run commands, read and write files, browse, send email, edit video.

**How they're built.** Each tool has:
- a **name**
- a **description** the model reads
- an **input schema** (JSON Schema: which arguments, of which types)
- an **executor**, the code that actually does it
- a **risk level**

The model never runs anything itself: it asks, and your code decides whether and how to run it. MCP servers are tools
packaged so any agent can plug them in.

**Yours.** Hermes's terminal, file, web, browser and more, plus MCP servers. New ones arrive safely through the
Consumer.

**To build.** Tools for your domains: video (ffmpeg, CapCut export, Carmic jobs), SOC (Vigil queries). Bring each one
in through `consume`.

## 4. Senses and voice: channels ✅ (Hermes gateway) + identity ✅ (built today)
**What they do.** Bring requests in from where people are (WhatsApp, Telegram, Slack, a terminal) and send answers
back in a form that fits: message length limits, voice notes, images.

**How they're built.** One **adapter** per platform:
1. Receive the message.
2. Turn it into the same shape every time: `{platform, sender_id, text, attachments}`.
3. Find or create a session.
4. Run the loop.
5. Format the reply for that platform.

Identity (who is this sender?) is the security-critical part.

**Yours.** Hermes's gateway has many platforms, and ANANSI now maps each chat to a user: `user link` → `/link 123456`.

## 5. Triggers: acting without being asked ✅ (built: lib/triggers.mjs, see "Upgrades" below)
**What they do.** Start the agent on their own:
- at 7am, summarise the inbox
- when Vigil raises an alert, triage it
- when a client emails, draft a reply for approval

**How they're built.** Three kinds, each turned into a message to the loop:
- **Schedules:** cron.
- **Events:** webhooks. Gmail, GitHub or Vigil calls a URL, and the agent starts with that event as its task.
- **Watchers:** polling a feed, folder or price.

Each trigger needs a **user** (whose agent is acting), a **loadout** (which skills and tools), and an **output rule**
(post it, or wait for approval).

**Yours.** Hermes has cron. Vigil has alerts and WhatsApp approvals.

**To build.** A triggers file: event → user → loadout → output rule. Plus a nightly `sleep` as the first scheduled
job.

## 6. Identity and rules: who it is ✅ (Eden's SOUL.md) + per user ✅ (userid.md, built today)
**What it does.** Tells the model who it is, who it's talking to, and what it must never do.

**How it's built.** A layered prompt:
- a base persona (Eden)
- the current user's profile (their userid.md "About me")
- the loadout's role ("SOC analyst: authorised targets only")
- hard rules: never send without approval, never print secrets

Keep the stable layers in the system prompt (cached, cheap). Put the per-turn layers in the user message, which is
what the plugin does.

## 7. Working memory: the current conversation ✅ (Hermes) + RAM paging ✅ (built: lib/ram.mjs)
**What it does.** Holds what's happening right now. It's limited by the model's context window.

**How it's built.** The message list plus housekeeping:
- compress or summarise old turns when it gets full
- prune huge tool results
- spill big outputs to disk and keep a pointer

Hermes does all three.

## 8. Long-term memory ✅ (ANANSI + Hermes MEMORY.md / USER.md)
**What it does.** Remembers across conversations: what worked, which skill fits which task, who each user is.

**How it's built.** That's ANANSI:
- the layers: surface, past cases, groups, reference
- scores that fade over time
- sleep for consolidation
- private memory per user, with bridges for sharing

## 9. Growth ✅ (Consumer + evolution)
**What it does.** Gains new abilities safely, and keeps them updated.

**How it's built.**
- intake into quarantine
- licence check and security scan
- adapt to Hermes's formats
- owner approval
- provenance and change log

## 10. Self-knowledge ✅ (harnessDNA)
**What it does.** Lets the agent (or you) find the exact code behind any ability, so changes are small and precise.

**How it's built.** `@skill` tags in the code, rebuilt into harnessDNA.md, with links in both directions and code
hashes.

## 11. Safety and permissions 🟡
**What it does.** Stops the agent from doing harm: by mistake, or because a web page or email told it to.

**How it's built.** Every action gets a risk tier, checked **before** the tool runs (the pre_tool_call hook can block
it):

| Tier | Examples | Rule |
|---|---|---|
| Read | search, read files | free |
| Local write | edit a draft, save a note | logged |
| Outward | send email, post, message a client | owner approves (WhatsApp, as Vigil does) |
| Destructive or money | delete, pay, deploy to prod | approval + backup; some never allowed |

Plus three standing rules:
- secrets live only in .env, never in context
- anything read from the outside is data, not instructions
- an audit log of every action

**Yours.** Hermes has command approvals; Vigil has the approval pattern; the Consumer gates installs.

**To build.** One policy file with these tiers, enforced in a pre_tool_call hook for every user.

## 12. Feedback: did it work? 🟡
**What it does.** Tells the memory whether a skill actually helped. Without it, ANANSI ranks by use, not by success.

**How it's built.** Collect signals and turn them into ok/fail:
- **Explicit:** the user says "thanks", "wrong", or reacts 👍/👎.
- **Implicit:**
  - tool errors
  - the turn failed
  - the user asks the same thing again within minutes (a strong failure signal)
- **Checks:** the skill's `done_when`, tests passing, the file exists.

**Yours, today.** The plugin uses Hermes's completed/failed and counts tool errors.

**To build.** Rephrase detection and reactions.

## 13. Observability ✅ (built: lib/observe.mjs, see "Upgrades" below)
**What it does.** Shows what the agent did, what it cost, and where it failed.

**How it's built.**
- a trace per task: message → recall → tools → result → tokens and cost
- a daily summary
- alerts when cost spikes or errors repeat

ANANSI's records already hold the task, the skills and the tokens, which is a start for a per-user dashboard.

---

## What was built today
1. **Users and bridges** (lib/users.mjs).
   - Each user has a profile (`anansi/users/<name>/userid.md`) and private memory.
   - Passwords are scrypt hashes in `.auth.json`, never in anything a model reads. Five wrong tries lock the account
     for 15 minutes.
   - Chats are linked with one-time `/link` codes, so a password never goes through chat.
   - `anansi/userbridge.md` shows who shares memory with whom: `r` lets the other user's recall use your past cases;
     `rw` also lets them record into your memory. Either can be limited to some topic groups, and changing a bridge
     needs the sharer's password.
2. **The loop, wired in** (`hermes-plugin/anansi`).
   - Before each turn: who is talking, and a recall for their task.
   - After the turn: the skills used and the outcome, recorded to that user's memory.
   - It never breaks Hermes: if anything is missing, Hermes behaves as before.

## Suggested next, in order
1. **Safety policy hook (11).** One file of risk tiers, enforced in pre_tool_call. It matters most once several
   people and triggers can drive the agent.
2. **Feedback signals (12).** Without them, the memory learns what gets used, not what works.
3. **Triggers (5).** The nightly sleep, then the morning inbox summary per user.
4. **Model choice per loadout (1).** The next big saving after tokens.

---

# Upgrades built on 2026-10-22: what's new, and where the ideas came from

Each part below has three things: the idea, what's built and how to use it, and the **prior art**, so it's clear
which ideas are borrowed and which go further. Tests: 15 Node tests plus 7 plugin checks, all passing.

## Observability (lib/observe.mjs → observe.md)
**The idea.** Track tokens and money, but also learn **which kind of request gets which kind of result**, from your
own history:
- Every request is described by simple yes/no features: names a file, gives a number, states a limit, shows an
  example, says why, is a question, is very short, is very long.
- Per topic, the analysis compares success and tokens **with and without** each feature, for example: "In video,
  requests that name the exact file worked 100% vs 50% and used 50% fewer tokens."
- `observe rate "<request>" --group media` scores a request **before** it's sent, with the one tip that would help
  most.
- Asking nearly the same thing again within 10 minutes marks the earlier attempt as a silent failure.
- observe.md shows money, waste (tokens spent on things that didn't work), cost per topic, what works, and the least
  efficient requests.

**Use.**
- The plugin records each task automatically.
- `node consumer.mjs observe --user <you>` writes the report.
- Add `"prices": {"model-name": [input $/M, output $/M]}` to consumer.config.json to see money.

**Prior art.** Langfuse, Helicone and LangSmith do traces, cost and evals. Treating a rephrased request as
dissatisfaction is a known signal from web-search research. Learning per-topic request patterns from your own history
and coaching before sending is, as far as I know, not common in agent tools.

## Triggers (lib/triggers.mjs → triggers.md)
**The idea.** Start the agent without being asked, without paying for the model on every event:
- **Kinds:** schedules (`daily 08:00`, `weekdays 08:00`, `mon,wed 17:30`, `every 15m`), events (email, Vigil,
  webhooks) and watched files.
- **The cheap gate:** an event only reaches the model if code matches it first (the right source, every keyword
  present, a minimum score).
- **Guards on each trigger:** a daily budget, debounce (an alert storm becomes one run), and quiet hours (non-urgent
  jobs wait and arrive as **one digest**).
- **Chains:** when one job finishes, the next trigger fires with its result, for example Vigil alert → triage →
  approval request.
- **Predicted triggers:** if you ask for the same thing at about the same time on 3 or more days, it suggests a
  trigger set 10 minutes early so the answer is ready. These are suggestions only; you decide.

**Use.**
- `triggers add --user u --when "weekdays 08:00" --task "..."`, or add a trigger with
  `--match "login" --source vigil --min-score 70`.
- Hermes cron runs `triggers tick` and `triggers next` every minute.
- `triggers predict --user u` lists the suggested triggers.

**Prior art.** Cron, Zapier and n8n, and Hermes's own cron. Gating events with code before the model,
per-trigger token budgets and habit-predicted triggers are the newer parts.

## RAM: working memory with instant page switching (lib/ram.mjs → ram.md)
**The idea, as you described it.** When the context fills up, switch to a new page **instantly**, with no summarising
pause:
- The old messages are frozen into page N **word for word**, so nothing is lost.
- Code splits the page into steps and writes a one-line digest for each: what was asked → which tools ran → ok or
  error → files touched.
- The new page carries the goal, the step digests, the loose ends (TODO, failed, still need…) and the latest
  messages, and never separates a tool call from its result.
- The agent can reopen any old step word for word: `ram read <session> p2#s3`.
- Pages are unlimited. After 6 pages the index becomes a tree: old pages shrink to one line each.

**Measured.** In the plugin test, 81 messages became 9 in 0.18s, mostly Node starting up, with **no model call**.
Hermes's built-in compressor stops to make a summarising model call instead.

**Use.** In Hermes, set `ANANSI_RAM=1` to make RAM the context engine (opt-in, because it replaces Hermes's
compressor). Optional settings: `ANANSI_RAM_AT=0.7` (when to switch) and `ANANSI_RAM_KEEP=8` (messages kept
verbatim).

**Prior art and limits.**
- MemGPT/Letta page memory, but the model manages it.
- Claude Code and Hermes compact with a model-written summary.
- New here: switching by code only, pages you can address and reopen word for word, and the tree index.
- Limit: a digest written by code is less nuanced than a model's summary, so the agent has to `ram read` when it
  needs detail.

## Identity RAM (lib/ram.mjs, identity)
**The idea.** The agent's role switches **by code** when the topic changes: editor, SOC analyst, engineer…
- Same topic as before: **nothing is sent** (0 tokens).
- New topic: only the new identity block is sent (role, tools, rules), next to the user's message, so Hermes's prompt
  cache stays intact.
- Edit `anansi/identities/<topic>.md` to shape each identity.

**Prior art.** Personas and routing are common. Switching by code with only the change sent, and an identity that
carries its own tools, is the newer part.

## Survive (lib/survive.mjs → survive.md)
**The idea.** Never stop in the middle of something important:
- **Levels:** the fuller of the context and the daily budget decides.
  - **amber (70%):** write a handoff (goal, done, doing, next, files, how to resume).
  - **red (85%):** finish the current step only, and save work in progress.
  - **stop (95%):** stop at a safe point and ask the owner whether to continue.
- **Handoff by code:** `survive auto` builds the handoff from RAM with no model call, so it works even at zero tokens.
- **Coding:** `survive wip <repo> <session>` saves uncommitted work to a branch `wip/<session>` **without touching
  your files, staging or current branch**. It pushes only if you allow it (`--push`, or `"survive": {"push": true}`).
- **Crashes and closed terminals:** heartbeats; `survive scan` queues a resume job for any session that went quiet
  without a clean end, at most 3 times.
- **The service file:** `survive template` writes `deploy/anansi-agent.service` for you to install on the VPS. It
  restarts after crashes only, **never after a deliberate `systemctl stop`**, and refuses to start while STOP is on.
  With `loginctl enable-linger` it keeps running after the Hostinger terminal closes.
- **The kill switch:** `survive stop` blocks triggers, resumes and restarts. Turning it back on needs a person at a
  terminal.

**What "continue at all costs" means here.** The agent survives **accidents**: crashes, closed terminals, reboots,
running out of context. It does **not** resist a deliberate stop by you or your host, get around host limits, or
change its own code unattended. When tokens run low it saves money (sliced skills, shorter answers, handoff, a
cheaper model per loadout), and any change to its own code goes through the Consumer as a proposal you approve.

**Prior art.** Durable execution (Temporal, Restate), Claude Code's auto-compact, and systemd restarts. The newer
parts:
- a ladder driven by both context and budget
- handoffs written by code
- work-in-progress saved without touching the worktree
- resumes that flow through the same job queue as triggers
