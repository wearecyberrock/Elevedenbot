# Carmic tool blueprint (auto-generated from src/core/skills.ts)

Every skill maps to the one place in the code that runs it. To change a skill, edit that function, then update its line in `src/core/skills.ts`. Both docs regenerate when the dev server starts.

This exists so a change touches one known spot. An agent can jump straight to the right function instead of searching the codebase, which keeps edits small, cheap on tokens and safe.

## Modules
| File | Job |
|---|---|
| src/core/scene.ts | Scene model: defaults, easing, interpolation (valueAt), summary.md, problems. Shared by the editor and the server. |
| src/core/skills.ts | This registry: SKILLS.md and TOOLBLUEPRINT.md come from it. |
| src/fx.ts | Style shader (halftone, doubling, glitch, flash), hit and move envelopes, lightning geometry. |
| src/sound.ts | Synth sounds, music from cues, offline mix, AAC encoding. |
| src/main.ts | Editor: one holder node per layer (parent, mask, clip), draw(t), input, panels, timeline, variations, import, proof, export. |
| vite.config.ts | Local API (/api/scene, /api/file), file watcher (live reload, summary.md), writes these docs. |

## Data flow
scene.yaml → /api/scene → normalize() → syncNodes() (a Pixi Container per layer, nested by parent, with masks) → draw(t) every frame → render.
Sound: renderMix(scene) → one AudioBuffer → playback, or encodeAudio() into the MP4.

