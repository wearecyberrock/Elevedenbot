/* ==========================================================================
   Assimilis Holo Forge (`window.AssimilisHoloStudio`, object type `holo_morph`)
   ONE unified, zero-duplication hologram engine for Assimilis V2:
     - Edge-to-edge Canvas objects with ZERO internal toolbar clutter
     - ONE Left Sidebar Panel (`#worldSidebar` -> `Holo` tab) holds ALL
       controls, animation, visual styles, CAD parameters, live code,
       AI remix, downloads, quick summon, and Saved Creations Vault
     - Modes: 3D World · CAD 3D · Animated Sign · 2D Chart · Code · Media
     - Respects Graphite flat zero-glow mode, prefers-reduced-motion & hidden tabs
   ========================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisHoloStudio) return;

  const CREATIONS_KEY = 'assimilis_holo_creations_v1';
  const activeHandles = new Map();
  const meshCache = new Map();
  let selectedObjId = '';
  let activeRecorder = null;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const jsStr = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  // ---- Color Palettes (Hologram / Art Styles / Graphite Flat) ----
  const CAD_THEMES = {
    hologram:  { c1: [8, 182, 232],   c2: [199, 125, 255], hot: [232, 28, 46],   wire: [92, 229, 245],  flat: false },
    cel:       { c1: [8, 182, 232],   c2: [232, 28, 46],   hot: [255, 210, 63],  wire: [255, 240, 120], flat: false },
    neon:      { c1: [0, 245, 255],   c2: [255, 30, 142],  hot: [255, 230, 0],   wire: [140, 252, 255], flat: false },
    blueprint: { c1: [234, 246, 255], c2: [125, 199, 255], hot: [255, 255, 255], wire: [234, 246, 255], flat: false },
    solid:     { c1: [138, 180, 248], c2: [203, 213, 225], hot: [248, 250, 252], wire: [226, 232, 240], flat: true  },
    graphite:  { c1: [122, 167, 238], c2: [141, 145, 153], hot: [244, 245, 247], wire: [176, 183, 196], flat: true  }
  };

  function isGraphiteTheme() {
    return !!(document.documentElement && document.documentElement.dataset && document.documentElement.dataset.coreTheme === 'graphite');
  }

  function worldPalette(style) {
    if (isGraphiteTheme() || style === 'graphite') {
      return { bg: '#14171d', c1: '#7aa7ee', c2: '#b0b7c4', c3: '#8d9199', grid: 'rgba(176,183,196,0.14)', label: 'GRAPHITE' };
    }
    switch (style) {
      case 'cel':       return { bg: '#0c0814', c1: '#08b6e8', c2: '#e81c2e', c3: '#ffd23f', grid: 'rgba(232,28,46,0.22)', label: 'SPIDER-VERSE CEL' };
      case 'blueprint': return { bg: '#081b36', c1: '#eaf6ff', c2: '#7dc7ff', c3: '#ffffff', grid: 'rgba(125,199,255,0.22)', label: 'BLUEPRINT CAD' };
      case 'solid':     return { bg: '#13161d', c1: '#8ab4f8', c2: '#e2e8f0', c3: '#38bdf8', grid: 'rgba(255,255,255,0.08)', label: 'STUDIO SOLID' };
      case 'neon':      return { bg: '#05040c', c1: '#00f5ff', c2: '#ff1e8e', c3: '#ffe600', grid: 'rgba(0,245,255,0.22)', label: 'CYBER NEON' };
      default:          return { bg: '#050914', c1: '#08b6e8', c2: '#5ce5f5', c3: '#e81c2e', grid: 'rgba(8,182,232,0.20)', label: 'ASSIMILIS HOLOGRAM' };
    }
  }

  function effectiveCadTheme(obj) {
    const docTheme = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.coreTheme) || 'violet';
    if (docTheme === 'graphite') return CAD_THEMES.graphite;
    return CAD_THEMES[obj.holoStyle || 'hologram'] || CAD_THEMES.hologram;
  }

  // ---- 4 Instant Self-Contained 3D Worlds (Zero CDN, 60fps, Downloadable .HTML) ----
  const WORLD_PRESETS = {
    'world-earth':     { name: 'Orbital Holo-Earth',   sub: 'Stark Lab orbital globe · satellites · beacons' },
    'world-cybercity': { name: 'Neon CyberCity',       sub: 'Procedural skyline · neon rain · flying traffic' },
    'world-island':    { name: 'Floating Neon Island', sub: 'Hovering crystal island · fireflies · shards' },
    'world-blackhole': { name: 'Event Horizon',        sub: 'Relativistic accretion disk · gravitational lens' }
  };

  function buildWorldHtml(presetId, opts) {
    const o = opts || {};
    const P = worldPalette(o.style || 'hologram');
    const speed = Number(o.speed != null ? o.speed : 1.0);
    const playing = o.playing !== false;
    const transp = o.transparent !== false;
    const title = (WORLD_PRESETS[presetId] && WORLD_PRESETS[presetId].name) || '3D World';
    const clearBg = transp ? 'X.clearRect(0,0,W,H);' : 'X.fillStyle=P.bg;X.fillRect(0,0,W,H);';
    const hudMarkup = transp ? '' : `<div class="hud"><span class="pill">${esc(title.toUpperCase())}</span><span class="pill">${esc(P.label)} · DRAG ORBIT</span></div>`;

    const head = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} — Assimilis</title><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:${transp ? 'transparent' : P.bg};color:#e8faff;font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;user-select:none}
canvas{display:block;width:100%;height:100%;cursor:grab;background:transparent}canvas:active{cursor:grabbing}
.hud{position:fixed;left:10px;bottom:8px;pointer-events:none;display:flex;gap:6px;opacity:.85}
.pill{padding:2px 7px;border-radius:5px;background:rgba(6,11,22,.72);border:1px solid ${P.c1}66;color:${P.c2};letter-spacing:.07em;font-size:9.5px}
</style></head><body><canvas id="c"></canvas>${hudMarkup}<script>
const C=document.getElementById('c'),X=C.getContext('2d');
let W=1,H=1,D=1,yaw=0.48,pitch=0.28,zoom=1,drag=false,lx=0,ly=0,t=0;
const PLAY=${playing ? 'true' : 'false'},SPD=${speed.toFixed(2)},P=${JSON.stringify(P)};
const RED=matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches;
function resize(){D=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;C.width=W*D;C.height=H*D;X.setTransform(D,0,0,D,0,0);}
resize();addEventListener('resize',resize);
C.addEventListener('pointerdown',e=>{drag=true;lx=e.clientX;ly=e.clientY;try{parent.postMessage({assimilisHoloFocus:1},'*');}catch(_){}});
addEventListener('pointermove',e=>{if(!drag)return;yaw+=(e.clientX-lx)*0.008;pitch=Math.max(-1.1,Math.min(1.1,pitch+(e.clientY-ly)*0.007));lx=e.clientX;ly=e.clientY;});
addEventListener('pointerup',()=>{drag=false;});
C.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(0.55,Math.min(2.2,zoom*(e.deltaY>0?0.93:1.07)));},{passive:false});
function proj(x,y,z,fov){
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const x1=x*cy-z*sy,z1=x*sy+z*cy,y2=y*cp-z1*sp,z2=y*sp+z1*cp;
  const d=(fov||5.2)/(Math.max(0.5,5.8-z2)),sc=Math.min(W,H)*0.22*zoom;
  return {x:W/2+x1*d*sc,y:H/2-y2*d*sc,z:z2};
}
`;

    if (presetId === 'world-cybercity') {
      return head + `
const B=[];for(let i=0;i<50;i++){const gx=(i%9)-4,gz=Math.floor(i/9)-3;if(Math.abs(gx)<0.6&&Math.abs(gz)<0.6)continue;
const h=0.45+((Math.sin(i*12.7)*0.5+0.5)*2.1);B.push({x:gx*0.72+Math.sin(i*3.1)*0.12,z:gz*0.72+Math.cos(i*2.3)*0.12,w:0.24+(i%3)*0.05,h,col:i%3===0?P.c2:(i%5===0?P.c3:P.c1)});}
const cars=Array.from({length:24},(_,i)=>({lane:(i%5)-2,pos:(i*0.37)%7-3.5,dir:i%2?1:-1,y:0.25+(i%4)*0.36,col:i%2?P.c1:P.c3}));
const rain=Array.from({length:70},(_,i)=>({x:(Math.sin(i*19.3)*3.1),z:(Math.cos(i*13.7)*3.1),y:-0.8+((i*0.41)%3.0),v:0.055+(i%5)*0.012}));
function drawBox(b){
  const hw=b.w/2,y0=-0.9,y1=y0+b.h;
  const pts=[[b.x-hw,y0,b.z-hw],[b.x+hw,y0,b.z-hw],[b.x+hw,y0,b.z+hw],[b.x-hw,y0,b.z+hw],[b.x-hw,y1,b.z-hw],[b.x+hw,y1,b.z-hw],[b.x+hw,y1,b.z+hw],[b.x-hw,y1,b.z+hw]].map(p=>proj(p[0],p[1],p[2]));
  const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
  X.fillStyle=P.bg+'88';X.beginPath();X.moveTo(pts[4].x,pts[4].y);X.lineTo(pts[5].x,pts[5].y);X.lineTo(pts[6].x,pts[6].y);X.lineTo(pts[7].x,pts[7].y);X.closePath();X.fill();
  X.strokeStyle=b.col;X.lineWidth=1.15;X.beginPath();edges.forEach(([a,c])=>{X.moveTo(pts[a].x,pts[a].y);X.lineTo(pts[c].x,pts[c].y);});X.stroke();
}
function frame(){if(!document.hidden){if(PLAY&&!RED){t+=0.016*SPD;if(!drag)yaw+=0.0028*SPD;}
${clearBg}
const g=X.createRadialGradient(W/2,H*0.54,12,W/2,H*0.54,Math.min(W,H)*0.44);g.addColorStop(0,P.c1+'1e');g.addColorStop(0.55,P.c3+'08');g.addColorStop(1,'transparent');X.fillStyle=g;X.fillRect(0,0,W,H);
X.strokeStyle=P.grid;X.lineWidth=1;X.beginPath();for(let i=-5;i<=5;i++){const a=proj(i*0.75,-0.9,-3.8),b=proj(i*0.75,-0.9,3.8);X.moveTo(a.x,a.y);X.lineTo(b.x,b.y);const c=proj(-3.8,-0.9,i*0.75),d=proj(3.8,-0.9,i*0.75);X.moveTo(c.x,c.y);X.lineTo(d.x,d.y);}X.stroke();
B.slice().sort((a,b)=>proj(a.x,0,a.z).z-proj(b.x,0,b.z).z).forEach(drawBox);
cars.forEach(c=>{if(PLAY&&!RED)c.pos+=c.dir*0.045*SPD;if(c.pos>3.6)c.pos=-3.6;if(c.pos<-3.6)c.pos=3.6;
const p1=proj(c.pos,c.y,c.lane*0.72),p2=proj(c.pos-c.dir*0.32,c.y,c.lane*0.72);
X.strokeStyle=c.col+'44';X.lineWidth=5;X.beginPath();X.moveTo(p1.x,p1.y);X.lineTo(p2.x,p2.y);X.stroke();
X.strokeStyle=c.col;X.lineWidth=2;X.beginPath();X.moveTo(p1.x,p1.y);X.lineTo(p2.x,p2.y);X.stroke();});
X.strokeStyle=P.c1+'3a';X.lineWidth=1;X.beginPath();rain.forEach(r=>{if(PLAY&&!RED){r.y-=r.v*SPD;if(r.y<-0.9)r.y=2.2;}const p1=proj(r.x,r.y,r.z),p2=proj(r.x,r.y+0.22,r.z);X.moveTo(p1.x,p1.y);X.lineTo(p2.x,p2.y);});X.stroke();}
requestAnimationFrame(frame);}frame();</script></body></html>`;
    }

    if (presetId === 'world-island') {
      return head + `
const verts=[];for(let a=0;a<12;a++){const th=a/12*Math.PI*2,rad=1.65*(0.82+Math.sin(a*2.7)*0.18);verts.push([Math.cos(th)*rad,0.12+Math.sin(a*1.9)*0.08,Math.sin(th)*rad]);}
const shards=Array.from({length:12},(_,i)=>({a:i/12*Math.PI*2,r:2.1+Math.sin(i*3.1)*0.5,y:-0.4+(i%5)*0.26}));
const flies=Array.from({length:44},(_,i)=>({a:i*0.6,r:0.4+(i%9)*0.22,y:0.2+(i%7)*0.25,ph:i*0.9}));
function frame(){if(!document.hidden){if(PLAY&&!RED){t+=0.018*SPD;if(!drag)yaw+=0.004*SPD;}const bob=Math.sin(t*1.2)*0.14;
${clearBg}
const halo=X.createRadialGradient(W/2,H*0.48,10,W/2,H*0.5,Math.min(W,H)*0.45);halo.addColorStop(0,P.c1+'22');halo.addColorStop(0.55,P.c2+'0a');halo.addColorStop(1,'transparent');X.fillStyle=halo;X.fillRect(0,0,W,H);
for(let k=1;k<=4;k++){const rr=(k*0.65+(t*0.35)%0.65);X.strokeStyle=P.c1+(k<3?'44':'1e');X.lineWidth=1;X.beginPath();for(let i=0;i<=32;i++){const a=i/32*Math.PI*2,p=proj(Math.cos(a)*rr,-1.45,Math.sin(a)*rr);i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y);}X.stroke();}
const tip=proj(0,-1.1+bob,0),topPts=verts.map(v=>proj(v[0],v[1]+bob,v[2]));
X.strokeStyle=P.c1;X.lineWidth=1.4;X.fillStyle=P.c1+'1c';X.beginPath();topPts.forEach((p,i)=>i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y));X.closePath();X.fill();X.stroke();
X.beginPath();topPts.forEach(p=>{X.moveTo(p.x,p.y);X.lineTo(tip.x,tip.y);});X.stroke();
const base=proj(0,0.16+bob,0),crown=proj(0,1.15+bob,0);X.strokeStyle=P.c2;X.lineWidth=2.6;X.beginPath();X.moveTo(base.x,base.y);X.lineTo(crown.x,crown.y);X.stroke();
for(let b=0;b<7;b++){const a=b/7*Math.PI*2+t*0.3,br=0.58,mid=proj(Math.cos(a)*br*0.5,0.82+bob,Math.sin(a)*br*0.5),end=proj(Math.cos(a)*br,1.18+Math.sin(b)*0.18+bob,Math.sin(a)*br);
X.strokeStyle=b%2?P.c3:P.c2;X.lineWidth=1.8;X.beginPath();X.moveTo(crown.x,crown.y);X.lineTo(mid.x,mid.y);X.lineTo(end.x,end.y);X.stroke();
X.fillStyle=(b%2?P.c3:P.c1)+'44';X.beginPath();X.arc(end.x,end.y,8,0,Math.PI*2);X.fill();X.fillStyle=b%2?P.c3:P.c1;X.beginPath();X.arc(end.x,end.y,4,0,Math.PI*2);X.fill();}
shards.forEach(s=>{const ang=s.a+t*0.22,p=proj(Math.cos(ang)*s.r,s.y+Math.sin(t+s.a)*0.15,Math.sin(ang)*s.r);X.strokeStyle=P.c1+'aa';X.fillStyle=P.c1+'28';X.lineWidth=1.2;X.beginPath();X.moveTo(p.x,p.y-7);X.lineTo(p.x+6,p.y);X.lineTo(p.x,p.y+9);X.lineTo(p.x-6,p.y);X.closePath();X.fill();X.stroke();});
flies.forEach(f=>{const y=((f.y+t*0.28+f.ph)%1.9),a=f.a+t*0.35,p=proj(Math.cos(a)*f.r,y-0.1+bob,Math.sin(a)*f.r);X.fillStyle=(f.ph%2>1)?P.c3:P.c2;X.beginPath();X.arc(p.x,p.y,2.2,0,Math.PI*2);X.fill();});}
requestAnimationFrame(frame);}frame();</script></body></html>`;
    }

    if (presetId === 'world-blackhole') {
      return head + `
const stars=Array.from({length:110},(_,i)=>{const a=i*2.3999,r=1.35+(i%11)*0.11;return {x:Math.cos(a)*r,y:Math.sin(i*5.1)*0.95,z:Math.sin(a)*r,r:1+(i%3)*0.6};});
const disk=Array.from({length:190},(_,i)=>({a:i*0.35,r:1.08+(i/190)*1.95,spd:0.032/(0.5+(i/190)*1.4),y:Math.sin(i*5.3)*0.06}));
function frame(){if(!document.hidden){if(PLAY&&!RED){t+=0.018*SPD;if(!drag)yaw+=0.0025*SPD;}
${clearBg}
stars.forEach(s=>{const p=proj(s.x,s.y,s.z,4.8);X.fillStyle='rgba(230,245,255,0.52)';X.fillRect(p.x,p.y,s.r,s.r);});
const ctr=proj(0,0,0),rad=Math.min(W,H)*0.145*zoom;
const lg=X.createRadialGradient(ctr.x,ctr.y,rad*0.85,ctr.x,ctr.y,rad*2.5);lg.addColorStop(0,'#000');lg.addColorStop(0.36,P.c3+'bb');lg.addColorStop(0.58,P.c1+'66');lg.addColorStop(1,'transparent');X.fillStyle=lg;X.beginPath();X.arc(ctr.x,ctr.y,rad*2.5,0,Math.PI*2);X.fill();
disk.forEach((d,i)=>{if(PLAY&&!RED)d.a+=d.spd*SPD;const p1=proj(Math.cos(d.a)*d.r,d.y,Math.sin(d.a)*d.r),p2=proj(Math.cos(d.a-0.18)*d.r,d.y,Math.sin(d.a-0.18)*d.r);X.strokeStyle=i%4===0?P.c3:(i%2===0?P.c1:P.c2);X.lineWidth=1.8;X.beginPath();X.moveTo(p1.x,p1.y);X.lineTo(p2.x,p2.y);X.stroke();});
X.fillStyle='#020308';X.beginPath();X.arc(ctr.x,ctr.y,rad,0,Math.PI*2);X.fill();X.strokeStyle=P.c2+'55';X.lineWidth=6;X.stroke();X.strokeStyle=P.c2;X.lineWidth=2;X.stroke();}
requestAnimationFrame(frame);}frame();</script></body></html>`;
    }

    // Default: Orbital Holo-Earth (Stark Lab)
    return head + `
const land=[];for(let i=0;i<560;i++){const u=Math.random()*2-1,th=Math.random()*Math.PI*2,lat=Math.asin(u),lon=th;
const c=Math.sin(lon*2.3+Math.cos(lat*3.1))+Math.cos(lat*2.8-lon*1.4)+0.4*Math.sin(lon*5.2+lat*4.1);
if(c>0.28){const r=1.42;land.push([r*Math.cos(lat)*Math.cos(lon),r*Math.sin(lat),r*Math.cos(lat)*Math.sin(lon),c>1.1?1:0]);}}
const beacons=[[0.6,0.9,0.9,'STARK-LAB'],[-0.9,0.7,0.8,'NYC-HUB'],[1.1,-0.3,0.7,'TOKYO'],[-0.5,-0.9,0.9,'KINGSTON'],[0.2,1.1,-0.8,'LONDON']];
function frame(){if(!document.hidden){if(PLAY&&!RED){t+=0.016*SPD;if(!drag)yaw+=0.0045*SPD;}
${clearBg}
const ctr=proj(0,0,0),R=Math.min(W,H)*0.29*zoom;
const atm=X.createRadialGradient(ctr.x,ctr.y,R*0.45,ctr.x,ctr.y,Math.min(W,H)*0.46);atm.addColorStop(0,P.c1+'24');atm.addColorStop(0.55,P.c2+'10');atm.addColorStop(1,'transparent');X.fillStyle=atm;X.fillRect(0,0,W,H);
for(let k=0;k<3;k++){X.save();X.translate(ctr.x,ctr.y);X.rotate(t*(k%2?0.22:-0.16)+k);X.strokeStyle=k===2?P.c3+'55':P.c1+'44';X.lineWidth=k===0?1.6:1;X.setLineDash(k===0?[42,14,10,14]:[18,10]);X.beginPath();X.arc(0,0,R*(1.18+k*0.14),0,Math.PI*2);X.stroke();X.restore();}
X.setLineDash([]);X.strokeStyle=P.c1+'33';X.lineWidth=1;
for(let lat=-60;lat<=60;lat+=30){const rl=lat*Math.PI/180,y=Math.sin(rl)*1.4,cr=Math.cos(rl)*1.4;X.beginPath();for(let i=0;i<=38;i++){const a=i/38*Math.PI*2,p=proj(Math.cos(a)*cr,y,Math.sin(a)*cr);i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y);}X.stroke();}
for(let m=0;m<12;m++){const lon=m/12*Math.PI;X.beginPath();for(let i=0;i<=38;i++){const a=i/38*Math.PI*2,p=proj(Math.cos(a)*Math.cos(lon)*1.4,Math.sin(a)*1.4,Math.cos(a)*Math.sin(lon)*1.4);i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y);}X.stroke();}
land.forEach(pt=>{const p=proj(pt[0],pt[1],pt[2]);if(p.z<-0.35)return;X.fillStyle=pt[3]?P.c2:P.c1;X.globalAlpha=Math.max(0.18,Math.min(1,(p.z+1.4)/2.4));X.fillRect(p.x-1.3,p.y-1.3,2.6,2.6);});
X.globalAlpha=1;X.strokeStyle=P.c2+'77';X.lineWidth=1.2;X.beginPath();for(let i=0;i<=46;i++){const a=i/46*Math.PI*2,p=proj(Math.cos(a)*1.88,Math.sin(a)*0.65,Math.sin(a)*1.75);i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y);}X.stroke();
const satA=t*1.25,sat=proj(Math.cos(satA)*1.88,Math.sin(satA)*0.65,Math.sin(satA)*1.75);
X.fillStyle=P.c3+'55';X.beginPath();X.arc(sat.x,sat.y,8,0,Math.PI*2);X.fill();X.fillStyle=P.c3;X.beginPath();X.arc(sat.x,sat.y,4,0,Math.PI*2);X.fill();
beacons.forEach((b,idx)=>{const p=proj(b[0],b[1],b[2]);if(p.z<0)return;X.strokeStyle=P.c3;X.lineWidth=1.4;X.beginPath();X.arc(p.x,p.y,3.5+Math.sin(t*4+idx)*2,0,Math.PI*2);X.stroke();X.fillStyle='#eafaff';X.font='600 9.5px ui-monospace,monospace';X.fillText(b[3],p.x+8,p.y+3);});}
requestAnimationFrame(frame);}frame();</script></body></html>`;
  }

  // ---- Animated Sign & Motion-Graphics Studio ----
  function buildSignHtml(cfg) {
    const c = cfg || {};
    const text = String(c.text || 'ASSIMILIS LABS').slice(0, 42);
    const sub = String(c.sub || 'AUTONOMOUS 3D COMMAND').slice(0, 64);
    const style = c.style || 'hologram';
    const motion = c.motion || 'pulse';
    const speed = Number(c.speed != null ? c.speed : 1.0);
    const playing = c.playing !== false;
    const transp = c.transparent !== false;
    const themes = {
      hologram:  { bg: '#050a16', c1: '#08b6e8', c2: '#5ce5f5', c3: '#e81c2e', font: '700 44px ui-monospace,SFMono-Regular,Menlo,monospace' },
      neon:      { bg: '#07030e', c1: '#00f5ff', c2: '#ff1e8e', c3: '#ffe600', font: '900 46px system-ui,-apple-system,sans-serif' },
      cel:       { bg: '#0f0a17', c1: '#08b6e8', c2: '#e81c2e', c3: '#ffe14d', font: '900 46px Impact,system-ui,sans-serif' },
      blueprint: { bg: '#081b36', c1: '#eaf6ff', c2: '#7dc7ff', c3: '#ffffff', font: '700 44px ui-monospace,SFMono-Regular,Menlo,monospace' },
      solid:     { bg: '#13161d', c1: '#8ab4f8', c2: '#e2e8f0', c3: '#38bdf8', font: '800 44px system-ui,-apple-system,sans-serif' },
      graphite:  { bg: '#14171d', c1: '#7aa7ee', c2: '#b0b7c4', c3: '#8d9199', font: '700 44px system-ui,-apple-system,sans-serif' }
    };
    const T = isGraphiteTheme() ? themes.graphite : (themes[style] || themes.hologram);
    const clearBg = transp ? 'X.clearRect(0,0,W,H);' : 'X.fillStyle=T.bg;X.fillRect(0,0,W,H);';
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(text)} — Animated Sign</title><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:${transp ? 'transparent' : T.bg}}canvas{display:block;width:100%;height:100%;background:transparent;cursor:pointer}
</style></head><body><canvas id="c"></canvas><script>
const C=document.getElementById('c'),X=C.getContext('2d');
const TEXT=${JSON.stringify(text)},SUB=${JSON.stringify(sub)},STYLE=${JSON.stringify(style)},MOT=${JSON.stringify(motion)};
const T=${JSON.stringify(T)},PLAY=${playing ? 'true' : 'false'},SPD=${speed.toFixed(2)},TR=${transp ? 'true' : 'false'};
const RED=matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches;
let W=1,H=1,D=1,t=0;
function resize(){D=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;C.width=W*D;C.height=H*D;X.setTransform(D,0,0,D,0,0);}
resize();addEventListener('resize',resize);
C.addEventListener('pointerdown',()=>{try{parent.postMessage({assimilisHoloFocus:1},'*');}catch(_){}});
function frame(){if(!document.hidden){if(PLAY&&!RED)t+=0.025*SPD;
${clearBg}const cx=W/2,cy=H/2;
const bg=X.createRadialGradient(cx,cy,14,cx,cy,Math.min(W,H)*0.45);bg.addColorStop(0,T.c1+'22');bg.addColorStop(0.55,T.c2+'0a');bg.addColorStop(1,'transparent');X.fillStyle=bg;X.fillRect(0,0,W,H);
const fw=Math.min(W*0.86,580),fh=Math.min(H*0.64,210),fx=cx-fw/2,fy=cy-fh/2;
X.save();if(MOT==='tilt'){X.translate(cx,cy);X.transform(1,Math.sin(t)*0.04,Math.cos(t)*0.06,1,0,0);X.translate(-cx,-cy);}
X.fillStyle=T.bg+(TR?'55':'cc');X.fillRect(fx,fy,fw,fh);
X.strokeStyle=T.c1;X.lineWidth=STYLE==='cel'?3:1.8;X.strokeRect(fx,fy,fw,fh);
if(STYLE==='cel'||STYLE==='neon'||MOT==='glitch'){const ox=MOT==='glitch'?(Math.sin(t*19)>0.75?6:2):4;X.strokeStyle=T.c2;X.strokeRect(fx+ox,fy-ox*0.5,fw,fh);}
const b=18;X.strokeStyle=T.c3;X.lineWidth=3;X.beginPath();[[fx,fy,1,1],[fx+fw,fy,-1,1],[fx,fy+fh,1,-1],[fx+fw,fy+fh,-1,-1]].forEach(([x,y,dx,dy])=>{X.moveTo(x+dx*b,y);X.lineTo(x,y);X.lineTo(x,y+dy*b);});X.stroke();
const fSize=Math.max(20,Math.min(54,Math.floor(fw/(Math.max(7,TEXT.length)*0.68))));
X.font=T.font.replace(/\\d+px/,fSize+'px');X.textAlign='center';X.textBaseline='middle';
const wy=MOT==='wave'?Math.sin(t*3)*7:0,gx=(MOT==='glitch'&&Math.sin(t*23)>0.82)?(Math.sin(t*71)*8):0;
X.fillStyle=T.c2;X.fillText(TEXT,cx-3+gx,cy-12+wy);X.fillStyle=T.c1;X.fillText(TEXT,cx+2-gx*0.5,cy-12+wy);X.fillStyle='#ffffff';X.fillText(TEXT,cx,cy-12+wy);
X.font='700 12px ui-monospace,SFMono-Regular,Menlo,monospace';X.fillStyle=T.c2;X.fillText(SUB.toUpperCase(),cx,cy+fh*0.28+wy*0.4);
if(STYLE==='hologram'||MOT==='scanline'){X.save();X.beginPath();X.rect(fx,fy,fw,fh);X.clip();const sy=fy+((t*55)%fh),sg=X.createLinearGradient(0,sy-22,0,sy+22);sg.addColorStop(0,'transparent');sg.addColorStop(0.5,T.c1+'44');sg.addColorStop(1,'transparent');X.fillStyle=sg;X.fillRect(fx,sy-22,fw,44);X.restore();}
X.restore();}
requestAnimationFrame(frame);}frame();</script></body></html>`;
  }

  // ---- Helpers ----
  function getObj(id) {
    return (id && window.AssimilisWorld && window.AssimilisWorld.getObject) ? window.AssimilisWorld.getObject(id) : null;
  }
  function saveWorld() {
    if (window.AssimilisWorld && window.AssimilisWorld.saveWorld) window.AssimilisWorld.saveWorld();
  }
  function toast(msg) {
    if (window.AssimilisWorld && window.AssimilisWorld.toast) window.AssimilisWorld.toast(msg);
  }
  function refreshObjectDom(id) {
    const obj = getObj(id);
    if (!obj) return;
    stopInstance(id);
    const el = document.getElementById('dom-' + id);
    if (el) {
      el.classList.toggle('hs-frameless', obj.frameless !== false);
      const body = el.querySelector('.obj-body');
      if (body) body.innerHTML = buildBodyHtml(obj);
      const titleEl = el.querySelector('.obj-title');
      if (titleEl && obj.title) titleEl.textContent = obj.title;
    }
    mount(obj);
    renderLeftPanel();
  }

  function defaultCadParams(presetId) {
    const C = window.AssimilisCAD;
    const pr = C && C.PRESETS && C.PRESETS[presetId];
    const out = {};
    if (pr && Array.isArray(pr.params)) pr.params.forEach((p) => { out[p.key] = p.val; });
    return out;
  }

  function defaultData(extra) {
    const ex = extra || {};
    const mode = ex.studioTab || ex.forgeKind || 'world';
    const worldPreset = ex.worldPreset || 'world-earth';
    const cadPreset = ex.cadPreset || 'cad-motor';
    const style = ex.holoStyle || ex.forgeStyle || 'hologram';
    const speed = Number(ex.holoSpeed != null ? ex.holoSpeed : (ex.forgeSpeed != null ? ex.forgeSpeed : 1.0));
    const playing = ex.holoPlaying !== false && ex.forgePlaying !== false;
    const frameless = ex.frameless !== undefined ? !!ex.frameless : true;
    const signConfig = Object.assign(
      { text: 'ASSIMILIS LABS', sub: 'ONE-PROMPT 3D COMMAND', style, motion: 'pulse', speed, playing, transparent: frameless },
      ex.signConfig || {}
    );
    let codeSrc = ex.codeSrc || '';
    if (!codeSrc && mode === 'world') codeSrc = buildWorldHtml(worldPreset, { style, speed, playing, transparent: frameless });
    if (!codeSrc && mode === 'sign') codeSrc = buildSignHtml(Object.assign({}, signConfig, { transparent: frameless }));
    return {
      title: ex.title || (mode === 'world' ? (WORLD_PRESETS[worldPreset] || WORLD_PRESETS['world-earth']).name : 'Holo Forge'),
      studioTab: mode, // world | cad | sign | chart2d | code | media
      worldPreset,
      signConfig,
      cadPreset,
      cadParams: ex.cadParams ? Object.assign({}, ex.cadParams) : defaultCadParams(cadPreset),
      cadRecipe: ex.cadRecipe || null,
      cadExplode: typeof ex.cadExplode === 'number' ? ex.cadExplode : 0.2,
      cadClipAxis: ex.cadClipAxis || 'off',
      cadClipVal: typeof ex.cadClipVal === 'number' ? ex.cadClipVal : 0.15,
      cadShowSolid: ex.cadShowSolid !== false,
      cadShowWire: ex.cadShowWire !== false,
      cadShowCallouts: ex.cadShowCallouts !== false,
      cadSelectedPart: ex.cadSelectedPart || '',
      autoSpin: ex.autoSpin !== false,
      holoStyle: style,
      holoSpeed: speed,
      holoPlaying: playing,
      frameless,
      framelessManual: !!ex.framelessManual,
      chart2d: ex.chart2d || { kind: 'bar', title: 'Telemetry', raw: 'Q1,24\nQ2,48\nQ3,76\nQ4,94' },
      codeSrc,
      mediaKind: ex.mediaKind || 'image',
      mediaUrl: ex.mediaUrl || ''
    };
  }

  // ---- Pure Edge-to-Edge Canvas Object Body (ZERO internal toolbars!) ----
  function isSafeMediaUrl(u) {
    const s = String(u || '').trim();
    return /^(https?:\/\/|\/|data:(image|audio|video)\/)/i.test(s);
  }

  function buildBodyHtml(obj) {
    const id = esc(obj.id);
    const idJs = jsStr(obj.id);
    const mode = obj.studioTab || 'world';
    const openAir = obj.frameless !== false;
    let inner = '';

    if (mode === 'cad' || mode === 'graph3d') {
      inner = `<canvas class="hs-canvas" id="hs-cad-cv-${id}"></canvas>`;
    } else if (mode === 'chart2d') {
      const C = window.AssimilisCAD;
      const ch = obj.chart2d || { kind: 'bar', title: obj.title, raw: 'Q1,24\nQ2,48\nQ3,76\nQ4,94' };
      const svg = (C && typeof C.build2DChartSvg === 'function')
        ? C.build2DChartSvg({ kind: ch.kind || 'bar', title: ch.title || obj.title, raw: ch.raw })
        : '<div class="hs-empty">2D Chart engine unavailable</div>';
      inner = `<div class="hs-chart-wrap">${svg}</div>`;
    } else if (mode === 'media') {
      const mk = obj.mediaKind || 'image';
      const u = obj.mediaUrl || '';
      if (!isSafeMediaUrl(u)) {
        inner = `<div class="hs-empty">Paste a Video, Audio, or Image URL in the Left <b>Holo</b> Panel.</div>`;
      } else if (mk === 'video') {
        inner = `<video class="hs-media" src="${esc(u)}" controls playsinline></video>`;
      } else if (mk === 'audio') {
        inner = `<div class="hs-audio-box"><audio src="${esc(u)}" controls></audio></div>`;
      } else {
        inner = `<img class="hs-media" src="${esc(u)}" alt="${esc(obj.title || 'Hologram media')}">`;
      }
    } else {
      // world | sign | code — sandboxed live HTML/Canvas/WebGL frame (strictly allow-scripts only)
      const doc = obj.codeSrc || buildWorldHtml(obj.worldPreset || 'world-earth', {
        style: obj.holoStyle, speed: obj.holoSpeed, playing: obj.holoPlaying, transparent: openAir
      });
      inner = `<iframe class="hs-frame" id="hs-code-frame-${id}" allowtransparency="true" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc(doc)}"></iframe>`;
    }

    const floatGrip = openAir ? `
      <div class="hs-float-grip" data-drag="${id}" title="Drag to move · Click to inspect in Left Panel">
        <span class="hs-fg-dot"></span>
        <span class="hs-fg-name">${esc((obj.title || '3D HOLOGRAM').slice(0, 26))}</span>
        <button type="button" class="hs-fg-btn" onclick="event.stopPropagation();AssimilisHoloStudio.inspectObject('${idJs}',true)">Inspect</button>
        <button type="button" class="hs-fg-btn hs-fg-del" title="Remove hologram from canvas" aria-label="Remove hologram" onclick="event.stopPropagation();AssimilisWorld.deleteObject('${idJs}')">×</button>
      </div>` : '';

    return `<div class="hs-root${openAir ? ' hs-open-air' : ''}" id="hs-root-${id}" data-hs-mode="${esc(mode)}" data-stop-pan="1">${inner}${floatGrip}</div>`;
  }

  // ---- CAD Assembly Cache & WebGL2 + 2D Canvas Renderer ----
  function getAssembly(obj) {
    const C = window.AssimilisCAD;
    if (!C) return null;
    const key = JSON.stringify({ p: obj.cadPreset, pr: obj.cadParams, r: obj.cadRecipe });
    const hit = meshCache.get(obj.id);
    if (hit && hit.key === key) return hit.assembly;
    let asm = null;
    try {
      asm = obj.cadRecipe && C.compileCadRecipe ? C.compileCadRecipe(obj.cadRecipe) : C.buildAssembly(obj.cadPreset || 'cad-motor', obj.cadParams || {});
    } catch (_) { asm = null; }
    if (asm) meshCache.set(obj.id, { key, assembly: asm });
    return asm;
  }

  function stopInstance(id) {
    const h = activeHandles.get(id);
    if (!h) return;
    h.alive = false;
    if (h.raf) cancelAnimationFrame(h.raf);
    if (h.glCad && h.glCad.destroy) { try { h.glCad.destroy(); } catch (_) {} }
    activeHandles.delete(id);
  }

  function mountCad(obj) {
    const cv = document.getElementById('hs-cad-cv-' + obj.id);
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const glCv = document.createElement('canvas');
    const glCad = (window.AssimilisHoloWebGL && window.AssimilisHoloWebGL.createCadRenderer)
      ? window.AssimilisHoloWebGL.createCadRenderer(glCv) : null;

    let yaw = 0.56, pitch = 0.34, zoom = 1.0, dragging = false, lx = 0, ly = 0, t = 0;
    const handle = { alive: true, raf: 0, glCad };
    activeHandles.set(obj.id, handle);

    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.altKey) return;
      dragging = true; lx = e.clientX; ly = e.clientY;
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      inspectObject(obj.id, true);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      yaw += (e.clientX - lx) * 0.009;
      pitch = Math.max(-1.25, Math.min(1.25, pitch + (e.clientY - ly) * 0.008));
      lx = e.clientX; ly = e.clientY;
    });
    const endDrag = () => { dragging = false; };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      zoom = Math.max(0.45, Math.min(2.6, zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    }, { passive: false });

    const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function drawFrame() {
      if (!handle.alive || !document.body.contains(cv)) { stopInstance(obj.id); return; }
      handle.raf = requestAnimationFrame(drawFrame);
      if (document.hidden) return;

      const cur = getObj(obj.id) || obj;
      const r = cv.getBoundingClientRect();
      const w = Math.max(120, Math.round(r.width));
      const h = Math.max(120, Math.round(r.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      }

      if (cur.autoSpin !== false && !dragging && !reduced()) {
        const sp = Number(cur.holoSpeed != null ? cur.holoSpeed : 1.0);
        yaw += 0.0055 * sp;
        t += 0.016 * sp;
      }

      const asm = getAssembly(cur);
      const pal = effectiveCadTheme(cur);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!asm) return;

      let renderedGl = false;
      if (glCad && glCad.isReady && glCad.isReady()) {
        glCad.resize(w, h, dpr);
        renderedGl = glCad.render(asm, {
          colors: pal, yaw, pitch, zoom,
          explode: cur.cadExplode || 0,
          time: t,
          animate: cur.autoSpin !== false && !reduced(),
          showSolid: cur.cadShowSolid !== false,
          showWire: cur.cadShowWire !== false,
          clipEnabled: cur.cadClipAxis && cur.cadClipAxis !== 'off',
          clipAxis: cur.cadClipAxis || 'y',
          clipVal: cur.cadClipVal != null ? cur.cadClipVal : 0.15,
          selectedPartId: cur.cadSelectedPart || ''
        });
        if (renderedGl) ctx.drawImage(glCv, 0, 0, w, h);
      }

      // Clean 2D wireframe fallback if WebGL2 unavailable
      if (!renderedGl) {
        const sc = Math.min(w, h) * 0.28 * zoom;
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
        const ex = cur.cadExplode || 0;
        ctx.strokeStyle = `rgb(${pal.c1[0]},${pal.c1[1]},${pal.c1[2]})`;
        ctx.lineWidth = 1.1;
        (asm.parts || []).forEach((part) => {
          const V = (part.mesh && (part.mesh.verts || part.mesh.V)) || [];
          const E = (part.mesh && (part.mesh.edges || part.mesh.E)) || [];
          const eo = part.explode || [0, 0, 0];
          ctx.beginPath();
          for (let i = 0; i < E.length; i++) {
            const a = V[E[i][0]], b = V[E[i][1]];
            if (!a || !b) continue;
            const pA = [a[0] + eo[0] * ex, a[1] + eo[1] * ex, a[2] + eo[2] * ex];
            const pB = [b[0] + eo[0] * ex, b[1] + eo[1] * ex, b[2] + eo[2] * ex];
            const ax1 = pA[0] * cy - pA[2] * sy, az1 = pA[0] * sy + pA[2] * cy;
            const ay2 = pA[1] * cp - az1 * sp, az2 = pA[1] * sp + az1 * cp;
            const bx1 = pB[0] * cy - pB[2] * sy, bz1 = pB[0] * sy + pB[2] * cy;
            const by2 = pB[1] * cp - bz1 * sp, bz2 = pB[1] * sp + bz1 * cp;
            const da = 4.6 / Math.max(0.8, 5.2 - az2), db = 4.6 / Math.max(0.8, 5.2 - bz2);
            ctx.moveTo(w / 2 + ax1 * da * sc, h / 2 - ay2 * da * sc);
            ctx.lineTo(w / 2 + bx1 * db * sc, h / 2 - by2 * db * sc);
          }
          ctx.stroke();
        });
      }

      // Crisp Breakdown Leader-Line Callouts
      if (cur.cadShowCallouts !== false && asm.parts && asm.parts.length) {
        const sc = Math.min(w, h) * 0.29 * zoom;
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
        const ex = cur.cadExplode || 0;
        const selId = cur.cadSelectedPart || '';
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        asm.parts.slice(0, 6).forEach((p, idx) => {
          const eo = p.explode || [0, 0, 0];
          const px = eo[0] * ex * 0.9, py = eo[1] * ex * 0.9, pz = eo[2] * ex * 0.9;
          const x1 = px * cy - pz * sy, z1 = px * sy + pz * cy;
          const y2 = py * cp - z1 * sp, z2 = py * sp + z1 * cp;
          const d = 4.8 / Math.max(1.0, 5.2 - z2);
          const sx = w / 2 + x1 * d * sc, sy2 = h / 2 - y2 * d * sc;
          const right = idx % 2 === 0;
          const txt = `${String(idx + 1).padStart(2, '0')} ${(p.name || p.id).slice(0, 20).toUpperCase()}`;
          const bw = Math.ceil(ctx.measureText(txt).width) + 12;
          const lx2 = right ? Math.min(w - bw - 6, w * 0.68) : Math.max(8, w * 0.03);
          const ly2 = Math.max(24, Math.min(h - 24, 34 + idx * ((h - 68) / Math.max(1, Math.min(6, asm.parts.length) - 1))));
          const focus = !selId || selId === p.id;
          ctx.globalAlpha = focus ? 0.92 : 0.28;
          ctx.strokeStyle = selId === p.id ? '#e81c2e' : (pal.flat ? '#7aa7ee' : '#08b6e8');
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, sy2);
          ctx.lineTo(right ? lx2 - 6 : lx2 + bw + 4, ly2);
          ctx.stroke();
          ctx.fillStyle = pal.flat ? 'rgba(26,28,34,0.9)' : 'rgba(6,11,22,0.84)';
          ctx.fillRect(lx2, ly2 - 9, bw, 18);
          ctx.strokeRect(lx2, ly2 - 9, bw, 18);
          ctx.fillStyle = pal.flat ? '#e6e9ef' : '#dff8ff';
          ctx.fillText(txt, lx2 + 6, ly2 + 3.5);
        });
        ctx.globalAlpha = 1;
      }
    }
    drawFrame();
  }

  function mount(obj) {
    if (!obj) return;
    stopInstance(obj.id);
    // Seamlessly upgrade legacy saved holograms (unless explicitly framed by the user) to ONE unified Open-Air look
    if (!obj.framelessManual && obj.frameless === false) {
      obj.frameless = true;
      if (obj.studioTab === 'world') {
        obj.codeSrc = buildWorldHtml(obj.worldPreset || 'world-earth', {
          style: obj.holoStyle, speed: obj.holoSpeed, playing: obj.holoPlaying, transparent: true
        });
      } else if (obj.studioTab === 'sign') {
        obj.signConfig = Object.assign({ text: 'ASSIMILIS LABS', sub: 'MOTION STUDIO', motion: 'pulse' }, obj.signConfig || {}, {
          style: obj.holoStyle || 'hologram', speed: obj.holoSpeed != null ? obj.holoSpeed : 1.0, playing: obj.holoPlaying !== false, transparent: true
        });
        obj.codeSrc = buildSignHtml(obj.signConfig);
      }
      const elOld = document.getElementById('dom-' + obj.id);
      if (elOld) {
        const body = elOld.querySelector('.obj-body');
        if (body) body.innerHTML = buildBodyHtml(obj);
      }
      saveWorld();
    } else if (obj.frameless === undefined) {
      obj.frameless = true;
    }
    const el = document.getElementById('dom-' + obj.id);
    if (el) el.classList.toggle('hs-frameless', obj.frameless !== false);
    if (obj.studioTab === 'cad' || obj.studioTab === 'graph3d') {
      mountCad(obj);
    }
  }

  // ---- Saved Creations Library (Permanent in Left Holo Panel) ----
  function loadCreations() {
    try {
      const arr = JSON.parse(localStorage.getItem(CREATIONS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function saveCreations(arr) {
    try { localStorage.setItem(CREATIONS_KEY, JSON.stringify(arr.slice(0, 60))); } catch (_) {}
    renderLeftPanel();
  }
  function saveToLibrary(objId) {
    const obj = getObj(objId || selectedObjId);
    if (!obj) return;
    const list = loadCreations();
    list.unshift({
      id: 'cr_' + Date.now().toString(36),
      title: obj.title || 'Saved Hologram',
      studioTab: obj.studioTab || 'world',
      worldPreset: obj.worldPreset || 'world-earth',
      signConfig: obj.signConfig || null,
      cadPreset: obj.cadPreset || 'cad-motor',
      cadParams: obj.cadParams || {},
      cadRecipe: obj.cadRecipe || null,
      holoStyle: obj.holoStyle || 'hologram',
      frameless: obj.frameless !== false,
      framelessManual: !!obj.framelessManual,
      chart2d: obj.chart2d || null,
      codeSrc: obj.codeSrc || ''
    });
    saveCreations(list);
    toast(`Saved "${obj.title}" to Creations`);
  }
  function spawnFromLibrary(crId) {
    const rec = loadCreations().find((c) => c.id === crId);
    if (!rec) return;
    spawnHolo(Object.assign({ frameless: true }, rec));
  }
  function deleteFromLibrary(crId) {
    saveCreations(loadCreations().filter((c) => c.id !== crId));
  }

  // ---- Unified Spawners (ALL modes default to Open-Air / Transparent) ----
  function spawnHolo(opts) {
    if (!window.AssimilisWorld || !window.AssimilisWorld.spawnObject) return null;
    const o = opts || {};
    const mode = o.studioTab || 'world';
    const created = window.AssimilisWorld.spawnObject('holo_morph', undefined, undefined, Object.assign({
      w: mode === 'sign' ? 620 : (mode === 'cad' ? 560 : 640),
      h: mode === 'sign' ? 340 : 420,
      frameless: true
    }, o));
    if (created && created.id) {
      selectedObjId = created.id;
      setTimeout(() => inspectObject(created.id, true), 50);
    }
    return created;
  }

  function spawnWorld(presetId, style) {
    const meta = WORLD_PRESETS[presetId] || WORLD_PRESETS['world-earth'];
    const st = style || 'hologram';
    return spawnHolo({
      title: meta.name,
      studioTab: 'world',
      worldPreset: presetId,
      holoStyle: st,
      codeSrc: buildWorldHtml(presetId, { style: st, speed: 1.0, playing: true, transparent: true }),
      frameless: true
    });
  }

  function spawnSign(cfg) {
    const sc = Object.assign({ text: 'CYBERROCK LABS', sub: 'STARK LAB MOTION STUDIO', style: 'hologram', motion: 'pulse', speed: 1.0, playing: true, transparent: true }, cfg || {});
    return spawnHolo({
      title: sc.text + ' (Sign)',
      studioTab: 'sign',
      signConfig: sc,
      holoStyle: sc.style,
      codeSrc: buildSignHtml(sc),
      frameless: true
    });
  }

  function spawnCad(presetId, title) {
    return spawnHolo({
      title: title || '3D CAD Model',
      studioTab: 'cad',
      cadPreset: presetId || 'cad-motor',
      holoStyle: 'hologram',
      frameless: true
    });
  }

  function spawnChart(kind, raw) {
    const k = kind || 'bar';
    return spawnHolo({
      title: `2D ${k.toUpperCase()} Chart`,
      studioTab: 'chart2d',
      chart2d: { kind: k, title: `2D ${k.toUpperCase()} Chart`, raw: raw || 'Q1,24\nQ2,48\nQ3,76\nQ4,94' },
      frameless: true
    });
  }

  // ---- Inspect in ONE Left Sidebar Panel (`#worldSidebar` -> `Holo` tab) ----
  function inspectObject(objId, openLeft) {
    const obj = getObj(objId);
    if (!obj || obj.type !== 'holo_morph') return;
    selectedObjId = obj.id;
    renderLeftPanel();
    if (openLeft !== false && window.AssimilisWorld && window.AssimilisWorld.setSidebarTab) {
      window.AssimilisWorld.setSidebarTab('holo', true);
    }
  }

  // ---- Downloads (.HTML / .PNG / .WEBM / .STL / .OBJ / .SVG) ----
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }
  function slug(s) { return String(s || 'assimilis-holo').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'holo'; }

  function getCanvasEl(obj) {
    const root = document.getElementById('dom-' + obj.id);
    if (!root) return null;
    const direct = root.querySelector('canvas');
    if (direct) return direct;
    const ifr = root.querySelector('iframe');
    try { return ifr && (ifr.contentDocument || ifr.contentWindow.document).querySelector('canvas'); } catch (_) { return null; }
  }

  function exportHtml(id) {
    const obj = getObj(id || selectedObjId);
    if (!obj) return;
    let html = obj.codeSrc || '';
    // Standalone .HTML files render over a rich obsidian backdrop when opened directly in a browser tab
    if (obj.studioTab === 'world') {
      html = buildWorldHtml(obj.worldPreset || 'world-earth', {
        style: obj.holoStyle, speed: obj.holoSpeed, playing: obj.holoPlaying, transparent: false
      });
    } else if (obj.studioTab === 'sign') {
      html = buildSignHtml(Object.assign({}, obj.signConfig || { text: obj.title, sub: 'ASSIMILIS MOTION STUDIO', motion: 'pulse' }, {
        style: obj.holoStyle || 'hologram', speed: obj.holoSpeed != null ? obj.holoSpeed : 1.0, playing: obj.holoPlaying !== false, transparent: false
      }));
    } else if (!html) {
      html = buildWorldHtml(obj.worldPreset || 'world-earth', {
        style: obj.holoStyle, speed: obj.holoSpeed, playing: obj.holoPlaying, transparent: false
      });
    }
    downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), slug(obj.title) + '.html');
    toast('Downloaded standalone .HTML');
  }

  function exportPng(id) {
    const obj = getObj(id || selectedObjId);
    const cv = obj && getCanvasEl(obj);
    if (!cv) { toast('PNG capture needs a live 3D/World/Sign canvas'); return; }
    try {
      const a = document.createElement('a');
      a.href = cv.toDataURL('image/png');
      a.download = slug(obj.title) + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('Downloaded .PNG image');
    } catch (_) { toast('Use .HTML export for sandboxed frames'); }
  }

  function exportCad(id, fmt) {
    const obj = getObj(id || selectedObjId);
    const C = window.AssimilisCAD;
    if (!obj || !C) return;
    const asm = getAssembly(obj);
    if (!asm) return;
    const txt = fmt === 'obj' ? C.exportOBJ(asm, obj.cadExplode || 0) : C.exportSTL(asm, obj.cadExplode || 0);
    downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), slug(obj.title) + '.' + fmt);
    toast(`Exported .${fmt.toUpperCase()}`);
  }

  function exportSvg(id) {
    const obj = getObj(id || selectedObjId);
    const C = window.AssimilisCAD;
    if (!obj || !C) return;
    const ch = obj.chart2d || { kind: 'bar', title: obj.title, raw: 'Q1,24\nQ2,48\nQ3,76\nQ4,94' };
    downloadBlob(new Blob([C.build2DChartSvg(ch)], { type: 'image/svg+xml;charset=utf-8' }), slug(obj.title) + '.svg');
    toast('Downloaded .SVG chart');
  }

  function toggleRecordWebm(id) {
    if (activeRecorder && activeRecorder.state === 'recording') { activeRecorder.stop(); return; }
    const obj = getObj(id || selectedObjId);
    const cv = obj && getCanvasEl(obj);
    if (!cv || typeof cv.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      toast('Live .WEBM capture requires an active CAD canvas (use .HTML for sandboxed worlds)'); return;
    }
    try {
      const chunks = [];
      const rec = new MediaRecorder(cv.captureStream(30), { mimeType: 'video/webm' });
      activeRecorder = rec;
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        activeRecorder = null;
        if (chunks.length) { downloadBlob(new Blob(chunks, { type: 'video/webm' }), slug(obj.title) + '.webm'); toast('Saved .WEBM clip'); }
        renderLeftPanel();
      };
      rec.start();
      toast('Recording 5s .WEBM clip…');
      renderLeftPanel();
      setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, 5000);
    } catch (_) { activeRecorder = null; toast('Use .HTML export'); }
  }

  // ---- Live Updates ----
  function syncWorldOrSignDoc(obj) {
    const openAir = obj.frameless !== false;
    if (obj.studioTab === 'world') {
      obj.codeSrc = buildWorldHtml(obj.worldPreset || 'world-earth', {
        style: obj.holoStyle, speed: obj.holoSpeed, playing: obj.holoPlaying, transparent: openAir
      });
    } else if (obj.studioTab === 'sign') {
      obj.signConfig = Object.assign({ text: 'ASSIMILIS LABS', sub: 'MOTION STUDIO', motion: 'pulse' }, obj.signConfig || {}, {
        style: obj.holoStyle || 'hologram', speed: obj.holoSpeed != null ? obj.holoSpeed : 1.0, playing: obj.holoPlaying !== false, transparent: openAir
      });
      obj.codeSrc = buildSignHtml(obj.signConfig);
    }
    const ifr = document.getElementById('hs-code-frame-' + obj.id);
    if (ifr) ifr.srcdoc = obj.codeSrc;
    else refreshObjectDom(obj.id);
    saveWorld();
    renderLeftPanel();
  }

  // ---- Natural-Language One-Prompt Spawner & AI Remix ----
  function matchBuiltIn(raw) {
    const t = String(raw || '').trim();
    const l = t.toLowerCase();
    if (/\b(?:animated\s+)?(?:neon|hologram|holographic|holo|kinetic|glowing|3d|led|cyber|retro|spider[- ]?verse)?\s*sign\b/i.test(t)) {
      const forM = t.match(/\b(?:for|saying|with\s+text|titled?)\s+["']?([^"'\n,]{2,36})["']?/i);
      const qM = t.match(/["']([^"']{2,36})["']/);
      const text = ((qM && qM[1]) || (forM && forM[1].trim()) || 'ASSIMILIS LABS').toUpperCase();
      const style = /\b(spider|cel|comic)\b/i.test(l) ? 'cel' : (/\bneon\b/i.test(l) ? 'neon' : 'hologram');
      const motion = /\bglitch\b/i.test(l) ? 'glitch' : (/\bwave\b/i.test(l) ? 'wave' : (/\btilt\b/i.test(l) ? 'tilt' : 'pulse'));
      return { mode: 'sign', cfg: { text, sub: 'ASSIMILIS MOTION STUDIO', style, motion, speed: 1.0, playing: true } };
    }
    if (/\b(?:holo(?:gram|graphic)?[\s-]?)?(?:3d\s+)?(?:holo(?:gram|graphic)?\s+)?(?:orbital\s+)?(?:earth|globe)\b/i.test(t)) return { mode: 'world', preset: 'world-earth' };
    if (/\b(?:cyber\s*city|cyberpunk\s+(?:city|world|skyline|rooftop)|neon\s+(?:cyberpunk\s+)?(?:city|world|skyline)|3d\s+city|futuristic\s+city)\b/i.test(t)) return { mode: 'world', preset: 'world-cybercity' };
    if (/\b(?:floating\s+(?:neon\s+)?island|neon\s+island|3d\s+island|sky\s+island)\b/i.test(t)) return { mode: 'world', preset: 'world-island' };
    if (/\b(?:black\s*hole|event\s+horizon|accretion\s+disk|3d\s+galaxy|space\s+world)\b/i.test(t)) return { mode: 'world', preset: 'world-blackhole' };
    const cadMap = [
      [/\b(bldc|brushless|electric\s*motor|motor|stator|rotor)\b/i, 'cad-motor', 'BLDC Motor CAD'],
      [/\b(gearbox|planetary\s*gear|gears?|transmission)\b/i, 'cad-gearbox', 'Planetary Gearbox'],
      [/\b(sports?\s*car|supercar|coupe|3d\s*car)\b/i, 'cad-car', 'Sports Car CAD'],
      [/\b(turbine|jet\s*engine|turbofan)\b/i, 'cad-turbine', 'Jet Turbine CAD'],
      [/\b(pcb|circuit\s*board|controller\s*board)\b/i, 'cad-pcb', 'Controller PCB'],
      [/\b(3d\s*surface|surface\s*graph|terrain\s*graph)\b/i, 'cad-surface', '3D Surface Graph'],
      [/\b(3d\s*bar|3d\s*histogram)\b/i, 'cad-bars3d', '3D Bar Matrix']
    ];
    for (let i = 0; i < cadMap.length; i++) if (cadMap[i][0].test(t)) return { mode: 'cad', preset: cadMap[i][1], title: cadMap[i][2] };
    if (/\b(2d\s*(?:bar|line|area|scatter|donut|pie|radar)?\s*chart|bar\s*chart|line\s*chart|radar\s*chart|donut\s*chart)\b/i.test(t)) {
      const km = l.match(/\b(bar|line|area|scatter|donut|radar)\b/);
      const nums = t.match(/-?\d+(?:\.\d+)?/g);
      return { mode: 'chart2d', kind: km ? km[1] : 'bar', raw: (nums && nums.length >= 2) ? nums.slice(0, 12).map((n, i) => `P${i + 1},${n}`).join('\n') : 'Q1,24\nQ2,48\nQ3,76\nQ4,94' };
    }
    return null;
  }

  async function generateAiCode(objId, promptText) {
    try {
      const sys = 'Return ONLY one complete self-contained HTML5 document (<!doctype html>...</html>) with zero external CDN dependencies using pure HTML5 Canvas or WebGL2. Transparent background (html,body,canvas{background:transparent}, clearRect each frame), glowing cyan (#08b6e8) and crimson (#e81c2e) interactive 3D holographic visual with mouse drag orbit and smooth 60fps animation. No prose outside HTML.';
      const res = await fetch('/api/world/models/complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `${sys}\n\nBuild interactive 3D visual/world: ${promptText}` })
      });
      if (!res.ok) return;
      const data = await res.json();
      const m = String(data.text || data.reply || data.content || '').match(/<!doctype html[\s\S]*<\/html>|<html[\s\S]*<\/html>/i);
      if (!m) return;
      const obj = getObj(objId);
      if (!obj) return;
      obj.studioTab = 'code';
      obj.codeSrc = m[0];
      if (!obj.framelessManual) obj.frameless = true;
      saveWorld();
      refreshObjectDom(obj.id);
      toast('AI 3D creation materialized & saved');
    } catch (_) {}
  }

  function handlePrompt(text) {
    const raw = String(text || '').trim();
    if (!raw || !/\b(generate|create|build|make|spawn|show|plot|design|forge|render)\b/i.test(raw)) return '';
    const hit = matchBuiltIn(raw);
    if (hit) {
      if (hit.mode === 'world') { spawnWorld(hit.preset); return `Forged 3D World: ${WORLD_PRESETS[hit.preset].name}`; }
      if (hit.mode === 'sign')  { spawnSign(hit.cfg); return `Forged Animated Sign: "${hit.cfg.text}"`; }
      if (hit.mode === 'cad')   { spawnCad(hit.preset, hit.title); return `Forged 3D CAD: ${hit.title}`; }
      if (hit.mode === 'chart2d') { spawnChart(hit.kind, hit.raw); return `Forged 2D ${hit.kind} Chart`; }
    }
    if (/\b(3d\s+world|3d\s+scene|3d\s+model|3d\s+simulation|hologram\s+of|interactive\s+3d|webgl|three\.?js)\b/i.test(raw)) {
      const label = raw.replace(/^(generate|create|build|make|spawn|forge|render)\s+(a|an|the)?\s*/i, '').slice(0, 36) || 'AI 3D World';
      const obj = spawnWorld('world-earth');
      if (obj) { obj.title = label; generateAiCode(obj.id, raw); }
      return `Forging AI 3D creation "${label}"…`;
    }
    return '';
  }

  function remixObject(id) {
    const obj = getObj(id || selectedObjId);
    const inp = document.getElementById('hsLeftRemixInput');
    const txt = inp ? inp.value.trim() : '';
    if (!obj || !txt) return;
    if (inp) inp.value = '';
    const hit = matchBuiltIn('generate ' + txt);
    if (hit) {
      if (!obj.framelessManual) obj.frameless = true;
      if (hit.mode === 'world') { obj.studioTab = 'world'; obj.worldPreset = hit.preset; obj.title = WORLD_PRESETS[hit.preset].name; syncWorldOrSignDoc(obj); refreshObjectDom(obj.id); return; }
      if (hit.mode === 'sign')  { obj.studioTab = 'sign'; obj.signConfig = hit.cfg; obj.title = hit.cfg.text + ' (Sign)'; syncWorldOrSignDoc(obj); refreshObjectDom(obj.id); return; }
      if (hit.mode === 'cad')   { obj.studioTab = 'cad'; obj.cadPreset = hit.preset; obj.cadRecipe = null; obj.cadSelectedPart = ''; obj.title = hit.title; saveWorld(); refreshObjectDom(obj.id); return; }
      if (hit.mode === 'chart2d') { obj.studioTab = 'chart2d'; obj.chart2d = { kind: hit.kind, title: obj.title, raw: hit.raw }; saveWorld(); refreshObjectDom(obj.id); return; }
    }
    toast('AI Forging interactive code…');
    generateAiCode(obj.id, txt);
  }

  function receivePayload(obj, payload) {
    if (!obj || !payload) return;
    const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (/<!doctype html|<html/i.test(raw)) {
      obj.studioTab = 'code'; obj.codeSrc = raw;
      if (!obj.framelessManual) obj.frameless = true;
      saveWorld(); refreshObjectDom(obj.id);
    } else {
      const hit = matchBuiltIn('generate ' + raw);
      if (hit && hit.mode === 'chart2d') {
        obj.studioTab = 'chart2d'; obj.chart2d = { kind: hit.kind, title: obj.title, raw: hit.raw };
        saveWorld(); refreshObjectDom(obj.id);
      }
    }
  }

  function outputText(obj) {
    if (!obj) return '';
    return obj.codeSrc || JSON.stringify({ title: obj.title, mode: obj.studioTab, cadPreset: obj.cadPreset, worldPreset: obj.worldPreset });
  }

  // ---- ONE Unified Left Sidebar Holo Panel Renderer ----
  function renderLeftPanel() {
    const host = document.getElementById('sidebarHoloPanel');
    const badge = document.getElementById('sidebarHoloCount');
    const list = loadCreations();
    if (badge) {
      badge.textContent = String(list.length);
      badge.classList.toggle('has-items', list.length > 0);
    }
    if (!host) return;

    const obj = getObj(selectedObjId);
    const active = obj && obj.type === 'holo_morph' ? obj : null;
    let inspectorHtml = '';

    if (active) {
      const idJs = jsStr(active.id);
      const mode = active.studioTab || 'world';
      const style = active.holoStyle || 'hologram';
      const playing = mode === 'cad' ? (active.autoSpin !== false) : (active.holoPlaying !== false);
      const speed = Number(active.holoSpeed != null ? active.holoSpeed : 1.0);
      const isRec = !!(activeRecorder && activeRecorder.state === 'recording');

      let modeBody = '';
      if (mode === 'world') {
        modeBody = `
          <div class="aw-holo-k">3D WORLD</div>
          <div class="aw-holo-grid">
            ${Object.entries(WORLD_PRESETS).map(([k, v]) => `<button type="button" class="aw-holo-chip${active.worldPreset === k ? ' on' : ''}" onclick="AssimilisHoloStudio.setWorldPreset('${idJs}','${k}')">${esc(v.name)}</button>`).join('')}
          </div>
          <label class="aw-holo-slider"><span>Speed</span><input type="range" min="0.2" max="3" step="0.1" value="${speed}" oninput="AssimilisHoloStudio.setSpeed('${idJs}',this.value)"><b>${speed.toFixed(1)}×</b></label>`;
      } else if (mode === 'sign') {
        const sc = active.signConfig || { text: active.title, sub: 'STARK LAB', motion: 'pulse' };
        modeBody = `
          <div class="aw-holo-k">SIGN TEXT</div>
          <input class="aw-holo-input" value="${esc(sc.text || '')}" placeholder="Headline…" oninput="AssimilisHoloStudio.setSignField('${idJs}','text',this.value)">
          <input class="aw-holo-input" value="${esc(sc.sub || '')}" placeholder="Subtitle…" oninput="AssimilisHoloStudio.setSignField('${idJs}','sub',this.value)">
          <div class="aw-holo-k">MOTION FX</div>
          <div class="aw-holo-row-btns">
            ${['pulse', 'scanline', 'glitch', 'tilt', 'wave'].map((m) => `<button type="button" class="aw-holo-chip${sc.motion === m ? ' on' : ''}" onclick="AssimilisHoloStudio.setSignField('${idJs}','motion','${m}')">${m}</button>`).join('')}
          </div>
          <label class="aw-holo-slider"><span>Speed</span><input type="range" min="0.2" max="3" step="0.1" value="${speed}" oninput="AssimilisHoloStudio.setSpeed('${idJs}',this.value)"><b>${speed.toFixed(1)}×</b></label>`;
      } else if (mode === 'cad' || mode === 'graph3d') {
        const C = window.AssimilisCAD;
        const presets = (C && C.PRESETS) ? Object.entries(C.PRESETS) : [];
        const curP = C && C.PRESETS && C.PRESETS[active.cadPreset || 'cad-motor'];
        const asm = getAssembly(active);
        const parts = (asm && asm.parts) || [];
        const exPct = Math.round((active.cadExplode || 0) * 100);
        const clipAx = active.cadClipAxis || 'off';
        modeBody = `
          <div class="aw-holo-k">3D CAD MODEL</div>
          <select class="aw-holo-input" onchange="AssimilisHoloStudio.setCadPreset('${idJs}',this.value)">
            ${presets.map(([k, v]) => `<option value="${esc(k)}"${(active.cadPreset || 'cad-motor') === k ? ' selected' : ''}>${esc(v.name || k)}</option>`).join('')}
          </select>
          <label class="aw-holo-slider"><span>Explode</span><input type="range" min="0" max="100" value="${exPct}" oninput="AssimilisHoloStudio.setCadExplode('${idJs}',this.value/100);this.nextElementSibling.textContent=this.value+'%'"><b>${exPct}%</b></label>
          <div class="aw-holo-k">LASER SLICE</div>
          <div class="aw-holo-row-btns">
            ${['off', 'x', 'y', 'z'].map((ax) => `<button type="button" class="aw-holo-chip${clipAx === ax ? ' on' : ''}" onclick="AssimilisHoloStudio.setCadClipAxis('${idJs}','${ax}')">${ax.toUpperCase()}</button>`).join('')}
          </div>
          ${clipAx !== 'off' ? `<label class="aw-holo-slider"><span>Plane</span><input type="range" min="-120" max="120" value="${Math.round((active.cadClipVal || 0) * 100)}" oninput="AssimilisHoloStudio.setCadClipVal('${idJs}',this.value/100);this.nextElementSibling.textContent=(this.value/100).toFixed(2)"><b>${Number(active.cadClipVal || 0).toFixed(2)}</b></label>` : ''}
          <div class="aw-holo-row-btns">
            <button type="button" class="aw-holo-chip${active.cadShowSolid !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowSolid')">Glass</button>
            <button type="button" class="aw-holo-chip${active.cadShowWire !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowWire')">Wire</button>
            <button type="button" class="aw-holo-chip${active.cadShowCallouts !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowCallouts')">Labels</button>
          </div>
          ${parts.length ? `
          <div class="aw-holo-k" style="display:flex;justify-content:space-between;align-items:center">
            <span>PARTS (${parts.length})</span>
            ${active.cadSelectedPart ? `<button type="button" class="aw-holo-link" onclick="AssimilisHoloStudio.selectCadPart('${idJs}','')">Show All</button>` : ''}
          </div>
          <div class="aw-holo-parts">${parts.map((p, i) => `<button type="button" class="aw-holo-part${active.cadSelectedPart === p.id ? ' on' : ''}" onclick="AssimilisHoloStudio.selectCadPart('${idJs}','${jsStr(p.id)}')"><span>${String(i + 1).padStart(2, '0')}</span> ${esc(p.name || p.id)}</button>`).join('')}</div>` : ''}
          ${(curP && curP.params && curP.params.length) ? `<div class="aw-holo-k">PARAMETRIC SLIDERS</div>${curP.params.map((pr) => {
            const v = active.cadParams && active.cadParams[pr.key] != null ? active.cadParams[pr.key] : pr.val;
            return `<label class="aw-holo-slider"><span>${esc(pr.label || pr.key)}</span><input type="range" min="${pr.min}" max="${pr.max}" step="${pr.step || 1}" value="${v}" oninput="AssimilisHoloStudio.setCadParam('${idJs}','${pr.key}',Number(this.value));this.nextElementSibling.textContent=this.value"><b>${v}</b></label>`;
          }).join('')}` : ''}`;
      } else if (mode === 'chart2d') {
        const ch = active.chart2d || { kind: 'bar', raw: '' };
        modeBody = `
          <div class="aw-holo-k">CHART TYPE</div>
          <div class="aw-holo-row-btns">${['bar', 'line', 'area', 'scatter', 'donut', 'radar'].map((k) => `<button type="button" class="aw-holo-chip${ch.kind === k ? ' on' : ''}" onclick="AssimilisHoloStudio.set2DChartKind('${idJs}','${k}')">${k}</button>`).join('')}</div>
          <div class="aw-holo-k">CSV DATA (LABEL,VALUE)</div>
          <textarea class="aw-holo-ta" rows="4" oninput="AssimilisHoloStudio.set2DChartRaw('${idJs}',this.value)">${esc(ch.raw || '')}</textarea>`;
      } else if (mode === 'media') {
        modeBody = `
          <div class="aw-holo-k">MEDIA TYPE</div>
          <div class="aw-holo-row-btns">${['image', 'video', 'audio'].map((k) => `<button type="button" class="aw-holo-chip${active.mediaKind === k ? ' on' : ''}" onclick="AssimilisHoloStudio.setMedia('${idJs}','${k}',null)">${k}</button>`).join('')}</div>
          <input class="aw-holo-input" value="${esc(active.mediaUrl || '')}" placeholder="Paste URL + Enter…" onkeydown="if(event.key==='Enter'){AssimilisHoloStudio.setMedia('${idJs}',null,this.value)}">`;
      } else {
        modeBody = `
          <div class="aw-holo-k">LIVE HTML / CANVAS / WEBGL CODE</div>
          <textarea id="hsLeftCodeTa" class="aw-holo-ta" rows="6">${esc(active.codeSrc || '')}</textarea>
          <button type="button" class="aw-holo-chip on" onclick="AssimilisHoloStudio.applyCode('${idJs}')">Apply Code</button>`;
      }

      inspectorHtml = `
        <div class="aw-holo-card">
          <div class="aw-holo-title">${esc(active.title || 'Hologram')}</div>
          <div class="aw-holo-sub">${esc(mode.toUpperCase())} · AUTO-SAVED</div>
          <div class="aw-holo-row-btns">
            <button type="button" class="aw-holo-chip on" onclick="AssimilisHoloStudio.togglePlay('${idJs}')">${playing ? '⏸ Pause' : '▶ Play'}</button>
            <button type="button" class="aw-holo-chip" onclick="AssimilisWorld.toggleMaximize('${idJs}')">⛶ Full</button>
            <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.saveToLibrary('${idJs}')">★ Save</button>
            <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.toggleFrameless('${idJs}')">${active.frameless !== false ? 'Frame' : 'Open-Air'}</button>
            <button type="button" class="aw-holo-chip hs-fg-del" title="Remove from canvas" onclick="AssimilisWorld.deleteObject('${idJs}')">× Remove</button>
          </div>
          <div class="aw-holo-k">MODE</div>
          <div class="aw-holo-row-btns">
            ${[['world', '3D World'], ['cad', 'CAD'], ['sign', 'Sign'], ['chart2d', 'Chart'], ['code', 'Code'], ['media', 'Media']].map(([k, l]) =>
              `<button type="button" class="aw-holo-chip${mode === k ? ' on' : ''}" onclick="AssimilisHoloStudio.setTab('${idJs}','${k}')">${l}</button>`).join('')}
          </div>
          <div class="aw-holo-k">STYLE (HOLOGRAM ↔ ART)</div>
          <div class="aw-holo-row-btns">
            ${[['hologram', 'Holo'], ['cel', 'Cel'], ['neon', 'Neon'], ['blueprint', 'Print'], ['solid', 'Solid']].map(([k, l]) =>
              `<button type="button" class="aw-holo-chip${style === k ? ' on' : ''}" onclick="AssimilisHoloStudio.setStyle('${idJs}','${k}')">${l}</button>`).join('')}
          </div>
          ${modeBody}
          <div class="aw-holo-k">AI REMIX / ONE-PROMPT</div>
          <form class="aw-holo-remix" onsubmit="event.preventDefault();AssimilisHoloStudio.remixObject('${idJs}')">
            <input id="hsLeftRemixInput" class="aw-holo-input" placeholder="cybercity, car, neon sign…">
            <button type="submit" class="aw-holo-chip on" style="flex:0 0 auto">Go</button>
          </form>
          <div class="aw-holo-k">DOWNLOAD</div>
          <div class="aw-holo-grid">
            <button type="button" class="aw-holo-chip on" onclick="AssimilisHoloStudio.exportHtml('${idJs}')">⬇ .HTML</button>
            <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.exportPng('${idJs}')">📸 .PNG</button>
            ${mode === 'cad'
              ? `<button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.exportCad('${idJs}','stl')">⬇ .STL</button>
                 <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.exportCad('${idJs}','obj')">⬇ .OBJ</button>`
              : (mode === 'chart2d'
                ? `<button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.exportSvg('${idJs}')">⬇ .SVG</button>`
                : `<button type="button" class="aw-holo-chip${isRec ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleRecordWebm('${idJs}')">${isRec ? '⏹ Stop' : '🎥 .WEBM'}</button>`)}
          </div>
        </div>`;
    } else {
      inspectorHtml = `<div class="aw-holo-empty">Click any Hologram on the Canvas to inspect &amp; animate it here, or summon one below.</div>`;
    }

    const creationsHtml = list.length
      ? `<div class="aw-holo-list">${list.map((c) => `
          <div class="aw-holo-row" onclick="AssimilisHoloStudio.spawnFromLibrary('${jsStr(c.id)}')">
            <span class="aw-holo-dot"></span>
            <span class="aw-holo-name">${esc(c.title)}</span>
            <span class="aw-holo-tag">${esc((c.studioTab || 'HOLO').toUpperCase())}</span>
            <button type="button" class="aw-holo-mini" onclick="event.stopPropagation();AssimilisHoloStudio.deleteFromLibrary('${jsStr(c.id)}')">×</button>
          </div>`).join('')}</div>`
      : `<div class="aw-holo-empty">Click <b>★ Save</b> on any creation to pin it here permanently.</div>`;

    host.innerHTML = `
      ${inspectorHtml}
      <div class="aw-holo-sec">
        <div class="aw-holo-k">SUMMON 3D WORLDS &amp; CREATIONS</div>
        <div class="aw-holo-grid">
          <button type="button" class="aw-holo-chip on" onclick="AssimilisHoloStudio.spawnWorld('world-earth')">Holo-Earth</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.spawnWorld('world-cybercity')">CyberCity</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.spawnWorld('world-island')">Neon Island</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.spawnWorld('world-blackhole')">Black Hole</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.spawnSign({text:'CYBERROCK',sub:'STARK LAB SIGN'})">Animated Sign</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.spawnCad('cad-motor','BLDC Motor CAD')">3D Motor</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.spawnCad('cad-car','Sports Car CAD')">3D Car</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisHoloStudio.spawnChart('bar')">2D Chart</button>
        </div>
      </div>
      <div class="aw-holo-sec">
        <div class="aw-holo-k">SAVED CREATIONS (${list.length})</div>
        ${creationsHtml}
      </div>`;
  }

  // ---- Public API ----
  window.AssimilisHoloStudio = {
    WORLD_PRESETS,
    defaultData,
    buildBodyHtml,
    mount,
    stopInstance,
    receivePayload,
    outputText,
    buildWorldHtml,
    buildSignHtml,
    spawnHolo,
    spawnWorld,
    spawnSign,
    spawnCad,
    spawnChart,
    inspectObject,
    renderLeftPanel,
    handlePrompt,
    remixObject,
    saveToLibrary,
    spawnFromLibrary,
    deleteFromLibrary,
    exportHtml,
    exportPng,
    exportCad,
    exportSvg,
    toggleRecordWebm,
    setTab(id, tab) {
      const obj = getObj(id); if (!obj) return;
      obj.studioTab = tab;
      if (!obj.framelessManual) obj.frameless = true;
      const openAir = obj.frameless !== false;
      if (tab === 'world') {
        obj.codeSrc = buildWorldHtml(obj.worldPreset || 'world-earth', {
          style: obj.holoStyle, speed: obj.holoSpeed, playing: obj.holoPlaying, transparent: openAir
        });
      } else if (tab === 'sign') {
        obj.signConfig = Object.assign({ text: 'ASSIMILIS LABS', sub: 'MOTION STUDIO', motion: 'pulse' }, obj.signConfig || {}, {
          style: obj.holoStyle || 'hologram', speed: obj.holoSpeed != null ? obj.holoSpeed : 1.0, playing: obj.holoPlaying !== false, transparent: openAir
        });
        obj.codeSrc = buildSignHtml(obj.signConfig);
      }
      saveWorld(); refreshObjectDom(id);
    },
    setStyle(id, style) {
      const obj = getObj(id); if (!obj) return;
      obj.holoStyle = style;
      if (obj.studioTab === 'world' || obj.studioTab === 'sign') syncWorldOrSignDoc(obj);
      else { saveWorld(); renderLeftPanel(); }
    },
    togglePlay(id) {
      const obj = getObj(id); if (!obj) return;
      if (obj.studioTab === 'cad') { obj.autoSpin = obj.autoSpin === false; saveWorld(); renderLeftPanel(); }
      else { obj.holoPlaying = obj.holoPlaying === false; syncWorldOrSignDoc(obj); }
    },
    setSpeed(id, val) {
      const obj = getObj(id); if (!obj) return;
      obj.holoSpeed = Math.max(0.2, Math.min(3.0, parseFloat(val) || 1.0));
      syncWorldOrSignDoc(obj);
    },
    setWorldPreset(id, preset) {
      const obj = getObj(id); if (!obj) return;
      obj.worldPreset = preset;
      obj.title = (WORLD_PRESETS[preset] && WORLD_PRESETS[preset].name) || '3D World';
      syncWorldOrSignDoc(obj);
      const tEl = document.querySelector(`#dom-${id} .obj-title`);
      if (tEl) tEl.textContent = obj.title;
      const gEl = document.querySelector(`#dom-${id} .hs-fg-name`);
      if (gEl) gEl.textContent = obj.title.slice(0, 26);
    },
    setSignField(id, key, val) {
      const obj = getObj(id); if (!obj) return;
      obj.signConfig = Object.assign({ text: 'ASSIMILIS LABS', sub: 'MOTION STUDIO', motion: 'pulse' }, obj.signConfig || {});
      obj.signConfig[key] = val;
      if (key === 'text') {
        obj.title = (val || 'Sign') + ' (Sign)';
        const tEl = document.querySelector(`#dom-${id} .obj-title`);
        if (tEl) tEl.textContent = obj.title;
        const gEl = document.querySelector(`#dom-${id} .hs-fg-name`);
        if (gEl) gEl.textContent = obj.title.slice(0, 26);
      }
      syncWorldOrSignDoc(obj);
    },
    setCadPreset(id, preset) {
      const obj = getObj(id); if (!obj) return;
      obj.cadPreset = preset; obj.cadRecipe = null; obj.cadSelectedPart = '';
      obj.cadParams = defaultCadParams(preset);
      const pr = window.AssimilisCAD && window.AssimilisCAD.PRESETS && window.AssimilisCAD.PRESETS[preset];
      if (pr && pr.name) {
        obj.title = pr.name;
        const tEl = document.querySelector(`#dom-${id} .obj-title`);
        if (tEl) tEl.textContent = obj.title;
        const gEl = document.querySelector(`#dom-${id} .hs-fg-name`);
        if (gEl) gEl.textContent = obj.title.slice(0, 26);
      }
      meshCache.delete(id);
      saveWorld(); renderLeftPanel();
    },
    setCadParam(id, key, val) {
      const obj = getObj(id); if (!obj) return;
      obj.cadParams = Object.assign({}, obj.cadParams || {}, { [key]: val });
      meshCache.delete(id); saveWorld();
    },
    setCadExplode(id, val) { const obj = getObj(id); if (obj) { obj.cadExplode = Math.max(0, Math.min(1, Number(val) || 0)); saveWorld(); } },
    setCadClipAxis(id, ax) { const obj = getObj(id); if (obj) { obj.cadClipAxis = ax; saveWorld(); renderLeftPanel(); } },
    setCadClipVal(id, v) { const obj = getObj(id); if (obj) { obj.cadClipVal = Number(v) || 0; saveWorld(); } },
    selectCadPart(id, pid) { const obj = getObj(id); if (obj) { obj.cadSelectedPart = obj.cadSelectedPart === pid ? '' : pid; saveWorld(); renderLeftPanel(); } },
    toggleCadFlag(id, key) { const obj = getObj(id); if (obj) { obj[key] = obj[key] === false; saveWorld(); renderLeftPanel(); } },
    toggleFrameless(id) {
      const obj = getObj(id); if (!obj) return;
      obj.frameless = !(obj.frameless !== false);
      obj.framelessManual = true;
      const openAir = !!obj.frameless;
      if (obj.studioTab === 'world') {
        obj.codeSrc = buildWorldHtml(obj.worldPreset || 'world-earth', {
          style: obj.holoStyle, speed: obj.holoSpeed, playing: obj.holoPlaying, transparent: openAir
        });
      } else if (obj.studioTab === 'sign') {
        obj.signConfig = Object.assign({ text: 'ASSIMILIS LABS', sub: 'MOTION STUDIO', motion: 'pulse' }, obj.signConfig || {}, {
          style: obj.holoStyle || 'hologram', speed: obj.holoSpeed != null ? obj.holoSpeed : 1.0, playing: obj.holoPlaying !== false, transparent: openAir
        });
        obj.codeSrc = buildSignHtml(obj.signConfig);
      }
      saveWorld(); refreshObjectDom(id);
    },
    set2DChartKind(id, k) { const obj = getObj(id); if (obj) { obj.chart2d = Object.assign({ raw: 'Q1,24\nQ2,48\nQ3,76\nQ4,94' }, obj.chart2d || {}, { kind: k }); saveWorld(); refreshObjectDom(id); } },
    set2DChartRaw(id, raw) { const obj = getObj(id); if (obj) { obj.chart2d = Object.assign({ kind: 'bar' }, obj.chart2d || {}, { raw }); saveWorld(); refreshObjectDom(id); } },
    setMedia(id, kind, url) {
      const obj = getObj(id); if (!obj) return;
      if (kind) obj.mediaKind = kind;
      if (url != null) obj.mediaUrl = String(url).trim();
      saveWorld(); refreshObjectDom(id);
    },
    applyCode(id) {
      const obj = getObj(id); const ta = document.getElementById('hsLeftCodeTa');
      if (!obj || !ta) return;
      obj.codeSrc = ta.value; saveWorld(); refreshObjectDom(id); toast('Applied code');
    }
  };

  // Focus & inspect any sandboxed 3D World / Sign hologram in the Left Holo panel when clicked directly
  window.addEventListener('message', (e) => {
    if (!e || !e.data || !e.data.assimilisHoloFocus) return;
    const frames = document.querySelectorAll('iframe.hs-frame');
    for (let i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === e.source) {
        const objId = String(frames[i].id || '').replace(/^hs-code-frame-/, '');
        if (!objId) return;
        const el = document.getElementById('dom-' + objId);
        if (el) el.dispatchEvent(new Event('pointerdown'));
        inspectObject(objId, true);
        return;
      }
    }
  });

  // Live-sync 3D Worlds & Animated Signs when switching Core theme (e.g. Graphite flat mode <-> Hologram)
  if (typeof MutationObserver !== 'undefined' && document.documentElement) {
    let lastTheme = document.documentElement.dataset.coreTheme || '';
    new MutationObserver(() => {
      const nextTheme = document.documentElement.dataset.coreTheme || '';
      if (nextTheme === lastTheme) return;
      lastTheme = nextTheme;
      document.querySelectorAll('iframe.hs-frame').forEach((ifr) => {
        const objId = String(ifr.id || '').replace(/^hs-code-frame-/, '');
        const obj = getObj(objId);
        if (obj && (obj.studioTab === 'world' || obj.studioTab === 'sign')) syncWorldOrSignDoc(obj);
      });
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-core-theme'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderLeftPanel);
  else renderLeftPanel();
})();
