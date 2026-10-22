// Draws an original anime close-up (cel shading, detailed eye, spiky hair) as separate layers for Carmic.
// node make-art.cjs -> svg/*.svg (the editor converts them to assets/*.png). Full-frame layers are 1080x1920;
// eye, brow and mouth sit on small canvases centred on themselves, so they blink, raise and grin around their own middle.
const fs = require('fs');
fs.mkdirSync(__dirname + '/svg', { recursive: true });
let seed = 11;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const LINE = '#2b1410', HAIR_LINE = '#08061a';
const blur = (id, d) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${d}"/></filter>`;
const out = (name, w, h, body, defs) => fs.writeFileSync(`${__dirname}/svg/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`);

// ---------- background: a burning poster sky with rays, halftone and brush strokes ----------
let rays = '';
for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + R() * 0.2, w = 0.04 + R() * 0.05; rays += `<polygon points="700,700 ${700 + Math.cos(a - w) * 2200},${700 + Math.sin(a - w) * 2200} ${700 + Math.cos(a + w) * 2200},${700 + Math.sin(a + w) * 2200}" fill="#fff" opacity="${(0.05 + R() * 0.09).toFixed(2)}"/>`; }
const bgDefs = `<radialGradient id="bgG" cx=".62" cy=".36" r=".95"><stop offset="0" stop-color="#fff1b8"/><stop offset=".16" stop-color="#ffb14a"/><stop offset=".42" stop-color="#ff5a2a"/><stop offset=".72" stop-color="#b3164f"/><stop offset="1" stop-color="#2a0838"/></radialGradient>
  <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r="5" fill="#2a0838"/></pattern>
  <linearGradient id="fadeG" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <mask id="dm"><rect width="1080" height="1920" fill="url(#fadeG)"/></mask>`;
const bg = `<rect width="1080" height="1920" fill="url(#bgG)"/>${rays}<rect width="1080" height="1920" fill="url(#dots)" mask="url(#dm)"/>
  <path d="M-40,1500 C300,1300 700,1380 1120,1120" stroke="#ffd27a" stroke-width="70" fill="none" opacity=".14" stroke-linecap="round"/>
  <path d="M-40,300 C300,420 640,260 1120,380" stroke="#ffe6a8" stroke-width="50" fill="none" opacity=".12" stroke-linecap="round"/>`;
out('bg', 1080, 1920, bg, bgDefs);

// ---------- hair ----------
const hairDefs = `<linearGradient id="hairG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0a22"/><stop offset=".55" stop-color="#1e1848"/><stop offset="1" stop-color="#2e2a6e"/></linearGradient>${blur('hb', 5)}`;
const lock = (rx, ry, tx, ty, w, bend) => {
  const mx = (rx + tx) / 2 + bend, my = (ry + ty) / 2;
  return { shape: `M${rx - w / 2},${ry} Q${mx - w * 0.32},${my} ${tx},${ty} Q${mx + w * 0.32},${my} ${rx + w / 2},${ry} Z`, mid: `M${rx},${ry} Q${mx},${my} ${tx},${ty}`, left: `M${rx - w / 2},${ry} Q${mx - w * 0.32},${my} ${tx},${ty}`, rx, ry };
};
// back hair: the mass above and spiky locks fanning out behind the left side of the face
let backLocks = '';
for (let i = 0; i < 11; i++) { const l = lock(170, 520 + i * 78, -70 - R() * 60, 470 + i * 92 + R() * 50, 120 + R() * 50, 25); backLocks += `<path d="${l.shape}" fill="url(#hairG)" stroke="${HAIR_LINE}" stroke-width="4"/><path d="${l.mid}" stroke="#3a3a8a" stroke-width="2" fill="none" opacity=".5"/>`; }
out('hair_back', 1080, 1920, `<path d="M0,0 L1080,0 L1080,560 L160,620 C70,700 30,1000 50,1400 L0,1400 Z" fill="url(#hairG)"/>${backLocks}`, hairDefs);

