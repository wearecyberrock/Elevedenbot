import { readFileSync } from 'node:fs';

// Assimilis header. Design ref: Claude's glitch-reveal-video (Elevedenbot 83750d96):
// red/cyan channel split on a near-black base; red is the owner's primary colour.
// Pure SDK extension: no engine fork, provider call, telemetry or shell execution.
const ART = [
 ' █████   ██████  ██████ ██ ███    ███ ██ ██      ██  ██████',
 '██   ██ ██      ██      ██ ████  ████ ██ ██      ██ ██     ',
 '███████  █████   █████  ██ ██ ████ ██ ██ ██      ██  █████ ',
 '██   ██      ██      ██ ██ ██  ██  ██ ██ ██      ██      ██',
 '██   ██ ██████  ██████  ██ ██      ██ ██ ███████ ██ ██████ '
];
const clean = v => String(v ?? 'unknown').replace(/[\x00-\x1f\x7f-\x9f]/g, '').slice(0,180);
function vigilLines() {
 try {
  const s=JSON.parse(readFileSync('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/data/vigil/state.json','utf8'));
  const a=s.lastAudit || {};
  return ['VIGIL · defensive tool · saved evidence, not a fresh scan',
   `Last audit: ${clean(a.at)}`, `Coverage complete: ${a.complete === true ? 'yes' : 'NO — incomplete coverage'}`,
   `Recorded score: ${clean(a.score)} (not a safety certificate)`,
   'Read-only display: no audit, remediation, approval consumption or alert sent.',
   'Ask the agent: "Vigil status" or "show pending Vigil approvals".',
   'Server-changing actions require the existing verified-owner approval gate.'];
 } catch { return ['VIGIL · defensive tool','Saved audit evidence unavailable; status unknown.','No server changes or notifications performed.']; }
}
export default function register(sdk) {
 const {Box,Text,Dialog,Overlay,React,h,defineWidgetApp,openWidget}=sdk;
 function Header({motion,t,cols,rows}) {
  const [tick,setTick]=React.useState(0);
  React.useEffect(()=>{
   if(!motion) return;
   const timer=setInterval(()=>setTick(x=>(x+1)%10),700);
   return ()=>clearInterval(timer);
  },[motion]);
  const red=t.color.accent, cyan=t.color.label;
  if(cols<64 || rows<24) return h(Box,{flexDirection:'row',columnGap:1},
   h(Text,{bold:true,color:red},'▌ASSIMILIS'),h(Text,{color:t.color.muted,wrap:'truncate'},'· runs on Hermes'));
  // One row at a time takes the cyan "plate", offset by a column: a restrained RGB split.
  const glitch=motion && tick<ART.length ? tick : (motion ? -1 : 2);
  const w=Math.max(20,cols-2);
  return h(Box,{flexDirection:'column',width:w},
   ...ART.map((line,i)=>h(Text,{key:i,bold:true,color:i===glitch?cyan:red,wrap:'truncate'},(i===glitch && motion?' ':'')+line)),
   h(Text,{color:red,wrap:'truncate'},'▀'.repeat(Math.min(ART[0].length,w))),
   h(Text,{color:t.color.muted,wrap:'truncate'},'Assimilis · controlled assimilation · runs on Hermes | /assimilation /vigil /agy /eden-memory /inspect | /assimilis still'));
 }
 const headerSpec=(id,help)=>({id,help,mode:'ambient',zone:'dock-top',
  init:arg=>({motion:arg.trim()!=='still' && process.env.UNNAME_REDUCED_MOTION!=='1' && process.env.ASSIMILIS_REDUCED_MOTION!=='1'}),
  reduce:(s,{ch,key})=>key.escape||ch==='q'?null:s,
  render:({state,t,cols,rows})=>h(Header,{motion:state.motion,t,cols,rows})});
 const header=defineWidgetApp(headerSpec('assimilis','fixed ASSIMILIS header (still = motion off)'));
 // Compatibility alias for the old command name.
 defineWidgetApp(headerSpec('unname','alias of /assimilis'));
 function panel(id,title,getLines) {
  return defineWidgetApp({id,help:title,mode:'modal',init:()=>({lines:getLines(),offset:0}),
   reduce:(s,{ch,key})=>{
    if(key.escape || ch==='q') return null;
    const delta=key.pageDown?5:key.pageUp?-5:key.downArrow?1:key.upArrow?-1:0;
    return delta?{...s,offset:Math.max(0,Math.min(Math.max(0,s.lines.length-1),s.offset+delta))}:s;
   },
   render:({state,t,cols,rows})=>h(Overlay,{},h(Dialog,{width:Math.max(24,Math.min(92,cols-4))},
    h(Box,{flexDirection:'column'},h(Text,{bold:true,color:t.color.label},title),
     ...state.lines.slice(state.offset,state.offset+Math.max(1,Math.min(8,rows-9))).map((l,i)=>h(Text,{key:i,color:t.color.text,wrap:'wrap'},l)),
     h(Text,{color:t.color.muted},'↑/↓ or PgUp/PgDn · q/Esc close · transcript position preserved'))))});
 }
 panel('assimilation','Assimilis · assimilation engine',()=>{
  let latest;try{latest=JSON.parse(readFileSync('/root/.local/state/assimilis-engine/uid-0/latest.json','utf8'));}catch{}
  return ['Engine: /opt/assimilis-engine · REA 6.5.0 static JS/Electron analyzer is executable.',
   'Shell: assimilis engine status',
   'Shell: assimilis assimilate /absolute/authorized/source --name module-v1',
   latest?`Latest: ${clean(latest.name)} · ${clean(latest.state)} · REA executed: ${latest.reaExecuted===true}`:'No intake has been run in the owner state yet.',
   latest?`Evidence: ${clean(latest.reaEvidenceId)}`:'REA evidence is retained after an analysis.',
   'Candidate quarantine/analysis/staging only. Target tests, benchmarks and production promotion remain gated.',
   'Opening this panel does not run a job or change production.'];
 });
 panel('vigil','Vigil · defence status',vigilLines);
 panel('agy','AGY · external backend',()=>[
  'AGY is an external proprietary execution/review backend, not the Assimilis open-source core.',
  'An adapter may invoke the installed CLI; its code is not absorbed or rebranded as ours.',
  'Use the agent to delegate a scoped task to AGY. No work is dispatched by opening this panel.',
  'Source, identity, provider cost, approval and worker status must remain explicit.',
  'Hermes runtime + Vigil integration + Eden Memory are separate components.']);
 panel('eden-memory','Eden Memory · purpose and boundaries',()=>[
  'Formerly ANANSI: a replaceable memory and system-understanding component, not the product identity.',
  'Goal: understand installed components, code provenance, APIs, versions and compatibility as open-source capabilities are added.',
  'Separate system knowledge from personal/customer memory.',
  'Multiple users require trusted user/tenant/session identity and isolated retrieval/write permissions.',
  'A shared engine must NOT mean shared private history, credentials or writable memory.',
  'This panel documents the contract; it does not activate or certify the memory integration.']);
 panel('inspect','Assimilis · component inspector',()=>[
  'CORE: Hermes execution/runtime, sessions and tools.',
  'VIGIL: defensive monitoring integration; /vigil shows saved evidence.',
  'EDEN MEMORY: system understanding + isolated memory; /eden-memory explains boundaries.',
  'AGY: optional external proprietary backend; /agy explains the adapter boundary.',
  'CHAT: inner transcript scrolls while this header stays pinned.',
  'SCROLL: Page Up/Down controls the transcript; inspector has its own scroll position.',
  'TITLE: /assimilis toggles the header; /assimilis still = static (old /unname still works).',
  'TOOLS: /help and the native tool/skill panels; F2 workspace menu.',
  'SESSIONS: same engine, separate conversations; no implicit takeover of the old chat.',
  'TENANCY: multi-user isolation must be verified independently of this interface.',
  'DESIGN: near-black base, Assimilis red with a cyan channel-split row, no input-blocking effects.',
  'SOURCE: Claude-authored glitch-reveal-video in Elevedenbot at 83750d96; not a newly discovered standalone design sheet.']);
 openWidget(header,header.init(''));
}
