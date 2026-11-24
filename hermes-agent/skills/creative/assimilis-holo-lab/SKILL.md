---
name: assimilis-holo-lab
description: "Build Canvas/3D prototypes, particles, and Core reactions."
version: 1.0.0
author: Shakir, Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    category: creative
    tags: [assimilis, hologram, particles, boids, canvas, webgl, core-react, prototype, generative-ui]
    related_skills: [p5js, claude-design, test-driven-development]
---

# Assimilis Holo Lab Skill

Build self-contained interactive HTML/Canvas/WebGL prototypes, physics-driven particle simulations (such as 3D starling murmurations and glyph morphing), and expressive Core center reactions in Assimilis V2. This skill covers test-first visual prototyping on the user's screen via `hud_display` and live Core center morphing via `core_react`, not external SaaS apps or business dashboards.

## When to Use

- The user asks to prototype, test, or build an interactive Canvas, SVG, WebGL, or 3D hologram widget on screen before integrating it into Assimilis.
- The user wants reactive particle systems, flocking/murmuration effects, audio waveforms, data visualizations, or kinetic particle typography.
- The user asks Assimilis to react in the center of the Core (`?`, `!`, pointing arrows, `✓`, `•••`, voice wave, spark, or short text) or wants the Core to feel alive during conversation.

## Prerequisites

- The `hud_display` plugin (`hud_display`, `hud_dismiss`, `core_react`) enabled in Hermes (bundled in `server/hermes-plugins/hud_display/`).
- For automated visual verification before editing production code: Python 3 with `playwright` and Chromium available via `terminal`, plus `vision_analyze` to inspect rendered screenshots.

## How to Run

1. **Test-first hologram prototype on screen:** Call `hud_display` with `media="html"` (or `media="3d"`), a short `title`, and a complete self-contained HTML document (inline CSS + JS, zero fragile CDN links) in `body`.
2. **Expressive Core center reaction:** Call `core_react` with `reaction` (`sphere`, `question`, `exclaim`, `arrow`, `arrow-track`, `arrow-right`, `arrow-left`, `arrow-up`, `arrow-down`, `check`, `thinking`, `wave`, `spark`, or `text`) and optional `text` (up to 16 chars), `angle`, `target`, and `duration_ms`.

## Quick Reference

| Goal | Tool & Arguments |
|---|---|
| Show interactive HTML/Canvas/3D prototype | `hud_display(media="html", title="PARTICLE TEST", body="<!doctype html>...")` |
| Morph Core into built-in 3D hologram (~15 tokens!) | `core_react(reaction="car"\|"gear"\|"craft"\|"helix"\|"globe"\|"rocket"\|"drone"\|"cube"\|"pyramid"\|"atom"\|"robot")` |
| Morph Core into live particle chart | `core_react(reaction="line-chart"\|"bar-chart", data=[22,48,34,72,88])` |
| Invent ANY custom 3D wireframe cheaply (~150 tokens) | `core_react(reaction="custom", spec={"segments":[...],"circles":[...],"boxes":[...]}, annotations=[...])` |
| Convert an image URL into a 3D hologram | `core_react(reaction="image", src="https://...", annotations=[...])` |
| Add 3D-pinned text / number / line / shape callouts | Pass `annotations=[{"kind":"number","num":1,"text":"ROTOR","pos":[0,-0.4,0],"to":[0.5,-0.6,0],"pin3d":true}]` |
| Morph Core into `?` / `!` / `✓` / pointer / word | `core_react(reaction="question"\|"exclaim"\|"check"\|"arrow-track"\|"text", text="READY")` |
| Return Core to murmuration orb | `core_react(reaction="sphere")` |
| Clear hologram panels | `hud_dismiss()` |

## Procedure