// front hair: spiky bangs over the forehead, one lock falling between the eye and the nose
const bangs = [[190, 430, 110, 1160, 150, -40], [300, 420, 255, 840, 170, -30], [420, 410, 385, 770, 170, -20], [540, 400, 520, 705, 160, -10],
  [650, 400, 662, 745, 160, 10], [760, 410, 795, 1010, 150, 30], [870, 420, 935, 805, 170, 30], [990, 430, 1075, 765, 170, 40]].map((b) => lock(...b));
const cap = 'M0,0 L1080,0 L1080,480 C800,446 400,446 120,510 L0,530 Z';
const frontDefs = `${hairDefs}<clipPath id="hc"><path d="${cap}"/>${bangs.map((b) => `<path d="${b.shape}"/>`).join('')}</clipPath>`;
out('hair_front', 1080, 1920,
  `<path d="${cap}" fill="url(#hairG)"/>${bangs.map((b) => `<path d="${b.shape}" fill="url(#hairG)" stroke="${HAIR_LINE}" stroke-width="5"/>`).join('')}
   <g clip-path="url(#hc)"><path d="M60,520 C200,470 330,560 470,500 C610,440 760,540 900,480 C980,450 1040,470 1100,460" stroke="#8fa2ff" stroke-width="26" fill="none" opacity=".5" filter="url(#hb)"/>
   ${bangs.map((b) => `<path d="${b.mid}" stroke="#0a0820" stroke-width="3" fill="none" opacity=".6"/>`).join('')}
   ${Array.from({ length: 16 }, (_, i) => { const x = 30 + i * 68, b = bangs[Math.min(7, Math.floor(i / 2))]; return `<path d="M${x},0 Q${x + 30},260 ${b.rx + (i % 2 ? 30 : -30)},${b.ry + 40}" stroke="#2e2a6e" stroke-width="3" fill="none" opacity=".8"/><path d="M${x + 12},40 Q${x + 40},260 ${b.rx + (i % 2 ? 40 : -20)},${b.ry + 20}" stroke="#6a78e0" stroke-width="2" fill="none" opacity=".35"/>`; }).join('')}</g>
   <path d="${bangs[0].left}" fill="none" stroke="#7af4ff" stroke-width="5" opacity=".75" transform="translate(4,0)"/>`, frontDefs);
// film grain, multiplied over everything so the flat fills feel printed
out('grain', 1080, 1920, `<rect width="1080" height="1920" fill="#fff"/><rect width="1080" height="1920" filter="url(#n)" opacity=".55"/>`,
  `<filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>`);

