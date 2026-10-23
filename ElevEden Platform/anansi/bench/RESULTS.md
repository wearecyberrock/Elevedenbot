# ANANSI vs Hermes: benchmark results (2026-10-22)

Reproduce: `node bench/run.mjs` (offline, about 1 minute; raw numbers in `bench/results.json`).

## Setup
- **Skills:** all 211 skills that ship with Hermes v0.22.2 (58 bundled + 153 optional), copied from the vendored
  eden-agent into `bench/corpus`.
- **Tasks:** 50 everyday tasks across email, docs, video and image, software engineering, cyber and research
  (`bench/tasks.json`). Each has a second, reworded version and the skill(s) that are right for it.
- **Hermes today:** the skills index rendered the way Hermes does it (`_render_skills_index`: every skill's name and
  description, in every prompt), plus the chosen SKILL.md read in full.
- **ANANSI:** what `recall` returns (12 names in the prompt, plus 1 to 5 candidate lines), plus the chosen skill read
  whole or sliced.
- **When ANANSI misses** (right skill not in its list), it is charged for widening to 15 candidates and, if that also
  fails, for the full Hermes index as well. Hermes's own picks are assumed always right, which flatters Hermes.
- **A month of use:** 10 tasks a day for 28 days. Some tasks are far more common than others (Zipf), either wording
  is used at random, and sleep runs every night.

## Results (input tokens per task)
| Run | Finding the skill | Total, whole skill | Total, sliced | Right skill shown | Top pick right | Full fallbacks |
|---|---|---|---|---|---|---|
| Hermes today | 4,094 | 6,934 | n/a | (assumed 100%) | (assumed 100%) | n/a |
| ANANSI cold | 269 | 3,109 (-55%) | 1,342 (-81%) | 96% | 78% | 2 of 50 |
| ANANSI cold, reworded | 572 | 3,412 (-51%) | 1,649 (-76%) | 82% | 58% | 5 of 50 |
| ANANSI week 1 | 87 | 3,298 (-55%) | 1,235 (-83%) | 96% | 96% | 0 of 70 |
| ANANSI week 2 | 82 | 2,845 (-59%) | 1,326 (-81%) | 100% | 96% | 0 of 70 |
| ANANSI week 3 | 143 | 2,629 (-60%) | 1,204 (-82%) | 99% | 96% | 1 of 70 |
| ANANSI week 4 | 73 | 2,967 (-58%) | 1,210 (-83%) | 100% | 99% | 0 of 70 |

By week 4, 69 of 70 tasks are answered from the surface list or from a past case. Those are the cheapest layers.

## What this shows
- **Finding the right skill costs about 98% less** (4,094 to about 80 tokens) once ANANSI has learned. Code does the
  searching, so the model reads a few lines instead of 211.
- **It learns.** On new wordings the right skill is shown only 82% of the time at first. After a few weeks it's
  99 to 100%, because past cases and usage scores fill in what word matching misses.
- **The skill file is now the biggest cost.** Slicing it takes the total from about -58% to about -82%.
- **Duplicate gate:** none of the 14 Anthropic skills is a near-copy of a Hermes skill. The gate found one overlap,
  `algorithmic-art` with `p5js` (both generate art with p5.js, similarity 0.36), and now suggests extending
  instead of adding a second.

## What this does not show (be careful with these numbers)
- **Answer quality.** Nothing here calls a model. "Right skill shown" is a stand-in. Whether a sliced skill still
  gives as good an answer needs a live A/B test with Hermes on real tasks.
- **Money.** Hermes caches its system prompt, which makes the skills index cheaper than its token count suggests. The
  savings in context space, and in model attention, are real; the savings in dollars are smaller where caching
  applies.
- **Round trips.** ANANSI adds one quick tool call per task (`recall`), and one more for `read`.
- **Wording.** Matching is word-based. A cold, reworded request misses 18% of the time. Embeddings would help here,
  but cost setup and disk.
- **Who wrote the tests.** The 50 tasks were written by Claude, not taken from real usage, and token counts are
  estimates (±15%).
- **Turning it on in Hermes** means pasting `anansi/hermes-config-snippet.yaml`, which lists the skills to hide
  (`skills.disabled`) and is written by `sleep`. That's a config change for the owner to make.
