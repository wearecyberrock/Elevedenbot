# all-agents-in-one (Bot HQ) in Assimilis

This folder is the original, as it was at commit `decf9a215cdd` of https://github.com/wearecyberrock/all-agents-in-one
(Shakir's fork of Bot HQ by Nick Vasilescu, MIT; `SOURCE.json`). It came in under Darnell's order of 2026-11-17:
"use this for the main dashboard + add functionality for assimlis functions. copy the code aswell". Don't edit
these files: they are the record of what was copied.

## What was left out, and why
| Left out | Why |
|---|---|
| `assets/`, `web/artwork/`, `web/public/` (icons, app tiles, favicon), `web/src/avatar/shapes.gen.ts` | Its own `THIRD_PARTY_NOTICES.md` says this artwork comes from xAI/Cursor's Grok Bot app and from third-party app logos, and stays their owners' property. It isn't MIT's to give. Assimilis has its own icon, eye and mascot (`AGENTS.md` section 6) |
| `.env.example` | This repo keeps every `.env` file out |
| `tests/ask-weather.wav` | A 9.9 MB voice recording for one test |
| `.git` | History isn't copied |

## What of it runs, and where
| Its file | What runs in Assimilis | How it got there |
|---|---|---|
| `web/src/lib/phrases.ts` | The word in each agent's status pill ("Thinking", "Searching", "Running commands", "Needs you") and the line under its name while it works ("Digging around…") | `webui/scripts/gen_all_agents_in_one.mjs` erases the TypeScript types and nothing else, writing `webui/static/vendor/all-agents-in-one/all-agents-in-one.js` |
| `web/src/lib/time.ts` | The timer in the thinking block ("Working for 1m 23s") and the task list's times ("Completed 2h ago") | as above |
| `web/src/components/ActivityLine.tsx` | The thinking block under the chat while the chosen agent works or waits: a pill with its name and status word, one line saying what it is doing, a timer that ticks each second, and the step count | ported by hand into `mainThinkHtml` (it is a React component); its wording and timer text are kept |
| `web/src/components/modals/SearchModal.tsx` | The search box above the agents: the main agent first, then the most recent; Enter opens the first match; "No agents match". Here it also looks in each agent's chat | ported by hand into `mainSearchHits` and `mainDashRowsHtml` |
| `web/src/components/config/TasksView.tsx` | An agent's task list beside its chat: its three states and their labels, its order (waiting on you, working, done; newest first), its filter (In progress, Done, All) and its "Completed … ago" wording. A task is one request made to the agent | ported by hand into `mainAgentTasks` and `mainTasksHtml` |
| `web/src/components/Sidebar.tsx`, `Transcript.tsx`, `DetailsPanel.tsx`, `Composer.tsx` | The dashboard's layout: agents down the side with a pinned main agent, the chat in the middle with its message box, a details panel beside it | written in the World's own code (`mainDash…` in `webui/static/assimilis-notes.js`), because the World isn't a React app |

The Main Object puts each agent's state into Bot HQ's own live-state shape (`aaioLive`): the step its reply is
running becomes one of Bot HQ's activity kinds, and Bot HQ's code says the words.

## What Assimilis adds (its own functions, in the dashboard)
With Assimilis chosen, the panel beside its chat lists what the Overview's cards show: AI spend today and this month
from the usage ledger, the agents and scheduled jobs with Full Auto's state, the last security check, today's
plan, connection health and the template shortcuts. Full Auto can be switched there (turning it on asks first, as in
Settings). Security alerts stay in a bar above every view. The message box keeps **Do it for me**, which builds on
the canvas.

The dashboard is now the view a Main Object starts on. Overview and Deck are one click away, and a view someone
chose is kept.

## What doesn't run here
* **The React app** (`web/src`, built with Vite) and **the Node server** (`server/src`). Their packages aren't
  installed, and Bot HQ's server drives Hermes agents on an Orgo computer with Composio apps and xAI voice, each a
  paid service with its own account. Assimilis has its own agents, connections and voice.
* **Bot HQ's look.** Its README says the interface is modeled on Grok Bot. The dashboard uses Assimilis's tokens.
* **Its approval and question cards** (`cards/Cards.tsx`). An agent's approvals and questions already show in the
  dashboard's chat as Assimilis's own cards. Those carry Assimilis's rules (the role's approval level, Full Auto,
  the phone's high-risk actions), so they were kept and Bot HQ's were not put over them.
* **Its other screens:** the computer viewer (an Orgo screen), voice calls (xAI), connected apps (Composio) and
  its sign-in. Each belongs to a paid service Assimilis doesn't use.

To bring in a newer version: replace this folder with the new commit (leaving the same things out), update
`SOURCE.json`, run `node webui/scripts/gen_all_agents_in_one.mjs`, and run `webui/tests/test_world_main_dashboard.py`.