### 1. Inspect Existing Context Before Coding
Use `search_files` and `read_file` to check the exact colours, layout, and APIs of the target surface (for Core visuals, read `server/static/assimilis-core.js` and `server/static/brand/assimilis-graphite.css`). Match all four Assimilis Core themes:
- **Violet (default):** bg `#05040a`, line `#9051e1`, glow `#e61478`, hot `#fff3fb` (additive + bloom)
- **Cyan:** bg `#040a0e`, line `#1aa7c9`, glow `#5ee7ff`, hot `#effcff` (additive + bloom)
- **Amber:** bg `#0c0804`, line `#e8892a`, glow `#ffb347`, hot `#fff4e0` (additive + bloom)
- **Graphite:** bg `#141518`, line `#8d9199`, glow `#7aa7ee`, hot `#f6f6f7` (`flat: true`, no additive light, no bloom)

### 2. Build a Self-Contained Test Prototype First
When the user asks to design or test a visual feature:
- Keep every prototype single-file HTML/CSS/JS with zero external network dependencies so it runs reliably inside sandboxed `hud_display` panels and desktop Electron.
- For high-density particle systems (`600`–`1200+` particles at 60 FPS):
  - Store state in flat `Float32Array` / `Uint8Array` / `Int32Array` buffers (zero per-frame heap allocations).
  - Use an `8x8x8` 3D spatial hash (`cellHead` + `cellNext`) with a bounded neighbor cap (`12`–`14`) for `O(N)` Boids flocking (**alignment** for unison turns, **cohesion** for organic bands, **separation** for even spacing).
  - Layer a divergence-free 3D curl field for smooth swirling streams and pointer slipstream + perpendicular banking on hover.
  - Render velocity-aligned short motion streaks + pre-baked radial glow sprites + a quarter-resolution blurred bloom pass (disabled in Graphite).
- For morphing particles into crisp text or symbols:
  - Draw the text/symbol onto an offscreen `240x240` canvas with explicit character tracking, sample opaque pixels at 2 px stride, and pair particles to targets sorted by polar angle (`atan2`) so streams curve coherently into place.
  - Keep ~10% of particles as ambient orbiting scouts and tighten sprite/bloom size during text mode so inner letter counters stay legible.
- Always honour `prefers-reduced-motion: reduce` and pause `requestAnimationFrame` on `document.hidden`.
- Present the prototype on screen with `hud_display` so the user can interact with it live before modifying repository code.

### 3. Integrate Cleanly Into Assimilis
Once the user approves the prototype:
- Edit the target files with `patch` rather than duplicating modules or vendoring external libraries.
- Preserve existing public APIs, test invariants, and Assimilis rules (no eye, no mascot, Graphite flat mode, reduced motion, visibility pause).

### 4. Use `core_react` Tastefully
Drive the Core center particles to reinforce meaning without spamming:
- `?` (`question`) when waiting on user clarification or approval.
- `✓` (`check`) when a requested build or deploy succeeds.
- `➤` (`arrow` / `arrow-track`) when directing attention to a Core node or panel.
- Short particle words (`HI`, `READY`, `SYNC`, `DONE`) for crisp ambient moments or when explicitly requested.

## Pitfalls

- **Blown-out white center halos:** Heavy opaque radial fills behind particles wash out formed letters and symbols; keep core ambient alpha low (`0.14`–`0.30`) and let particles provide the luminance.
- **Chaotic crossings on morph:** Unsorted particle-to-target assignment looks like static noise; sort both sets by polar angle before pairing.
- **`O(N^2)` Boids lag:** Pairwise neighbor loops stall past 400 particles; always use a typed-array spatial hash with a neighbor cap.
- **Forgetting Graphite:** Additive `lighter` blending and bloom violate the flat Graphite contract tested in `server/tests/test_graphite_look.py`.
- **Untested UI edits:** Never ship canvas or HUD changes without opening them in a real browser and checking console errors.

## Verification

1. Run a headless Playwright/Chromium check via `terminal` to verify zero `console.error` / `pageerror` events, measure frame timing, and save PNG screenshots of key states (idle, hover sweep, glyph/text morph, Graphite flat mode).
2. Inspect the screenshots with `vision_analyze` to confirm crisp readability and zero clipping.
3. Run the relevant repository test suite via `terminal` (for Core/HUD changes: `pytest server/tests/test_world_core.py server/tests/test_graphite_look.py server/tests/test_holo_output.py`).
