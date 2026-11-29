---
name: assimilis-holo-lab
description: "Build realistic 3D holograms from real references."
version: 2.0.0
author: Shakir, Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    category: creative
    tags: [assimilis, hologram, 3d, three.js, reference, vehicle, anatomy, canvas, jarvis, core-react]
    related_skills: [p5js, claude-design, test-driven-development]
---

# Assimilis Holo Lab Skill

Make the Iron Man / JARVIS holograms on the Assimilis canvas look **real**: a human body, a car, a suit, a device, a
building. The rule that makes them real: **build from a real reference, never from memory.** Look up the thing's
published dimensions and photos, write those numbers into a hologram spec, render it, compare it with the photos from
the same angles, and fix what differs. Guessed proportions are what made the old stick-figure and blob holograms.

Tools: `holo_model` (3D holograms on the canvas), `hud_display` (media and live code panels), `core_react` (quick
reactions of the Core's particle orb). The engine is `server/static/assimilis-holo-models.js`; the viewer is the
Holo 3D object in `server/static/assimilis-holo-objects.js`.

## When to Use

- The user asks to show, model, visualise or "hologram" any physical thing: a body or organ, a car, aircraft, boat,
  robot, armour, a gadget, a building, a product.
- The user says a hologram looks wrong, crude, fake or "not like the real one": rebuild it from references.
- The user wants Assimilis to show data, a page, music or a stream in the same hologram look (see Procedure 8).
- The user asks the Core to react (`?`, `!`, `✓`, an arrow, a short word).

## Prerequisites

- The `hud_display` plugin enabled in Hermes (`server/hermes-plugins/hud_display/`): `holo_model`, `hud_display`,
  `hud_dismiss`, `core_react`.
- A web search tool for references (spec sheets, manufacturer pages, Wikipedia, anatomy references).
- For the visual check: Node with Playwright + Chromium, run through `terminal`, and `vision_analyze` to look at the
  screenshots.

## How to Run

1. **Built-in hologram:** `holo_model(model="human" | "armor" | "batsignal" | "sportscar")`.
2. **Anything else:** collect the reference (Procedure 2–3), write a spec (Procedure 4–6), then
   `holo_model(spec={...}, title="...")`. Send `replace=true` to update the last agent hologram instead of opening
   another one.
3. **Check it:** the viewer shows `REF ✓ L 4.79 · W 1.89 · H 1.39` (or `REF ✗` with the wrong numbers) when the spec
   declares `reference.dimensions`. Render the views and compare with the photos:
   `NODE_PATH=$(npm root -g) node server/scripts/holo_preview.mjs spec.json out/ --views=front,side,rear,3/4`.
4. **Core reaction:** `core_react(reaction="question" | "exclaim" | "check" | "arrow-track" | "thinking" | "text", text="READY")`.

## Quick Reference

| Goal | Call |
|---|---|
| Built-in realistic hologram | `holo_model(model="sportscar")` |
| A vehicle from its real numbers | `holo_model(spec={"title": "...", "reference": {...}, "parts": [{"shape": "body", ...}]})` |
| An organic or machined object | `holo_model(spec={"parts": [{"shape": "ellipsoid", ...}, {"shape": "capsule", ...}], ...})` |
| Extend a built-in | `holo_model(spec={"model": "human", "parts": [...extra...], "labels": [...]})` |
| Update the hologram already shown | `holo_model(spec={...}, replace=true)` |
| Render views to compare with photos | `node server/scripts/holo_preview.mjs spec.json out/` |
| A video, page, image, chart or code panel | `hud_display(media="video" \| "iframe" \| "image" \| "chart" \| "code", ...)` |
| Live visual code that is not an object | `hud_display(media="html", body="<!doctype html>...")` |
| A quick orb reaction | `core_react(reaction="check")`; `core_react(reaction="bar-chart", data=[12, 48, 88])` |
| Clear panels | `hud_dismiss()` |

### The spec

```json
{
  "title": "Sports coupé (M4-class)",
  "palette": "cyan",
  "finish": "paint",
  "reference": { "source": "manufacturer spec sheet + photos", "dimensions": { "length": 4.794, "width": 1.887, "height": 1.393 } },
  "parts": [ { "shape": "body", "...": "..." } ],
  "labels": [ { "text": "TWIN-TURBO I6 · 503 HP", "at": [0, 0.9, 1.6] } ],
  "animate": { "spin": true, "scan": true },
  "camera": [4.3, 1.55, 4.9],
  "target": [0, 0.6, 0]
}
```

- **Units are metres** with the ground at `y = 0`; `+z` is the front, `+x` the right side, `y` up. Real units are
  what make `reference.dimensions` checkable.
- `palette`: cyan, gold, amber, magenta, violet, emerald, red, ice. `finish` (true-colour mode): `paint`, `metal`,
  `skin`.
- **Parts**:
  - `body` is a vehicle shell lofted from profiles.
  - The blended solids are `ellipsoid` `{at, size:[rx,ry,rz]}`, `sphere` `{at, r}`, `capsule` / `cone`
    `{from, to, r, r2}`, `box` `{at, size:[hx,hy,hz], round}`, `cylinder` `{at, r, h}` and `torus` `{at, R, r}`.
  - Every solid takes `rot:[x°,y°,z°]`.
  - `blend` is the smooth join in metres: 0.03–0.07 for organic joins, 0.004–0.012 for crisp machined plates.
  - `mirror: true` copies the part to `-x`, and `cut: true` carves it away.
  - `glow: true` turns the part into a light (`pulse: true` makes it beat, `xray: true` makes it show through the
    body).
  - `color` is used in true-colour mode. `plate` / `seam:false` control panel seams when the spec has `panel: true`.
- **Special parts**:
  - `beam` `{from, to, r, r2}`: a light cone.
  - `emblem` `{at, scale}`: a lit disc with a silhouette, always facing the viewer.
  - `shape2d` `{points, holes, depth}`: a flat or extruded outline.
- `labels`: callouts with leader lines. A click on the model names the part under the pointer.

### The `body` part (vehicles)

All of these come from the reference; `u` runs from 0 at the nose to 1 at the tail.

| Field | What it is | Where it comes from |
|---|---|---|
| `length` | overall length (m) | spec sheet |
| `wheels.at` | axle positions from the nose (m) = front overhang, overhang + wheelbase | spec sheet |
| `wheels.radius` | tyre radius = rim/2 + sidewall (e.g. 275/35 R19 → 0.2413 + 0.096 = 0.338) | tyre size |
| `wheels.track`, `width`, `arch`, `spokes` | track (m), tyre width, arch radius (≈ radius + 0.06) | spec sheet, photos |
| `profile.top` | `[u, height]` of the top line in side view: bumper, bonnet, windscreen base, roof peak, rear screen, boot, tail | side photo |
| `profile.glass` | `[u, 0..1]`: 1 where the side windows are | side photo |
| `profile.shoulder` | the shoulder crease height | side photo |
| `profile.bottom` | underside height (front lip, sills, rear diffuser) | side photo |
| `profile.halfWidth` | half the body width, nose to tail (wider at the arches) | top photo, width |
| `profile.widest`, `sillKick` | height of the widest point; the rise of the window line at the rear pillar | front/side photos |
| `nose`, `tail` | `{round, rake}`: how far the corners curve back, how much the face leans | top and side photos |
| `grille` | `kidney` (tall twin), `wide`, `none` | front photo |
| `doors`, `pillarB`, `roof` | door shut-line `u` positions, B-pillar `u`, `paint` / `carbon` / `glass` roof | side photo |
| `exhausts`, `features` | exhaust tip x positions; `vent`, `swage`, `skirt`, `bonnetDome`, `mirrors`, `calipers` | rear/side photos |

The worked example is `M4_BODY` in `server/static/assimilis-holo-models.js`: every number there comes from the BMW
M4 (G82) spec sheet and photos. Copy its shape and change the numbers for another car.

## Procedure

### 1. Choose how to build it

- **Vehicles** (cars, vans, trucks; aircraft and boats as the same idea): a `body` part from profiles.
- **Bodies, armour, organic or machined objects**: blended solids. Start from a built-in (`human`, `armor`) when it
  fits, and add parts.
- **An exact replica** of a real product: only a real 3D model file looks exactly right. If the user has a licensed
  `.glb`/`.gltf`/`.stl`/`.obj`, tell them to use the viewer's **Load model** button. Do not download or commit other
  people's models.

### 2. Get references (always)

- Search for the **official dimensions**: length, width without mirrors, height, wheelbase, front and rear overhangs,
  track, tyre size. For people and animals, use average adult proportions (head height about 1/7.5 of standing height,
  shoulders about 2 head widths wide). For a product, use its spec sheet.
- Find **photos from four views**: front, side, rear and 3/4 (manufacturer press images or Wikipedia/Commons). A plain
  side profile is the most valuable one.
- Write the **design features list**: the 5–10 things that make it recognisable (for the M4: tall twin kidney grille,
  slim angled headlights, long bonnet with two power domes, fastback roof, wing vent behind the front wheel, wide rear
  arches, L-shaped tail lights, quad exhausts). These become feature lines and lights.
- Note the source in `reference.source` and the dimensions in `reference.dimensions`.

### 3. Turn the photos into numbers

- Scale the side photo so its length matches the real length; read heights at landmarks as `[u, metres]`:
  - bumper top and bonnet front;
  - windscreen base, the roof peak, the rear screen base;
  - the boot lid and its spoiler lip;
  - the bottom of the sills.
- Put points **where the shape changes**, not evenly: 12–20 points for the top line, 6–10 for the others. The
  generator draws smooth curves through them (monotone cubic), so no extra points are needed between landmarks.
- Read half-widths from a top view or the width figure; the widest points are usually the wheel arches.

### 4. Write the spec

Start from the worked example and replace the numbers; keep `reference.dimensions` filled. Name it for what it is
like (`"M4-class coupé"`) and never draw a badge, logo or trademark. Keep the spec small: one `body` part, or up to
about 60 solids.

### 5. Show it and read the check

Call `holo_model(spec=...)`. The HUD reads `REF ✓` when length, width and height are within 3% of the reference. On
`REF ✗`, fix the numbers it names first (overall length → `length`; height → `profile.top`; width →
`profile.halfWidth`).

### 6. Compare with the photos, view by view

Render `front`, `side`, `rear` and `3/4` with `server/scripts/holo_preview.mjs` (or the viewer's view buttons) and
put each next to the reference photo of the same view (`vision_analyze`). Check in this order:

1. **Silhouette**: the side-view outline and roof line, the front-view width-to-height ratio, the wheel size and
   position.
2. **Proportions**: the bonnet length, the cabin position, the overhangs.
3. **Signature features** from the list in step 2: are they all there and in the right place?
4. **Surface**: smooth with no ripples, solid rather than see-through, and not blown out.

Fix the largest difference, then render again. Two or three rounds is normal. Stop when the silhouette and the
features match.

### 7. Label it

Add 3–5 `labels` at real parts (engine, wheel, roof material, the heart, a reactor) with real facts from the
reference. Keep the text short and upper case.

### 8. The rest of the canvas in the same look

- **Charts and live data:** a Live Data Feed object (gauges, bars, globe, network graph) rather than a drawn chart.
- **Web pages:** the Live Browser object, driven with `canvas_browser`.
- **Music and sound:** Sound Lab.
- **Video and streams:** Live Stream.
- **Agents' running work:** Mission Control.
- **Media for the user:** `hud_display` (video, page, image, chart, code).

### 9. Use `core_react` sparingly

- `question` when waiting on the user, `check` when a job succeeds, `arrow-track` to point at something.
- Short particle words (`READY`, `DONE`) for brief moments.
- It is a mood signal. To show an object, use `holo_model`.

## Pitfalls

- **Guessing instead of measuring:** a hologram built from memory looks like a toy. Every size in the spec should
  trace back to the reference; `REF ✓` proves the overall box but not the shape, so compare the views too.
- **Flat spots and ripples:** curves interpolated with smoothstep between points have a flat spot at every point and
  look wavy. The generator uses smooth monotone cubics; if a surface still ripples, there are points that contradict
  each other (a roof point lower than its neighbours). Remove points instead of adding them.
- **Inside-out surfaces:** if a model looks see-through, glows on its floor, or true-colour mode shows its insides,
  its triangles face inward. Built-in parts are checked; for a loaded model, try true-colour mode to spot it.
- **Everything glows:** bloom makes bright surfaces bleed. Keep lights (`glow`) small and few; the body itself
  stays dim, with bright rims.
- **Lines inside the surface:** feature lines exactly on a curved surface sink into it. The body builder lifts them
  along the normal; for your own `shape2d` parts, lift them by a few millimetres.
- **Wrong units:** a spec in centimetres or "unit" sizes fails the reference check and frames badly. Use metres.
- **Logos and trademarks:** never model a badge, logo or trademarked emblem (bat signals use a generic bat).
- **Raw HTML for objects:** `hud_display(media="html")` with hand-written WebGL is slower to write, harder to get
  right and skips the reference check. Use `holo_model` for objects.
- **Graphite and reduced motion:** the viewer handles the quiet Graphite look (no bloom) and `prefers-reduced-motion`
  (no spin or scan). Don't fight them in a spec.

## Verification

1. **Reference check:** the viewer, or `holo_preview.mjs` output (`"check": "REF ✓ ..."`), shows `REF ✓`.
2. **Visual check:** the view screenshots match the reference photos on silhouette, proportions and signature
   features (`vision_analyze`), with no page errors in the `holo_preview.mjs` JSON.
3. **Code changes to the engine or viewer:** run
   `pytest server/tests/test_holo_objects.py server/tests/test_particle_core.py` and
   `node server/tests/browser_holo_objects_e2e.mjs`.