// ---------- face: warm skin, cel shadows, blush, bandage, cyan rim light ----------
const CONTOUR = 'M170,540 C110,640 88,800 92,930 C98,1090 140,1260 232,1425 C330,1590 520,1765 770,1845';
const faceDefs = `<linearGradient id="skinG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e9a27a"/><stop offset=".2" stop-color="#f6bf98"/><stop offset=".55" stop-color="#f9cfaa"/><stop offset="1" stop-color="#fbd8b6"/></linearGradient>${blur('soft', 14)}${blur('rim', 2)}`;
out('face', 1080, 1920, `
  <path d="M240,1440 C340,1600 560,1780 800,1870 L820,1920 L150,1920 L170,1500 Z" fill="#c47a58"/>
  <path d="M1080,470 L170,540 C110,640 88,800 92,930 C98,1090 140,1260 232,1425 C330,1590 520,1765 770,1845 C900,1885 1010,1895 1080,1895 Z" fill="url(#skinG)"/>
  <path d="M170,540 C110,640 88,800 92,930 C98,1090 140,1260 232,1425 C300,1540 400,1650 520,1730 C430,1620 330,1480 280,1330 C230,1180 215,1000 230,840 C240,720 260,620 300,560 Z" fill="#e09a72" opacity=".85"/>
  <path d="M150,560 L1080,500 L1080,650 L1000,712 L960,650 L900,772 L840,672 L770,1020 L700,650 L620,742 L560,660 L470,722 L400,650 L330,860 L260,640 L200,700 Z" fill="#e09a72" opacity=".9"/>
  <path d="M300,1012 C400,1052 560,1058 680,1012 C560,1046 400,1046 300,1012 Z" fill="#e09a72" opacity=".6"/>
  <ellipse cx="440" cy="1075" rx="120" ry="38" fill="#fff" opacity=".3" filter="url(#soft)"/>
  <ellipse cx="370" cy="1235" rx="150" ry="55" fill="#ff6b6b" opacity=".32" filter="url(#soft)"/>
  ${[300, 345, 390].map((x) => `<path d="M${x},1205 l-28,44" stroke="#d24b4b" stroke-width="5" stroke-linecap="round" opacity=".55"/>`).join('')}
  <path d="M1012,1075 C1002,1150 986,1200 950,1226 L1002,1236 C1032,1200 1046,1150 1050,1100 Z" fill="#b9654a" opacity=".7"/>
  <path d="M955,1236 C975,1246 1000,1246 1015,1238" stroke="${LINE}" stroke-width="4" fill="none" stroke-linecap="round"/>
  <g transform="translate(232,1305) rotate(-18)"><rect x="-96" y="-32" width="192" height="64" rx="14" fill="#f3e7d3" stroke="#a8896a" stroke-width="4"/>
    <rect x="-30" y="-24" width="60" height="48" fill="#e7d5b8"/><path d="M-62,-20 l20,40 M62,-20 l-20,40" stroke="#c9b28f" stroke-width="3"/></g>
  <path d="${CONTOUR}" fill="none" stroke="#7af4ff" stroke-width="6" opacity=".85" transform="translate(9,0)" filter="url(#rim)"/>
  <path d="${CONTOUR}" fill="none" stroke="${LINE}" stroke-width="7" stroke-linecap="round"/>`, faceDefs);

// ---------- collar ----------
const COLLAR = 'M0,1480 C120,1560 260,1640 360,1720 C420,1770 480,1840 520,1920';
out('collar', 1080, 1920, `<path d="${COLLAR} L0,1920 Z" fill="#1b1d3a"/><path d="M0,1560 C140,1640 280,1740 380,1920 L330,1920 C240,1760 120,1660 0,1612 Z" fill="#2a2d58"/>
  <path d="${COLLAR}" fill="none" stroke="#e2263a" stroke-width="16"/><path d="${COLLAR}" fill="none" stroke="${LINE}" stroke-width="5" transform="translate(0,-9)"/>`, '');

// ---------- eye (480x320 canvas, centred on the eye): outer corner on the left ----------
const SCLERA = 'M30,175 C70,95 220,62 420,108 C440,150 420,215 345,248 C250,282 120,268 30,175 Z';
let stria = '';
for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; stria += `<path d="M${258 + Math.cos(a) * 34},${172 + Math.sin(a) * 50} L${258 + Math.cos(a) * 88},${168 + Math.sin(a) * 104}" stroke="#ffd27a" stroke-width="2" opacity=".35"/>`; }
const eyeDefs = `<clipPath id="sc"><path d="${SCLERA}"/></clipPath>
  <linearGradient id="irisG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a0c02"/><stop offset=".35" stop-color="#a43a05"/><stop offset=".7" stop-color="#ff8f1f"/><stop offset="1" stop-color="#ffe066"/></linearGradient>
  <linearGradient id="lidSh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b98aa0" stop-opacity=".8"/><stop offset=".45" stop-color="#b98aa0" stop-opacity="0"/></linearGradient>`;
