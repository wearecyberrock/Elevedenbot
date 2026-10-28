# Carmic skills (auto-generated from src/core/skills.ts)
Each line: skill id, what it does, how to write it in scene.yaml. Read this, not the code.

## Layer style (always on)
- halftone: Ben-Day dots in the shadows, the Spider-Verse print look. `fx: { halftone: 0.8, dot: 9 }`
- doubling: Red/cyan colour doubling, used instead of blur. `fx: { doubling: 6 }`
- glitch: Slice glitches on random frames. `fx: { glitch: 0.3 }`
- float: Slow bob and sway for idle things. `fx: { float: 16 }`
- twos: Animate at 12 fps (on twos) for a hand-drawn feel. `fx: { twos: true }`

## Hit effect (key fx: a burst around that key; on camera keys it is the transition)
- hit:glitch: Slice glitch burst. Auto sound: glitch. `{ t: 2, fx: glitch }`
- hit:doubling: Red/cyan doubling burst. Auto sound: whoosh. `{ t: 2, fx: doubling }`
- hit:flash: White flash. Auto sound: zap. `{ t: 2, fx: flash }`
- hit:shake: Shake. Auto sound: rumble. `{ t: 2, fx: shake }`
- hit:punch: Quick scale (camera: zoom) punch. Auto sound: hit. `{ t: 2, fx: punch }`

## Move effect (on the connection line into a key: swells mid-move)
- move:smear: Colour-doubling smear. `{ t: 2, x: 0, move: smear }`
- move:glitch: Glitch while travelling. `{ t: 2, x: 0, move: glitch }`
- move:halftone: Halftone pulse. `{ t: 2, x: 0, move: halftone }`

## Sound
- sfx:whoosh: Air whoosh that builds into its time. `{ t: 2, sfx: whoosh }  or  sounds: [{ t: 2, sfx: whoosh }]`
- sfx:hit: Deep impact. `{ t: 2, sfx: hit }  or  sounds: [{ t: 2, sfx: hit }]`
- sfx:zap: Electric zap. `{ t: 2, sfx: zap }  or  sounds: [{ t: 2, sfx: zap }]`
- sfx:tick: UI tick. `{ t: 2, sfx: tick }  or  sounds: [{ t: 2, sfx: tick }]`
- sfx:glitch: Digital glitch blips. `{ t: 2, sfx: glitch }  or  sounds: [{ t: 2, sfx: glitch }]`
- sfx:riser: Noise riser ending at its time (dur = length). `{ t: 2, sfx: riser }  or  sounds: [{ t: 2, sfx: riser }]`
- sfx:rumble: Low rumble. `{ t: 2, sfx: rumble }  or  sounds: [{ t: 2, sfx: rumble }]`
- sfx:drone: Dark ambient drone (dur = length). `sounds: [{ t: 0, sfx: drone, dur: 6, vol: 0.6 }]`
- sound:file: Music or recorded sound. Project `sounds` = environment, layer `sounds` = that layer's sounds. vol per sound, mix per group. `sounds: [{ t: 0, src: assets/music.m4a, vol: 0.9 }]  mix: { env: 1, layer: 1, fx: 0.8, music: 1 }  autoSfx: false`

## Music
- music: Generate a darksynth track that follows the music cues. Without `music`, cues are notes for an AI or a music model. `music: { bpm: 120, root: E, vol: 0.8 }`
- cue:calm: Music cue point. Pad and soft arp. Its skill says what the music should do there. `cues: [{ t: 8, kind: calm, skill: "..." }]`
- cue:build: Music cue point. Kick, hats, bass on the beat, a riser into the next cue. Its skill says what the music should do there. `cues: [{ t: 8, kind: build, skill: "..." }]`
- cue:drop: Music cue point. Full beat: kick, snare, 8th bass, 16th arp, impact. Its skill says what the music should do there. `cues: [{ t: 8, kind: drop, skill: "..." }]`
- cue:breath: Music cue point. Silence until the next cue. Its skill says what the music should do there. `cues: [{ t: 8, kind: breath, skill: "..." }]`
- cue:hit: Music cue point. One impact, the groove carries on. Its skill says what the music should do there. `cues: [{ t: 8, kind: hit, skill: "..." }]`
- cue:end: Music cue point. Music stops. Its skill says what the music should do there. `cues: [{ t: 8, kind: end, skill: "..." }]`

