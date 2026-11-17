# The Main Object's Agents view and spend per agent (DAOP 8.7 and 6.5, 2026-11-16)

Darnell's task: "make the token tracking multi agent traking and the main object improve it useing
all-agents-in-one … cause some users would be coming form normal agents and wont be use to assimlis canvas so they
can use this dashboard object that help them manage assimilis".

## What it does
The Main Object has three views. **Overview** is the card grid it had before. **Deck** is the command deck
(`docs/COMMAND-DECK.md`, 2026-11-17). **Agents** is a dashboard laid out like an ordinary agent app:
* **Down the side:**
  * Assimilis, pinned at the top. This is the prompt bar's current conversation.
  * Every AI brain on the canvas, most recent first.
  * Each row shows a status dot and word: **Working**, **Needs you** (it waits for an approval or an answer) or Idle.
    Under the name is its last line, or "Waiting for you: approve or decline".
  * **New agent** adds an AI brain beside the Main Object. **Hire a business agent** opens the Business agents
    object.
* **In the middle:** the chosen agent's chat, the same one its card shows. That includes approval cards, so an
  agent that needs you can be answered here.
  * A message box sends to that agent. For Assimilis it keeps **Do it for me**.
  * Enter sends; Shift+Enter starts a new line.
* **Beside it:**
  * the agent's status and engine (model), and how many steps its last reply took;
  * its spend today and this month, in tokens and dollars, and its calls;
  * what's wired into it;
  * **Show on canvas**.

**Overview** also gains **Spend by agent this month**: one row per agent, named from the canvas, with model, today,
this month and calls. A name that's an agent opens it in the Agents view.

The view adapts to its width. On a narrow card or a phone, the agents become a scrolling row above the chat and the
details sit below it.

## How spend per agent works
* Every AI brain already has its own chat session. The usage ledger (`webui/api/usage_ledger.py`) now records each
  turn's session (`streaming.py`, `antigravity_stream.py`).
* `summary()` adds `agents`: this month's spend per session, or per agent name for turns another Assimilis reports
  (`POST /api/usage {op: "record", items: [{…, agent}]}`).
* The Main Object's snapshot (`/api/world/main`) passes the top 60 on. The World matches each session to its AI brain
  or conversation.
* **Grouped rows:**
  * Sessions that belong to no AI brain here (another canvas, or a brain since deleted) are added into one row.
  * Turns from before this update have no session, so they count under "Chats from before agent tracking".
* Names reported by other devices are cleaned of markup and quotes before they're stored.

## all-agents-in-one
* **What it is:** Shakir's fork of Bot HQ by Nick Vasilescu, MIT, read at commit `decf9a2` on 2026-11-16.
* **What came from it:** the layout and the status wording:
  * agents down the side, with a pinned main agent;
  * a status dot for working, needs-you and unread;
  * "Waiting for you: …" and "Working…" as the preview line;
  * the chat in the middle and a details panel beside it.
* **Licence:** its licence is in `webui/static/third_party/ALL-AGENTS-IN-ONE-LICENSE`, with a row in `NOTICE.md`.
* **What wasn't used:** Bot HQ is a React app, and none of its code was copied: this is written fresh in the World's
  own code.
* **Its artwork and look weren't used either.** Its own notices say the bot artwork and some icons come from Grok
  Bot's design and aren't covered by its MIT licence. The README says its interface "is modeled on Grok Bot".
* **No token tracking came from it.** Bot HQ has none, so spend per agent is built on our own usage ledger.

## Not done yet
* **Spend per account.** The chat path doesn't know which signed-in person a turn is for yet; that waits on
  per-account canvases and sign-in (Phase 1). Today every turn is the owner's.
* **Spend for calls outside a chat session.** A model call that doesn't run in a chat session isn't tracked per
  agent. It counts under its source, as before.
* **Live spend.** The Main Object's numbers refresh every minute or on **Refresh**, not after each reply.

## Tests run (MacBook Air, 2026-11-16)
* `test_world_main_dashboard.py`: 8 new, passed. They cover:
  * the list order and statuses;
  * a brain's engine, spend and inputs;
  * the spend rows and how they're named;
  * names that try to inject markup or break a handler;
  * sending to the chosen agent;
  * live updates that leave the message box alone;
  * styles and reduced motion;
  * the kept notice.
* `test_usage_ledger.py`: 2 new, passed (spend per session and per reported agent; turns record their session).
* With the Main Object, handler-string, plugin and colour tests: 47 passed.
* The 37 World test files that read `assimilis-notes.js`, plus the new one: 303 passed, 2 skipped, 5 failed. The 5
  fail without this change too: four read the VPS path `/opt/assimilis`, and one reads Linux's `/proc`.
* **In the browser pane,** on the World at `0.48.26` from a static server, so the API calls fail:
  * the Agents view renders in full view;
  * an agent waiting for approval shows **Needs you** and its approval card;
  * a name with markup and quotes shows as text;
  * at 480 px the three panes stack, with no sideways page scroll;
  * there were no script errors.
* **Not tested:** a real reply and real spend numbers. Those need the Assimilis server, so they're for the VPS
  (step 41).
