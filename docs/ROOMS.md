# Rooms (the UI brief, slice 4, 2026-11-17)

Darnell's UI brief (2026-11-17) asks that every room have **Apps, Automations and Files**: apps as small live tiles,
and automations that show their schedule and last run and post their results in the room. It also asks for choices in
the thread that log who chose what and how long the work took. This slice builds them in the room, the Main Object's
**Agents** view (`docs/FOUR-DEPTHS.md`, `docs/MEMBERS.md`).

## What a room is
Each agent's thread is a room: Assimilis's, and each AI brain's. Choosing an agent in the members list opens its room.
The brief also has an arc on the deck open its agent's room; that is the next step for the deck. A room's lists are
kept on the Main Object (`rooms`, by the agent's id), so they're saved with the canvas.

The bar across the top of the room names it and has three buttons: **Apps**, **Automations** and **Files**, each with
its count. A button opens the drawer on that tab; pressing it again closes it.

* **The drawer** floats over the thread, so it's this view's one glass layer (a 1 px hairline and a blur).
* It slides in over 240 ms (`--as-dur-base`). With reduced motion it fades in over 150 ms instead.
* The bar and the drawer are redrawn in place. Neither is redrawn while you're using it, and what you're typing to the
  agent is never touched.

## Apps
Live tiles of objects on this canvas.
* **A brain's room** shows its wired inputs as "Wired in".
* **Any room** takes any other object: choose it and press **Add**. **×** takes it out of the room; the object stays on
  the canvas.
* **What a tile shows.** Each tile shows the object's type, its title and one live line, read again each time the
  room redraws:
  * a records object: its first figure;
  * a table: its rows;
  * other objects: the start of their text.
* Opening a tile opens its object in full view. The rail's **Room** button comes back.
* AI brains, the Main Object and the system view are never apps: agents are members, and the other two are depths.

## Automations
The server's scheduled jobs (the same ones the deck runs).
* Each one in the room shows:
  * its schedule ("Every weekday at 17:00", or the server's own wording);
  * when it runs next, or that it's paused;
  * its last run and how it went, "Running now", or "Hasn't run yet".

  **Run now** starts it, and **Take out** removes it from the room. The job itself stays on the server.
* **Add** puts one of the server's other jobs in the room.
* **New automation** asks for three things, then creates the job on the server (`/api/crons/create`) and adds it to
  the room:
  * a name;
  * when it runs: every weekday at 17:00, every day at 9:00, every Monday at 9:00, or every hour;
  * what it does.

### Each new run posts its result in the room
* **When.** While a room with automations is open, its jobs are read again once a minute. This is quiet: nothing on
  the page is redrawn but the room's panes. A hidden tab waits, and nothing is scheduled once no open room has
  automations.
* **What posts.** A run newer than the last one the room has seen posts its result in the thread, read from the run's
  own output file (`/api/crons/output`, the `## Response` section, up to 1,500 characters). The post shows the job's
  name, when it ran and how it went.
* **What doesn't post.**
  * A job added from the server posts only its runs from then on, never its past runs.
  * A job made with **New automation** posts its first run.
  * A run still going waits until it's done.
  * The same run never posts twice.
* **Where.** The post is in the room for people to read. The agent doesn't see it in its next turn.

## Files
Two kinds of file, newest first, each listed once:
* the files attached in the thread;
* the files the agent wrote: the path a `write_file`, `patch`, `create_file` or `edit_file` step was given, if the step
  finished without an error. A path the server cut short isn't kept.

**Open** opens a file through the server's own file route (`/api/file/raw`), which only serves the agent session's
workspace and its own uploads.

## Choices in the thread
The agent's questions already came as a card with choices. The log under a reply now shows:
* the question, and who chose what: "You chose **Confirm update location**", or someone else's name when they chose it
  (a shared room);
* approvals the same way: "Priya always allows: `ls`".

"Who" is the name the World already shows in its greeting (the signed-in account's first name). A choice made before
this slice says "You".

## Worked for
A finished reply says how long the agent worked on it: "Worked for 36s", "4m 12s" or "1h 5m". The time is measured from
the message being sent to the reply being done (the same figure the deck uses for an agent's usual time). A reply under
a second, or from before the time was recorded, doesn't say.

## Phone width
The room view was squeezed at phone width once the agent's page grew in slice 3: the chat could shrink to nothing under
the page. Below 760 px it is now one column that scrolls:
* the members in a row;
* the room, never under 380 px;
* the agent's page.

**Checked** in the built-in browser at 375 px: no part overlapped, and the page didn't scroll sideways.

## Not done yet
* **Rooms with several agents and people.** Each room is one agent's thread. A room that several agents and people
  share, with @mentions, needs messages from people (per-account chats, Phase 1).
* **Clicking an arc on the deck** to open that agent's room.
* **Automations that post somewhere else.** A room's automation posts in the room; the server can still deliver it
  elsewhere, as the job says.
* **The two moods** (a light theme for rooms, the dark one for the deck and the brain) are the next slice.

## Checked
In the built-in browser, on a scratch server with sample jobs:
* a table added as an app showed "4 rows";
* a job added to the room showed its schedule, then "Last ran … · ok" after **Run now**, and its result posted in the
  thread once (a second refresh posted nothing);
* **New automation** made a job, which joined the room;
* the Files tab listed two attachments and a written file, newest first;
* who-chose: "You chose" for the signed-in name, "Priya chose" for another;
* "Worked for 36s".

Not checked: a real server's scheduler and output files, and opening a real file through `/api/file/raw` (the
scratch server has neither).

## Tests
`webui/tests/test_world_rooms.py` covers:
* the room bar's counts;
* apps: tiles, what can't be one, escaping;
* automations: schedule, last and next run, jobs not listed, the new-automation form;
* posting a run: once, never an older run, never a running one, only for real rooms;
* the controls' checks;
* files;
* who chose what, and "Worked for";
* the quiet refresh, which never redraws the object;
* the styles and the phone layout.