## Layer type
- text: Speech bubble or plain text. typing (cps, typeAt), counter ({n} with count: [from, to, t0, t1]), decode: scrambles before each letter lands. font: any installed font. `type: text, text: "updating.... {n}%", bubble: false, font: Segoe UI, size: 30, color: "#161823", count: [0, 100, 1, 4]`
- rect: Solid or gradient block: mood overlays, covers. `type: rect, w: 1080, h: 1920, color: "#2a1060", color2: "#070a1f"`
- shape: Polygon, ellipse or box (w, h). Use it visibly, or as a mask (iris wipes, reveals). `type: shape, ellipse: [100, 100], color: "#ffffff"  or  points: [x1, y1, x2, y2, ...]`
- group: An invisible handle. Parent layers to it to move, scale or style them together. `type: group`
- lightning: Electric bolts that re-strike every frame: a ring of arcs around a point, or a bolt between two points. Add-blended glow. `type: lightning, ring: 380, bolts: 5, color: "#18c7f2", width: 4  or  points: [x1, y1, x2, y2]`
- liquid: Liquid shapes (like Moho): soft blobs that drift and merge, with a two-colour gradient. Great for backgrounds. `type: liquid, w: 1080, h: 1920, blobs: 7, size: 260, speed: 0.4, color: "#2a1060", color2: "#fe7ab3"`
- particles: Particles: snow, leaves, petals, pollen, or scrolling trees, grass and hills. shape: dot, flake, leaf, petal, tree, tuft, hill, post, or src: any image (draw a snowflake, get snow). Deterministic, wraps around. `type: particles, shape: flake, count: 80, area: [2200, 1200], vel: [-120, 140], sway: 20, spin: 60, size: [6, 14], colors: ["#ffffff"]`

## Link action (chain)
- link: Drive a property from another layer, `delay` seconds later. Chain several (B follows A, C follows B) for chain reactions; mode: add layers it on top instead of replacing. `link: [{ from: old-pfp, prop: rot, to: rot, k: 1, delay: 0.1, mode: add }]`

## Ping pong
- path: Follow a curve through the points. Timing with t and ease, repeat: loop or bounce, orient turns it along the path; `p` keys (0-1) give full motion-graph control. Can be an invisible group. `path: { pts: [x1, y1, x2, y2, x3, y3], t: [0, 3], ease: inOut, repeat: bounce, orient: true }`
- react: Items on the list react when this layer comes within radius: play (their keys wait until then), show, fall, wind, push (moves away), or a hit (glitch, doubling, flash, shake, punch). `react: { items: [grass, rock], radius: 220, do: play }`

## Background and physics
- motion: Preset movement: spin (deg/s), orbit [r, turns/s], drift [vx, vy], pulse, sway, bob, parallax (0-1), fall (start time, gravity), wind [start, strength]. `motion: { spin: 20, parallax: 0.4, fall: 3 }`
- bg: Mark a layer as background (/bg). The summary groups it and the right-click menu offers background skills. `bg: true`
- panel: Comic panel: a shape with a thick border, used as a mask for the art inside. `type: shape, w: 1000, h: 800, color: none, stroke: 14, strokeColor: "#121212"`
- cycle: Run and walk cycles: swing (turn) and hop (lift) as [amount, cycles per second, phase 0-1]. Give legs different phases for a gallop. `motion: { swing: [30, 2.2, 0.45], hop: [10, 2.2, 0] }`

## Smart fade
- smartfade: Dissolve one layer into another through halftone dots, noise or glitch bands: animate `reveal` 1 to 0 on the old one and 0 to 1 on the new one. `fx: { fade: halftone }  keys: [{ t: 6.4, reveal: 1 }, { t: 7, reveal: 0 }]`

## Smart mask
- key: Remove a background colour in one click (the right-click menu samples the corner). tol = how close, soft = edge softness. `key: { color: "#ffffff", tol: 0.12, soft: 0.06 }`
- cutout: Cut out background: flood-fills the background inward from the image edges and stops at the line art, so white clothes inside the outlines survive. Saves a transparent copy of the image. `(right-click an image > Cut out background, or /?p=<name>&do=cutout&layer=<id>)`
- maskInvert: Invert a mask: show the layer only outside the mask layer. `mask: iris, maskInvert: true`
- holes: Closer mask: polygons cut out of the clip to fix small mistakes. Draw them with the Hole pen. `holes: [[x1, y1, x2, y2, x3, y3]]`
- pen: Pens: click points on the stage, Enter to finish, Esc to cancel. Clip pen (manual mask), Hole pen, Path pen (ping pong), Bone pen (smart body). `(editor tool: right-click > Draw)`

## Control
- warp: Stretch a still image like a vector: a grid of pins you drag on the stage, keyed over time (`pins` morph between keys). The comic-edit "still that moves". `warp: 3  keys: [{ t: 1, pins: [0, 0, 12, -8, ...] }]`

## Smart body
- rig: Bones with flesh: joints in image pixels (the first bone is the anchor), soft = how far the flesh stretches around each bone. Key `bend` (degrees per bone) and the pixels bend smoothly instead of cutting. `rig: { joints: [[120, 300], [200, 300], [320, 310]], soft: 40 }  keys: [{ t: 1, bend: [0, -35] }]`

## AI
- describe: Context select: box an object and Carmic measures it (tight bounds, centre, fill, main axis, top colours) into `objects`, so an agent knows its geometry and palette without looking at the image. `objects: [{ id: obj-1, name: logo, layer: emblem, bounds: [x, y, w, h], colours: [...] }]`
- multiselect: Multi select: hold Shift while drawing AI select boxes to mark several parts, then give one instruction for all of them (rects). `ai: [{ rects: [[x, y, w, h], [x, y, w, h]], ask: "..." }]`
- ai:request: A box (or layer) the user marked with an instruction. Do it the cheapest way (existing skill > YAML > new code), then set status: done and add a short note. `ai: [{ id: ai-1, t: 2, layer: hero, rect: [x, y, w, h], ask: "...", status: open }]`
- variations: Select an area and pick from styled versions (halftone, doubling, Spider-Verse, glitch, tints, mirror). The pick becomes a cropped layer parented to the original. "Ask AI to redraw" makes an AI request instead. `(editor tool: Variations button)`

