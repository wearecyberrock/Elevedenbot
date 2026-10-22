# Carmic roadmap: what the rebrand recreation showed

`projects/agentshak-rebrand` rebuilds the AgentShak rebrand TikTok from Carmic skills alone: 164 lines (4.4 KB, about 1.3k tokens) of YAML, written by hand like an agent would. The original took 1,016 lines (70 KB) of custom code.

It covers:
- the old profile
- "updating.... 0%→100%" (a counter)
- the bio typing out
- the old picture glitching
- the purple mood
- the logo landing on the beat with shake, doubling, glitch and flash
- AGENT / SHAK popping in and ".exe" decoding
- a smear-dock into the profile picture
- the new profile
- the original music as an environment sound

It exports with sound.

## Built this round (because the recreation needed them)
- **Text:**
  - `count` ({n} counter) and `decode`
  - `font` (any installed font, plus bundled Bangers and Space Mono)
- **`rect` layers:** mood overlays and covers that hide parts of a screenshot.
- **`crop`:** use part of an image as its own layer. AI select with an empty instruction creates one.
- **`blend`, `flipX`, `flipY`.**
- **Sound:**
  - environment, layer and effect sounds
  - 8 synth sounds
  - automatic effect sounds for hit and move effects
  - group mix and per-sound volume
  - AAC audio in the MP4
- **Move effects** on the connection lines between keys: smear, glitch, halftone.
- **AI requests:** draw a box and give an instruction. Requests show in `summary.md`.
- **Right-click skills menu.** `SKILLS.md` is generated from `src/core/skills.ts`.
- **Proof sheets at exact times:** `?do=proof&at=4,8.1,9.5`.

## Done in round 2 (the recreation now goes past the original)
- **Masks** (`mask: id`), **clip polygons** (`clip`), **parenting and groups** (`parent`, `type: group`), **shapes** (`type: shape`).
  - The logo now splits into its 3 plates along the measured gaps, and they land one per beat.
  - The whole logo group docks as one.
  - An iris mask opens the new profile out of the docked picture.
- **Lightning** (`type: lightning`). The cyan and pink rings at the lock resolve `ai-1`.
- **Music cue points** (`cues`), each with a skill describing what the music should do. With `music` on, Carmic generates a darksynth track that follows them; without it, they are notes for an AI or a music model.
- **Variations** (the image change skill): select an area and pick from 8 styled versions, or ask the AI to redraw it.
- **TOOLBLUEPRINT.md:** every skill mapped to the function that runs it.

## Done in round 3
- **Link action (chain):** `link` drives a property from another layer, with a delay, so chain reactions ripple. The rebrand's new picture follows the old one's glitch punch.
- **Smart mask:**
  - `key` removes a background colour in one click
  - the Clip pen draws a manual mask
  - the Hole pen fixes small mistakes (`holes`)
  - `maskInvert` inverts a mask
- **Context select (Describe):** measures an object's tight bounds, centre, fill, main axis, stretch and top colours into `objects`.
- **Control:** `warp` pins stretch a still like a vector, keyed over time.
- **Multi select:** Shift while drawing AI select boxes; the request gets `rects`.
- **Smart background:**
  - `bg` tags a layer as background
  - `type: liquid` for liquid shapes
  - `motion` presets: spin, orbit, drift, pulse, sway, bob, parallax, fall, wind
  - comic panels (shape with `stroke`)
- **Ping pong:**
  - a Path pen with smooth curve points
  - motion graph (`ease`, `p` keys), loop or bounce, turn along the path
  - `react`: items come alive (play, show, fall, wind, push, or hits) when the follower passes, and reactions make sounds
- **Smart fade:** a halftone, noise or glitch dissolve via `reveal` keys. The rebrand's old picture now dissolves into the new one.
- **Smart body:** the Bone pen and `rig` with flesh softness. Bends stretch the pixels smoothly around joints (mesh skinning). "Ask AI to fix this pose" sends a rescan request.

## Done in round 4
- **Clean timeline (⛓ linked):** shows only the selected layer and everything linked to it (parents and children, masks, chains, reactions). With nothing selected, it shows only layers that animate.
- **Free canvas:** the wheel zooms around the cursor; drag empty space or middle-drag to pan. F fits the frame again. Off-canvas content stays visible on a dimmed pasteboard.
- **Canvas animate:** `camera.follow` tracks a layer with lag; camera keys with `goto` fly to a layer.
- **Canvas change:** `cuts` instantly show or hide layers and groups, change the background, and add a transition.
- **Camera 3D:** camera `rotX` / `rotY`, plus layer depth `z`, give real parallax and perspective while keeping the 2D style. `d3: true` turns an image into a 3D card with true tilt.
- **3dden:** `views` swap to the drawing for the nearest angle. Right-click > 3dden asks the AI for a missing view in your style.
- **Particles** (snow, leaves, petals, pollen, scrolling trees, tufts and hills, or any image), **cycles** (`swing` / `hop` for runs and walks), and **keyed colours** (`tint`).
- **Demo:** `projects/horse-seasons` is a galloping horse through four seasons, built from shapes, cycles and particles, with generated music.

## Still missing (in priority order)
0. **Edit after drawing:** drag path points and bone joints after they're placed, corner vs curve points on paths, and a reactions picker instead of typed layer ids.
0. **Smart body, next level:** several limbs per layer (bone trees), material stiffness, and an automatic redraw of stretched joints through an image model.
1. **Wipes beyond the iris:** a page slide-down for "CS@uwi", inverted masks, feathered edges.
2. **Reparent without jumping:** keep a layer's on-screen position when its parent changes.
3. **Layered source art.** Export the logo as a PSD with cap, band and bottom as separate layers, and the profile UI with name, bio and picture separate. Carmic imports PSD layers today; this is a content gap, not a code gap.
4. **Procedural effect skills:** lightning arcs, glass shards, hex portals, light sweep, particles (step 4: sparks, dust, snow from any PNG). Each becomes a skill with code. `ai-1` in the rebrand project asks for lightning.
5. **Shape layers with progress:** the loading ring around the picture, plus strokes and arcs.
6. **Per-letter text animation:** letters dropping or popping one by one, and staggered words.
7. **Beat grid:** a BPM setting, snap keys to beats, and a sync check that hits line up with the music (like the old verify markers).
8. **Music skill:** port the darksynth generator (song.js) so an agent can score a video instead of importing one.
9. **Ease editor** (custom curves) and an **audio waveform** in the timeline.
10. **Format morph** (vertical ↔ horizontal), with a position per format for each layer.
11. **Point style:** a carrier object, colliders traced from drawings, and trigger zones (planned step 5).
