export function safe(p) {
  if (typeof p !== 'string' || p.length > 200 || !p.split('/').every(x => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x) && x !== '.' && x !== '..')) throw Error('Unsafe relative path');
  return p;
}
export function projectName(p) {
  safe(p);
  if (p.includes('/') || p.length > 64) throw Error('Unsafe project name');
  return p;
}
export function validate(s) {
  if (!s || !Number.isFinite(s.duration) || s.duration < .1 || s.duration > 10 || !Number.isInteger(s.fps) || s.fps < 1 || s.fps > 30 || !['vertical','horizontal','proof'].includes(s.format) || !Array.isArray(s.layers) || s.layers.length > 100) throw Error('Scene exceeds limits (10s, 30fps, 100 layers)');
  const numeric = new Set(['t','dur','duration','x','y','z','scale','zoom','rot','rotX','rotY','opacity','size','wrap','cps','typeAt']);
  const pair = (v) => Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && Number.isFinite(n));
  const walk = (o, trail = [], depth = 0) => {
    if (depth > 30) throw Error('Too deep');
    if (Array.isArray(o) && o.length > 1000) throw Error('Array limit');
    if (typeof o === 'string' && o.length > 20000) throw Error('String limit');
    if (typeof o === 'number' && (!Number.isFinite(o) || Math.abs(o) > 1e6)) throw Error('Number limit');
    if (o && typeof o === 'object') for (const [k,v] of Object.entries(o)) {
      if (['__proto__','prototype','constructor'].includes(k)) throw Error('Unsafe key');
      if (numeric.has(k) && typeof v !== 'number') {
        const particleSize = k === 'size' && o.type === 'particles' && trail.length === 2 && trail[0] === 'layers' && pair(v) && v[0] > 0 && v[1] >= v[0] && v[1] <= 4096;
        const timeRange = k === 't' && (trail.at(-1) === 'path' || trail.join('.') === 'camera.follow') && pair(v) && v[0] >= 0 && v[1] >= v[0] && v[1] <= s.duration;
        if (!particleSize && !timeRange) throw Error('Numeric field required: ' + k);
      }
      if (k === 'src') safe(v);
      if (k === 'keys' && (!Array.isArray(v) || v.length > 500)) throw Error('Too many keys');
      walk(v, [...trail,k], depth + 1);
    }
  };
  walk(s);
  if (JSON.stringify(s).length > 1000000) throw Error('Scene too large');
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
  const read=async(path,raw=false)=>{const r=await req(raw?'api/file/raw':'api/file',null,{path});if(!r.ok)throw Object.assign(Error('Read failed '+r.status),{status:r.status});return raw?r:(await r.json()).content;};
  const save=async(path,content)=>{let exists=true;try{await read(path);}catch(e){if(e.status===404)exists=false;else throw e;}fence();await post(exists?'api/file/save':'api/file/create',{path,content});if(await read(path)!==content)throw Error('Save readback mismatch');fence();};
  const hash=async bytes=>Array.from(new Uint8Array(await checked(()=>crypto.subtle.digest('SHA-256',bytes)))).join(',');
  const upload=async(path,blob)=>{
    fence();if(!(blob instanceof Blob)||blob.size>25*1024*1024)throw Error('Upload limit');
    const parts=path.split('/'),filename=parts.pop();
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
      const final=await upload(root+name+'/'+rel,init.body);fence();return guarded(new Response(final.slice((root+name+'/').length)));
    }
    if(m=p.match(/^\/projects\/([^/]+)\/(.+)$/))return read(root+projectName(m[1])+'/'+safe(m[2]),true);
    throw Error('Blocked Carmic request');
  };
}