out('eye', 480, 320, `<path d="${SCLERA}" fill="#fff7f2"/>
  <g clip-path="url(#sc)"><ellipse cx="255" cy="168" rx="96" ry="112" fill="url(#irisG)"/>${stria}
    <ellipse cx="258" cy="172" rx="46" ry="70" fill="none" stroke="#ffb347" stroke-width="5" opacity=".6"/>
    <ellipse cx="258" cy="172" rx="24" ry="52" fill="#160400"/>
    <ellipse cx="255" cy="168" rx="96" ry="112" fill="none" stroke="#2a0802" stroke-width="7"/>
    <rect width="480" height="320" fill="url(#lidSh)"/>
    <ellipse cx="212" cy="122" rx="30" ry="22" fill="#fff" transform="rotate(-20 212 122)"/><circle cx="300" cy="222" r="11" fill="#fff"/>
    <path d="M190,242 C230,262 290,262 320,242" stroke="#ffd27a" stroke-width="5" fill="none" opacity=".7"/></g>
  <path d="M60,212 C140,262 260,278 340,250" stroke="#6a2a1a" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M70,100 C160,40 300,30 410,58" stroke="#8a4a35" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M8,170 C60,62 240,18 440,86 L456,72 L452,100 C250,52 92,96 34,184 Z" fill="#1a0d0a"/>
  <path d="M12,160 L4,120 L38,150 Z M28,136 L24,98 L56,126 Z" fill="#1a0d0a"/>`, eyeDefs);

// ---------- brow (480x160) and mouth (540x260) ----------
out('brow', 480, 160, `<polygon points="20,118 110,78 250,52 400,58 466,84 452,98 330,86 170,100 46,134" fill="#1b1630"/>
  <path d="M110,82 C200,62 320,54 420,64" stroke="#4a4a8a" stroke-width="4" fill="none" opacity=".6"/>`, '');
const LIP = 'M18,118 C120,150 270,152 420,124 C470,114 515,100 540,88';
out('mouth', 540, 260, `<clipPath id="mi"><path d="${LIP} L540,150 C470,196 340,226 214,212 C120,200 52,168 18,118 Z"/></clipPath>
  <path d="${LIP} L540,150 C470,196 340,226 214,212 C120,200 52,168 18,118 Z" fill="#4a1414"/>
  <g clip-path="url(#mi)"><ellipse cx="330" cy="198" rx="90" ry="24" fill="#c4505c"/>
    <path d="M36,124 C140,152 300,154 520,104 L522,128 C330,172 150,172 46,144 Z" fill="#fffaf3"/>
    <path d="M210,206 C300,214 400,200 470,176 L470,190 C400,212 300,224 210,214 Z" fill="#f3e6dd"/></g>
  <path d="M150,150 L176,150 L163,190 Z" fill="#fffaf3" stroke="#e8d8cc" stroke-width="2"/>
  <path d="${LIP}" stroke="${LINE}" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M120,236 C220,262 360,250 470,206 C360,240 220,250 120,236 Z" fill="#d98272" opacity=".8"/>
  <path d="M18,118 C8,110 6,100 14,92" stroke="${LINE}" stroke-width="5" fill="none" stroke-linecap="round"/>`, '');

// ---------- flare: a warm lens glow with a starburst ----------
let burst = '';
for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; burst += `<polygon points="450,450 ${450 + Math.cos(a - 0.03) * 440},${450 + Math.sin(a - 0.03) * 440} ${450 + Math.cos(a + 0.03) * 440},${450 + Math.sin(a + 0.03) * 440}" fill="#fff" opacity=".25"/>`; }
out('flare', 900, 900, `<circle cx="450" cy="450" r="440" fill="url(#fl)"/>${burst}`,
  `<radialGradient id="fl"><stop offset="0" stop-color="#ffffff"/><stop offset=".12" stop-color="#ffe7a8"/><stop offset=".4" stop-color="#ffb347" stop-opacity=".35"/><stop offset="1" stop-color="#ff7a2f" stop-opacity="0"/></radialGradient>`);

// ---------- preview: every layer stacked in place, for checking the drawing ----------
const inner = (name) => fs.readFileSync(`${__dirname}/svg/${name}.svg`, 'utf8').replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
const place = { eye: [240, 770], brow: [215, 662], mouth: [570, 1300] };
out('preview', 1080, 1920, ['bg', 'hair_back', 'face', 'collar', 'eye', 'brow', 'mouth', 'hair_front'].map((n) => `<g transform="translate(${(place[n] || [0, 0]).join(',')})"><svg>${inner(n)}</svg></g>`).join(''), '');
console.log('svg written');
