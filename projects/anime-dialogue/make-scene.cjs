// Two-person motion-comic dialogue with the fire-spirit character from anime-real: Ember talks to his own shadow self.
// The shadow is the same painted art, mirrored, cooled and given blue fire, so both stay in one style.
const YAML = require('../../node_modules/yaml'), fs = require('fs');
const SRC = 'assets/sheet-cutout.png', K = 1.5, PC = [558, 504]; // portrait crop centre in the sheet
const PW = 1000, PH = 1300, PY = 740; // tall webtoon panels: A above at -PY, B below at +PY, so a close shot fills the 9:16 frame
const CLOSE = 1.47, WIDE = 0.68;
const part = (id, name, crop, o = {}) => ({ id, name, src: SRC, crop, x: Math.round((crop[0] + crop[2] / 2 - PC[0]) * K), y: Math.round((crop[1] + crop[3] / 2 - PC[1]) * K) + 200, scale: K, keys: [], ...o });
const glow = (id, name, x, y, k, o = {}) => ({ id, name, src: 'assets/flare.png', x, y: y + 200, scale: k, blend: 'add', keys: [], ...o });
// One speaker: portrait, two fire spirits and eye glows, inside a group that a panel masks.
const speaker = (g, cool) => {
  const look = cool ? { tint: '#8fa8ff', sat: 0.55, bright: 0.82 } : {};
  const fire = cool ? { hue: 195 } : {};
  return [
    { ...part(`${g}-art`, 'Portrait', [330, 20, 486, 968]), parent: g, x: 23, y: 200, motion: { hop: [4, 0.4, cool ? 0.5 : 0] }, keys: cool ? [{ t: 0, ...look }, { t: 8.5, ...look }, { t: 9.3, tint: '#ffffff', sat: 1, bright: 1, skill: 'the shadow warms: it accepts' }] : [] },
    part(`${g}-fireA`, 'Fire spirit', [580, 25, 110, 175], { parent: g, motion: { pulse: 0.025 }, keys: cool ? [{ t: 0, ...fire }, { t: 8.5, ...fire }, { t: 9.3, hue: 0 }] : [] }),
    part(`${g}-fireB`, 'Fire spirit 2', [688, 95, 72, 130], { parent: g, motion: { pulse: 0.03 }, keys: cool ? [{ t: 0, ...fire }, { t: 8.5, ...fire }, { t: 9.3, hue: 0 }] : [] }),
    glow(`${g}-glow`, 'Spirit glow', 115, -588, 0.26, { parent: g, opacity: 0.55, motion: { pulse: 0.1 }, keys: cool ? [{ t: 0, tint: '#7af4ff' }, { t: 8.5, tint: '#7af4ff' }, { t: 9.3, tint: '#ffffff' }] : [] }),
    glow(`${g}-eyeL`, 'Eye glow', 9, -211, 0.13, { parent: g, opacity: 0.3, tint: cool ? '#7af4ff' : undefined }),
    glow(`${g}-eyeR`, 'Eye glow 2', 209, -148, 0.13, { parent: g, opacity: 0.3, tint: cool ? '#7af4ff' : undefined }),
  ];
};
const bubble = (id, text, x, y, t0, t1, o = {}) => ({ id, name: `Bubble: ${text.slice(0, 18)}`, type: 'text', text, x, y, size: 52, wrap: 560, cps: 20, typeAt: t0 + 0.25,
  keys: [{ t: t0, scale: 0, opacity: 1 }, { t: t0 + 0.25, scale: 1, ease: 'back', sfx: 'tick' }, { t: t1 - 0.2, scale: 1, opacity: 1 }, { t: t1, scale: 0.9, opacity: 0 }], ...o });
