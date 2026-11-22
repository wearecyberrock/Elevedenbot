export function safe(p) {
  if (typeof p !== 'string' || p.length > 200 || !p.split('/').every(x => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x) && x !== '.' && x !== '..')) throw Error('Unsafe relative path');
  return p;
}
export function projectName(p) {
  safe(p);
  if (p.includes('/') || p.length > 64) throw Error('Unsafe project name');
  return p;
}
// The one place Carmic's limits, stage sizes and export sizes live. Change a number here, then rebuild the editor
// (components/carmic/README.md, "Limits"). tool_backend.py, carmic.py and render_job.cjs read this same block: it is
// plain JSON between the two markers, so keep it JSON (no comments, no trailing commas).
//   duration, fps, layers, keys      the longest scene, its top frame rate, and how many layers and keys per object
//   array, string, depth, number     the widest list, longest text, deepest nesting and largest number in a scene
//   sceneChars, sceneFileBytes       the scene as compact JSON, and its scene.yaml file on disk
//   uploadBytes, assetsBytes         one asset sent in a single upload, and all of a project's assets in a render
//   proofFrames                      frames on a proof sheet
//   formats                          stage size of each format, in stage pixels (what layers are placed in)
//   qualities                        export size = stage size x this (the proof format is always x1)
//   exportFps                        the frame rates the editor offers
//   pieceUploadOver, exportBytes     an export above the first goes to the server in ordered pieces; the second is
//                                    the largest export the editor will send (the server has its own limit too)
//   exportMemoryBytes                the largest export held in memory when the browser has no private file store
//   exportWork                       the most an in-browser export may be, in megapixel-frames (width x height x
//                                    frames / 1,000,000); above it the scene needs the server render queue
//   sandbox                          what the sandboxed server render (tool_backend.py) takes today
export const LIMITS = Object.freeze(/*CARMIC-LIMITS*/{
  "duration": 600,
  "fps": 60,
  "layers": 1000,
  "keys": 5000,
  "array": 5000,
  "string": 20000,
  "depth": 30,
  "number": 1000000,
  "sceneChars": 4000000,
  "sceneFileBytes": 12582912,
  "uploadBytes": 26214400,
  "assetsBytes": 104857600,
  "proofFrames": 12,
  "formats": {"proof": [640, 360], "vertical": [720, 1280], "square": [720, 720], "horizontal": [1280, 720]},
  "qualities": {"720p": 1, "1080p": 1.5, "1440p": 2, "4k": 3},
  "exportFps": [24, 30, 60],
  "pieceUploadOver": 16777216,
  "exportBytes": 4294967296,
  "exportMemoryBytes": 268435456,
  "exportWork": 40000,
  "sandbox": {"duration": 10, "fps": 30, "pixels": 921600, "outputBytes": 26214400}
}/*END-CARMIC-LIMITS*/);
// Export size of a scene: [width, height, scale]. A scene with no `quality` exports at its stage size, as before.
export function outputSize(s, limits = LIMITS) {
  const stage = Object.hasOwn(limits.formats, s?.format) ? limits.formats[s.format] : null;
  if (!stage) throw Error('Unknown format');
  const q = s.quality ?? '720p';
  if (!Object.hasOwn(limits.qualities, q)) throw Error('Unknown export quality');
  const k = s.format === 'proof' ? 1 : limits.qualities[q];
  return [Math.round(stage[0] * k), Math.round(stage[1] * k), k];
}
// What an export of this scene is: size, frames, an H.264 bitrate and level that fit it, an estimate of the file,
// and whether the browser may do it (`reason` says why not).
export function exportPlan(s, limits = LIMITS) {
  const [width, height, scale] = outputSize(s, limits), fps = s.fps, frames = Math.round(s.duration * fps);
  // 4.8 bits a pixel a second at up to 30 fps, half as much again above it: 10 Mbit/s for 1080p30, 40 for 4K30.
  const bitrate = s.format === 'proof' ? 12e6 : Math.min(80e6, Math.max(2e6, Math.round(width * height * 4.8 * (fps > 30 ? 1.5 : 1))));
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16) * fps; // H.264 level 5.1 carries 983,040 a second
  const bytes = Math.round(s.duration * (bitrate / 8 * 1.05 + 24000) + 65536);
  const work = width * height * frames / 1e6;
  const reason = work > limits.exportWork ? `This export is ${Math.round(work).toLocaleString('en')} megapixel-frames (${width}×${height}, ${frames} frames); the browser export stops at ${limits.exportWork.toLocaleString('en')}. It needs the server render queue, which is not built yet. Until then: a smaller size, a lower frame rate or a shorter scene.`
    : bytes > limits.exportBytes ? `This export would be about ${Math.round(bytes / 1048576)} MB; the limit is ${Math.round(limits.exportBytes / 1048576)} MB.` : '';
  return {width, height, scale, fps, frames, bitrate, codec: blocks > 983040 ? 'avc1.640034' : 'avc1.640033', bytes, work, reason};
}
export function validate(s, limits = LIMITS) {
  const L = limits;
  if (!s || !Number.isFinite(s.duration) || s.duration < .1 || s.duration > L.duration || !Number.isInteger(s.fps) || s.fps < 1 || s.fps > L.fps || typeof s.format !== 'string' || !Object.hasOwn(L.formats, s.format) || !Array.isArray(s.layers) || s.layers.length > L.layers) throw Error(`Scene exceeds limits (${L.duration}s, ${L.fps}fps, ${L.layers} layers)`);
  if (s.quality !== undefined && (typeof s.quality !== 'string' || !Object.hasOwn(L.qualities, s.quality))) throw Error('Unknown export quality');
  const numeric = new Set(['t','dur','duration','x','y','z','scale','zoom','rot','rotX','rotY','opacity','size','wrap','cps','typeAt']);
  const pair = (v) => Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && Number.isFinite(n));
  const walk = (o, trail = [], depth = 0) => {
    if (depth > L.depth) throw Error('Too deep');
    if (Array.isArray(o) && o.length > L.array) throw Error('Array limit');
    if (typeof o === 'string' && o.length > L.string) throw Error('String limit');
    if (typeof o === 'number' && (!Number.isFinite(o) || Math.abs(o) > L.number)) throw Error('Number limit');
    if (o && typeof o === 'object') for (const [k,v] of Object.entries(o)) {
      if (['__proto__','prototype','constructor'].includes(k)) throw Error('Unsafe key');
      if (numeric.has(k) && typeof v !== 'number') {
        const particleSize = k === 'size' && o.type === 'particles' && trail.length === 2 && trail[0] === 'layers' && pair(v) && v[0] > 0 && v[1] >= v[0] && v[1] <= 4096;
        const timeRange = k === 't' && (trail.at(-1) === 'path' || trail.join('.') === 'camera.follow') && pair(v) && v[0] >= 0 && v[1] >= v[0] && v[1] <= s.duration;
        if (!particleSize && !timeRange) throw Error('Numeric field required: ' + k);
      }
      if (k === 'src') safe(v);
      if (k === 'keys' && (!Array.isArray(v) || v.length > L.keys)) throw Error('Too many keys');
      walk(v, [...trail,k], depth + 1);
    }
  };
  walk(s);
  if (JSON.stringify(s).length > L.sceneChars) throw Error('Scene too large');
  return s;
}
export function bridge({sid,base,fence,nativeFetch,parse,stringify,newScene,signal}) {
  const root='carmic-projects/';
  const checked = async fn => { fence(); const result=await fn(); fence(); return result; };
  const guarded = response => new Proxy(response, {get(target,key) {
    if (['json','text','blob','arrayBuffer','formData'].includes(key)) return (...args) => checked(() => target[key](...args));
    if (key === 'clone') return () => {fence(); return guarded(target.clone());};
    const value=Reflect.get(target,key,target); return typeof value === 'function' ? value.bind(target) : value;
  }});
  const endpoint=(name,params)=>{const u=new URL(name,base);if(params)u.search=new URLSearchParams({session_id:sid,...params});return u;};
  const req=async(name,init,params)=>guarded(await checked(()=>nativeFetch(endpoint(name,params),{credentials:'same-origin',cache:'no-store',...init,signal})));
  const post=async(name,payload)=>{const r=await req(name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:sid,...payload})});if(!r.ok)throw Error(await r.text());return r.json();};
  // Text is read through the raw route too: the native text route stops at 400,000 bytes, a scene does not.
  const read=async(path,raw=false)=>{const r=await req('api/file/raw',null,{path});if(!r.ok)throw Object.assign(Error('Read failed '+r.status),{status:r.status});return raw?r:r.text();};
  const save=async(path,content)=>{if(typeof content!=='string'||content.length>LIMITS.sceneFileBytes)throw Error('Scene file too large');let exists=true;try{await read(path);}catch(e){if(e.status===404)exists=false;else throw e;}fence();await post(exists?'api/file/save':'api/file/create',{path,content});if(await read(path)!==content)throw Error('Save readback mismatch');fence();};
  const digest=async bytes=>new Uint8Array(await checked(()=>crypto.subtle.digest('SHA-256',bytes)));
  const hash=async bytes=>Array.from(await digest(bytes)).join(',');
  const hex=async bytes=>Array.from(await digest(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  // A long export goes to the server in ordered pieces (webui/api/world_carmic_export.py), so it is never one request
  // and never has to fit the single-upload limit. Each piece carries its SHA-256 and the server refuses a piece that
  // does not match. At the end the server reads the finished file back from the workspace, piece by piece, and
  // answers with the hash of those hashes; it must equal the hash of what was sent here.
  const call=async(name,payload)=>{const r=await req(name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:sid,...payload})});let data={};try{data=await r.json();}catch(_){}if(!r.ok)throw Object.assign(Error(data.error||'Request failed '+r.status),{status:r.status});return data;};
  const pieces=async(project,blob,onProgress)=>{
    fence();if(blob.size>LIMITS.exportBytes)throw Error('Export is over the limit');
    let job;
    try{job=await call('api/world/carmic/export',{op:'new',project,name:'export.mp4',size:blob.size});}
    catch(e){if(e.status===404)throw Error('This server cannot take a long export yet: it has to be restarted after its update. Shorter or smaller exports still work.');throw e;}
    if(!job||typeof job.id!=='string'||!Number.isInteger(job.chunk)||job.chunk<65536)throw Error('Invalid export response');
    try{
      const sent=[];
      for(let seq=0,at=0;at<blob.size;seq++,at+=job.chunk){
        const bytes=await checked(()=>blob.slice(at,at+job.chunk).arrayBuffer()),sha=await hex(bytes);
        let r,tries=0;
        for(;;){ // one more try when the connection drops; the server ignores a repeat of the piece it already has
          try{r=await req('api/world/carmic/export/chunk',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:bytes},{id:job.id,seq:String(seq),sha256:sha});break;}
          catch(e){fence();if(++tries>1||signal?.aborted)throw e;}
        }
        let data={};try{data=await r.json();}catch(_){}
        if(!r.ok)throw Error(data.error||'Piece '+seq+' failed '+r.status);
        if(data.sha256!==sha||data.next!==seq+1)throw Error('Upload readback mismatch');
        sent.push(sha);if(onProgress)onProgress(Math.min(blob.size,at+job.chunk),blob.size);
      }
      const chain=await hex(new TextEncoder().encode(sent.join(''))),done=await call('api/world/carmic/export',{op:'finish',id:job.id,pieces:sent.length,digest:chain});
      if(done.digest!==chain||done.bytes!==blob.size||typeof done.filename!=='string'||done.filename.includes('/'))throw Error('Upload readback mismatch');
      fence();return root+project+'/'+safe(done.filename);
    }catch(e){try{await call('api/world/carmic/export',{op:'cancel',id:job.id});}catch(_){}throw e;}
  };
  const upload=async(path,blob,onProgress)=>{
    fence();if(!(blob instanceof Blob))throw Error('Upload limit');
    const parts=path.split('/'),filename=parts.pop();
    if(filename==='export.mp4'&&parts.length===2&&blob.size>LIMITS.pieceUploadOver)return pieces(parts[1],blob,onProgress);
    if(blob.size>LIMITS.uploadBytes)throw Error('Upload limit');
    if(!/\.(png|jpg|jpeg|webp|gif|mp4|wav|mp3|m4a|ogg)$/i.test(filename))throw Error('Unsupported asset');
    const form=new FormData();form.append('session_id',sid);form.append('path',parts.join('/'));form.append('file',blob,filename);
    const r=await req('api/workspace/upload',{method:'POST',body:form});if(!r.ok)throw Error(await r.text());
    const data=await r.json(),f=data.files?.[0]||data;
    if(!f||!f.filename||f.extracted||f.filename.includes('/'))throw Error('Invalid upload response');
    const final=parts.join('/')+'/'+safe(f.filename);
    const got=await(await read(final,true)).arrayBuffer(),wanted=await checked(()=>blob.arrayBuffer());
    if(await hash(got)!==await hash(wanted))throw Error('Upload readback mismatch');fence();return final;
  };
  const names = async () => {let list=[];try{list=JSON.parse(await read(root+'index.json'));}catch(e){if(e.status!==404)throw e;}if(!Array.isArray(list)||list.length>1000)throw Error('Invalid project list');list.forEach(projectName);fence();return list;};
  return async function carmicFetch(input,init={}) {
    fence();const p=String(input);let m;
    if(p==='/api/list')return guarded(Response.json(await names()));
    if(m=p.match(/^\/api\/scene\/([^/]+)$/)) {
      const name=projectName(decodeURIComponent(m[1])),path=root+name+'/scene.yaml';let s;
      if(init.method==='PUT'){s=validate(JSON.parse(init.body));await save(path,stringify(s));}
      else {
        try{s=validate(parse(await read(path)));}catch(e){
          if(e.status!==404)throw e;
          s=validate({...newScene(name),fps:12,duration:2,format:'proof'});await save(path,stringify(s));
          const list=await names();if(!list.includes(name)){list.push(name);await save(root+'index.json',JSON.stringify(list));}
        }
      }
      fence();return guarded(Response.json(s));
    }
    if(m=p.match(/^\/api\/file\/([^/]+)\/(.+)$/)) {
      const name=projectName(decodeURIComponent(m[1])),rel=safe(decodeURIComponent(m[2]));
      const final=await upload(root+name+'/'+rel,init.body,typeof init.onProgress==='function'?init.onProgress:null);fence();return guarded(new Response(final.slice((root+name+'/').length)));
    }
    if(m=p.match(/^\/projects\/([^/]+)\/(.+)$/))return read(root+projectName(m[1])+'/'+safe(m[2]),true);
    throw Error('Blocked Carmic request');
  };
}