## Skills → code
| Skill | Kind | scene.yaml | Code |
|---|---|---|---|
| halftone | Layer style | `fx: { halftone: 0.8, dot: 9 }` | src/fx.ts: fragment shader, set by applyFx() (uHalftone, uDot) |
| doubling | Layer style | `fx: { doubling: 6 }` | src/fx.ts: fragment shader, set by applyFx() (uSplit) |
| glitch | Layer style | `fx: { glitch: 0.3 }` | src/fx.ts: fragment shader, set by applyFx() (uGlitch) |
| float | Layer style | `fx: { float: 16 }` | src/main.ts: draw() (fx.float) |
| twos | Layer style | `fx: { twos: true }` | src/main.ts: draw() (lt = floor(t*12)/12) |
| hit:glitch | Hit effect | `{ t: 2, fx: glitch }` | src/fx.ts: hitsAt() + applyFx(); src/main.ts: draw(); sound: src/sound.ts FX_SOUND |
| hit:doubling | Hit effect | `{ t: 2, fx: doubling }` | src/fx.ts: hitsAt() + applyFx(); src/main.ts: draw(); sound: src/sound.ts FX_SOUND |
| hit:flash | Hit effect | `{ t: 2, fx: flash }` | src/fx.ts: hitsAt() + applyFx(); src/main.ts: draw(); sound: src/sound.ts FX_SOUND |
| hit:shake | Hit effect | `{ t: 2, fx: shake }` | src/fx.ts: hitsAt() + applyFx(); src/main.ts: draw() (moves the layer / camera); sound: src/sound.ts FX_SOUND |
| hit:punch | Hit effect | `{ t: 2, fx: punch }` | src/fx.ts: hitsAt() + applyFx(); src/main.ts: draw() (moves the layer / camera); sound: src/sound.ts FX_SOUND |
| move:smear | Move effect | `{ t: 2, x: 0, move: smear }` | src/fx.ts: movesAt(); src/main.ts: draw(); auto whoosh in src/sound.ts renderMix() |
| move:glitch | Move effect | `{ t: 2, x: 0, move: glitch }` | src/fx.ts: movesAt(); src/main.ts: draw(); auto whoosh in src/sound.ts renderMix() |
| move:halftone | Move effect | `{ t: 2, x: 0, move: halftone }` | src/fx.ts: movesAt(); src/main.ts: draw(); auto whoosh in src/sound.ts renderMix() |
| sfx:whoosh | Sound | `{ t: 2, sfx: whoosh }  or  sounds: [{ t: 2, sfx: whoosh }]` | src/sound.ts: SYNTHS.whoosh |
| sfx:hit | Sound | `{ t: 2, sfx: hit }  or  sounds: [{ t: 2, sfx: hit }]` | src/sound.ts: SYNTHS.hit |
| sfx:zap | Sound | `{ t: 2, sfx: zap }  or  sounds: [{ t: 2, sfx: zap }]` | src/sound.ts: SYNTHS.zap |
| sfx:tick | Sound | `{ t: 2, sfx: tick }  or  sounds: [{ t: 2, sfx: tick }]` | src/sound.ts: SYNTHS.tick |
| sfx:glitch | Sound | `{ t: 2, sfx: glitch }  or  sounds: [{ t: 2, sfx: glitch }]` | src/sound.ts: SYNTHS.glitch |
| sfx:riser | Sound | `{ t: 2, sfx: riser }  or  sounds: [{ t: 2, sfx: riser }]` | src/sound.ts: SYNTHS.riser |
| sfx:rumble | Sound | `{ t: 2, sfx: rumble }  or  sounds: [{ t: 2, sfx: rumble }]` | src/sound.ts: SYNTHS.rumble |
| sfx:drone | Sound | `sounds: [{ t: 0, sfx: drone, dur: 6, vol: 0.6 }]` | src/sound.ts: SYNTHS.drone |
| sound:file | Sound | `sounds: [{ t: 0, src: assets/music.m4a, vol: 0.9 }]  mix: { env: 1, layer: 1, fx: 0.8, music: 1 }  autoSfx: false` | src/sound.ts: renderMix() play() |
| music | Music | `music: { bpm: 120, root: E, vol: 0.8 }` | src/sound.ts: music() |
| cue:calm | Music | `cues: [{ t: 8, kind: calm, skill: "..." }]` | src/sound.ts: music() |
| cue:build | Music | `cues: [{ t: 8, kind: build, skill: "..." }]` | src/sound.ts: music() |
| cue:drop | Music | `cues: [{ t: 8, kind: drop, skill: "..." }]` | src/sound.ts: music() |
| cue:breath | Music | `cues: [{ t: 8, kind: breath, skill: "..." }]` | src/sound.ts: music() |
| cue:hit | Music | `cues: [{ t: 8, kind: hit, skill: "..." }]` | src/sound.ts: music() |
| cue:end | Music | `cues: [{ t: 8, kind: end, skill: "..." }]` | src/sound.ts: music() |
| text | Layer type | `type: text, text: "updating.... {n}%", bubble: false, font: Segoe UI, size: 30, color: "#161823", count: [0, 100, 1, 4]` | src/main.ts: textNode(), fmtText(), draw() |
| rect | Layer type | `type: rect, w: 1080, h: 1920, color: "#2a1060", color2: "#070a1f"` | src/main.ts: rectNode() |
| shape | Layer type | `type: shape, ellipse: [100, 100], color: "#ffffff"  or  points: [x1, y1, x2, y2, ...]` | src/main.ts: shapeNode() |
| group | Layer type | `type: group` | src/main.ts: syncNodes() |
| lightning | Layer type | `type: lightning, ring: 380, bolts: 5, color: "#18c7f2", width: 4  or  points: [x1, y1, x2, y2]` | src/fx.ts: bolt(); src/main.ts: lightningNode(), draw() |
| liquid | Layer type | `type: liquid, w: 1080, h: 1920, blobs: 7, size: 260, speed: 0.4, color: "#2a1060", color2: "#fe7ab3"` | src/main.ts: liquidNode(), draw(); src/fx.ts: makeLiquid() |
| link | Link action | `link: [{ from: old-pfp, prop: rot, to: rot, k: 1, delay: 0.1, mode: add }]` | src/motion.ts: poseAt() |
| path | Ping pong | `path: { pts: [x1, y1, x2, y2, x3, y3], t: [0, 3], ease: inOut, repeat: bounce, orient: true }` | src/motion.ts: pathAt(), progress(), poseAt() |
| react | Ping pong | `react: { items: [grass, rock], radius: 220, do: play }` | src/motion.ts: computeTriggers(), reactAt() |
| motion | Background and physics | `motion: { spin: 20, parallax: 0.4, fall: 3 }` | src/motion.ts: motionAt(); parallax in src/main.ts draw() |
| bg | Background and physics | `bg: true` | src/main.ts: openMenu(); src/core/scene.ts summary() |
| panel | Background and physics | `type: shape, w: 1000, h: 800, color: none, stroke: 14, strokeColor: "#121212"` | src/main.ts: shapeNode() |
| smartfade | Smart fade | `fx: { fade: halftone }  keys: [{ t: 6.4, reveal: 1 }, { t: 7, reveal: 0 }]` | src/fx.ts: shader (uReveal, uRevealMode) |
| key | Smart mask | `key: { color: "#ffffff", tol: 0.12, soft: 0.06 }` | src/fx.ts: shader (uKey); src/main.ts: openMenu() |
| cutout | Smart mask | `(right-click an image > Cut out background, or /?p=<name>&do=cutout&layer=<id>)` | src/main.ts: cutoutBg() |
| maskInvert | Smart mask | `mask: iris, maskInvert: true` | src/main.ts: syncNodes() (setMask inverse) |
| holes | Smart mask | `holes: [[x1, y1, x2, y2, x3, y3]]` | src/main.ts: syncNodes() (Graphics cut) |
| pen | Smart mask | `(editor tool: right-click > Draw)` | src/main.ts: pen state, commitPen() |
| warp | Control | `warp: 3  keys: [{ t: 1, pins: [0, 0, 12, -8, ...] }]` | src/motion.ts: warp(); src/main.ts: meshFor(), draw() |
| rig | Smart body | `rig: { joints: [[120, 300], [200, 300], [320, 310]], soft: 40 }  keys: [{ t: 1, bend: [0, -35] }]` | src/motion.ts: boneWeights(), skin() |
| describe | AI | `objects: [{ id: obj-1, name: logo, layer: emblem, bounds: [x, y, w, h], colours: [...] }]` | src/main.ts: describeAt() |
| multiselect | AI | `ai: [{ rects: [[x, y, w, h], [x, y, w, h]], ask: "..." }]` | src/main.ts: aiRequest() (pendingRects) |
| particles | Layer type | `type: particles, shape: flake, count: 80, area: [2200, 1200], vel: [-120, 140], sway: 20, spin: 60, size: [6, 14], colors: ["#ffffff"]` | src/main.ts: particlesNode(), shapeTex(), draw() |
| cycle | Background and physics | `motion: { swing: [30, 2.2, 0.45], hop: [10, 2.2, 0] }` | src/motion.ts: motionAt() |
| recolour | Layer option | `keys: [{ t: 0, hue: 0 }, { t: 3, hue: -70 }, { t: 6, sat: 0.2, bright: 1.4 }]` | src/fx.ts: shader (uHue, uSat, uBright) |
| notes | Effect nodes | `notes: [{ t: 0.8, dur: 2, skill: "Ember greets his shadow, calm", layers: [ember] }]` | src/main.ts: addNote(), renderTimeline(), drawWeb() |
| search | Effect nodes | `(editor tool)` | src/main.ts: showPalette(), TOOLS, menuItems() |
| effect-node | Effect nodes | `effects: [{ id: impact, kind: glitch, amount: 1, dur: 0.4 }]  keys: [{ t: 3, use: [{ node: impact, dur: 0.6 }] }]` | src/fx.ts: effectLinks(); src/main.ts: renderTimeline(), drawWeb() |
| squash | Layer option | `keys: [{ t: 1.55, sy: 1 }, { t: 1.62, sy: 0.08 }, { t: 1.72, sy: 1 }]` | src/main.ts: draw() (sx, sy) |
| tint:keys | Layer option | `keys: [{ t: 0, tint: "#9fd8ff" }, { t: 3, tint: "#f0a35e" }]` | src/core/scene.ts: valueAt() (lerpHex) |
| follow | Canvas animate | `camera: { follow: { layer: horse, lag: 0.25 } }  or  keys: [{ t: 4, goto: bird, zoom: 1.6 }]` | src/main.ts: cam() |
| cuts | Canvas change | `cuts: [{ t: 4, show: [city], hide: [forest], bg: "#101020", fx: flash }]` | src/main.ts: cutState(), draw() |
| camera:3d | Camera 3D | `camera: { keys: [{ t: 0, rotY: 0 }, { t: 6, rotY: 10 }] }` | src/main.ts: project3d(), draw() |
| layer:3d | Camera 3D | `z: 600  or  d3: true  keys: [{ t: 1, rotY: 35 }]` | src/main.ts: project3d(), card3d() in draw() |
| 3dden | Camera 3D | `views: [{ at: 0, src: assets/front.png }, { at: 45, src: assets/3q.png }, { at: -45, src: assets/3q.png, flip: true }]` | src/main.ts: pickView() in draw(); openMenu() 3dden |
| parent | Layer option | `parent: logo` | src/main.ts: syncNodes() (child holder inside parent holder) |
| mask | Layer option | `mask: iris` | src/main.ts: syncNodes() (holder.mask) |
| clip | Layer option | `clip: [-360, -360, 360, -360, 360, -163, -360, 62]` | src/main.ts: syncNodes() (Graphics mask inside the holder) |
| crop | Layer option | `crop: [x, y, w, h]` | src/main.ts: syncNodes() (Texture frame), cropAt() |
| tint | Layer option | `tint: "#fe7ab3"` | src/main.ts: draw() |
| blend | Layer option | `blend: screen` | src/main.ts: syncNodes() |
| flipX | Layer option | `flipX: true` | src/main.ts: draw() |
| flipY | Layer option | `flipY: true` | src/main.ts: draw() |
| lock | Layer option | `lock: true` | src/main.ts: layersAt(); summary DO NOT TOUCH |
| camera:shot | Camera | `camera: { keys: [{ t: 2, x: 0, y: 300, zoom: 1.6, ease: back, fx: punch }] }` | src/main.ts: frameShot(), draw() (world transform) |
| ai:request | AI | `ai: [{ id: ai-1, t: 2, layer: hero, rect: [x, y, w, h], ask: "...", status: open }]` | src/main.ts: aiRequest(); listed by src/core/scene.ts summary() |
| variations | AI | `(editor tool: Variations button)` | src/main.ts: showVariations(), VARIANTS |
| proof | Check | `open /?p=<name>&do=proof&at=1,2.5,4 then read proof.png` | src/main.ts: proofSheet() |
| export | Check | `open /?p=<name>&do=export` | src/main.ts: exportMp4(); src/sound.ts: encodeAudio() |
