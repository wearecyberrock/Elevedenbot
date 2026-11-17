# The command deck (the UI brief, slice 1, 2026-11-17)

Darnell's UI brief (2026-11-17) asks for one space with four depths: room, command deck, canvas and brain. This slice
builds the command deck: the Main Object as the place to run things from. It is the Main Object's third view,
**Deck**, beside Overview and Agents (`docs/MAIN-DASHBOARD.md`).

## What's on it
* **The goal**, across the top. The owner sets a name, a target and where its number comes from. The number comes
  from this canvas's takings this month (paid Sales and Invoices records), or from a number the owner updates. It
  shows the number, the target, the percent and a thin violet bar. Until there is a number, it says
  "Not measured yet" and draws no bar.
* **Vitals**, on the left. Five figures, each shown only when this machine has it:
  * AI spend this month;
  * jobs switched on, and whether Full Auto is on;
  * services running;
  * disk in use;
  * the last security check.
* **The eye**, in the middle: the helper's orb, with one arc around it for each agent at work. Up to seven arcs:
  * an AI brain that is working;
  * an AI brain waiting for the owner;
  * a scheduled job running on the server;
  * a brain stopped by an error in the last 10 minutes, or a job whose last run failed in the last hour.
* **What an arc shows.**
  * Its length is the time worked so far against that agent's usual time.
  * It stops at 95% until the work ends, so an arc never claims to be done.
  * An agent with no usual time yet gets a short arc that turns, not a guessed length.
  * Green is working. The eye's magenta is "needs you": it pulses once, then holds. A dashed amber ring is stopped.
  * Clicking an arc, or its line in the list under the eye, opens that agent in the Agents view. For a job it opens
    Jobs.
* **The readout** under the eye: memory in use on this machine, how many are running, how many need the owner, and
  today's AI spend.
* **Run now**, on the right: the scheduled jobs as one-click buttons.
  * The first five have hotkeys: Alt+1 to Alt+5 (⌥1–⌥5 on a Mac). The browser keeps ⌘ and Ctrl with a digit for
    switching tabs.
  * The hotkeys work while a deck is on screen and nothing is being typed.
  * Jobs are in a steady order: switched-on jobs first, then by name. A job keeps its hotkey as its schedule moves on.
  * Each button shows the job's usual time and cost, or "not timed yet", and whether it is running, paused, failed or
    due next.
  * A click runs the job now through the scheduler's own `POST /api/crons/run`. The server won't start a job that is
    already running.

## Where each number comes from
Nothing on the deck is made up. A value that isn't known isn't shown.

| On the deck | Comes from |
|---|---|
| A job's usual time and cost | The median of its last 8 runs that recorded them (`**Duration:**` and `**Estimated cost:**` at the top of each run's output file). `api/main_object.py` `_deck`, fed by `_main_deck_job_runs` in `api/routes.py`. That reads only the top 4 KB of each file, never the output itself, and only inside the job's own folder. |
| A job running, and for how long | The scheduler's own record of running jobs (`_is_cron_running`). |
| A brain's usual time | The median of its last 8 finished replies. Each reply now records how long it worked (`ms`, set when the stream ends). Older replies have no time, so a brain shows a turning arc until it has one. |
| Spend, jobs, services, disk, memory, security | The Main Object's snapshot (`POST /api/world/main`), as on Overview. |
| The goal's number | This canvas's records, as the Overview's takings, or the owner's own number. |

## The violet
The brief asks for violet as the accent for the helper, the deck and the brain, with green and magenta kept for
states. AGENTS.md section 6 has no purple, and the violet had been waiting for Shakir's OK. Darnell's final answers
(2026-11-17) say to decide and write it down, so it is decided. It is in one place, `design/tokens.json`, and
Shakir can reverse it there.

* `helper` is the violet for text and lines: dark `#bb94f4`, light `#6b3fc0`. It meets AA on every panel: 6.5–7.4 in
  dark and 6.2–6.8 in light.
* `helper-fill` is the violet under white text: 4.7 in dark and 6.8 in light.
* `helper-line` and `helper-glow` are the hairline and the glow.
* The brain's dark stage gets the same roles as `--as-stage-helper*`.
* On the deck, violet marks the hotkeys, the goal bar, the borders and the glow behind the eye.
* Green stays the brand and "working". Magenta stays the eye and "needs you".

## Motion and cost
* Arcs ease their length over 400 ms (`--as-dur-slow`, `--as-ease-out`), and buttons press in 150 ms.
* With reduced motion, the arcs jump, the turning arc stands still and nothing pulses.
* The deck ticks once a second, only while something on it works and the tab is shown. Each tick updates the arcs'
  attributes in place, so the eye isn't rebuilt. While a job runs, the snapshot is fetched again every 15 seconds.
* **Measured** in the built-in browser, with an invented sample snapshot, nothing working, for 3 seconds:
  * the deck set no timers and drew no frames;
  * the orb, mounted with `idleStill`, was still;
  * the only frames came from the mascot's walk, which is older code.
* **Checked** in the same browser, against a scratch server (not in the repo) that sent invented sample jobs:
  * the pane's desktop size, and 375 px wide with the Main Object in full view;
  * at 375 px the deck stacks: the eye, the readout, the agents at work, the vitals in two columns, then the jobs;
  * Alt+1 started the first job;
  * the goal form saved a number and drew 26.4%.
* **Fixed on the way:** the Overview, Deck and Agents switch was stacked in a column. The header's `.biz-hq-head div`
  rule outranked it, and the Agents view's two-button switch had the same fault.

## Not done yet
* **The beam when a job runs.** The brief has the dots a job reads light up in the brain. Job prompts never reach
  the browser, so which dots a job reads isn't known there yet. It needs the server to name a job's sources.
* **Choosing which five jobs get hotkeys.** Today it is the first five in the steady order above.
* **Deck as the default view.** Overview still opens first, because it has the chat box. The deck is also a depth
  you reach from anywhere: the rail's Deck button (the eye, home), Alt+Up and Alt+Down (`docs/FOUR-DEPTHS.md`).
* **Result cards with the change against the last period.** The snapshot has today and this month, but no history
  per period yet.
* **The desktop app's ⌘1–⌘5.** Only the browser's Alt keys are wired.

## Tests
* `webui/tests/test_world_command_deck.py` covers:
  * the server's medians, with no number when no run recorded one;
  * the route's 4 KB, own-folder reader;
  * one arc per agent at work, with its length or a turning arc;
  * readouts that are real or absent;
  * the jobs' hotkeys and times;
  * the goal;
  * a reply's work time;
  * that the styles are tokens only and respect reduced motion.
* `webui/tests/test_design_tokens.py` checks the violet roles, and the contrast list in `tokens.json` now covers
  `helper`.