## Layer option
- recolour: Recolour any full-colour PNG while keeping its shading: hue (degrees), sat (0 = grey), bright. All keyable, so a summer tree can turn autumn (hue -70) and winter (sat 0.2, bright 1.4). `keys: [{ t: 0, hue: 0 }, { t: 3, hue: -70 }, { t: 6, sat: 0.2, bright: 1.4 }]`
- squash: Squash and stretch: sx and sy multiply width and height around the pivot. An anime blink is sy 1, then 0.08, then 1 in 0.15 s. `keys: [{ t: 1.55, sy: 1 }, { t: 1.62, sy: 0.08 }, { t: 1.72, sy: 1 }]`
- tint:keys: Colours morph between keys: key `tint` to change a sky or ground through the seasons. `keys: [{ t: 0, tint: "#9fd8ff" }, { t: 3, tint: "#f0a35e" }]`
- parent: Attach to another layer (often a group): it moves, scales, rotates and fades with it. x, y become relative to the parent. `parent: logo`
- mask: Show this layer only inside another layer (a shape or image). The mask layer itself is not drawn. `mask: iris`
- clip: Cut the layer to a polygon in its own pixels (0,0 = its centre). It moves with the layer, e.g. one plate of a logo. `clip: [-360, -360, 360, -360, 360, -163, -360, 62]`
- crop: Show only part of an image (source pixels). AI select (empty instruction) and Variations make these. `crop: [x, y, w, h]`
- tint: Multiply the layer by a colour. `tint: "#fe7ab3"`
- blend: Blend mode. screen/add make black vanish (glows, light, black-background logos). `blend: screen`
- flipX: Mirror horizontally. `flipX: true`
- flipY: Mirror vertically. `flipY: true`
- lock: Do not touch: never change it; clicks pass through it. `lock: true`

## Effect nodes (the web)
- notes: Skills on the timeline: a note with a start and a length that says what should happen then, wired to the layers it is about. The AI reads them in order. `notes: [{ t: 0.8, dur: 2, skill: "Ember greets his shadow, calm", layers: [ember] }]`
- search: Search bar (Ctrl+K or /): find any tool or skill by name and run it. Empty, it suggests actions for the selected layer. `(editor tool)`
- effect-node: A reusable effect (glitch, doubling, flash, shake, punch, halftone) wired to any number of keyframes. Each wire has its own length, drawn as a bar you can drag. summary.md lists every node and wire under "Web". `effects: [{ id: impact, kind: glitch, amount: 1, dur: 0.4 }]  keys: [{ t: 3, use: [{ node: impact, dur: 0.6 }] }]`

## Canvas animate
- follow: The camera follows a layer (with a little lag), even off the canvas. Or a camera key with `goto` flies to wherever a layer is at that moment. `camera: { follow: { layer: horse, lag: 0.25 } }  or  keys: [{ t: 4, goto: bird, zoom: 1.6 }]`

## Canvas change
- cuts: Instantly change the scene: at a time, show some layers or groups, hide others, change the background, with a transition fx. `cuts: [{ t: 4, show: [city], hide: [forest], bg: "#101020", fx: flash }]`

## Camera 3D
- camera:3d: Camera connect: rotX tilts and rotY orbits the camera in 3D. Layers with depth (z) shift with real parallax and perspective; 2D style is kept. `camera: { keys: [{ t: 0, rotY: 0 }, { t: 6, rotY: 10 }] }`
- layer:3d: Layer depth `z` (farther = smaller, slower). d3: true makes an image a 3D card that tilts with rotX / rotY in true perspective. `z: 600  or  d3: true  keys: [{ t: 1, rotY: 35 }]`
- 3dden: 3dden: one character, several drawn angles. `views` swaps to the drawing nearest the current angle (layer rotY + camera rotY), so it turns in 3D but stays hand-drawn. Right-click > 3dden asks the AI to draw a missing view (front, 3/4, side, back, bird's eye) in your 2D style. `views: [{ at: 0, src: assets/front.png }, { at: 45, src: assets/3q.png }, { at: -45, src: assets/3q.png, flip: true }]`

## Camera
- camera:shot: Frame an area: x, y = its centre, zoom = stage width / area width. ease = move style, fx = transition. `camera: { keys: [{ t: 2, x: 0, y: 300, zoom: 1.6, ease: back, fx: punch }] }`

## Check
- proof: Contact sheet of frames for checking a shot cheaply. `open /?p=<name>&do=proof&at=1,2.5,4 then read proof.png`
- export: MP4 (H.264 + AAC) of the whole project. `open /?p=<name>&do=export`
