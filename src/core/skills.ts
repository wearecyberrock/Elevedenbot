// Every Carmic tool is a skill: an id, what it does, how to write it in scene.yaml, and the code that runs it.
// The dev server generates SKILLS.md (for using skills) and TOOLBLUEPRINT.md (for changing them) from this list.
import { FX_HITS } from './scene';

export const MOVES = ['smear', 'glitch', 'halftone']; // effects on the line between two keys
export const SFX = ['whoosh', 'hit', 'zap', 'tick', 'glitch', 'riser', 'rumble', 'drone']; // synth sounds
export const CUE_KINDS = ['calm', 'build', 'drop', 'breath', 'hit', 'end']; // music cue points
export const FX_SOUND: Record<string, string> = { glitch: 'glitch', punch: 'hit', shake: 'rumble', flash: 'zap', doubling: 'whoosh' };

type Skill = { id: string; kind: string; desc: string; yaml: string; code: string };
const HIT_DESC: Record<string, string> = {
  glitch: 'Slice glitch burst.', doubling: 'Red/cyan doubling burst.', flash: 'White flash.', shake: 'Shake.', punch: 'Quick scale (camera: zoom) punch.',
};
const SFX_DESC: Record<string, string> = {
  whoosh: 'Air whoosh that builds into its time.', hit: 'Deep impact.', zap: 'Electric zap.', tick: 'UI tick.', glitch: 'Digital glitch blips.',
  riser: 'Noise riser ending at its time (dur = length).', rumble: 'Low rumble.', drone: 'Dark ambient drone (dur = length).',
};
const CUE_DESC: Record<string, string> = {
  calm: 'Pad and soft arp.', build: 'Kick, hats, bass on the beat, a riser into the next cue.', drop: 'Full beat: kick, snare, 8th bass, 16th arp, impact.',
  breath: 'Silence until the next cue.', hit: 'One impact, the groove carries on.', end: 'Music stops.',
};
const STYLE = 'Layer style (always on)', HIT = 'Hit effect (key fx: a burst around that key; on camera keys it is the transition)';
const MOVE = 'Move effect (on the connection line into a key: swells mid-move)', TYPE = 'Layer type', OPT = 'Layer option';
const SHADER = 'src/fx.ts: fragment shader, set by applyFx()';
export const SKILLS: Skill[] = [
  { id: 'halftone', kind: STYLE, desc: 'Ben-Day dots in the shadows, the Spider-Verse print look.', yaml: 'fx: { halftone: 0.8, dot: 9 }', code: `${SHADER} (uHalftone, uDot)` },
  { id: 'doubling', kind: STYLE, desc: 'Red/cyan colour doubling, used instead of blur.', yaml: 'fx: { doubling: 6 }', code: `${SHADER} (uSplit)` },
  { id: 'glitch', kind: STYLE, desc: 'Slice glitches on random frames.', yaml: 'fx: { glitch: 0.3 }', code: `${SHADER} (uGlitch)` },
  { id: 'float', kind: STYLE, desc: 'Slow bob and sway for idle things.', yaml: 'fx: { float: 16 }', code: 'src/main.ts: draw() (fx.float)' },
  { id: 'twos', kind: STYLE, desc: 'Animate at 12 fps (on twos) for a hand-drawn feel.', yaml: 'fx: { twos: true }', code: 'src/main.ts: draw() (lt = floor(t*12)/12)' },
  ...FX_HITS.map((f) => ({ id: 'hit:' + f, kind: HIT, desc: `${HIT_DESC[f]} Auto sound: ${FX_SOUND[f]}.`, yaml: `{ t: 2, fx: ${f} }`,
    code: `src/fx.ts: hitsAt() + applyFx(); src/main.ts: draw()${f === 'shake' || f === 'punch' ? ' (moves the layer / camera)' : ''}; sound: src/sound.ts FX_SOUND` })),
  ...MOVES.map((m) => ({ id: 'move:' + m, kind: MOVE, desc: { smear: 'Colour-doubling smear.', glitch: 'Glitch while travelling.', halftone: 'Halftone pulse.' }[m]!,
    yaml: `{ t: 2, x: 0, move: ${m} }`, code: 'src/fx.ts: movesAt(); src/main.ts: draw(); auto whoosh in src/sound.ts renderMix()' })),
  ...SFX.map((s) => ({ id: 'sfx:' + s, kind: 'Sound', desc: SFX_DESC[s], yaml: s === 'drone' ? 'sounds: [{ t: 0, sfx: drone, dur: 6, vol: 0.6 }]' : `{ t: 2, sfx: ${s} }  or  sounds: [{ t: 2, sfx: ${s} }]`, code: `src/sound.ts: SYNTHS.${s}` })),
  { id: 'sound:file', kind: 'Sound', desc: "Music or recorded sound. Project `sounds` = environment, layer `sounds` = that layer's sounds. vol per sound, mix per group.", yaml: 'sounds: [{ t: 0, src: assets/music.m4a, vol: 0.9 }]  mix: { env: 1, layer: 1, fx: 0.8, music: 1 }  autoSfx: false', code: 'src/sound.ts: renderMix() play()' },
  { id: 'music', kind: 'Music', desc: 'Generate a darksynth track that follows the music cues. Without `music`, cues are notes for an AI or a music model.', yaml: 'music: { bpm: 120, root: E, vol: 0.8 }', code: 'src/sound.ts: music()' },
  ...CUE_KINDS.map((k) => ({ id: 'cue:' + k, kind: 'Music', desc: `Music cue point. ${CUE_DESC[k]} Its skill says what the music should do there.`, yaml: `cues: [{ t: 8, kind: ${k}, skill: "..." }]`, code: 'src/sound.ts: music()' })),
  { id: 'text', kind: TYPE, desc: 'Speech bubble or plain text. typing (cps, typeAt), counter ({n} with count: [from, to, t0, t1]), decode: scrambles before each letter lands. font: any installed font.', yaml: 'type: text, text: "updating.... {n}%", bubble: false, font: Segoe UI, size: 30, color: "#161823", count: [0, 100, 1, 4]', code: 'src/main.ts: textNode(), fmtText(), draw()' },
  { id: 'rect', kind: TYPE, desc: 'Solid or gradient block: mood overlays, covers.', yaml: 'type: rect, w: 1080, h: 1920, color: "#2a1060", color2: "#070a1f"', code: 'src/main.ts: rectNode()' },
  { id: 'shape', kind: TYPE, desc: 'Polygon, ellipse or box (w, h). Use it visibly, or as a mask (iris wipes, reveals).', yaml: 'type: shape, ellipse: [100, 100], color: "#ffffff"  or  points: [x1, y1, x2, y2, ...]', code: 'src/main.ts: shapeNode()' },
  { id: 'group', kind: TYPE, desc: 'An invisible handle. Parent layers to it to move, scale or style them together.', yaml: 'type: group', code: 'src/main.ts: syncNodes()' },
  { id: 'lightning', kind: TYPE, desc: 'Electric bolts that re-strike every frame: a ring of arcs around a point, or a bolt between two points. Add-blended glow.', yaml: 'type: lightning, ring: 380, bolts: 5, color: "#18c7f2", width: 4  or  points: [x1, y1, x2, y2]', code: 'src/fx.ts: bolt(); src/main.ts: lightningNode(), draw()' },
  { id: 'liquid', kind: TYPE, desc: 'Liquid shapes (like Moho): soft blobs that drift and merge, with a two-colour gradient. Great for backgrounds.', yaml: 'type: liquid, w: 1080, h: 1920, blobs: 7, size: 260, speed: 0.4, color: "#2a1060", color2: "#fe7ab3"', code: 'src/main.ts: liquidNode(), draw(); src/fx.ts: makeLiquid()' },
  { id: 'link', kind: 'Link action (chain)', desc: 'Drive a property from another layer, `delay` seconds later. Chain several (B follows A, C follows B) for chain reactions; mode: add layers it on top instead of replacing.', yaml: 'link: [{ from: old-pfp, prop: rot, to: rot, k: 1, delay: 0.1, mode: add }]', code: 'src/motion.ts: poseAt()' },
  { id: 'path', kind: 'Ping pong', desc: 'Follow a curve through the points. Timing with t and ease, repeat: loop or bounce, orient turns it along the path; `p` keys (0-1) give full motion-graph control. Can be an invisible group.', yaml: 'path: { pts: [x1, y1, x2, y2, x3, y3], t: [0, 3], ease: inOut, repeat: bounce, orient: true }', code: 'src/motion.ts: pathAt(), progress(), poseAt()' },
  { id: 'react', kind: 'Ping pong', desc: 'Items on the list react when this layer comes within radius: play (their keys wait until then), show, fall, wind, push (moves away), or a hit (glitch, doubling, flash, shake, punch).', yaml: 'react: { items: [grass, rock], radius: 220, do: play }', code: 'src/motion.ts: computeTriggers(), reactAt()' },
  { id: 'motion', kind: 'Background and physics', desc: 'Preset movement: spin (deg/s), orbit [r, turns/s], drift [vx, vy], pulse, sway, bob, parallax (0-1), fall (start time, gravity), wind [start, strength].', yaml: 'motion: { spin: 20, parallax: 0.4, fall: 3 }', code: 'src/motion.ts: motionAt(); parallax in src/main.ts draw()' },
  { id: 'bg', kind: 'Background and physics', desc: 'Mark a layer as background (/bg). The summary groups it and the right-click menu offers background skills.', yaml: 'bg: true', code: 'src/main.ts: openMenu(); src/core/scene.ts summary()' },
  { id: 'panel', kind: 'Background and physics', desc: 'Comic panel: a shape with a thick border, used as a mask for the art inside.', yaml: 'type: shape, w: 1000, h: 800, color: none, stroke: 14, strokeColor: "#121212"', code: 'src/main.ts: shapeNode()' },
  { id: 'smartfade', kind: 'Smart fade', desc: 'Dissolve one layer into another through halftone dots, noise or glitch bands: animate `reveal` 1 to 0 on the old one and 0 to 1 on the new one.', yaml: 'fx: { fade: halftone }  keys: [{ t: 6.4, reveal: 1 }, { t: 7, reveal: 0 }]', code: 'src/fx.ts: shader (uReveal, uRevealMode)' },
  { id: 'key', kind: 'Smart mask', desc: 'Remove a background colour in one click (the right-click menu samples the corner). tol = how close, soft = edge softness.', yaml: 'key: { color: "#ffffff", tol: 0.12, soft: 0.06 }', code: 'src/fx.ts: shader (uKey); src/main.ts: openMenu()' },
  { id: 'cutout', kind: 'Smart mask', desc: 'Cut out background: flood-fills the background inward from the image edges and stops at the line art, so white clothes inside the outlines survive. Saves a transparent copy of the image.', yaml: '(right-click an image > Cut out background, or /?p=<name>&do=cutout&layer=<id>)', code: 'src/main.ts: cutoutBg()' },
  { id: 'maskInvert', kind: 'Smart mask', desc: 'Invert a mask: show the layer only outside the mask layer.', yaml: 'mask: iris, maskInvert: true', code: 'src/main.ts: syncNodes() (setMask inverse)' },
  { id: 'holes', kind: 'Smart mask', desc: 'Closer mask: polygons cut out of the clip to fix small mistakes. Draw them with the Hole pen.', yaml: 'holes: [[x1, y1, x2, y2, x3, y3]]', code: 'src/main.ts: syncNodes() (Graphics cut)' },
  { id: 'pen', kind: 'Smart mask', desc: 'Pens: click points on the stage, Enter to finish, Esc to cancel. Clip pen (manual mask), Hole pen, Path pen (ping pong), Bone pen (smart body).', yaml: '(editor tool: right-click > Draw)', code: 'src/main.ts: pen state, commitPen()' },
  { id: 'warp', kind: 'Control', desc: 'Stretch a still image like a vector: a grid of pins you drag on the stage, keyed over time (`pins` morph between keys). The comic-edit "still that moves".', yaml: 'warp: 3  keys: [{ t: 1, pins: [0, 0, 12, -8, ...] }]', code: 'src/motion.ts: warp(); src/main.ts: meshFor(), draw()' },
  { id: 'rig', kind: 'Smart body', desc: 'Bones with flesh: joints in image pixels (the first bone is the anchor), soft = how far the flesh stretches around each bone. Key `bend` (degrees per bone) and the pixels bend smoothly instead of cutting.', yaml: 'rig: { joints: [[120, 300], [200, 300], [320, 310]], soft: 40 }  keys: [{ t: 1, bend: [0, -35] }]', code: 'src/motion.ts: boneWeights(), skin()' },
  { id: 'describe', kind: 'AI', desc: 'Context select: box an object and Carmic measures it (tight bounds, centre, fill, main axis, top colours) into `objects`, so an agent knows its geometry and palette without looking at the image.', yaml: 'objects: [{ id: obj-1, name: logo, layer: emblem, bounds: [x, y, w, h], colours: [...] }]', code: 'src/main.ts: describeAt()' },
  { id: 'multiselect', kind: 'AI', desc: 'Multi select: hold Shift while drawing AI select boxes to mark several parts, then give one instruction for all of them (rects).', yaml: 'ai: [{ rects: [[x, y, w, h], [x, y, w, h]], ask: "..." }]', code: 'src/main.ts: aiRequest() (pendingRects)' },
  { id: 'particles', kind: TYPE, desc: 'Particles: snow, leaves, petals, pollen, or scrolling trees, grass and hills. shape: dot, flake, leaf, petal, tree, tuft, hill, post, or src: any image (draw a snowflake, get snow). Deterministic, wraps around.', yaml: 'type: particles, shape: flake, count: 80, area: [2200, 1200], vel: [-120, 140], sway: 20, spin: 60, size: [6, 14], colors: ["#ffffff"]', code: 'src/main.ts: particlesNode(), shapeTex(), draw()' },
  { id: 'cycle', kind: 'Background and physics', desc: 'Run and walk cycles: swing (turn) and hop (lift) as [amount, cycles per second, phase 0-1]. Give legs different phases for a gallop.', yaml: 'motion: { swing: [30, 2.2, 0.45], hop: [10, 2.2, 0] }', code: 'src/motion.ts: motionAt()' },
  { id: 'recolour', kind: OPT, desc: 'Recolour any full-colour PNG while keeping its shading: hue (degrees), sat (0 = grey), bright. All keyable, so a summer tree can turn autumn (hue -70) and winter (sat 0.2, bright 1.4).', yaml: 'keys: [{ t: 0, hue: 0 }, { t: 3, hue: -70 }, { t: 6, sat: 0.2, bright: 1.4 }]', code: 'src/fx.ts: shader (uHue, uSat, uBright)' },
  { id: 'notes', kind: 'Effect nodes (the web)', desc: 'Skills on the timeline: a note with a start and a length that says what should happen then, wired to the layers it is about. The AI reads them in order.', yaml: 'notes: [{ t: 0.8, dur: 2, skill: "Ember greets his shadow, calm", layers: [ember] }]', code: 'src/main.ts: addNote(), renderTimeline(), drawWeb()' },
  { id: 'search', kind: 'Effect nodes (the web)', desc: 'Search bar (Ctrl+K or /): find any tool or skill by name and run it. Empty, it suggests actions for the selected layer.', yaml: '(editor tool)', code: 'src/main.ts: showPalette(), TOOLS, menuItems()' },
  { id: 'effect-node', kind: 'Effect nodes (the web)', desc: 'A reusable effect (glitch, doubling, flash, shake, punch, halftone) wired to any number of keyframes. Each wire has its own length, drawn as a bar you can drag. summary.md lists every node and wire under "Web".', yaml: 'effects: [{ id: impact, kind: glitch, amount: 1, dur: 0.4 }]  keys: [{ t: 3, use: [{ node: impact, dur: 0.6 }] }]', code: 'src/fx.ts: effectLinks(); src/main.ts: renderTimeline(), drawWeb()' },
  { id: 'squash', kind: OPT, desc: 'Squash and stretch: sx and sy multiply width and height around the pivot. An anime blink is sy 1, then 0.08, then 1 in 0.15 s.', yaml: 'keys: [{ t: 1.55, sy: 1 }, { t: 1.62, sy: 0.08 }, { t: 1.72, sy: 1 }]', code: 'src/main.ts: draw() (sx, sy)' },
  { id: 'tint:keys', kind: OPT, desc: 'Colours morph between keys: key `tint` to change a sky or ground through the seasons.', yaml: 'keys: [{ t: 0, tint: "#9fd8ff" }, { t: 3, tint: "#f0a35e" }]', code: 'src/core/scene.ts: valueAt() (lerpHex)' },
  { id: 'follow', kind: 'Canvas animate', desc: 'The camera follows a layer (with a little lag), even off the canvas. Or a camera key with `goto` flies to wherever a layer is at that moment.', yaml: 'camera: { follow: { layer: horse, lag: 0.25 } }  or  keys: [{ t: 4, goto: bird, zoom: 1.6 }]', code: 'src/main.ts: cam()' },
  { id: 'cuts', kind: 'Canvas change', desc: 'Instantly change the scene: at a time, show some layers or groups, hide others, change the background, with a transition fx.', yaml: 'cuts: [{ t: 4, show: [city], hide: [forest], bg: "#101020", fx: flash }]', code: 'src/main.ts: cutState(), draw()' },
  { id: 'camera:3d', kind: 'Camera 3D', desc: 'Camera connect: rotX tilts and rotY orbits the camera in 3D. Layers with depth (z) shift with real parallax and perspective; 2D style is kept.', yaml: 'camera: { keys: [{ t: 0, rotY: 0 }, { t: 6, rotY: 10 }] }', code: 'src/main.ts: project3d(), draw()' },
  { id: 'layer:3d', kind: 'Camera 3D', desc: 'Layer depth `z` (farther = smaller, slower). d3: true makes an image a 3D card that tilts with rotX / rotY in true perspective.', yaml: 'z: 600  or  d3: true  keys: [{ t: 1, rotY: 35 }]', code: 'src/main.ts: project3d(), card3d() in draw()' },
  { id: '3dden', kind: 'Camera 3D', desc: '3dden: one character, several drawn angles. `views` swaps to the drawing nearest the current angle (layer rotY + camera rotY), so it turns in 3D but stays hand-drawn. Right-click > 3dden asks the AI to draw a missing view (front, 3/4, side, back, bird\'s eye) in your 2D style.', yaml: 'views: [{ at: 0, src: assets/front.png }, { at: 45, src: assets/3q.png }, { at: -45, src: assets/3q.png, flip: true }]', code: 'src/main.ts: pickView() in draw(); openMenu() 3dden' },
  { id: 'parent', kind: OPT, desc: "Attach to another layer (often a group): it moves, scales, rotates and fades with it. x, y become relative to the parent.", yaml: 'parent: logo', code: 'src/main.ts: syncNodes() (child holder inside parent holder)' },
  { id: 'mask', kind: OPT, desc: 'Show this layer only inside another layer (a shape or image). The mask layer itself is not drawn.', yaml: 'mask: iris', code: 'src/main.ts: syncNodes() (holder.mask)' },
  { id: 'clip', kind: OPT, desc: "Cut the layer to a polygon in its own pixels (0,0 = its centre). It moves with the layer, e.g. one plate of a logo.", yaml: 'clip: [-360, -360, 360, -360, 360, -163, -360, 62]', code: 'src/main.ts: syncNodes() (Graphics mask inside the holder)' },
  { id: 'crop', kind: OPT, desc: 'Show only part of an image (source pixels). AI select (empty instruction) and Variations make these.', yaml: 'crop: [x, y, w, h]', code: 'src/main.ts: syncNodes() (Texture frame), cropAt()' },
  { id: 'tint', kind: OPT, desc: 'Multiply the layer by a colour.', yaml: 'tint: "#fe7ab3"', code: 'src/main.ts: draw()' },
  { id: 'blend', kind: OPT, desc: 'Blend mode. screen/add make black vanish (glows, light, black-background logos).', yaml: 'blend: screen', code: 'src/main.ts: syncNodes()' },
  { id: 'flipX', kind: OPT, desc: 'Mirror horizontally.', yaml: 'flipX: true', code: 'src/main.ts: draw()' },
  { id: 'flipY', kind: OPT, desc: 'Mirror vertically.', yaml: 'flipY: true', code: 'src/main.ts: draw()' },
  { id: 'lock', kind: OPT, desc: 'Do not touch: never change it; clicks pass through it.', yaml: 'lock: true', code: 'src/main.ts: layersAt(); summary DO NOT TOUCH' },
  { id: 'camera:shot', kind: 'Camera', desc: 'Frame an area: x, y = its centre, zoom = stage width / area width. ease = move style, fx = transition.', yaml: 'camera: { keys: [{ t: 2, x: 0, y: 300, zoom: 1.6, ease: back, fx: punch }] }', code: 'src/main.ts: frameShot(), draw() (world transform)' },
  { id: 'ai:request', kind: 'AI', desc: 'A box (or layer) the user marked with an instruction. Do it the cheapest way (existing skill > YAML > new code), then set status: done and add a short note.', yaml: 'ai: [{ id: ai-1, t: 2, layer: hero, rect: [x, y, w, h], ask: "...", status: open }]', code: 'src/main.ts: aiRequest(); listed by src/core/scene.ts summary()' },
  { id: 'variations', kind: 'AI', desc: 'Select an area and pick from styled versions (halftone, doubling, Spider-Verse, glitch, tints, mirror). The pick becomes a cropped layer parented to the original. "Ask AI to redraw" makes an AI request instead.', yaml: '(editor tool: Variations button)', code: 'src/main.ts: showVariations(), VARIANTS' },
  { id: 'proof', kind: 'Check', desc: 'Contact sheet of frames for checking a shot cheaply.', yaml: 'open /?p=<name>&do=proof&at=1,2.5,4 then read proof.png', code: 'src/main.ts: proofSheet()' },
  { id: 'export', kind: 'Check', desc: 'MP4 (H.264 + AAC) of the whole project.', yaml: 'open /?p=<name>&do=export', code: 'src/main.ts: exportMp4(); src/sound.ts: encodeAudio()' },
];

export function skillsMd() {
  const kinds = [...new Set(SKILLS.map((s) => s.kind))];
  return '# Carmic skills (auto-generated from src/core/skills.ts)\nEach line: skill id, what it does, how to write it in scene.yaml. Read this, not the code.\n\n' +
    kinds.map((k) => `## ${k}\n` + SKILLS.filter((s) => s.kind === k).map((s) => `- ${s.id}: ${s.desc} \`${s.yaml}\``).join('\n')).join('\n\n') + '\n';
}

export function blueprintMd() {
  return `# Carmic tool blueprint (auto-generated from src/core/skills.ts)

Every skill maps to the one place in the code that runs it. To change a skill, edit that function, then update its line in \`src/core/skills.ts\`. Both docs regenerate when the dev server starts.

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
${SKILLS.map((s) => `| ${s.id} | ${s.kind.split(' (')[0]} | \`${s.yaml.replace(/\|/g, '/')}\` | ${s.code} |`).join('\n')}
`;
}
