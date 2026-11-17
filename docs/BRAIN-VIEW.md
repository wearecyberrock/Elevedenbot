# The brain view (DAOP Phase 7)

The goal (Darnell's task, 2026-11-16) is to zoom all the way out and see the whole system as small dots that make up
a brain. Every dot is a real memory file or object. It builds on the World's "Assimilis Memory" galaxy
(`sysmap` in `webui/static/assimilis-notes.js`).

The plan says "measured, not assumed", so this file records what was measured, on what, and what wasn't.

## Slice 1: a layout that scales (2026-11-16)
**The old step.** Each frame, the galaxy pushed every dot away from every other with a Coulomb force,
k / (d² + 100) (AGENTS.md section 4). That costs n² / 2 pairs a frame. It's why the galaxy keeps at most 240 leaves
(`SM_MAX_LEAVES`).

**The change.** `smRepel()` keeps the same force law, with two paths:
* **Up to 1,000 dots, every pair is computed, exactly as before.** The test checks the result is identical.
* **Above 1,000 dots, a Barnes–Hut quadtree** treats a far group of dots as one, with θ = 0.7 and the same law
  (k × group size) / (d² + 100). A dot's own cell is never grouped.

Nothing else changed:
* the springs, the gentle pull home, the polar seeding, the capsule labels, pan, zoom and the reset button;
* the 240-leaf cap.

Today's galaxy never reaches 1,000 dots, so it looks and behaves exactly as before.

### Measured
The setup:
* **Machine:** MacBook Air, Apple M2, 16 GB, node 26.13.1. It ran on 2026-11-16 in `tests/test_brain_layout.py`, which
  prints these numbers.
* **The run:** one repulsion step, the median of 7 runs (3 for 5,000 dots with every pair).
* **The dots:** spread on a disc at a steady density.

| Dots | Every pair (ms) | The galaxy now (ms) |
|---:|---:|---:|
| 240 | 0.11 | 0.11 (every pair) |
| 500 | 0.44 | 0.52 (every pair) |
| 1,000 | 1.86 | 1.97 (every pair) |
| 2,000 | 7.87 | **4.46** (quadtree) |
| 5,000 | 49.43 | **13.17** (quadtree) |

VPS run (Linux x86_64, node 24.21.0, 2026-11-17, `tests/test_brain_layout.py -q -s`):

| Dots | Every pair (ms) | The galaxy now (ms) |
|---:|---:|---:|
| 240 | 0.19 | 0.21 (every pair) |
| 500 | 0.84 | 0.92 (every pair) |
| 1,000 | 3.32 | 3.74 (every pair) |
| 2,000 | 12.94 | **9.90** (quadtree) |
| 5,000 | 81.31 | **31.95** (quadtree) |

* **The 1,000 switch-over is measured.** Below about 1,000 dots, the quadtree's set-up costs more than it saves.
* **Accuracy at 2,000 dots:** the quadtree's forces differ from the exact ones by **1.7% of the average force**.
  * Per dot, the median difference is 2.1% and the 95th percentile 11%.
  * The per-dot figures run high where a dot's pushes nearly cancel (deep inside the disc). There, a small absolute
    difference is a large share of a small force.
* **When it runs.** The layout only runs while the dots settle: alpha falls from 1 to 0.01 in about 300 frames, and
  then the galaxy stops stepping.

### Not measured yet
* **Drawing.** The dots, links, glow and labels haven't been timed. Physics is only part of a frame.
* **A phone.** No phone or emulator is available here.
* **A real full canvas.** The numbers above come from synthetic discs.

## Slice 2: drawing measured, the cap raised to 1,000 (2026-11-16)
**The benchmark page.** `webui/tests/brain_draw_bench.html` loads the World's own galaxy code into a real canvas
(1200 × 800 CSS px, device pixel ratio 2). For each size it:
1. settles the layout with `sysmapStep`;
2. times `sysmapDraw` for 120 frames, zoomed out and at 1×.

To repeat it, serve `webui/` and open `/tests/brain_draw_bench.html`. The browser must be visible: hidden pages
pause animation frames.

It ran in the desktop app's Chromium pane on the MacBook Air M2. The times are the draw call's CPU time; the GPU's
raster work isn't included. Frames held at 16.7 ms (60 fps) throughout.

| Leaves | Settle | Physics a frame | Drawing, zoomed out (median / p95) | Drawing at 1× (median / p95) |
|---:|---:|---:|---:|---:|
| 240 | 49 ms | 0.16 ms | 1.0 / 1.7 ms | 0.7 / 1.3 ms |
| 1,000 | 0.50 s | 1.64 ms | 2.2 / 3.3 ms | 2.5 / 3.6 ms |
| 2,000 | 1.15 s | 3.77 ms | 2.0 / 3.3 ms | 2.3 / 3.5 ms |

**The decision: `SM_MAX_LEAVES` goes from 240 to 1,000.** While the dots settle, a frame costs about 3.8 ms
(physics plus drawing). After half a second they settle and only drawing is left. That's well inside an 8 ms budget.
2,000 would fit the budget too, but the layout gets too wide to see (below).

**Zoomed all the way out, the brain doesn't fit.** The settled layout's radius, measured in node:

| Leaves | Radius | Zoom that shows it all on 1200 × 800 |
|---:|---:|---:|
| 240 | 1,486 px | 0.27× |
| 1,000 | 2,392 px | 0.17× |
| 2,000 | 2,967 px | 0.13× |

AGENTS.md section 4 sets the zoom range at 0.3×–3×, so even today's 240 leaves don't quite fit. Seeing the whole
brain needs one of two things, and both are Shakir's call:
* a lower minimum zoom in the brain view (about 0.1×);
* a tighter layout for big graphs: shorter springs or a stronger pull home. Section 4 warns against strong centre
  gravity.

**Still not measured:** a phone, and a real full canvas (these are synthetic graphs with 5 groups).

## Slice 3: real memories you can open, enter and find (2026-11-16)
Every dot was already a real object, tool, store or chat, and double-clicking one opened it (`sysmapAct`). Memory
stores were the gap: a store was one dot, and the memories inside it couldn't be seen. This slice adds:
* **Enter a store.** Select a memory store (on this canvas or on the server) and press **Show its memories**.
  * Each memory becomes its own small dot around the store, labelled with its first 40 characters.
  * The view zooms to the store (1.4×). Selecting a memory shows its kind and up to 400 characters of its text.
  * They're read with the memory API's own search (`/api/world/memory`, `op: search`, up to 200, the server's limit).
  * **Hide its memories** closes the store again. One store is open at a time, and its memories count against the
    1,000-leaf cap.
* **Find a star.** A search box in the toolbar flies to the best match and selects it. A label that starts with the
  words wins, then a label that contains them, then a dot whose text contains them, so a memory is found by what it
  says, not only by its short label.

### Checked
* `tests/test_brain_memories.py`: the search ranking, the fly-to maths and the labels run in node; the wiring
  (the API call, the store's dots, the button and the toolbar box) is checked in the source.
* In the desktop app's browser pane, with the memory API answered by a stand-in (the static preview has no
  server): a store with 30 memories opened into 30 dots, and searching "tuesday" flew to the one memory that says
  it and showed its text.

### Not checked
* A real server's memory stores. The stand-in returned the same shape the API returns (`entries`, `stats`, `meta`).
* A store with 200 memories on a phone.

## Slice 4: the helper's orb at the centre, and the stars a reply used (2026-11-17)
Darnell's task: "make the voice orb the brain's centre. When the helper explains something, the dots it uses light
up." This slice adds:
* **The orb at the centre.** The brain's centre star (Assimilis) is now the same Assimilis eye the prompt bar's mic
  uses (`brand/assimilis-eye.js`, the `orb` look).
  * It's placed over the centre star and follows it when the view moves or zooms (40 to 140 px).
  * It mirrors the helper: listening while the mic is on, speaking while a reply is read aloud, thinking while an AI
    Brain works, and still when idle. An idle orb schedules no frames, and reduced motion keeps it still.
  * If the eye's script hasn't loaded, the centre star draws the logo as before.
* **The stars a reply used light up.** When an AI Brain finishes a reply, every brain view on the canvas lights the
  dots the reply named, for 12 seconds:
  * the brain or conversation that answered;
  * any object, conversation, memory store or tool the reply (or the tools it ran) names by its id;
  * any dot whose label the reply names as a whole word: at least 4 letters, not a number, and not a generic word
    such as "note", "chat", "memory" or "tools". Up to 24 dots.
  * Each lit dot gets a magenta ring and a beam from the centre, and keeps its label. The status row says who used
    them, for example "Sales brain used: Quantgent, HES and 2 more". It is marked as a status for screen readers.
  * The lighting ends by itself; the view stops drawing frames once nothing moves.
* **Licence:** all of it is our own code. The eye is our brand file.

### Checked
* `tests/test_brain_orb.py` (5 tests, in node):
  * which dots a reply lights, including ids, labels, the generic words that don't count and the cap;
  * that a finished reply lights every brain view and names them in its status;
  * that the orb mounts once, follows the centre and mirrors the helper;
  * the wiring into the reply, the voice orb and the status row;
  * the real `sysmapDraw` with a stand-in canvas: two lit dots draw two magenta beams, and the orb is sized and
    placed at the centre.
* In the desktop app's browser pane (a static preview, so no server replies): both brain views mounted the orb at
  their centre, in the card, in full view and at 375 px wide, with no script errors.

### Not checked
* Lighting from a real reply in the browser. The static preview has no server to answer, so the lighting was only
  checked in node.
* Whether 12 seconds is the right time and 24 the right number of dots. Both are one constant each
  (`SM_LIT_MS`, `SM_LIT_MAX`).

## Slice 5: the Core, fully zoomed out (2026-11-17)
Darnell's order (the UI reference of 2026-11-17, "the core, fully zoomed out"): full zoom-out is a full-screen core
with every node inside it, where you talk to Assimilis and it talks back, with the Roamies abilities. At the brain
depth the system view is now drawn by `webui/static/assimilis-core.js` (window.AssimilisCore) instead of the galaxy:
* **The screen.** The sidebar, toolbars and HUD fade out. Zooming in on the core (or the wheel) brings the top bar and
  the depth rail back; Esc closes an open card first, then goes back to the canvas (Esc in the prompt bar stays there).
  The prompt bar stays as the Core's input, so the mic, files, approvals and questions all work as before; the full
  chat panel opens on demand, and the thread in the lower third says when an approval or a question is waiting.
* **The nodes.** One tilted orbit per group, inner to outer: promises, AI brains, memory, tools, business records, the
  canvas, the server. They use the system view's own ids, so a reply lights the same stars here. Memories are points
  along spokes, one per memory up to 1,600, shared out by store after that. Each orbit draws up to 160 nodes. An outer
  shell of dashed arcs is as long as each group is big; group labels run along their arcs from zoom 1.25.
* **Talking.** Listening: the rings draw in and ripple toward the centre. Thinking: filaments run from the centre to the
  nodes being read. Speaking: the core pulses outward on each spoken word (browser speech gives no audio level, so
  each word boundary is a beat). The nodes a reply used stay lit in magenta, with beams, and the view flies to them.
* **Roamies abilities, as our own code** (Roamies is AGPL-3.0; nothing of its source is in here, this was written from
  the UI reference's description):
  * **Promises.** What the owner says they'll do ("remind me at 5 to call Sam", "I'll email Priya tomorrow morning",
    "note to self: …") is found in their own words by rules, not a model (`webui/api/world_promises.py`, kept on the
    server). The message still goes to the model as usual. Times are read on the owner's clock.
  * **Reminders.** A due promise pulses its node once and shows a reminder card anywhere in the World (Done, In 10 min,
    Forget it); a system notification only if the page is hidden and notifications are allowed.
  * **Pointing.** Saying or typing "open …", "show me …", "where is …" or "point at …" with a node's name beams to it
    and pulls it forward. A card opens for it, and "Go to it" or "open" leaves for the canvas with it. Clicking a light
    does the same.
* **The frame.** Hairlines from each readout to the shell, a faint grid floor, and real readouts: load (from the
  server's load average over its CPUs), agents at work (busy chats and running jobs), spend today, promises (the next
  one) and memories (the exact count, in how many stores).
* **Colour.** Violet to magenta with a white-hot centre, from new tokens (`--as-core-*` in `design/tokens.json`). Amber
  and cyan are **themes** the owner picks with the three dots at the top, not state colours: state is shown by motion,
  and warnings and faults keep the World's own warn and danger colours. The eye stays magenta in every theme (the
  brand rule).
* **Motion.** Slow and eased. Idle draws ten frames a second; busy states draw every frame; with reduced motion it is
  a still picture redrawn on each state change; nothing is drawn while the page is hidden.
* **Licence:** all of it is our own code, and the reference images were not copied.

### Measured
Draw cost in the app's browser pane on this Mac, on a fresh canvas. "JS" is the main thread's share of a frame; "with
flush" adds a forced GPU readback after each frame, so it is an upper bound on the whole frame.

| Size (device pixel ratio) | Graph | JS per frame | With flush (median, p95) |
|---|---|---|---|
| 1024×768 (2) | real: 42 nodes, 1,087 points | 0.3–0.4 ms | 4.4–5.1 ms, ≤ 5.4 ms |
| 375×812 phone (2) | real | 0.3 ms | 3.0–3.5 ms, ≤ 3.6 ms |
| 1024×768 (2) | full: 1,120 nodes (160 a orbit), 1,596 points from 100,000 memories | 1.3–1.4 ms | 9.2–9.6 ms, ≤ 10.2 ms |
| 375×812 phone (2) | full | 1.3–1.4 ms | 7.5–8.1 ms, ≤ 8.8 ms |
| 1920×1080 (1.42, capped at ~4 million pixels) | full | 1.3–1.4 ms | 8.8–9.2 ms, ≤ 9.8 ms |

The four states (idle, listening, thinking, speaking) cost about the same; thinking is the dearest by under 1 ms.

### Checked
* `tests/test_world_core.py` (10 tests, in node): orbits and the camera, the memory cap and fair share, the per-orbit
  cap and the shell, the colours from tokens with fallbacks, saying a node's name, the system view's stars landing on
  their orbits, a depth asked for while the tab is not drawn, and the wiring (scripts, cache, chrome fade, reduced
  motion). `tests/test_world_promises.py` (8 tests): finding promises and times, what is left alone, the owner's
  clock, keeping, due once, snooze, done, undo, forget.
* In the browser pane, with a scratch server using the real promises module and example data: the Core opened at the
  brain depth; labels at zoom 1.6; the chrome came back when zooming in; "open Example clients" pulled the node forward
  and put the store on the canvas; "show me Wha Gwan" opened its card under the readouts; the "Stretch" promise came
  due (reminder card), "In 10 min" moved it 10 minutes and it came back when due; listening, thinking (filaments) and
  speaking (beats) drawn; the amber and cyan themes; the phone width; reduced motion (still, one redraw per state);
  Esc in the bar, on a card and on the Core.
* Two bugs found and fixed while checking: a depth change asked for while the tab is not being drawn waited for
  someone to look (the view transition's update never ran), so it now applies after 600 ms anyway; and the eye
  showed in the corner for the first frame.

### Not checked
* **Real frame rate.** The browser pane was not on screen, so the page got one animation frame a second and frame
  pacing could not be measured. The table above is the cost of drawing, not frames per second.
* **One odd reading.** The Core instance that had been running in the page all session measured 14–18 ms with the
  forced flush, where a fresh instance with the same nodes, size and place measured 4.5 ms. Its JS share was the same
  (0.3–0.7 ms). The cause was not found; check frame pacing on a visible page before relying on the table.
* A real reply lighting the Core, and speech beats from a real voice (the scratch server has no model).
* **For Shakir:** AGENTS.md section 4 sets the galaxy's zoom at 0.3× to 3.0× and its labels in capsule badges. The
  Core is a different view (orbits, not a force graph): its zoom is 1× to 3.2× (zooming out further leaves for the
  canvas) and its labels are plain text near each node. The galaxy itself is unchanged and still shows in the card.

## Next
1. **Lighting while the reply streams.** Today the dots light when a reply finishes. Lighting each tool's dots as it
   runs needs the stream's tool events, which the brain doesn't read yet.
2. **Questions for Shakir** (`docs/DAOP-PHASES-6-8.md`, question 6):
   * May AGENTS.md section 4 allow labels only when zoomed in, for thousands of dots? Today's galaxy already hides
     leaf labels below 0.55× zoom.
   * Should the Eden Knowledge Graph object merge into the brain?
   * Should entering a store open more than 200 memories (paged), or is 200 enough for the view?
