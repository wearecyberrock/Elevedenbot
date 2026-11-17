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

## Next
1. **Lighting while the reply streams.** Today the dots light when a reply finishes. Lighting each tool's dots as it
   runs needs the stream's tool events, which the brain doesn't read yet.
2. **Questions for Shakir** (`docs/DAOP-PHASES-6-8.md`, question 6):
   * May AGENTS.md section 4 allow labels only when zoomed in, for thousands of dots? Today's galaxy already hides
     leaf labels below 0.55× zoom.
   * Should the Eden Knowledge Graph object merge into the brain?
   * Should entering a store open more than 200 memories (paged), or is 200 enough for the view?
