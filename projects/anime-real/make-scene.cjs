// Animates a real anime character sheet (assets/sheet.png, cut out with Carmic's Cut out background) as a motion comic.
const YAML = require('../../node_modules/yaml'), fs = require('fs');
const SRC = 'assets/sheet-cutout.png';
// A part of the sheet as its own layer: crop [x, y, w, h] in sheet pixels, placed relative to its group's crop centre at scale k.
const part = (id, name, crop, centre, k, o = {}) => ({ id, name, src: SRC, crop, x: Math.round((crop[0] + crop[2] / 2 - centre[0]) * k), y: Math.round((crop[1] + crop[3] / 2 - centre[1]) * k), scale: k, keys: [], ...o });
const P = { crop: [300, 20, 516, 968], k: 1.9 }, B = { crop: [0, 30, 318, 915], k: 2.2 };
const pc = [P.crop[0] + P.crop[2] / 2, P.crop[1] + P.crop[3] / 2], bc = [B.crop[0] + B.crop[2] / 2, B.crop[1] + B.crop[3] / 2];
const sway = (a) => [0, 0.7, 1.4, 2.1, 2.8, 3.5, 4.2].map((t, i) => ({ t, pins: i % 2 ? [a, 0, a * 0.8, 0, a, 0, 0, 0, 0, 0, 0, 0, -a * 0.6, 2, -a * 0.6, 2, -a * 0.6, 2] : [-a, 0, -a * 0.8, 0, -a, 0, 0, 0, 0, 0, 0, 0, a * 0.6, -2, a * 0.6, -2, a * 0.6, -2] }));
const s = {
  carmic: 1, name: 'anime-real', fps: 30, duration: 8, format: 'vertical', background: '#1a0506',
  skill: 'Motion-comic test on real painted anime art: a fire-spirit character sheet, cut out and split into parts in Carmic.',
  music: { bpm: 120, root: 'D', vol: 0.75 },
  cues: [{ t: 0, kind: 'calm', skill: 'embers and wind' }, { t: 1.4, kind: 'build', skill: 'the spirits stir' }, { t: 2.5, kind: 'drop', skill: 'the eyes flare' }, { t: 4.5, kind: 'hit', skill: 'cut to full body' }, { t: 6.5, kind: 'calm', skill: 'hold' }, { t: 7.8, kind: 'end' }],
  effects: [{ id: 'flare', name: 'Eye flare', kind: 'flash', amount: 0.7, dur: 0.5 }, { id: 'double', name: 'Fire double', kind: 'doubling', amount: 1, dur: 0.7 }, { id: 'quake', name: 'Quake', kind: 'shake', amount: 1, dur: 0.5 }],
  cuts: [{ t: 4.5, show: ['bodyG'], hide: ['portraitG'], fx: 'flash' }],
  camera: { keys: [{ t: 0, x: 120, y: -160, zoom: 1.7 }, { t: 2.3, x: 60, y: -40, zoom: 1.12 }, { t: 2.5, zoom: 1.18, use: [{ node: 'quake', dur: 0.5 }] }, { t: 4.4, x: 40, y: 40, zoom: 1, ease: 'hold' },
    { t: 4.5, x: 200, y: -700, zoom: 1.35, ease: 'hold' }, { t: 7.5, x: 160, y: 480, zoom: 1.1 }, { t: 8, x: 160, y: 450, zoom: 1.08 }] },
  layers: [
    { id: 'bg', name: 'Background', type: 'rect', bg: true, lock: true, w: 1600, h: 2600, color: '#3a0a12', color2: '#0a0306', keys: [] },
    { id: 'liquid', name: 'Fire liquid', type: 'liquid', bg: true, w: 1300, h: 2200, blobs: 6, size: 300, speed: 0.25, color: '#5a0f12', color2: '#ff5a2a', opacity: 0.35, keys: [] },
    { id: 'portraitG', name: 'Portrait', type: 'group', x: 40, y: 60, motion: { hop: [4, 0.4, 0] }, keys: [] },
    { ...part('portrait', 'Portrait art', P.crop, pc, P.k), x: 0, y: 0, parent: 'portraitG', warp: 2, skill: 'Warp pins sway the hair and scarf like wind.',
      keys: [...sway(9), { t: 2.5, use: [{ node: 'double', dur: 0.8 }] }].sort((a, b) => a.t - b.t) },
    part('flameA', 'Fire spirit', [580, 25, 110, 175], pc, P.k, { parent: 'portraitG', motion: { pulse: 0.025 } }),
    part('flameB', 'Fire spirit 2', [688, 95, 72, 130], pc, P.k, { parent: 'portraitG', motion: { pulse: 0.03 } }),
        { id: 'flameGlow', name: 'Spirit glow', src: 'assets/flare.png', parent: 'portraitG', x: 146, y: -744, scale: 0.38, blend: 'add', opacity: 0.55, motion: { pulse: 0.1 }, keys: [] },
    { id: 'flameGlow2', name: 'Spirit glow 2', src: 'assets/flare.png', parent: 'portraitG', x: 315, y: -654, scale: 0.26, blend: 'add', opacity: 0.5, motion: { pulse: 0.12 }, keys: [] },
        { id: 'eyeL', name: 'Eye glow', src: 'assets/flare.png', parent: 'portraitG', x: 9, y: -211, scale: 0.16, blend: 'add', keys: [{ t: 0, opacity: 0.15 }, { t: 2.4, opacity: 0.15 }, { t: 2.5, opacity: 1, scale: 0.26, use: [{ node: 'flare', dur: 0.5 }] }, { t: 3.6, opacity: 0.3, scale: 0.16 }] },
        { id: 'eyeR', name: 'Eye glow 2', src: 'assets/flare.png', parent: 'portraitG', x: 209, y: -148, scale: 0.16, blend: 'add', keys: [{ t: 0, opacity: 0.15 }, { t: 2.4, opacity: 0.15 }, { t: 2.5, opacity: 1, scale: 0.26, use: [{ node: 'flare', dur: 0.5 }] }, { t: 3.6, opacity: 0.3, scale: 0.16 }] },
    { id: 'bodyG', name: 'Full body', type: 'group', x: 230, y: 60, motion: { hop: [3, 0.4, 0.2] }, keys: [] },
    { ...part('body', 'Full body art', B.crop, bc, B.k), x: 0, y: 0, parent: 'bodyG', keys: [{ t: 4.5, use: [{ node: 'double', dur: 0.6 }] }] },
    part('handFlame', 'Hand flame', [32, 80, 72, 120], bc, B.k, { parent: 'bodyG', motion: { bob: 18, pulse: 0.07, swing: [5, 1.5, 0] }, fx: { doubling: 2 } }),
    { id: 'speedlines', name: 'Speed lines', src: 'assets/speedlines.png', z: -100, scale: 1.5, keys: [{ t: 0, opacity: 0 }, { t: 2.45, opacity: 0 }, { t: 2.5, opacity: 0.8, ease: 'hold' }, { t: 3.1, opacity: 0 }, { t: 4.45, opacity: 0 }, { t: 4.5, opacity: 1, ease: 'hold' }, { t: 5.1, opacity: 0 }] },
    { id: 'embers', name: 'Embers', type: 'particles', shape: 'dot', count: 70, area: [1600, 2600], vel: [-30, -150], size: [3, 8], colors: ['#ffd27a', '#ff7a2f', '#ff3d1f'], blend: 'add', z: -120, keys: [] },
    { id: 'title', name: 'Title', type: 'text', text: '// SPIRIT OF EMBERS', font: 'Space Mono', size: 46, color: '#ffb347', bubble: false, x: -60, y: 860, cps: 14, typeAt: 5.6, decode: true, keys: [] },
  ],
};
fs.writeFileSync(__dirname + '/scene.yaml', YAML.stringify(s));
console.log(s.layers.length + ' layers');
