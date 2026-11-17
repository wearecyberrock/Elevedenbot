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

## Next
1. **Measure drawing** in the browser at 240, 1,000 and 2,000 dots. Then raise `SM_MAX_LEAVES` to what stays under
   about 8 ms a frame on this MacBook Air.
2. **Make every dot a real memory file or object:**
   * read the memory stores and the canvas objects;
   * click to open, zoom in to enter, search to fly to it.
3. **Make the voice orb the brain's centre.** When the helper explains something, the dots it uses light up.
4. **Questions for Shakir** (`docs/DAOP-PHASES-6-8.md`, question 6):
   * May AGENTS.md section 4 allow labels only when zoomed in, for thousands of dots? Today's galaxy already hides
     leaf labels below 0.55× zoom.
   * Should the Eden Knowledge Graph object merge into the brain?
