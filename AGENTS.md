# Carmic: guide for AI agents

Carmic is a motion comic and motion graphics tool. A project is one text file you can edit directly, so you do not write engine code for anything Carmic already does.

## Workflow (cheap on tokens)
0. Read `SKILLS.md` once: every effect, sound, layer type and option in one line each. Never read the code to use a skill. To change or add a skill, `TOOLBLUEPRINT.md` names the exact function that runs it.
1. Read `projects/<name>/summary.md` first (a few hundred tokens). It lists the brief, every layer, keyframe and skill, open AI requests, plus any problems.
   - Resolve each open `ai` request the cheapest way: an existing skill, then plain YAML, then new code (a new skill in `src/core/skills.ts` with its code). Then set `status: done` and add a short `note`.
2. Edit `projects/<name>/scene.yaml`. The open editor reloads it live, and `summary.md` is rebuilt automatically.
3. Check your work: open `http://localhost:5181/?p=<name>&do=proof` and then read `projects/<name>/proof.png` (12 frames on one image). Add `&at=4,8.1,9.5` for exact moments. `&do=export` writes `export.mp4` with sound. `&do=sounds` saves WAVs in `sounds/` (soundtrack, generated music, every synth effect); the shared effect set is in `library/sounds/`.
4. Never change anything marked `lock: true` (shown as DO NOT TOUCH in the summary). Follow every `skill`.

## scene.yaml
```yaml
carmic: 1
name: demo
fps: 30
duration: 6            # seconds
format: vertical       # vertical 1080x1920 | horizontal 1920x1080
background: "#0b0b14"
skill: overall brief for the AI
camera:                # x, y = point the camera looks at; zoom; rot in degrees
  skill: optional
  keys: [{ t: 0, zoom: 1 }, { t: 6, zoom: 1.15, ease: inOut }]
layers:                # bottom to top
  - id: hero           # unique
    name: Hero
    src: assets/hero.png
    x: 0               # scene units; 0,0 = stage centre, +y is down
    y: 0
    scale: 1
    rot: 0             # degrees
    opacity: 1
    lock: true         # optional: do not touch
    hidden: true       # optional
    skill: instructions for this layer
    keys:              # each key sets any of x, y, scale, rot, opacity
      - { t: 0, x: -600, opacity: 0 }
      - { t: 1.2, x: 0, opacity: 1, ease: back, skill: what happens at this moment }
```
- Omitted values default to x 0, y 0, scale 1, rot 0, opacity 1, zoom 1.
- Once a property has keys, the keys drive it and the base value is ignored.
- `ease` shapes the move that arrives at a key: inOut (default), linear, in, out, back, elastic, bounce, hold (a cut).
- Add images by putting files in `projects/<name>/assets/` and referencing them with `src`.

## Style pack
```yaml
  - id: hero
    src: assets/hero.png
    fx: { halftone: 0.8, dot: 9, doubling: 6, glitch: 0.3, float: 16, twos: true }
    keys:
      - { t: 1.2, x: 0, ease: back, fx: glitch }   # hit effect around this key
  - id: bubble                                     # speech bubble
    type: text
    text: "Yo! Welcome to Carmic."
    size: 64            # optional: color, bubble: false (plain text), wrap (px)
    cps: 20             # typing speed in characters per second (omit = no typing)
    typeAt: 0.5         # when typing starts
    keys: [{ t: 0.2, scale: 0 }, { t: 0.5, scale: 1, ease: back }]
```
- Layer `fx` (always on): `halftone` 0-1 with `dot` size, `doubling` = red/cyan offset in px, `glitch` 0-1, `float` = bob in px, `twos: true` = animates at 12 fps like Spider-Verse.
- Key `fx` (a burst around that key): glitch, doubling, flash, shake, punch. On camera keys these are the transition into that shot.
- Camera shot: a key with x, y (the centre of the framed area) and zoom (stage width / area width).

## Code map
- `src/core/scene.ts`: the scene model, easing, interpolation and summary (shared by the editor and the server)
- `src/main.ts`: the editor (PixiJS stage, panels, timeline, import, proof sheet, MP4 export)
- `vite.config.ts`: the local API (`/api/scene`, `/api/file`) and the live-reload watcher
