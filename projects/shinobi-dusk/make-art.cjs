// Draws the "Shinobi at Dusk" illustration as one SVG per layer (node make-art.js), so each layer can move on its own plane.
// The editor turns them into PNGs in assets/. Original character and setting in a shonen-ninja style.
const fs = require('fs');
fs.mkdirSync(__dirname + '/svg', { recursive: true });
let seed = 7;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const svg = (name, w, h, body, defs = '') =>
  fs.writeFileSync(`${__dirname}/svg/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`);
const poly = (p, fill, extra = '') => `<polygon points="${p.join(' ')}" fill="${fill}" ${extra}/>`;
const glow = (id, d) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${d}"/></filter>`;

// Sky: indigo night into a burning dusk horizon, with stars.
let stars = '';
for (let i = 0; i < 170; i++) { const y = R() * 760; stars += `<circle cx="${(R() * 2400).toFixed(0)}" cy="${y.toFixed(0)}" r="${(0.6 + R() * 1.8).toFixed(1)}" fill="#fff" opacity="${((1 - y / 800) * (0.3 + R() * 0.7)).toFixed(2)}"/>`; }
svg('sky', 2400, 1400, `<rect width="2400" height="1400" fill="url(#g)"/><ellipse cx="1000" cy="1150" rx="1500" ry="420" fill="#ff8a3d" opacity=".35" filter="url(#b)"/>${stars}`,
  `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050720"/><stop offset=".42" stop-color="#26124a"/><stop offset=".66" stop-color="#8e2f5c"/><stop offset=".84" stop-color="#ff6b2c"/><stop offset="1" stop-color="#ffc36b"/></linearGradient>${glow('b', 90)}`);

// Moon: a huge blood-orange disc with craters and a soft halo.
let craters = '';
for (let i = 0; i < 14; i++) { const a = R() * 6.28, r = R() * 230; craters += `<ellipse cx="${(500 + Math.cos(a) * r).toFixed(0)}" cy="${(500 + Math.sin(a) * r).toFixed(0)}" rx="${(14 + R() * 46).toFixed(0)}" ry="${(10 + R() * 34).toFixed(0)}" fill="#b8341f" opacity="${(0.12 + R() * 0.22).toFixed(2)}"/>`; }
svg('moon', 1000, 1000, `<circle cx="500" cy="500" r="490" fill="url(#halo)"/><circle cx="500" cy="500" r="300" fill="url(#disc)"/>${craters}<circle cx="500" cy="500" r="300" fill="none" stroke="#ffe3a0" stroke-width="4" opacity=".5"/>`,
  `<radialGradient id="halo"><stop offset=".55" stop-color="#ff8a3d" stop-opacity=".55"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient>
   <radialGradient id="disc" cx=".42" cy=".38"><stop offset="0" stop-color="#ffe7a8"/><stop offset=".45" stop-color="#ffab4a"/><stop offset=".85" stop-color="#ff6a2c"/><stop offset="1" stop-color="#e2452a"/></radialGradient>`);

// Clouds: long bands lit orange from below-left by the setting sun.
let clouds = '';
for (let b = 0; b < 7; b++) {
  const cy = 80 + b * 55 + R() * 30, x0 = R() * 1700;
  for (let i = 0; i < 6; i++) clouds += `<ellipse cx="${(x0 + i * 90 + R() * 60).toFixed(0)}" cy="${(cy + R() * 20).toFixed(0)}" rx="${(120 + R() * 140).toFixed(0)}" ry="${(16 + R() * 18).toFixed(0)}" fill="url(#cl)"/>`;
}
svg('clouds', 2400, 500, clouds, `<linearGradient id="cl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a2458"/><stop offset=".55" stop-color="#2a133e"/><stop offset="1" stop-color="#ff9a5a"/></linearGradient>`);

// Mountains: two jagged ranges with a moonlit rim.
const range = (base, amp, step) => { const p = [0, 600]; for (let x = 0; x <= 2600; x += step) p.push(x, (base - Math.abs(Math.sin(x * 0.004 + R())) * amp - R() * amp * 0.3).toFixed(0)); p.push(2600, 600); return p; };
const far = range(330, 230, 60), near = range(430, 170, 45);
svg('mountains', 2600, 600, poly(far, '#3a1f5c') + poly(near, '#1d1133') + `<polyline points="${near.slice(2, -2).join(' ')}" fill="none" stroke="#ff8a4d" stroke-width="3" opacity=".55"/>`);

