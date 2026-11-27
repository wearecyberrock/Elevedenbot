/* ==========================================================================
   Assimilis Holo Forge — Unified One-Prompt 3D Worlds, CAD, Animated Signs,
   Live Code, Right-Side Stark-Lab Inspector & Saved Creations Vault
   --------------------------------------------------------------------------
   Replaces duplicate hologram overlays with ONE clean Canvas Object workflow:
     - Floating Hologram objects live cleanly on the Canvas (zero toolbar bloat).
     - Clicking any Hologram opens/syncs the Right-Side Inspector Panel with:
         * Animation controls (Play/Pause, Spin, Speed, Explode, Laser Slice)
         * Visual Style Switcher (JARVIS Hologram, Spider-Verse Cel, Blueprint, Studio Solid)
         * 4 Instant Self-Contained Interactive 3D Worlds (Orbital Holo-Earth,
           Neon CyberCity, Floating Neon Island, Event Horizon Black Hole)
         * Animated Sign & Motion-Graphics Studio (5 Art Styles x 5 Motion FX)
         * Parametric 3D CAD Inspector (Part Tree, Sliders, .STL / .OBJ export)
         * Live AI One-Prompt Code Generator & Remix
         * 1-Click Downloads (.HTML standalone, .PNG snapshot, .WEBM video, .STL, .OBJ)
     - Left Sidebar "Creations" vault permanently saves and re-spawns any creation.
   ========================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisHoloForge) return;

  const CREATIONS_KEY = 'assimilis_holo_creations_v1';
  let activeObjId = '';
  let panelOpen = false;
  let activeRecorder = null;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const jsStr = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  // ========================================================================
  // 1. SELF-CONTAINED INTERACTIVE 3D WORLDS (Zero-CDN, 60fps, Downloadable HTML)
  // ========================================================================
  const WORLD_PRESETS = {
    'world-earth':     { name: 'Orbital Holo-Earth',   tag: '3D WORLD', sub: 'Stark Lab orbital globe · satellites · city beacons' },
    'world-cybercity': { name: 'Neon CyberCity',       tag: '3D WORLD', sub: 'Procedural skyline · neon rain · flying traffic' },
    'world-island':    { name: 'Floating Neon Island', tag: '3D WORLD', sub: 'Hovering crystal island · bioluminescent fireflies' },
    'world-blackhole': { name: 'Event Horizon',        tag: '3D WORLD', sub: 'Relativistic accretion disk · gravitational lensing' }
  };

  function stylePalette(style) {
    switch (style) {
      case 'cel':       return { bg: '#0c0814', c1: '#08b6e8', c2: '#e81c2e', c3: '#ffd23f', grid: 'rgba(232,28,46,0.22)', glow: 14, label: 'SPIDER-VERSE CEL' };
      case 'blueprint': return { bg: '#081b36', c1: '#eaf6ff', c2: '#7dc7ff', c3: '#ffffff', grid: 'rgba(125,199,255,0.22)', glow: 6, label: 'BLUEPRINT CAD' };
      case 'solid':     return { bg: '#13161d', c1: '#8ab4f8', c2: '#e2e8f0', c3: '#38bdf8', grid: 'rgba(255,255,255,0.08)', glow: 4, label: 'STUDIO SOLID' };
      case 'neon':      return { bg: '#05040c', c1: '#00f5ff', c2: '#ff1e8e', c3: '#ffe600', grid: 'rgba(0,245,255,0.22)', glow: 18, label: 'CYBER NEON' };
      default:          return { bg: '#050914', c1: '#08b6e8', c2: '#5ce5f5', c3: '#e81c2e', grid: 'rgba(8,182,232,0.20)', glow: 14, label: 'JARVIS HOLOGRAM' };
    }
  }

  function buildWorldHtml(presetId, opts) {
    const o = opts || {};
    const style = o.style || 'hologram';
    const P = stylePalette(style);
    const speed = Number(o.speed != null ? o.speed : 1.0);
    const playing = o.playing !== false;
    const density = Number(o.density != null ? o.density : 1.0);
    const title = (WORLD_PRESETS[presetId] && WORLD_PRESETS[presetId].name) || '3D Hologram World';

    const commonHead = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} — Assimilis Holo Forge</title><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:${P.bg};color:#e8faff;font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;user-select:none}
canvas{display:block;width:100%;height:100%;cursor:grab}canvas:active{cursor:grabbing}
.hud{position:fixed;left:12px;bottom:10px;pointer-events:none;display:flex;gap:8px;align-items:center;opacity:.85}
.pill{padding:3px 8px;border-radius:5px;background:rgba(6,11,22,.72);border:1px solid ${P.c1}66;color:${P.c2};letter-spacing:.08em;font-size:10px}
</style></head><body><canvas id="c"></canvas><div class="hud"><span class="pill">${esc(title.toUpperCase())}</span><span class="pill">${esc(P.label)} · DRAG TO ORBIT</span></div><script>
const C=document.getElementById('c'),X=C.getContext('2d');
let W=1,H=1,D=1,yaw=0.45,pitch=0.28,zoom=1,drag=false,lx=0,ly=0,t=0;
const PLAY=${playing ? 'true' : 'false'},SPD=${speed.toFixed(2)},DENS=${density.toFixed(2)};
const P=${JSON.stringify(P)};
function resize(){D=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;C.width=W*D;C.height=H*D;X.setTransform(D,0,0,D,0,0);}
resize();addEventListener('resize',resize);
C.addEventListener('pointerdown',e=>{drag=true;lx=e.clientX;ly=e.clientY;});
addEventListener('pointermove',e=>{if(!drag)return;yaw+=(e.clientX-lx)*0.008;pitch=Math.max(-1.1,Math.min(1.1,pitch+(e.clientY-ly)*0.007));lx=e.clientX;ly=e.clientY;});
addEventListener('pointerup',()=>{drag=false;});
C.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(0.55,Math.min(2.2,zoom*(e.deltaY>0?0.93:1.07)));},{passive:false});
function proj(x,y,z,fov){
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const x1=x*cy-z*sy,z1=x*sy+z*cy;
  const y2=y*cp-z1*sp,z2=y*sp+z1*cp;
  const d=(fov||5.2)/(Math.max(0.5,5.8-z2));
  const sc=Math.min(W,H)*0.22*zoom;
  return {x:W/2+x1*d*sc,y:H/2-y2*d*sc,z:z2,s:d*sc};
}
`;

    if (presetId === 'world-cybercity') {
      return commonHead + `
const B=[];const N=Math.round(52*DENS);
for(let i=0;i<N;i++){
  const gx=(i%9)-4,gz=Math.floor(i/9)-3;
  if(Math.abs(gx)<0.6&&Math.abs(gz)<0.6)continue;
  const h=0.45+((Math.sin(i*12.7)*0.5+0.5)*2.1);
  B.push({x:gx*0.72+(Math.sin(i*3.1)*0.12),z:gz*0.72+(Math.cos(i*2.3)*0.12),w:0.24+(i%3)*0.05,h,col:i%3===0?P.c2:(i%5===0?P.c3:P.c1)});
}
const cars=Array.from({length:28},(_,i)=>({lane:(i%5)-2,pos:(i*0.37)%7-3.5,dir:i%2?1:-1,y:0.25+(i%4)*0.36,col:i%2?P.c1:P.c3}));
const rain=Array.from({length:90},()=>({x:Math.random()*2000,y:Math.random()*1200,v:7+Math.random()*9}));
function drawBox(b){
  const hw=b.w/2,y0=-0.9,y1=y0+b.h;
  const pts=[[b.x-hw,y0,b.z-hw],[b.x+hw,y0,b.z-hw],[b.x+hw,y0,b.z+hw],[b.x-hw,y0,b.z+hw],
             [b.x-hw,y1,b.z-hw],[b.x+hw,y1,b.z-hw],[b.x+hw,y1,b.z+hw],[b.x-hw,y1,b.z+hw]].map(p=>proj(p[0],p[1],p[2]));
  const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
  X.fillStyle=P.bg+'cc';
  X.beginPath();X.moveTo(pts[4].x,pts[4].y);X.lineTo(pts[5].x,pts[5].y);X.lineTo(pts[6].x,pts[6].y);X.lineTo(pts[7].x,pts[7].y);X.closePath();X.fill();
  X.strokeStyle=b.col;X.lineWidth=1.15;X.beginPath();
  edges.forEach(([a,c])=>{X.moveTo(pts[a].x,pts[a].y);X.lineTo(pts[c].x,pts[c].y);});X.stroke();
  // Glowing rooftop beacon & lit window rungs
  const floors=Math.min(7,Math.floor(b.h*4));
  X.strokeStyle=b.col+'55';X.lineWidth=1;X.beginPath();
  for(let f=1;f<floors;f++){const fy=y0+b.h*(f/floors);const p1=proj(b.x-hw,fy,b.z+hw),p2=proj(b.x+hw,fy,b.z+hw);X.moveTo(p1.x,p1.y);X.lineTo(p2.x,p2.y);}
  X.stroke();
}
function frame(){
  if(!document.hidden){
    if(PLAY){t+=0.016*SPD;if(!drag)yaw+=0.0028*SPD;}
    X.fillStyle=P.bg;X.fillRect(0,0,W,H);
    const g=X.createRadialGradient(W/2,H*0.58,20,W/2,H*0.58,Math.max(W,H)*0.6);
    g.addColorStop(0,P.c1+'24');g.addColorStop(0.55,P.c3+'0d');g.addColorStop(1,'transparent');
    X.fillStyle=g;X.fillRect(0,0,W,H);
    // Perspective street grid
    X.strokeStyle=P.grid;X.lineWidth=1;X.beginPath();
    for(let i=-5;i<=5;i++){
      const a=proj(i*0.75,-0.9,-3.8),b=proj(i*0.75,-0.9,3.8);X.moveTo(a.x,a.y);X.lineTo(b.x,b.y);
      const c=proj(-3.8,-0.9,i*0.75),d=proj(3.8,-0.9,i*0.75);X.moveTo(c.x,c.y);X.lineTo(d.x,d.y);
    }X.stroke();
    B.slice().sort((a,b)=>proj(a.x,0,a.z).z-proj(b.x,0,b.z).z).forEach(drawBox);
    // Flying traffic streaks
    cars.forEach(c=>{
      if(PLAY)c.pos+=c.dir*0.045*SPD;if(c.pos>3.6)c.pos=-3.6;if(c.pos<-3.6)c.pos=3.6;
      const p1=proj(c.pos,c.y,c.lane*0.72),p2=proj(c.pos-c.dir*0.32,c.y,c.lane*0.72);
      X.strokeStyle=c.col+'44';X.lineWidth=5;X.beginPath();X.moveTo(p1.x,p1.y);X.lineTo(p2.x,p2.y);X.stroke();
      X.strokeStyle=c.col;X.lineWidth=2;X.beginPath();X.moveTo(p1.x,p1.y);X.lineTo(p2.x,p2.y);X.stroke();
    });
    // Neon rain streaks
    X.strokeStyle=P.c1+'33';X.lineWidth=1;X.beginPath();
    rain.forEach(r=>{if(PLAY){r.y=(r.y+r.v*SPD)%H;}const rx=r.x%W;X.moveTo(rx,r.y);X.lineTo(rx-2,r.y+12);});X.stroke();
  }
  requestAnimationFrame(frame);
}
frame();</script></body></html>`;
    }

    if (presetId === 'world-island') {
      return commonHead + `
const verts=[];const R=1.65;
for(let a=0;a<12;a++){const th=a/12*Math.PI*2;const rad=R*(0.82+Math.sin(a*2.7)*0.18);verts.push([Math.cos(th)*rad,0.12+Math.sin(a*1.9)*0.08,Math.sin(th)*rad]);}
const shards=Array.from({length:14},(_,i)=>({a:i/14*Math.PI*2,r:2.1+Math.sin(i*3.1)*0.55,y:-0.4+(i%5)*0.28,sz:0.1+Math.random()*0.12}));
const flies=Array.from({length:48},(_,i)=>({a:i*0.6,r:0.4+(i%9)*0.22,y:0.2+(i%7)*0.25,ph:i*0.9}));
function frame(){
  if(!document.hidden){
    if(PLAY){t+=0.018*SPD;if(!drag)yaw+=0.004*SPD;}
    const bob=Math.sin(t*1.2)*0.14;
    X.fillStyle=P.bg;X.fillRect(0,0,W,H);
    const halo=X.createRadialGradient(W/2,H*0.48,10,W/2,H*0.5,Math.min(W,H)*0.52);
    halo.addColorStop(0,P.c1+'28');halo.addColorStop(0.55,P.c2+'10');halo.addColorStop(1,'transparent');
    X.fillStyle=halo;X.fillRect(0,0,W,H);
    for(let k=1;k<=4;k++){
      const rr=(k*0.65+(t*0.35)%0.65);X.strokeStyle=P.c1+(k<3?'44':'1e');X.lineWidth=1;X.beginPath();
      for(let i=0;i<=36;i++){const a=i/36*Math.PI*2;const p=proj(Math.cos(a)*rr,-1.45,Math.sin(a)*rr);i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y);}X.stroke();
    }
    const tip=proj(0,-1.1+bob,0);
    const topPts=verts.map(v=>proj(v[0],v[1]+bob,v[2]));
    X.strokeStyle=P.c1;X.lineWidth=1.4;X.fillStyle=P.c1+'1c';
    X.beginPath();topPts.forEach((p,i)=>i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y));X.closePath();X.fill();X.stroke();
    X.beginPath();topPts.forEach(p=>{X.moveTo(p.x,p.y);X.lineTo(tip.x,tip.y);});X.stroke();
    const base=proj(0,0.16+bob,0),crown=proj(0,1.15+bob,0);
    X.strokeStyle=P.c2;X.lineWidth=2.6;X.beginPath();X.moveTo(base.x,base.y);X.lineTo(crown.x,crown.y);X.stroke();
    for(let b=0;b<7;b++){
      const a=b/7*Math.PI*2+t*0.3,br=0.58;
      const mid=proj(Math.cos(a)*br*0.5,0.82+bob,Math.sin(a)*br*0.5);
      const end=proj(Math.cos(a)*br,1.18+Math.sin(b)*0.18+bob,Math.sin(a)*br);
      X.strokeStyle=b%2?P.c3:P.c2;X.lineWidth=1.8;X.beginPath();X.moveTo(crown.x,crown.y);X.lineTo(mid.x,mid.y);X.lineTo(end.x,end.y);X.stroke();
      X.fillStyle=(b%2?P.c3:P.c1)+'44';X.beginPath();X.arc(end.x,end.y,8,0,Math.PI*2);X.fill();
      X.fillStyle=b%2?P.c3:P.c1;X.beginPath();X.arc(end.x,end.y,4,0,Math.PI*2);X.fill();
    }
    shards.forEach(s=>{
      const ang=s.a+t*0.22;const p=proj(Math.cos(ang)*s.r,s.y+Math.sin(t+s.a)*0.15,Math.sin(ang)*s.r);
      X.strokeStyle=P.c1+'aa';X.fillStyle=P.c1+'28';X.lineWidth=1.2;
      X.beginPath();X.moveTo(p.x,p.y-7);X.lineTo(p.x+6,p.y);X.lineTo(p.x,p.y+9);X.lineTo(p.x-6,p.y);X.closePath();X.fill();X.stroke();
    });
    flies.forEach(f=>{
      const y=((f.y+t*0.28+f.ph)%1.9);const a=f.a+t*0.35;
      const p=proj(Math.cos(a)*f.r,y-0.1+bob,Math.sin(a)*f.r);
      X.fillStyle=(f.ph%2>1)?P.c3:P.c2;X.beginPath();X.arc(p.x,p.y,2.2,0,Math.PI*2);X.fill();
    });
  }
  requestAnimationFrame(frame);
}
frame();</script></body></html>`;
    }

    if (presetId === 'world-blackhole') {
      return commonHead + `
const stars=Array.from({length:180},(_,i)=>({x:(Math.sin(i*17.3)*3.6),y:(Math.cos(i*11.1)*2.4),z:(Math.sin(i*7.7)*3.6),r:1+(i%3)*0.6}));
const disk=Array.from({length:200},(_,i)=>({a:i*0.35,r:1.08+(i/200)*1.95,spd:0.032/(0.5+(i/200)*1.4),y:(Math.sin(i*5.3)*0.06)}));
function frame(){
  if(!document.hidden){
    if(PLAY){t+=0.018*SPD;if(!drag)yaw+=0.0025*SPD;}
    X.fillStyle=P.bg;X.fillRect(0,0,W,H);
    stars.forEach(s=>{const p=proj(s.x,s.y,s.z,4.8);X.fillStyle='rgba(230,245,255,0.55)';X.fillRect(p.x,p.y,s.r,s.r);});
    const ctr=proj(0,0,0),rad=Math.min(W,H)*0.145*zoom;
    const lg=X.createRadialGradient(ctr.x,ctr.y,rad*0.85,ctr.x,ctr.y,rad*2.6);
    lg.addColorStop(0,'#000000');lg.addColorStop(0.36,P.c3+'bb');lg.addColorStop(0.58,P.c1+'66');lg.addColorStop(1,'transparent');
    X.fillStyle=lg;X.beginPath();X.arc(ctr.x,ctr.y,rad*2.6,0,Math.PI*2);X.fill();
    disk.forEach((d,i)=>{
      if(PLAY)d.a+=d.spd*SPD;
      const p1=proj(Math.cos(d.a)*d.r,d.y,Math.sin(d.a)*d.r);
      const p2=proj(Math.cos(d.a-0.18)*d.r,d.y,Math.sin(d.a-0.18)*d.r);
      const col=i%4===0?P.c3:(i%2===0?P.c1:P.c2);
      X.strokeStyle=col;X.lineWidth=1.8;
      X.beginPath();X.moveTo(p1.x,p1.y);X.lineTo(p2.x,p2.y);X.stroke();
    });
    X.fillStyle='#020308';X.beginPath();X.arc(ctr.x,ctr.y,rad,0,Math.PI*2);X.fill();
    X.strokeStyle=P.c2+'55';X.lineWidth=6;X.stroke();
    X.strokeStyle=P.c2;X.lineWidth=2;X.stroke();
  }
  requestAnimationFrame(frame);
}
frame();</script></body></html>`;
    }

    // Default: world-earth (Tony Stark Orbital Holo-Earth inspired by pasted.png!)
    return commonHead + `
const land=[];
for(let i=0;i<600;i++){
  const u=Math.random()*2-1,th=Math.random()*Math.PI*2;
  const lat=Math.asin(u),lon=th;
  const continent=Math.sin(lon*2.3+Math.cos(lat*3.1))+Math.cos(lat*2.8-lon*1.4)+0.4*Math.sin(lon*5.2+lat*4.1);
  if(continent>0.28){
    const r=1.42;
    land.push([r*Math.cos(lat)*Math.cos(lon),r*Math.sin(lat),r*Math.cos(lat)*Math.sin(lon),continent>1.1?1:0]);
  }
}
const beacons=[[0.6,0.9,0.9,'STARK-LAB'],[-0.9,0.7,0.8,'NYC-HUB'],[1.1,-0.3,0.7,'TOKYO'],[-0.5,-0.9,0.9,'KINGSTON'],[0.2,1.1,-0.8,'LONDON']];
function frame(){
  if(!document.hidden){
    if(PLAY){t+=0.016*SPD;if(!drag)yaw+=0.0045*SPD;}
    X.fillStyle=P.bg;X.fillRect(0,0,W,H);
    const ctr=proj(0,0,0),R=Math.min(W,H)*0.29*zoom;
    const atm=X.createRadialGradient(ctr.x,ctr.y,R*0.45,ctr.x,ctr.y,R*1.65);
    atm.addColorStop(0,P.c1+'28');atm.addColorStop(0.55,P.c2+'14');atm.addColorStop(1,'transparent');
    X.fillStyle=atm;X.fillRect(0,0,W,H);
    for(let k=0;k<3;k++){
      X.save();X.translate(ctr.x,ctr.y);X.rotate(t*(k%2?0.22:-0.16)+k);
      X.strokeStyle=k===2?P.c3+'55':P.c1+'44';X.lineWidth=k===0?1.6:1;
      X.setLineDash(k===0?[42,14,10,14]:[18,10]);
      X.beginPath();X.arc(0,0,R*(1.18+k*0.14),0,Math.PI*2);X.stroke();X.restore();
    }
    X.setLineDash([]);
    X.strokeStyle=P.c1+'33';X.lineWidth=1;
    for(let lat=-60;lat<=60;lat+=30){
      const rl=lat*Math.PI/180,y=Math.sin(rl)*1.4,cr=Math.cos(rl)*1.4;
      X.beginPath();for(let i=0;i<=40;i++){const a=i/40*Math.PI*2;const p=proj(Math.cos(a)*cr,y,Math.sin(a)*cr);i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y);}X.stroke();
    }
    for(let m=0;m<12;m++){
      const lon=m/12*Math.PI;X.beginPath();
      for(let i=0;i<=40;i++){const a=i/40*Math.PI*2;const p=proj(Math.cos(a)*Math.cos(lon)*1.4,Math.sin(a)*1.4,Math.cos(a)*Math.sin(lon)*1.4);i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y);}X.stroke();
    }
    land.forEach(pt=>{
      const p=proj(pt[0],pt[1],pt[2]);
      if(p.z<-0.35)return;
      const al=Math.max(0.18,Math.min(1,(p.z+1.4)/2.4));
      X.fillStyle=pt[3]?P.c2:P.c1;X.globalAlpha=al;
      X.fillRect(p.x-1.3,p.y-1.3,2.6,2.6);
    });
    X.globalAlpha=1;
    X.strokeStyle=P.c2+'77';X.lineWidth=1.2;X.beginPath();
    for(let i=0;i<=48;i++){const a=i/48*Math.PI*2;const p=proj(Math.cos(a)*1.88,Math.sin(a)*0.65,Math.sin(a)*1.75);i?X.lineTo(p.x,p.y):X.moveTo(p.x,p.y);}X.stroke();
    const satA=t*1.25;const sat=proj(Math.cos(satA)*1.88,Math.sin(satA)*0.65,Math.sin(satA)*1.75);
    X.fillStyle=P.c3+'55';X.beginPath();X.arc(sat.x,sat.y,8,0,Math.PI*2);X.fill();
    X.fillStyle=P.c3;X.beginPath();X.arc(sat.x,sat.y,4,0,Math.PI*2);X.fill();
    beacons.forEach((b,idx)=>{
      const p=proj(b[0],b[1],b[2]);if(p.z<0)return;
      const pulse=3.5+Math.sin(t*4+idx)*2;
      X.strokeStyle=P.c3;X.lineWidth=1.4;X.beginPath();X.arc(p.x,p.y,pulse,0,Math.PI*2);X.stroke();
      X.fillStyle='#eafaff';X.font='600 9.5px ui-monospace,monospace';X.fillText(b[3],p.x+8,p.y+3);
    });
  }
  requestAnimationFrame(frame);
}
frame();</script></body></html>`;
  }

  // ========================================================================
  // 2. ANIMATED SIGN & MOTION-GRAPHICS STUDIO (5 Art Styles x 5 Motion FX)
  // ========================================================================
  function buildSignHtml(cfg) {
    const c = cfg || {};
    const text = String(c.text || 'ASSIMILIS LABS').slice(0, 42);
    const sub = String(c.sub || 'AUTONOMOUS 3D COMMAND').slice(0, 64);
    const style = c.style || 'hologram'; // hologram | neon | cel | gold | synthwave
    const motion = c.motion || 'pulse';  // pulse | scanline | glitch | tilt | wave
    const speed = Number(c.speed != null ? c.speed : 1.0);
    const playing = c.playing !== false;

    const themes = {
      hologram:  { bg: '#050a16', c1: '#08b6e8', c2: '#5ce5f5', c3: '#e81c2e', font: '700 44px ui-monospace,SFMono-Regular,Menlo,monospace' },
      neon:      { bg: '#07030e', c1: '#00f5ff', c2: '#ff1e8e', c3: '#ffe600', font: '900 46px system-ui,-apple-system,sans-serif' },
      cel:       { bg: '#0f0a17', c1: '#08b6e8', c2: '#e81c2e', c3: '#ffe14d', font: '900 46px Impact,system-ui,sans-serif' },
      gold:      { bg: '#0d0a06', c1: '#f5c96b', c2: '#fff2cc', c3: '#c88a28', font: '800 44px Georgia,serif' },
      synthwave: { bg: '#0b041c', c1: '#ff2a85', c2: '#00e5ff', c3: '#ffae00', font: '900 46px system-ui,-apple-system,sans-serif' }
    };
    const T = themes[style] || themes.hologram;

    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(text)} — Animated Sign</title><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:${T.bg}}
canvas{display:block;width:100%;height:100%}
</style></head><body><canvas id="c"></canvas><script>
const C=document.getElementById('c'),X=C.getContext('2d');
const TEXT=${JSON.stringify(text)},SUB=${JSON.stringify(sub)},STYLE=${JSON.stringify(style)},MOT=${JSON.stringify(motion)};
const T=${JSON.stringify(T)},PLAY=${playing ? 'true' : 'false'},SPD=${speed.toFixed(2)};
let W=1,H=1,D=1,t=0;
function resize(){D=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;C.width=W*D;C.height=H*D;X.setTransform(D,0,0,D,0,0);}
resize();addEventListener('resize',resize);
function frame(){
  if(!document.hidden){
    if(PLAY)t+=0.025*SPD;
    X.fillStyle=T.bg;X.fillRect(0,0,W,H);
    const cx=W/2,cy=H/2;
    // Ambient backdrop glow
    const bg=X.createRadialGradient(cx,cy,14,cx,cy,Math.max(W,H)*0.55);
    bg.addColorStop(0,T.c1+'28');bg.addColorStop(0.55,T.c2+'12');bg.addColorStop(1,'transparent');
    X.fillStyle=bg;X.fillRect(0,0,W,H);
    // Perspective synth/holo floor grid
    X.strokeStyle=T.c1+'24';X.lineWidth=1;X.beginPath();
    const hy=H*0.66;
    for(let i=1;i<=7;i++){const y=hy+(H-hy)*Math.pow(i/7,1.7);X.moveTo(0,y);X.lineTo(W,y);}
    for(let i=-8;i<=8;i++){X.moveTo(cx+i*24,hy);X.lineTo(cx+i*W*0.18,H);}X.stroke();
    // Animated Sign Frame / Corner Reticles
    const fw=Math.min(W*0.86,580),fh=Math.min(H*0.58,210),fx=cx-fw/2,fy=cy-fh/2-6;
    const pulse=0.75+0.25*Math.sin(t*2.4);
    X.save();
    if(MOT==='tilt'){X.translate(cx,cy);X.transform(1,Math.sin(t)*0.04,Math.cos(t)*0.06,1,0,0);X.translate(-cx,-cy);}
    X.strokeStyle=T.c1;X.lineWidth=STYLE==='cel'?3:1.8;X.shadowColor=T.c1;X.shadowBlur=16*pulse;
    X.strokeRect(fx,fy,fw,fh);
    // Chromatic offset frame for Spider-Verse Cel / Neon
    if(STYLE==='cel'||STYLE==='neon'||MOT==='glitch'){
      const ox=MOT==='glitch'?(Math.sin(t*19)>0.75?6:2):4;
      X.strokeStyle=T.c2;X.shadowColor=T.c2;X.strokeRect(fx+ox,fy-ox*0.5,fw,fh);
    }
    // Corner Stark Brackets
    const b=18;X.strokeStyle=T.c3;X.lineWidth=3;X.beginPath();
    [[fx,fy,1,1],[fx+fw,fy,-1,1],[fx,fy+fh,1,-1],[fx+fw,fy+fh,-1,-1]].forEach(([x,y,dx,dy])=>{
      X.moveTo(x+dx*b,y);X.lineTo(x,y);X.lineTo(x,y+dy*b);
    });X.stroke();
    // Main Kinetic Headline
    const fSize=Math.max(20,Math.min(54,Math.floor(fw/(Math.max(7,TEXT.length)*0.68))));
    X.font=T.font.replace(/\\d+px/,fSize+'px');
    X.textAlign='center';X.textBaseline='middle';
    const wy=MOT==='wave'?Math.sin(t*3)*7:0;
    const gx=(MOT==='glitch'&&Math.sin(t*23)>0.82)?(Math.sin(t*71)*8):0;
    // Chromatic shadow layer
    X.fillStyle=T.c2;X.shadowColor=T.c2;X.shadowBlur=STYLE==='cel'?0:22*pulse;
    X.fillText(TEXT,cx-3+gx,cy-14+wy);
    X.fillStyle=T.c1;X.shadowColor=T.c1;X.shadowBlur=24*pulse;
    X.fillText(TEXT,cx+2-gx*0.5,cy-14+wy);
    X.fillStyle='#ffffff';X.shadowBlur=12*pulse;
    X.fillText(TEXT,cx,cy-14+wy);
    // Subtitle ticker
    X.shadowBlur=8;X.font='700 12px ui-monospace,SFMono-Regular,Menlo,monospace';
    X.fillStyle=T.c2;X.fillText(SUB.toUpperCase(),cx,cy+fh*0.28+wy*0.4);
    X.restore();
    // Hologram scanline sweep
    if(STYLE==='hologram'||MOT==='scanline'){
      const sy=((t*55)%H);
      const sg=X.createLinearGradient(0,sy-24,0,sy+24);
      sg.addColorStop(0,'transparent');sg.addColorStop(0.5,T.c1+'44');sg.addColorStop(1,'transparent');
      X.fillStyle=sg;X.fillRect(0,sy-24,W,48);
    }
  }
  requestAnimationFrame(frame);
}
frame();</script></body></html>`;
  }

  // ========================================================================
  // 3. PERMANENT SAVED CREATIONS VAULT (Left Sidebar "Creations" Tab)
  // ========================================================================
  function loadCreations() {
    try {
      const raw = localStorage.getItem(CREATIONS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }

  function saveCreationsList(arr) {
    try { localStorage.setItem(CREATIONS_KEY, JSON.stringify(arr.slice(0, 60))); } catch (_) {}
    renderCreationsLibrary();
  }

  function saveObjectToLibrary(objId) {
    const obj = getObj(objId || activeObjId);
    if (!obj) return false;
    const list = loadCreations();
    const rec = {
      id: 'cr_' + Date.now().toString(36),
      savedAt: Date.now(),
      title: obj.title || 'Saved Hologram',
      type: obj.type || 'holo_morph',
      studioTab: obj.studioTab || 'cad',
      forgeKind: obj.forgeKind || (obj.studioTab === 'code' ? 'code' : (obj.studioTab || 'cad')),
      worldPreset: obj.worldPreset || '',
      signConfig: obj.signConfig || null,
      cadPreset: obj.cadPreset || 'cad-motor',
      cadParams: obj.cadParams || {},
      cadRecipe: obj.cadRecipe || null,
      codeSrc: obj.codeSrc || '',
      chart2d: obj.chart2d || null,
      forgeStyle: obj.forgeStyle || 'hologram'
    };
    list.unshift(rec);
    saveCreationsList(list);
    toast(`Saved "${rec.title}" to Creations Library`);
    return true;
  }

  function spawnFromCreation(creationId) {
    const rec = loadCreations().find((c) => c.id === creationId);
    if (!rec) return;
    spawnUnifiedHologram({
      title: rec.title,
      studioTab: rec.studioTab || 'code',
      forgeKind: rec.forgeKind || 'world',
      worldPreset: rec.worldPreset || '',
      signConfig: rec.signConfig || null,
      cadPreset: rec.cadPreset || 'cad-motor',
      cadParams: rec.cadParams || {},
      cadRecipe: rec.cadRecipe || null,
      codeSrc: rec.codeSrc || '',
      chart2d: rec.chart2d || null,
      forgeStyle: rec.forgeStyle || 'hologram'
    });
  }

  function deleteCreation(creationId) {
    saveCreationsList(loadCreations().filter((c) => c.id !== creationId));
  }

  function renderCreationsLibrary() {
    const host = document.getElementById('sidebarCreationsPanel');
    const badge = document.getElementById('sidebarCreationsCount');
    const list = loadCreations();
    if (badge) {
      badge.textContent = String(list.length);
      badge.classList.toggle('has-items', list.length > 0);
    }
    if (!host) return;

    let html = `
      <div class="aw-forge-sec">
        <div class="aw-forge-k">ONE-CLICK 3D WORLDS</div>
        <div class="aw-forge-grid">
          <button type="button" class="aw-forge-chip on" onclick="AssimilisHoloForge.spawnWorld('world-earth')">Holo-Earth</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnWorld('world-cybercity')">CyberCity</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnWorld('world-island')">Neon Island</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnWorld('world-blackhole')">Black Hole</button>
        </div>
      </div>
      <div class="aw-forge-sec">
        <div class="aw-forge-k">3D CAD &amp; ANIMATED SIGNS</div>
        <div class="aw-forge-grid">
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnSign({text:'CYBERROCK',sub:'STARK LAB 3D SIGN',style:'hologram',motion:'pulse'})">Animated Sign</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnCad('cad-motor','BLDC Motor CAD')">3D Motor</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnCad('cad-car','Sports Car CAD')">3D Car</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnCad('cad-turbine','Jet Turbine CAD')">3D Turbine</button>
        </div>
      </div>
      <div class="aw-forge-sec">
        <div class="aw-forge-k">SAVED CREATIONS (${list.length})</div>`;

    if (!list.length) {
      html += `<div class="aw-forge-empty">Anything you generate with a prompt is saved on your canvas. Click <b>Save</b> in the Right Inspector to pin favorites here permanently.</div>`;
    } else {
      html += `<div class="aw-forge-list">`;
      list.forEach((c) => {
        const tag = (c.forgeKind || c.studioTab || 'HOLO').toUpperCase();
        html += `
          <div class="aw-forge-row" onclick="AssimilisHoloForge.spawnFromCreation('${jsStr(c.id)}')">
            <span class="aw-forge-dot"></span>
            <span class="aw-forge-name">${esc(c.title)}</span>
            <span class="aw-forge-tag">${esc(tag)}</span>
            <button type="button" class="aw-forge-mini" title="Delete" onclick="event.stopPropagation();AssimilisHoloForge.deleteCreation('${jsStr(c.id)}')">×</button>
          </div>`;
      });
      html += `</div>`;
    }
    html += `</div>`;
    host.innerHTML = html;
  }

  // ========================================================================
  // 4. HELPERS & UNIFIED SPAWNERS
  // ========================================================================
  function getObj(id) {
    if (!id || !window.AssimilisWorld || typeof window.AssimilisWorld.getObject !== 'function') return null;
    return window.AssimilisWorld.getObject(id);
  }

  function toast(msg) {
    if (window.AssimilisWorld && typeof window.AssimilisWorld.toast === 'function') {
      window.AssimilisWorld.toast(msg);
    }
  }

  function spawnUnifiedHologram(opts) {
    const o = opts || {};
    if (!window.AssimilisWorld || typeof window.AssimilisWorld.spawnObject !== 'function') return null;
    const created = window.AssimilisWorld.spawnObject('holo_morph', undefined, undefined, Object.assign({
      w: o.w || 640,
      h: o.h || 440,
      drawer: 'closed',
      frameless: o.studioTab === 'cad' || o.studioTab === 'graph3d'
    }, o));
    if (created && created.id) {
      setTimeout(() => inspectObject(created.id, true), 60);
    }
    return created;
  }

  function spawnWorld(presetId, style) {
    const meta = WORLD_PRESETS[presetId] || WORLD_PRESETS['world-earth'];
    const st = style || 'hologram';
    const html = buildWorldHtml(presetId, { style: st, speed: 1.0, playing: true });
    return spawnUnifiedHologram({
      title: meta.name,
      studioTab: 'code',
      forgeKind: 'world',
      worldPreset: presetId,
      forgeStyle: st,
      forgeSpeed: 1.0,
      forgePlaying: true,
      codeSrc: html,
      frameless: false,
      drawer: 'closed',
      w: 660,
      h: 450
    });
  }

  function spawnSign(cfg) {
    const sc = Object.assign({ text: 'ASSIMILIS LABS', sub: 'ONE-PROMPT MOTION STUDIO', style: 'hologram', motion: 'pulse', speed: 1.0, playing: true }, cfg || {});
    const html = buildSignHtml(sc);
    return spawnUnifiedHologram({
      title: sc.text + ' (Sign)',
      studioTab: 'code',
      forgeKind: 'sign',
      signConfig: sc,
      forgeStyle: sc.style,
      forgeSpeed: sc.speed,
      forgePlaying: sc.playing,
      codeSrc: html,
      frameless: false,
      drawer: 'closed',
      w: 640,
      h: 360
    });
  }

  function spawnCad(presetId, title) {
    return spawnUnifiedHologram({
      title: title || '3D CAD Model',
      studioTab: 'cad',
      forgeKind: 'cad',
      cadPreset: presetId || 'cad-motor',
      forgeStyle: 'hologram',
      frameless: true,
      drawer: 'closed',
      w: 580,
      h: 440
    });
  }

  // ========================================================================
  // 5. RIGHT-SIDE STARK-LAB INSPECTOR PANEL
  // ========================================================================
  function setPanelOpen(open) {
    panelOpen = !!open;
    const el = document.getElementById('worldRightInspector');
    if (el) el.classList.toggle('open', panelOpen);
    const btn = document.getElementById('rightInspectorToggleBtn');
    if (btn) btn.classList.toggle('on', panelOpen);
  }

  function toggleInspector() {
    setPanelOpen(!panelOpen);
    if (panelOpen) renderRightInspector();
  }

  function inspectObject(objId, autoOpen) {
    const obj = getObj(objId);
    if (!obj) return;
    const isHolo = obj.type === 'holo_morph' || obj.type === 'output';
    if (!isHolo) return;
    activeObjId = obj.id;
    if (autoOpen !== false) setPanelOpen(true);
    renderRightInspector();
  }

  function applyForgeUpdate(obj) {
    if (!obj) return;
    if (obj.forgeKind === 'world' && obj.worldPreset) {
      obj.codeSrc = buildWorldHtml(obj.worldPreset, {
        style: obj.forgeStyle || 'hologram',
        speed: obj.forgeSpeed != null ? obj.forgeSpeed : 1.0,
        playing: obj.forgePlaying !== false
      });
      if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.applyCodeSrc) {
        window.AssimilisHoloStudio.applyCodeSrc(obj.id, obj.codeSrc);
      }
    } else if (obj.forgeKind === 'sign' && obj.signConfig) {
      obj.signConfig.style = obj.forgeStyle || obj.signConfig.style || 'hologram';
      obj.signConfig.speed = obj.forgeSpeed != null ? obj.forgeSpeed : 1.0;
      obj.signConfig.playing = obj.forgePlaying !== false;
      obj.codeSrc = buildSignHtml(obj.signConfig);
      if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.applyCodeSrc) {
        window.AssimilisHoloStudio.applyCodeSrc(obj.id, obj.codeSrc);
      }
    }
    if (window.AssimilisWorld && window.AssimilisWorld.saveWorld) window.AssimilisWorld.saveWorld();
    renderRightInspector();
  }

  function getActiveCanvasForCapture(obj) {
    if (!obj) return null;
    const root = document.getElementById('dom-' + obj.id);
    if (!root) return null;
    const direct = root.querySelector('canvas');
    if (direct) return direct;
    const ifr = root.querySelector('iframe');
    if (ifr) {
      try {
        const doc = ifr.contentDocument || (ifr.contentWindow && ifr.contentWindow.document);
        if (doc) return doc.querySelector('canvas');
      } catch (_) {}
    }
    return null;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  function slugify(s) {
    return String(s || 'assimilis-hologram').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hologram';
  }

  function exportHtml(objId) {
    const obj = getObj(objId || activeObjId);
    if (!obj) return;
    if (obj.type === 'output' && window.AssimilisHoloOutput && window.AssimilisHoloOutput.exportHtml) {
      window.AssimilisHoloOutput.exportHtml(obj.id);
      return;
    }
    if (obj.codeSrc) {
      downloadBlob(new Blob([obj.codeSrc], { type: 'text/html;charset=utf-8' }), slugify(obj.title) + '.html');
      toast('Downloaded standalone .HTML');
      return;
    }
    if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.exportCodeHtml) {
      window.AssimilisHoloStudio.exportCodeHtml(obj.id);
    }
  }

  function exportPng(objId) {
    const obj = getObj(objId || activeObjId);
    if (!obj) return;
    const cv = getActiveCanvasForCapture(obj);
    if (!cv) {
      toast('Snapshot works on live 3D / World / Sign canvases');
      return;
    }
    try {
      const dataUrl = cv.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = slugify(obj.title) + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('Downloaded .PNG snapshot');
    } catch (_) {
      toast('Browser blocked cross-origin canvas snapshot; use .HTML export');
    }
  }

  function toggleRecordWebm(objId) {
    if (activeRecorder && activeRecorder.state === 'recording') {
      activeRecorder.stop();
      return;
    }
    const obj = getObj(objId || activeObjId);
    const cv = getActiveCanvasForCapture(obj);
    if (!cv || typeof cv.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      toast('Live .WEBM recording requires an active canvas & MediaRecorder');
      return;
    }
    try {
      const stream = cv.captureStream(30);
      const chunks = [];
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
      activeRecorder = rec;
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        activeRecorder = null;
        if (chunks.length) {
          downloadBlob(new Blob(chunks, { type: 'video/webm' }), slugify(obj.title) + '.webm');
          toast('Saved animated .WEBM video!');
        }
        renderRightInspector();
      };
      rec.start();
      toast('Recording .WEBM (5s clip — click again to stop early)…');
      renderRightInspector();
      setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, 5000);
    } catch (e) {
      activeRecorder = null;
      toast('Recording unavailable on sandboxed frame — export .HTML instead');
    }
  }

  function renderRightInspector() {
    const host = document.getElementById('worldRightInspectorBody');
    if (!host) return;
    const obj = getObj(activeObjId);
    if (!obj || (obj.type !== 'holo_morph' && obj.type !== 'output')) {
      host.innerHTML = `
        <div class="aw-forge-empty" style="margin:8px 0">
          Click any <b>Hologram</b> on the Canvas to inspect, animate, switch art styles, remix with AI, or download.<br><br>
          Or summon one right now:
        </div>
        <div class="aw-forge-grid">
          <button type="button" class="aw-forge-chip on" onclick="AssimilisHoloForge.spawnWorld('world-earth')">Holo-Earth</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnWorld('world-cybercity')">CyberCity</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnWorld('world-island')">Neon Island</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnWorld('world-blackhole')">Black Hole</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnSign({text:'CYBERROCK',sub:'STARK LAB 3D SIGN'})">Animated Sign</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.spawnCad('cad-motor','BLDC Motor CAD')">3D Motor CAD</button>
        </div>`;
      return;
    }

    const idJs = jsStr(obj.id);
    const isOutput = obj.type === 'output';
    const kind = isOutput ? 'output' : (obj.forgeKind || obj.studioTab || 'cad');
    const style = obj.forgeStyle || 'hologram';
    const playing = isOutput ? (obj.spin !== false) : (kind === 'cad' || kind === 'graph3d' ? (obj.autoSpin !== false) : (obj.forgePlaying !== false));
    const speed = Number(obj.forgeSpeed != null ? obj.forgeSpeed : 1.0);
    const isRec = !!(activeRecorder && activeRecorder.state === 'recording');

    let modeControls = '';

    if (!isOutput && kind === 'world') {
      modeControls = `
        <div class="aw-forge-sec">
          <div class="aw-forge-k">3D WORLD ENVIRONMENT</div>
          <div class="aw-forge-grid">
            ${Object.entries(WORLD_PRESETS).map(([k, v]) => `<button type="button" class="aw-forge-chip${obj.worldPreset === k ? ' on' : ''}" onclick="AssimilisHoloForge.setWorldPreset('${idJs}','${k}')">${esc(v.name)}</button>`).join('')}
          </div>
          <label class="aw-forge-slider"><span>Motion Speed</span><input type="range" min="0.2" max="3" step="0.1" value="${speed}" oninput="AssimilisHoloForge.setSpeed('${idJs}',this.value)"><b>${speed.toFixed(1)}×</b></label>
        </div>`;
    } else if (!isOutput && kind === 'sign') {
      const sc = obj.signConfig || { text: obj.title, sub: 'STARK LAB', motion: 'pulse' };
      modeControls = `
        <div class="aw-forge-sec">
          <div class="aw-forge-k">ANIMATED SIGN TEXT</div>
          <input class="aw-forge-input" value="${esc(sc.text || '')}" placeholder="Headline text…" oninput="AssimilisHoloForge.setSignField('${idJs}','text',this.value)">
          <input class="aw-forge-input" value="${esc(sc.sub || '')}" placeholder="Subtitle…" oninput="AssimilisHoloForge.setSignField('${idJs}','sub',this.value)">
          <div class="aw-forge-k">MOTION EFFECT</div>
          <div class="aw-forge-row-btns">
            ${['pulse', 'scanline', 'glitch', 'tilt', 'wave'].map((m) => `<button type="button" class="aw-forge-chip${sc.motion === m ? ' on' : ''}" onclick="AssimilisHoloForge.setSignField('${idJs}','motion','${m}')">${m}</button>`).join('')}
          </div>
          <label class="aw-forge-slider"><span>Speed</span><input type="range" min="0.2" max="3" step="0.1" value="${speed}" oninput="AssimilisHoloForge.setSpeed('${idJs}',this.value)"><b>${speed.toFixed(1)}×</b></label>
        </div>`;
    } else if (!isOutput && (obj.studioTab === 'cad' || obj.studioTab === 'graph3d')) {
      const CAD = window.AssimilisCAD;
      const exPct = Math.round((obj.cadExplode || 0) * 100);
      const clipAx = obj.cadClipAxis || 'off';
      const presetList = CAD && CAD.PRESETS ? Object.entries(CAD.PRESETS) : [];
      const curPreset = CAD && CAD.PRESETS && CAD.PRESETS[obj.cadPreset || 'cad-motor'];
      const asm = CAD && CAD.buildAssembly ? (obj.cadRecipe ? CAD.compileCadRecipe(obj.cadRecipe) : CAD.buildAssembly(obj.cadPreset || 'cad-motor', obj.cadParams || {})) : null;
      const parts = (asm && asm.parts) || [];
      modeControls = `
        <div class="aw-forge-sec">
          <div class="aw-forge-k">3D CAD ASSEMBLY</div>
          <select class="aw-forge-input" onchange="AssimilisHoloStudio.setCadPreset('${idJs}',this.value);AssimilisHoloForge.renderRightInspector()">
            ${presetList.map(([k, v]) => `<option value="${esc(k)}"${(obj.cadPreset || 'cad-motor') === k ? ' selected' : ''}>${esc(v.name || k)}</option>`).join('')}
          </select>
          <label class="aw-forge-slider"><span>Explode</span><input type="range" min="0" max="100" value="${exPct}" oninput="AssimilisHoloStudio.setCadExplode('${idJs}',this.value/100);this.nextElementSibling.textContent=this.value+'%'"><b>${exPct}%</b></label>
          <div class="aw-forge-k">LASER CROSS-SECTION</div>
          <div class="aw-forge-row-btns">
            ${['off', 'x', 'y', 'z'].map((ax) => `<button type="button" class="aw-forge-chip${clipAx === ax ? ' on' : ''}" onclick="AssimilisHoloStudio.setCadClipAxis('${idJs}','${ax}');AssimilisHoloForge.renderRightInspector()">${ax.toUpperCase()}</button>`).join('')}
          </div>
          ${clipAx !== 'off' ? `<label class="aw-forge-slider"><span>Slice Plane</span><input type="range" min="-120" max="120" value="${Math.round((obj.cadClipVal || 0) * 100)}" oninput="AssimilisHoloStudio.setCadClipVal('${idJs}',this.value/100);this.nextElementSibling.textContent=(this.value/100).toFixed(2)"><b>${Number(obj.cadClipVal || 0).toFixed(2)}</b></label>` : ''}
          <div class="aw-forge-row-btns" style="margin-top:4px">
            <button type="button" class="aw-forge-chip${obj.cadShowSolid !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowSolid');AssimilisHoloForge.renderRightInspector()">Glass</button>
            <button type="button" class="aw-forge-chip${obj.cadShowWire !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowWire');AssimilisHoloForge.renderRightInspector()">Wire</button>
            <button type="button" class="aw-forge-chip${obj.cadShowCallouts !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowCallouts');AssimilisHoloForge.renderRightInspector()">Labels</button>
          </div>
          ${parts.length ? `<div class="aw-forge-k">PART TREE (${parts.length})</div><div class="aw-forge-parts">${parts.map((p, i) => `<button type="button" class="aw-forge-part${obj.cadSelectedPart === p.id ? ' on' : ''}" onclick="AssimilisHoloStudio.selectCadPart('${idJs}','${jsStr(p.id)}');AssimilisHoloForge.renderRightInspector()"><span>${String(i + 1).padStart(2, '0')}</span> ${esc(p.name || p.id)}</button>`).join('')}</div>` : ''}
          ${(curPreset && curPreset.params && curPreset.params.length) ? `<div class="aw-forge-k">PARAMETRIC SLIDERS</div>${curPreset.params.map((pr) => {
            const val = obj.cadParams && obj.cadParams[pr.key] != null ? obj.cadParams[pr.key] : pr.val;
            return `<label class="aw-forge-slider"><span>${esc(pr.label || pr.key)}</span><input type="range" min="${pr.min}" max="${pr.max}" step="${pr.step || 1}" value="${val}" oninput="AssimilisHoloStudio.setCadParam('${idJs}','${pr.key}',Number(this.value));this.nextElementSibling.textContent=this.value"><b>${val}</b></label>`;
          }).join('')}` : ''}
        </div>`;
    } else if (isOutput) {
      const exPct = Math.round((obj.explode || 0) * 100);
      modeControls = `
        <div class="aw-forge-sec">
          <div class="aw-forge-k">HOLO OUTPUT CONTROLS</div>
          <label class="aw-forge-slider"><span>Explode</span><input type="range" min="0" max="100" value="${exPct}" oninput="AssimilisHoloOutput.setExplode('${idJs}',this.value);this.nextElementSibling.textContent=this.value+'%'"><b>${exPct}%</b></label>
          <div class="aw-forge-row-btns">
            <button type="button" class="aw-forge-chip" onclick="AssimilisHoloOutput.toggleField('${idJs}','spin');AssimilisHoloForge.renderRightInspector()">${playing ? '⏸ Pause' : '▶ Animate'}</button>
            <button type="button" class="aw-forge-chip" onclick="AssimilisHoloOutput.popOutHud('${idJs}')">→ Core HUD</button>
          </div>
        </div>`;
    } else if (!isOutput && obj.studioTab === 'chart2d') {
      const ch = obj.chart2d || { kind: 'bar', raw: '' };
      modeControls = `
        <div class="aw-forge-sec">
          <div class="aw-forge-k">2D CHART STYLE</div>
          <div class="aw-forge-row-btns">
            ${['bar', 'line', 'area', 'scatter', 'donut', 'radar'].map((k) => `<button type="button" class="aw-forge-chip${ch.kind === k ? ' on' : ''}" onclick="AssimilisHoloStudio.set2DChartKind('${idJs}','${k}');AssimilisHoloForge.renderRightInspector()">${k}</button>`).join('')}
          </div>
        </div>`;
    }

    host.innerHTML = `
      <div class="aw-forge-headcard">
        <div class="aw-forge-title">${esc(obj.title || 'Hologram')}</div>
        <div class="aw-forge-sub">${esc(kind.toUpperCase())} · AUTO-SAVED ON CANVAS</div>
        <div class="aw-forge-row-btns" style="margin-top:6px">
          <button type="button" class="aw-forge-chip on" onclick="AssimilisHoloForge.togglePlay('${idJs}')">${playing ? '⏸ Pause' : '▶ Animate'}</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisWorld.toggleMaximize('${idJs}')">⛶ Fullscreen</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.saveObjectToLibrary('${idJs}')">★ Save</button>
        </div>
      </div>

      ${!isOutput ? `
      <div class="aw-forge-sec">
        <div class="aw-forge-k">VISUAL STYLE (HOLOGRAM ↔ ART)</div>
        <div class="aw-forge-row-btns">
          ${[['hologram', 'Hologram'], ['cel', 'Art / Cel'], ['neon', 'Neon'], ['blueprint', 'Blueprint'], ['solid', 'Solid']].map(([k, lbl]) =>
            `<button type="button" class="aw-forge-chip${style === k ? ' on' : ''}" onclick="AssimilisHoloForge.setStyle('${idJs}','${k}')">${lbl}</button>`).join('')}
        </div>
      </div>` : ''}

      ${modeControls}

      <div class="aw-forge-sec">
        <div class="aw-forge-k">ONE-PROMPT AI GENERATOR &amp; REMIX</div>
        <form class="aw-forge-remix" onsubmit="event.preventDefault();AssimilisHoloForge.remixObject('${idJs}')">
          <input id="forgeRemixInput" class="aw-forge-input" placeholder="e.g. cybercity, neon sign CYBERROCK, solar system…">
          <button type="submit" class="aw-forge-chip on" style="flex:0 0 auto">Forge</button>
        </form>
      </div>

      <div class="aw-forge-sec">
        <div class="aw-forge-k">DOWNLOAD &amp; EXPORT</div>
        <div class="aw-forge-grid">
          <button type="button" class="aw-forge-chip on" onclick="AssimilisHoloForge.exportHtml('${idJs}')">⬇ .HTML App</button>
          <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.exportPng('${idJs}')">📸 .PNG Image</button>
          <button type="button" class="aw-forge-chip${isRec ? ' on' : ''}" onclick="AssimilisHoloForge.toggleRecordWebm('${idJs}')">${isRec ? '⏹ Stop Rec' : '🎥 .WEBM Clip'}</button>
          ${(!isOutput && (obj.studioTab === 'cad' || obj.studioTab === 'graph3d'))
            ? `<button type="button" class="aw-forge-chip" onclick="AssimilisHoloStudio.exportCad('${idJs}','stl')">⬇ .STL 3D</button>
               <button type="button" class="aw-forge-chip" onclick="AssimilisHoloStudio.exportCad('${idJs}','obj')">⬇ .OBJ 3D</button>`
            : `<button type="button" class="aw-forge-chip" onclick="AssimilisHoloStudio.toggleFrameless('${idJs}')">${obj.frameless ? 'Show Frame' : 'Open-Air'}</button>`}
        </div>
      </div>

      ${(!isOutput && obj.codeSrc) ? `
      <div class="aw-forge-sec">
        <div class="aw-forge-k">LIVE CODE (EDIT &amp; APPLY)</div>
        <textarea id="forgeCodeEditor" class="aw-forge-ta" rows="5">${esc(obj.codeSrc)}</textarea>
        <button type="button" class="aw-forge-chip" onclick="AssimilisHoloForge.applyEditedCode('${idJs}')">Apply Code Changes</button>
      </div>` : ''}
    `;
  }

  // ========================================================================
  // 6. ONE-PROMPT NATURAL LANGUAGE ROUTER (Bottom Chat Bar & Right Remix Box)
  // ========================================================================
  function matchBuiltInCreation(raw) {
    const t = String(raw || '').trim();
    const l = t.toLowerCase();

    // Animated Sign / Logo
    if (/\b(?:animated\s+)?(?:neon|hologram|holographic|holo|kinetic|glowing|3d|led|cyber|retro|gold|spider[- ]?verse)?\s*sign\b/i.test(t)) {
      const forM = t.match(/\b(?:for|saying|with\s+text|titled?)\s+["']?([^"'\n,]{2,36})["']?/i);
      const quoteM = t.match(/["']([^"']{2,36})["']/);
      const headline = (quoteM && quoteM[1]) || (forM && forM[1].trim()) || 'ASSIMILIS LABS';
      const style = /\b(spider|cel|comic)\b/i.test(l) ? 'cel' : (/\b(gold|luxury)\b/i.test(l) ? 'gold' : (/\b(synth|retro)\b/i.test(l) ? 'synthwave' : (/\bneon\b/i.test(l) ? 'neon' : 'hologram')));
      const motion = /\bglitch\b/i.test(l) ? 'glitch' : (/\bwave\b/i.test(l) ? 'wave' : (/\btilt\b/i.test(l) ? 'tilt' : (/\bscan/i.test(l) ? 'scanline' : 'pulse')));
      return { kind: 'sign', cfg: { text: headline.toUpperCase(), sub: 'ASSIMILIS MOTION STUDIO', style, motion, speed: 1.0, playing: true } };
    }

    // 3D Worlds
    if (/\b(?:holo(?:gram|graphic)?[\s-]?)?(?:3d\s+)?(?:holo(?:gram|graphic)?\s+)?(?:orbital\s+)?(?:earth|globe)\b/i.test(t)) {
      return { kind: 'world', preset: 'world-earth' };
    }
    if (/\b(?:cyber\s*city|cyberpunk\s+(?:city|world|skyline|rooftop)|neon\s+(?:cyberpunk\s+)?(?:city|world|skyline)|3d\s+city|futuristic\s+city|skyline\s+world)\b/i.test(t)) {
      return { kind: 'world', preset: 'world-cybercity' };
    }
    if (/\b(?:floating\s+(?:neon\s+)?island|neon\s+island|3d\s+island|sky\s+island)\b/i.test(t)) {
      return { kind: 'world', preset: 'world-island' };
    }
    if (/\b(?:black\s*hole|event\s+horizon|accretion\s+disk|3d\s+galaxy|space\s+world)\b/i.test(t)) {
      return { kind: 'world', preset: 'world-blackhole' };
    }

    // Parametric 3D CAD Models
    const cadMap = [
      [/\b(bldc|brushless|electric\s*motor|motor|stator|rotor)\b/i, 'cad-motor', 'BLDC Motor CAD'],
      [/\b(gearbox|planetary\s*gear|gears?|transmission)\b/i, 'cad-gearbox', 'Planetary Gearbox'],
      [/\b(sports?\s*car|supercar|coupe|3d\s*car)\b/i, 'cad-car', 'Sports Car CAD'],
      [/\b(turbine|jet\s*engine|turbofan)\b/i, 'cad-turbine', 'Jet Turbine CAD'],
      [/\b(pcb|circuit\s*board|controller\s*board)\b/i, 'cad-pcb', 'Controller PCB'],
      [/\b(3d\s*surface|surface\s*graph|terrain\s*graph)\b/i, 'cad-surface', '3D Surface Graph'],
      [/\b(3d\s*bar|3d\s*histogram)\b/i, 'cad-bars3d', '3D Bar Matrix']
    ];
    for (let i = 0; i < cadMap.length; i++) {
      if (cadMap[i][0].test(t)) return { kind: 'cad', preset: cadMap[i][1], title: cadMap[i][2] };
    }

    // 2D Charts
    if (/\b(2d\s*(?:bar|line|area|scatter|donut|pie|radar)?\s*chart|bar\s*chart|line\s*chart|radar\s*chart|donut\s*chart)\b/i.test(t)) {
      const kindM = l.match(/\b(bar|line|area|scatter|donut|radar)\b/);
      const nums = t.match(/-?\d+(?:\.\d+)?/g);
      const rawCsv = (nums && nums.length >= 2) ? nums.slice(0, 12).map((n, i) => `P${i + 1},${n}`).join('\n') : 'Q1,24\nQ2,48\nQ3,76\nQ4,94';
      return { kind: 'chart2d', chartKind: kindM ? kindM[1] : 'bar', raw: rawCsv };
    }

    return null;
  }

  async function generateAiCodeWorld(objId, promptText) {
    try {
      const sys = 'Return ONLY a single complete self-contained HTML5 document (<!doctype html>...</html>) with zero external CDN dependencies using pure HTML5 Canvas or WebGL2. Make it dark obsidian background (#050914), glowing cyan (#08b6e8) and crimson (#e81c2e) futuristic interactive 3D/visual art with mouse drag orbit/interaction and smooth 60fps animation. No markdown prose outside HTML.';
      const res = await fetch('/api/world/models/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `${sys}\n\nCreate interactive visual/3D world: ${promptText}` })
      });
      if (!res.ok) return;
      const data = await res.json();
      const txt = String(data.text || data.reply || data.content || '');
      const m = txt.match(/<!doctype html[\s\S]*<\/html>|<html[\s\S]*<\/html>/i);
      if (!m) return;
      const obj = getObj(objId);
      if (!obj) return;
      obj.codeSrc = m[0];
      obj.forgeKind = 'code';
      if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.applyCodeSrc) {
        window.AssimilisHoloStudio.applyCodeSrc(obj.id, obj.codeSrc);
      }
      if (window.AssimilisWorld && window.AssimilisWorld.saveWorld) window.AssimilisWorld.saveWorld();
      renderRightInspector();
      toast('AI 3D World materialized & saved!');
    } catch (_) {}
  }

  function handlePrompt(text) {
    const raw = String(text || '').trim();
    if (!raw) return '';
    const isVerb = /\b(generate|create|build|make|spawn|show|plot|design|forge|render)\b/i.test(raw);
    if (!isVerb) return '';

    const hit = matchBuiltInCreation(raw);
    if (hit) {
      if (hit.kind === 'world') {
        spawnWorld(hit.preset);
        return `Forged interactive 3D World: ${WORLD_PRESETS[hit.preset].name}`;
      }
      if (hit.kind === 'sign') {
        spawnSign(hit.cfg);
        return `Forged Animated Sign: "${hit.cfg.text}"`;
      }
      if (hit.kind === 'cad') {
        spawnCad(hit.preset, hit.title);
        return `Forged 3D CAD Hologram: ${hit.title}`;
      }
      if (hit.kind === 'chart2d') {
        spawnUnifiedHologram({
          title: `2D ${hit.chartKind.toUpperCase()} Chart`,
          studioTab: 'chart2d',
          forgeKind: 'chart2d',
          frameless: false,
          drawer: 'closed',
          chart2d: { kind: hit.chartKind, title: `2D ${hit.chartKind.toUpperCase()} Chart`, raw: hit.raw }
        });
        return `Forged 2D ${hit.chartKind} Chart Hologram`;
      }
    }

    // Any other "generate a 3D <anything> world/scene/simulation" → instant starter world + live AI code generation
    if (/\b(3d\s+world|3d\s+scene|3d\s+model|3d\s+simulation|hologram\s+of|interactive\s+3d|webgl|three\.?js)\b/i.test(raw)) {
      const label = raw.replace(/^(generate|create|build|make|spawn|forge|render)\s+(a|an|the)?\s*/i, '').slice(0, 38) || 'AI 3D World';
      const obj = spawnWorld('world-earth');
      if (obj) {
        obj.title = label;
        generateAiCodeWorld(obj.id, raw);
      }
      return `Forging AI 3D creation "${label}"…`;
    }

    return '';
  }

  function remixObject(objId) {
    const inp = document.getElementById('forgeRemixInput');
    const txt = inp ? inp.value.trim() : '';
    const obj = getObj(objId || activeObjId);
    if (!txt || !obj) return;
    if (inp) inp.value = '';

    const hit = matchBuiltInCreation('generate ' + txt);
    if (hit && obj.type === 'holo_morph') {
      if (hit.kind === 'world') {
        obj.forgeKind = 'world';
        obj.worldPreset = hit.preset;
        obj.title = WORLD_PRESETS[hit.preset].name;
        if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.setTab) window.AssimilisHoloStudio.setTab(obj.id, 'code');
        applyForgeUpdate(obj);
        toast(`Switched to ${obj.title}`);
        return;
      }
      if (hit.kind === 'sign') {
        obj.forgeKind = 'sign';
        obj.signConfig = hit.cfg;
        obj.title = hit.cfg.text + ' (Sign)';
        if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.setTab) window.AssimilisHoloStudio.setTab(obj.id, 'code');
        applyForgeUpdate(obj);
        toast(`Updated Animated Sign: ${hit.cfg.text}`);
        return;
      }
      if (hit.kind === 'cad') {
        obj.forgeKind = 'cad';
        obj.title = hit.title;
        if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.setTab) window.AssimilisHoloStudio.setTab(obj.id, 'cad');
        if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.setCadPreset) window.AssimilisHoloStudio.setCadPreset(obj.id, hit.preset);
        renderRightInspector();
        toast(`Morphed CAD to ${hit.title}`);
        return;
      }
    }

    // Fallback: ask Hermes to code-generate the remix directly into this Hologram object!
    toast('AI Forging custom interactive code…');
    if (obj.type === 'holo_morph' && window.AssimilisHoloStudio && window.AssimilisHoloStudio.setTab) {
      window.AssimilisHoloStudio.setTab(obj.id, 'code');
    }
    generateAiCodeWorld(obj.id, txt);
  }

  // ========================================================================
  // 7. INSPECTOR ACTION HANDLERS
  // ========================================================================
  const API = {
    WORLD_PRESETS,
    buildWorldHtml,
    buildSignHtml,
    spawnWorld,
    spawnSign,
    spawnCad,
    spawnUnifiedHologram,
    inspectObject,
    toggleInspector,
    setPanelOpen,
    renderRightInspector,
    renderCreationsLibrary,
    saveObjectToLibrary,
    spawnFromCreation,
    deleteCreation,
    handlePrompt,
    remixObject,
    exportHtml,
    exportPng,
    toggleRecordWebm,

    togglePlay(objId) {
      const obj = getObj(objId || activeObjId);
      if (!obj) return;
      if (obj.type === 'output' && window.AssimilisHoloOutput) {
        window.AssimilisHoloOutput.toggleField(obj.id, 'spin');
        renderRightInspector();
        return;
      }
      if (obj.studioTab === 'cad' || obj.studioTab === 'graph3d') {
        if (window.AssimilisHoloStudio) window.AssimilisHoloStudio.toggleField(obj.id, 'autoSpin');
        renderRightInspector();
        return;
      }
      obj.forgePlaying = obj.forgePlaying === false;
      applyForgeUpdate(obj);
    },

    setStyle(objId, style) {
      const obj = getObj(objId || activeObjId);
      if (!obj) return;
      obj.forgeStyle = style;
      if (obj.studioTab === 'cad' || obj.studioTab === 'graph3d') {
        if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.setTheme) {
          const map = { hologram: 'violet', cel: 'amber', neon: 'cyan', blueprint: 'cyan', solid: 'graphite' };
          window.AssimilisHoloStudio.setTheme(obj.id, map[style] || 'violet');
        }
        if (style === 'cel' && window.AssimilisHoloStudio) {
          obj.cadOnTwos = true;
        } else if (obj.cadOnTwos) {
          obj.cadOnTwos = false;
        }
        renderRightInspector();
        return;
      }
      applyForgeUpdate(obj);
    },

    setWorldPreset(objId, presetId) {
      const obj = getObj(objId || activeObjId);
      if (!obj) return;
      obj.forgeKind = 'world';
      obj.worldPreset = presetId;
      obj.title = (WORLD_PRESETS[presetId] && WORLD_PRESETS[presetId].name) || '3D World';
      applyForgeUpdate(obj);
    },

    setSpeed(objId, val) {
      const obj = getObj(objId || activeObjId);
      if (!obj) return;
      obj.forgeSpeed = Math.max(0.2, Math.min(3.0, parseFloat(val) || 1.0));
      applyForgeUpdate(obj);
    },

    setSignField(objId, key, val) {
      const obj = getObj(objId || activeObjId);
      if (!obj) return;
      obj.signConfig = Object.assign({ text: 'ASSIMILIS LABS', sub: 'STARK LAB', style: obj.forgeStyle || 'hologram', motion: 'pulse' }, obj.signConfig || {});
      obj.signConfig[key] = val;
      if (key === 'text') obj.title = (val || 'Sign') + ' (Sign)';
      applyForgeUpdate(obj);
    },

    applyEditedCode(objId) {
      const obj = getObj(objId || activeObjId);
      const ta = document.getElementById('forgeCodeEditor');
      if (!obj || !ta) return;
      obj.codeSrc = ta.value;
      if (window.AssimilisHoloStudio && window.AssimilisHoloStudio.applyCodeSrc) {
        window.AssimilisHoloStudio.applyCodeSrc(obj.id, obj.codeSrc);
      }
      if (window.AssimilisWorld && window.AssimilisWorld.saveWorld) window.AssimilisWorld.saveWorld();
      toast('Applied live code changes');
    }
  };

  window.AssimilisHoloForge = API;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { renderCreationsLibrary(); renderRightInspector(); });
  } else {
    renderCreationsLibrary();
    renderRightInspector();
  }
})();
