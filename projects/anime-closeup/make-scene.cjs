// Writes scene.yaml for the anime close-up motion comic (node make-scene.cjs).
const YAML = require('../../node_modules/yaml'), fs = require('fs');
const C = { x: 90, y: -740 }; // full-frame layers inside the "char" group, whose pivot is at the neck
const img = (id, name, o) => ({ id, name, src: `assets/${id}.png`, keys: [], ...o });
const s = {
  carmic: 1, name: 'anime-closeup', fps: 30, duration: 8, format: 'vertical', background: '#000000',
  skill: 'Anime motion-comic close-up of an original character (Kaito): fiery eye, spiky navy hair, fanged grin. Drawn in layers, animated in Carmic: blink, brow furrow, the eye ignites, grin, hair sway, speed lines and a DON impact.',
  music: { bpm: 128, root: 'A', vol: 0.75 },
  cues: [{ t: 0, kind: 'calm', skill: 'held breath' }, { t: 1.2, kind: 'build', skill: 'rising tension' }, { t: 3, kind: 'drop', skill: 'impact: the eye ignites, DON' }, { t: 6.5, kind: 'calm', skill: 'cool hold' }, { t: 7.8, kind: 'end' }],
  camera: { keys: [{ t: 0, x: -60, y: -40, zoom: 1.55 }, { t: 2.8, x: -60, y: -60, zoom: 1.32 }, { t: 3, zoom: 1.4, fx: 'punch' }, { t: 3.6, x: 0, y: 60, zoom: 1.08, rotY: 3 }, { t: 8, x: 20, y: 40, zoom: 1, rotY: -2 }] },
  layers: [
    img('bg', 'Background', { bg: true, lock: true, scale: 1.4, z: 450, fx: { fade: 'noise' }, keys: [{ t: 0, reveal: 0 }, { t: 0.6, reveal: 1 }] }),
    img('flare', 'Flare', { bg: true, x: 200, y: -400, z: 300, scale: 1.3, blend: 'add', motion: { pulse: 0.05 }, keys: [{ t: 0, opacity: 0.7, scale: 1.3 }, { t: 2.95, opacity: 0.7, scale: 1.3 }, { t: 3.05, opacity: 1, scale: 1.8, fx: 'flash' }, { t: 3.8, opacity: 0.8, scale: 1.3 }] }),
    { id: 'char', name: 'Kaito', type: 'group', x: -90, y: 740, fx: { fade: 'halftone' }, motion: { hop: [5, 0.45, 0] }, skill: 'The pivot is at the neck, so the head tilts naturally.',
      keys: [{ t: 0.3, reveal: 0, rot: 0 }, { t: 1.1, reveal: 1 }, { t: 4.5, rot: -1.5 }, { t: 8, rot: 0.5 }] },
    img('hair_back', 'Back hair', { parent: 'char', ...C, motion: { swing: [0.4, 0.5, 0.2] } }),
    img('face', 'Face', { parent: 'char', ...C }),
    img('collar', 'Collar', { parent: 'char', ...C }),
    img('eye', 'Eye', { parent: 'char', x: 30, y: -770, skill: 'Blinks by squashing (sy). At the impact it ignites: redder, brighter, doubled.',
      keys: [{ t: 0, sy: 1, scale: 1, hue: 0, bright: 1 }, { t: 1.55, sy: 1 }, { t: 1.62, sy: 0.08 }, { t: 1.72, sy: 1 }, { t: 2.9, hue: 0, bright: 1, scale: 1 },
        { t: 3.02, hue: -22, bright: 1.35, scale: 1.08, ease: 'back', fx: 'doubling' }, { t: 4, hue: -10, bright: 1.15, scale: 1 }, { t: 5.2, sy: 1 }, { t: 5.27, sy: 0.08 }, { t: 5.37, sy: 1 }] }),
    img('brow', 'Brow', { parent: 'char', x: 5, y: -958, keys: [{ t: 0, y: -958, rot: 0 }, { t: 2.6, y: -958, rot: 0 }, { t: 2.85, y: -944, rot: -3, ease: 'out', skill: 'the brow furrows: he means it' }] }),
    img('mouth', 'Mouth', { parent: 'char', x: 390, y: -270, keys: [{ t: 0, scale: 0.96 }, { t: 2.85, scale: 0.96 }, { t: 3.05, scale: 1.07, ease: 'back', skill: 'the grin widens' }, { t: 4, scale: 1.03 }] }),
    { id: 'bangs-pivot', name: 'Bangs pivot', type: 'group', parent: 'char', x: 90, y: -1280, motion: { swing: [1, 0.55, 0] }, keys: [] },
    img('hair_front', 'Front hair', { parent: 'bangs-pivot', x: 0, y: 540, motion: { swing: [0.3, 1.1, 0.4] } }),
    { id: 'sparkle', name: 'Eye sparkle', type: 'shape', parent: 'char', x: 2, y: -808, points: [0, -70, 12, -12, 70, 0, 12, 12, 0, 70, -12, 12, -70, 0, -12, -12], color: '#ffffff', blend: 'add', motion: { spin: 90 },
      keys: [{ t: 2.95, scale: 0 }, { t: 3.08, scale: 1.2, ease: 'back' }, { t: 3.7, scale: 0 }] },
    img('speedlines', 'Speed lines', { z: -100, scale: 1.5, fx: { doubling: 4 }, keys: [{ t: 0, opacity: 0 }, { t: 2.95, opacity: 0 }, { t: 3, opacity: 1, ease: 'hold', fx: 'glitch' }, { t: 3.7, opacity: 0.5 }, { t: 4.2, opacity: 0 }] }),
    { id: 'don', name: 'DON', type: 'text', text: 'ドン', font: 'Yu Gothic', size: 260, color: '#ffffff', bubble: false, x: 30, y: -520, rot: -10, z: -80, fx: { doubling: 8 },
      keys: [{ t: 2.95, scale: 0, opacity: 1 }, { t: 3.1, scale: 1.1, ease: 'back', fx: 'punch' }, { t: 3.9, scale: 1, opacity: 1 }, { t: 4.3, opacity: 0 }] },
    { id: 'embers', name: 'Embers', type: 'particles', shape: 'dot', count: 60, area: [1500, 2400], vel: [-40, -140], size: [3, 8], colors: ['#ffd27a', '#ff7a2f', '#ffffff'], blend: 'add', z: -150, keys: [] },
    { id: 'name', name: 'Name tag', type: 'text', text: '// KAITO', font: 'Space Mono', size: 44, color: '#ffd27a', bubble: false, x: 240, y: 820, cps: 12, typeAt: 4.2, decode: true, keys: [] },
    img('grain', 'Film grain', { bg: true, lock: true, scale: 1.5, blend: 'multiply', opacity: 0.16 }),
  ],
};
fs.writeFileSync(__dirname + '/scene.yaml', YAML.stringify(s));
console.log(s.layers.length + ' layers');