// Village: pagodas and houses with glowing lanterns.
let town = '', lamps = '';
const roof = (x, y, w) => poly([x - w, y + 6, x - w * 0.85, y - 4, x - w * 0.4, y - 22, x + w * 0.4, y - 22, x + w * 0.85, y - 4, x + w, y + 6, x + w * 0.7, y + 2, x - w * 0.7, y + 2], '#120a1e');
for (let i = 0; i < 26; i++) {
  const x = 40 + i * 100 + R() * 40, tiers = R() < 0.25 ? 3 + Math.floor(R() * 2) : 1, base = 470 - R() * 40;
  let y = base, w = 60 + R() * 30;
  for (let k = 0; k < tiers; k++) {
    const h = 40 + R() * 20;
    town += `<rect x="${(x - w * 0.55).toFixed(0)}" y="${(y - h).toFixed(0)}" width="${(w * 1.1).toFixed(0)}" height="${(h + 4).toFixed(0)}" fill="#120a1e"/>` + roof(x, y - h, w);
    if (R() < 0.6) lamps += `<circle cx="${(x - w * 0.3 + R() * w * 0.6).toFixed(0)}" cy="${(y - h * 0.5).toFixed(0)}" r="${(3 + R() * 3).toFixed(1)}" fill="#ffb347"/>`;
    y -= h + 22; w *= 0.78;
  }
  if (tiers > 1) town += `<rect x="${(x - 2).toFixed(0)}" y="${(y - 40).toFixed(0)}" width="4" height="44" fill="#120a1e"/>`;
}
svg('village', 2600, 520, `${town}<rect y="460" width="2600" height="60" fill="#120a1e"/><g filter="url(#lg)">${lamps}</g>${lamps}`, glow('lg', 6));

// Ridge: the foreground roof the shinobi stands on, with an upturned end and a moonlit edge.
const ridgeTop = 'M0,160 Q1300,96 2420,120 Q2520,118 2560,70 Q2575,52 2590,60 Q2582,100 2540,150';
svg('ridge', 2600, 420, `<path d="${ridgeTop} L2600,420 L0,420 Z" fill="#07040d"/><path d="${ridgeTop}" fill="none" stroke="#ff9a5a" stroke-width="4" opacity=".8"/>` +
  Array.from({ length: 40 }, (_, i) => `<path d="M${i * 66},${150 - i * 0.6} l-30,260" stroke="#160c22" stroke-width="10"/>`).join(''));

// Shinobi: an original ninja silhouette, rim-lit orange by the moon (left) and cyan by the orb (right).
const ink = '#06030b', ninja = [
  [362, 222, 318, 180, 365, 186, 342, 128, 392, 160, 398, 98, 428, 152, 468, 104, 462, 165, 512, 152, 478, 198, 492, 226, 470, 236], // spiky hair
  [455, 230, 478, 236, 470, 258, 445, 262], [412, 250, 448, 250, 452, 280, 410, 282], // jaw, neck
  [392, 276, 470, 282, 492, 330, 486, 420, 468, 470, 470, 505, 392, 505, 388, 470, 372, 410, 370, 330], // torso
  [462, 284, 560, 300, 642, 284, 652, 300, 646, 318, 562, 338, 468, 330], // arm reaching for the orb
  [396, 292, 372, 300, 330, 392, 300, 452, 318, 462, 352, 404, 398, 336], // back arm
  [452, 500, 488, 505, 560, 610, 585, 700, 600, 850, 628, 870, 640, 885, 585, 885, 568, 860, 552, 710, 520, 620, 455, 540], // front leg
  [400, 500, 445, 512, 420, 560, 360, 650, 300, 760, 262, 850, 280, 870, 290, 885, 228, 885, 232, 858, 272, 750, 318, 640, 372, 545], // back leg
  [395, 440, 360, 480, 300, 560, 220, 640, 150, 700, 120, 720, 210, 700, 300, 640, 350, 590, 395, 540], // coat tail
  [385, 470, 330, 540, 260, 610, 230, 650, 300, 620, 370, 560],
  [378, 200, 330, 196, 270, 210, 210, 236, 180, 262, 236, 244, 300, 226, 340, 218, 380, 214], // headband tails
  [380, 212, 320, 224, 262, 250, 230, 282, 286, 262, 340, 236],
];
const rim = `<filter id="rim" x="-10%" y="-10%" width="120%" height="120%">
  <feOffset in="SourceAlpha" dx="7" dy="3" result="r"/><feComposite in="SourceAlpha" in2="r" operator="out" result="eL"/>
  <feFlood flood-color="#ff9a4d"/><feComposite in2="eL" operator="in" result="L"/>
  <feOffset in="SourceAlpha" dx="-6" dy="2" result="l"/><feComposite in="SourceAlpha" in2="l" operator="out" result="eR"/>
  <feFlood flood-color="#7af4ff"/><feComposite in2="eR" operator="in" result="Rr"/>
  <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="L"/><feMergeNode in="Rr"/></feMerge></filter>`;