const panel = (id, y) => ({ id, name: id, type: 'shape', w: PW, h: PH, x: 0, y, color: 'none', stroke: 12, strokeColor: '#f2e6d8', keys: [] });
// shot / reverse shot: hold on the speaker with a slow push in, then a quick 0.3s whip to the other panel
const A = (t, zoom = CLOSE, o = {}) => ({ t, y: -PY, zoom, ...o }), B = (t, zoom = CLOSE, o = {}) => ({ t, y: PY, zoom, ...o });
const s = {
  carmic: 1, name: 'anime-dialogue', fps: 30, duration: 12, format: 'vertical', background: '#0b0608',
  skill: 'Two-panel motion-comic dialogue: Ember (fire spirit) and his shadow self. Same painted character; the shadow is mirrored, cooled and has blue fire until it accepts him and warms.',
  music: { bpm: 112, root: 'D', vol: 0.65 },
  cues: [{ t: 0, kind: 'calm', skill: 'quiet tension' }, { t: 2.9, kind: 'build', skill: 'the shadow speaks, cold' }, { t: 5.9, kind: 'drop', skill: 'Ember\'s offer' }, { t: 8.6, kind: 'hit', skill: 'the shadow warms' }, { t: 9, kind: 'calm', skill: 'resolve' }, { t: 11.8, kind: 'end' }],
  effects: [{ id: 'flare', name: 'Eye flare', kind: 'flash', amount: 0.8, dur: 0.6 }, { id: 'quake', name: 'Quake', kind: 'shake', amount: 0.8, dur: 0.5 }, { id: 'cold', name: 'Cold double', kind: 'doubling', amount: 1, dur: 0.8 }, { id: 'warm', name: 'Warm flash', kind: 'flash', amount: 0.6, dur: 0.7 }],
  notes: [
    { t: 0.8, dur: 1.9, skill: 'Beat 1: Ember greets his shadow, calm but wary', layers: ['ember', 'b1'] },
    { t: 2.9, dur: 2.7, skill: 'Beat 2: the shadow answers coldly. Blue fire, cold doubling', layers: ['shadow', 'b2'] },
    { t: 5.9, dur: 2, skill: 'Beat 3: Ember makes his offer. Eyes flare, the camera punches', layers: ['ember', 'b3'] },
    { t: 8.1, dur: 2.3, skill: 'Beat 4: the shadow accepts and its blue fire warms to orange', layers: ['shadow', 'b4'] },
    { t: 10.4, dur: 1.6, skill: 'Ending: pull back to both panels, title card', layers: ['title'] },
  ],
  camera: { keys: [{ t: 0, y: 0, zoom: WIDE }, A(0.8), A(2.6, 1.55), B(2.9, CLOSE, { use: [{ node: 'cold', dur: 0.8 }] }), B(5.6, 1.55),
    A(5.9, 1.6, { use: [{ node: 'quake', dur: 0.5 }] }), A(7.8, 1.7), B(8.1), B(10.1, 1.55), { t: 10.6, y: 0, zoom: WIDE }, { t: 12, y: 0, zoom: WIDE * 1.04 }] },
  layers: [
    { id: 'skyA', name: 'Fire panel', type: 'rect', w: PW, h: PH, x: 0, y: -PY, color: '#6a1a12', color2: '#1a0506', lock: true, keys: [] },
    { id: 'skyB', name: 'Cold panel', type: 'rect', w: PW, h: PH, x: 0, y: PY, color: '#122a5a', color2: '#050a18', lock: true, keys: [{ t: 0, tint: '#ffffff' }, { t: 8.5, tint: '#ffffff' }, { t: 9.3, tint: '#ff9a6a' }] },
    { id: 'maskA', name: 'Panel A mask', type: 'shape', w: PW, h: PH, x: 0, y: -PY, keys: [] },
    { id: 'maskB', name: 'Panel B mask', type: 'shape', w: PW, h: PH, x: 0, y: PY, keys: [] },
    { id: 'embersA', name: 'Embers', type: 'particles', shape: 'dot', count: 50, area: [PW, PH], y: -PY, vel: [-20, -120], size: [3, 7], colors: ['#ffd27a', '#ff7a2f'], blend: 'add', mask: 'maskA', keys: [] },
    { id: 'sparksB', name: 'Cold sparks', type: 'particles', shape: 'flake', count: 50, area: [PW, PH], y: PY, vel: [20, 60], size: [5, 11], colors: ['#bfe3ff'], mask: 'maskB', keys: [] },
    // the face sits about 60px left of the group origin, so x 60 centres it; y puts the head under the bubble
    { id: 'ember', name: 'Ember', type: 'group', x: 60, y: -PY + 200, mask: 'maskA', keys: [{ t: 0.8, rot: 0 }, { t: 1.4, rot: -1.2 }, { t: 2.2, rot: 0 }, { t: 5.9, rot: 0, use: [{ node: 'flare', dur: 0.6 }] }, { t: 6.6, rot: -1.5 }, { t: 7.5, rot: 0 }] },
    ...speaker('ember', false),
    { id: 'shadow', name: 'Shadow', type: 'group', x: -60, y: PY + 200, flipX: true, mask: 'maskB', keys: [{ t: 2.9, rot: 0 }, { t: 3.8, rot: 1.2 }, { t: 5, rot: 0 }, { t: 8.6, rot: 0, use: [{ node: 'warm', dur: 0.7 }] }, { t: 9.4, rot: 1 }] },
    ...speaker('shadow', true),
    panel('borderA', -PY), panel('borderB', PY),
    bubble('b1', 'You came back.', -130, -PY - 500, 0.8, 2.7, { tail: 'right' }),
    bubble('b2', "I never left. I'm the part of you that burns cold.", 30, PY - 470, 2.9, 5.6, { bubbleColor: '#d6e2ff' }),
    bubble('b3', 'Then burn with me.', -130, -PY - 500, 5.9, 7.9, { tail: 'right' }),
    bubble('b4', '...Together, then.', 130, PY - 500, 8.1, 10.4, { bubbleColor: '#d6e2ff' }),
    { id: 'title', name: 'Title', type: 'text', text: 'EMBER & ASH', font: 'Space Mono', size: 96, color: '#ffb347', bubble: false, x: 0, y: 0, cps: 14, typeAt: 10.6, decode: true, keys: [] },
  ],
};
// the glows on each speaker flare when he speaks his big line
for (const l of s.layers) if (/-eye[LR]$/.test(l.id)) l.keys = l.id.startsWith('ember') ? [{ t: 0, opacity: 0.3, scale: 0.13 }, { t: 5.85, opacity: 0.3, scale: 0.13 }, { t: 5.95, opacity: 1, scale: 0.24 }, { t: 7, opacity: 0.45, scale: 0.15 }] : [{ t: 0, opacity: 0.3, tint: '#7af4ff' }, { t: 8.5, opacity: 0.3, tint: '#7af4ff' }, { t: 9.3, opacity: 0.6, tint: '#ffffff' }];
fs.writeFileSync(__dirname + '/scene.yaml', YAML.stringify(s));
console.log(s.layers.length + ' layers');