svg('ninja', 700, 900, `<g filter="url(#rim)">${ninja.map((p) => poly(p, ink)).join('')}<circle cx="430" cy="214" r="46" fill="${ink}"/><circle cx="648" cy="300" r="16" fill="${ink}"/></g>` +
  poly([440, 182, 476, 190, 474, 204, 438, 198], '#9aa3b5', 'opacity=".85"') + poly([456, 214, 474, 211, 471, 217, 457, 219], '#bff6ff'), rim);

// Scarf: a long red scarf streaming in the wind; its right end ties at the neck.
svg('scarf', 540, 300, `<path d="M520,40 C430,18 340,72 250,58 S100,36 12,92 L34,126 C118,92 206,124 276,112 S440,82 522,78 Z" fill="#9b1226"/>
  <path d="M520,52 C430,36 350,84 260,76 S120,64 40,108" fill="none" stroke="#5c0915" stroke-width="10" opacity=".7"/>
  <path d="M520,40 C430,18 340,72 250,58 S100,36 12,92" fill="none" stroke="#ff9a5a" stroke-width="3" opacity=".8"/>`);

// Chakra orb: white-hot core, cyan swirl, blue edge, soft glow.
let swirl = '';
for (let i = 0; i < 6; i++) swirl += `<path d="M210,210 m0,-${60 + i * 12} a${60 + i * 12},${60 + i * 12} 0 0,1 ${50 + i * 8},${70 + i * 6}" fill="none" stroke="#e8feff" stroke-width="${6 - i * 0.7}" opacity="${0.9 - i * 0.1}" transform="rotate(${i * 60} 210 210)"/>`;
svg('orb', 420, 420, `<circle cx="210" cy="210" r="205" fill="url(#og)"/><circle cx="210" cy="210" r="110" fill="url(#oc)"/>${swirl}<circle cx="210" cy="210" r="36" fill="#ffffff"/>`,
  `<radialGradient id="og"><stop offset=".45" stop-color="#5ff2ff" stop-opacity=".6"/><stop offset="1" stop-color="#1a6dff" stop-opacity="0"/></radialGradient>
   <radialGradient id="oc"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#8ff7ff"/><stop offset=".85" stop-color="#2aa8ff"/><stop offset="1" stop-color="#1a4dff"/></radialGradient>`);

// Speed lines: anime focus lines from the edges toward a clear centre.
let lines = '';
for (let i = 0; i < 170; i++) {
  const a = R() * Math.PI * 2, r0 = 520 + R() * 260, r1 = 1500, w = 2 + R() * 7, cx = 1200, cy = 700, px = -Math.sin(a), py = Math.cos(a);
  const x0 = cx + Math.cos(a) * r0, y0 = cy + Math.sin(a) * r0 * 0.62, x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1 * 0.62;
  lines += poly([x0, y0, x1 + px * w, y1 + py * w, x1 - px * w, y1 - py * w].map((v) => v.toFixed(0)), '#ffffff', `opacity="${(0.5 + R() * 0.5).toFixed(2)}"`);
}
svg('speedlines', 2400, 1400, lines);
console.log('svg written');
