#!/usr/bin/env node
'use strict';
// Isolated job broker, not live authentication. No upstream project directories.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
// Assimilis V2: the engine's static folder beside this component (V1: /opt/assimilis/webui/static), or CARMIC_STATIC.
const STATIC=process.env.CARMIC_STATIC||path.resolve(__dirname,'..','..','server','static');
// Puppeteer comes from CARMIC_PUPPETEER, else the old bot's install (until it is retired), else a global install.
const PUPPETEER_CANDIDATES=[process.env.CARMIC_PUPPETEER,'/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer','/usr/lib/node_modules/puppeteer','/usr/local/lib/node_modules/puppeteer'].filter(Boolean);
function puppeteerPath(){const found=PUPPETEER_CANDIDATES.find(p=>fs.existsSync(path.join(p,'package.json')));if(!found)throw Error('Puppeteer not found: set CARMIC_PUPPETEER to a puppeteer install');return found;}
// Limits come from the one block in adapter.mjs (plain JSON between two markers), read without loading the module.
const LIMITS=JSON.parse(/\/\*CARMIC-LIMITS\*\/([\s\S]*?)\/\*END-CARMIC-LIMITS\*\//.exec(fs.readFileSync(path.join(__dirname,'adapter.mjs'),'utf8'))[1]);
const MAX_ASSET=LIMITS.uploadBytes,MAX_TOTAL=LIMITS.assetsBytes,MAX_SCENE=LIMITS.sceneFileBytes;
function safe(p){if(typeof p!=='string'||p.length>200||!p.split('/').every(x=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x)&&x!=='.'&&x!=='..'))throw Error('Unsafe relative path');return p;}
function noLinks(p){const full=path.resolve(p);let cur=path.parse(full).root;for(const bit of full.slice(cur.length).split('/').filter(Boolean)){cur=path.join(cur,bit);if(fs.lstatSync(cur).isSymbolicLink())throw Error('symlink rejected');}return full;}
function readBounded(p,max){noLinks(p);const fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{const s=fs.fstatSync(fd);if(!s.isFile()||s.nlink!==1||s.size>max)throw Error('File type or size limit');const bytes=fs.readFileSync(fd);if(bytes.length>max)throw Error('File size limit');return bytes;}finally{fs.closeSync(fd);}}
function inventory(root){const files=new Map();let total=0,entries=0;function walk(dir,prefix='',depth=0){if(depth>16)throw Error('Asset depth limit');for(const name of fs.readdirSync(dir)){if(++entries>1024)throw Error('Asset entry limit');safe(name);const rel=prefix+name,p=path.join(dir,name),s=fs.lstatSync(p);if(s.isSymbolicLink())throw Error('Asset symlink rejected');if(s.isDirectory())walk(p,rel+'/',depth+1);else{const b=readBounded(p,MAX_ASSET);total+=b.length;if(total>MAX_TOTAL)throw Error('Asset total limit');files.set(rel,b);}}}walk(root);return files;}
function preflight(job){if(typeof job!=='string'||!path.isAbsolute(job)||path.resolve(job)!==job)throw Error('Unsafe absolute job path');noLinks(job);if(!fs.statSync(job).isDirectory())throw Error('Job must be directory');const config=JSON.parse(readBounded(path.join(job,'config.json'),4096));if(!config||Array.isArray(config)||Object.keys(config).sort().join(',')!=='asset_root,operation,project,scene_file')throw Error('Invalid config fields');safe(config.project);if(config.project.includes('/')||config.project.length>64)throw Error('Unsafe project name');safe(config.scene_file);safe(config.asset_root);if(!['proof','render'].includes(config.operation))throw Error('Invalid operation');if(!/\.(json|ya?ml)$/.test(config.scene_file))throw Error('Invalid scene extension');for(const rel of [config.scene_file,config.asset_root])if(['output','result.json','.browser','.tmp'].some(r=>rel===r||rel.startsWith(r+'/')))throw Error('Unsafe reserved input path');const source=readBounded(path.join(job,config.scene_file),MAX_SCENE);const assetPath=noLinks(path.join(job,config.asset_root));if(!fs.statSync(assetPath).isDirectory())throw Error('Asset root must be directory');return {job,config,source,assets:inventory(assetPath)};}
function mime(p){return ({'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.mp4':'video/mp4','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg'})[path.extname(p)]||'application/octet-stream';}
async function run(job){
  if(process.getuid?.()===0)throw Error('Refusing renderer execution as root; use the parent nonroot sandbox');
  if(typeof job!=='string'||!path.isAbsolute(job)||path.resolve(job)!==job)throw Error('Unsafe absolute job path');
  noLinks(job);for(const name of ['output','result.json','.browser','.tmp']){try{fs.lstatSync(path.join(job,name));}catch(e){if(e.code==='ENOENT')continue;throw e;}throw Error('Reserved job path already exists: '+name);}
  let server,browser,active=true;const errors=[],written=new Map();let config;
  const result={ok:false,operation:null,project:null,renderer:'Chromium/PixiJS/WebGL/WebCodecs',broker:'isolated staged job; no live authentication',files:[],errors};
  const fail=e=>{const text=String(e?.message||e).slice(0,2000);if(!errors.includes(text)&&errors.length<30)errors.push(text);};
  const timeout=setTimeout(()=>{fail(Error('Job deadline exceeded'));active=false;browser?.process()?.kill('SIGKILL');server?.closeAllConnections();},80000);
  try{
    const input=preflight(job);config=input.config;result.operation=config.operation;result.project=config.project;
    const adapter=await import(pathToFileURL(path.join(__dirname,'adapter.mjs')).href);
    adapter.safe(config.scene_file);adapter.safe(config.asset_root);adapter.projectName(config.project);
    const YAML=require(path.join(__dirname,'build/node_modules/yaml'));
    const scene=adapter.validate(config.scene_file.endsWith('.json')?JSON.parse(input.source):YAML.parse(input.source.toString('utf8'),{maxAliasCount:20}));
    // Every src is staged and safe before starting Chrome; strings remain data, never evaluated.
    (function refs(o){if(o&&typeof o==='object')for(const [k,v]of Object.entries(o)){if(k==='src'&&!input.assets.has(adapter.safe(v)))throw Error('Missing staged asset: '+v);refs(v);}})(scene);
    const prefix='carmic-projects/'+config.project+'/',sid='job-'+crypto.randomBytes(24).toString('hex'),token=crypto.randomBytes(32).toString('hex');
    const files=new Map([['carmic-projects/index.json',Buffer.from(JSON.stringify([config.project]))],[prefix+'scene.yaml',Buffer.from(YAML.stringify(scene))],['.assimilis-library/index.json',Buffer.from('{"version":1,"items":[]}')]]);
    for(const [rel,b]of input.assets){if(['scene.yaml','proof.png','export.mp4'].includes(rel))throw Error('Reserved asset filename: '+rel);files.set(prefix+rel,b);}
    const statics=new Map();for(const name of ['assimilis-carmic.js','assimilis-carmic.css'])statics.set(name,readBounded(path.join(STATIC,name),MAX_ASSET));
    statics.set('carmic/index.html',readBounded(path.join(STATIC,'carmic/index.html'),1000000));
    for(const dir of ['assets','fonts'])for(const [rel,b]of inventory(path.join(STATIC,'carmic',dir)))statics.set('carmic/'+dir+'/'+rel,b);
    const out=path.join(job,'output');fs.mkdirSync(out,{mode:0o700});fs.mkdirSync(path.join(job,'.tmp'),{mode:0o700});
    const put=(rel,b)=>{if(!active)throw Error('Job lease revoked');if(!['scene.yaml','proof.png','export.mp4'].includes(rel)||b.length>MAX_ASSET)throw Error('Blocked output or size');const dest=path.join(out,rel);const fd=fs.openSync(dest,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_NOFOLLOW|fs.constants.O_TRUNC,0o600);try{fs.writeFileSync(fd,b);}finally{fs.closeSync(fd);}written.set(rel,b);files.set(prefix+rel,b);};
    let origin;
    server=http.createServer(async(req,res)=>{
      const send=(status,body,type='application/json')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"});res.end(body);};
      const json=o=>send(200,JSON.stringify(o));
      try{
        if(!active||req.headers['x-carmic-job']!==token||req.headers.host!==new URL(origin).host||(req.headers.origin&&req.headers.origin!==origin))throw Error('Job request fence rejected');
        if(!/^\/assimilis\/(?:[A-Za-z0-9_./-]*)(?:\?[^#]*)?$/.test(req.url)||/%(?:2e|2f|5c)/i.test(req.url.split('?')[0])||req.url.split('?')[0].split('/').some(p=>p==='..'||p==='.')||req.url.includes('\\'))throw Error('Unsafe HTTP path');
        const u=new URL(req.url,origin),route=u.pathname;
        if(req.method==='GET'&&route==='/assimilis/'&&!u.search)return send(200,'<!doctype html><link rel="icon" href="data:,"><link rel="stylesheet" href="static/assimilis-carmic.css"><script>window.S={session:{session_id:'+JSON.stringify(sid)+'}}</script><script src="static/assimilis-carmic.js"></script>','text/html');
        if(req.method==='GET'&&route.startsWith('/assimilis/static/')){const rel=route.slice(18);safe(rel);if(!statics.has(rel))throw Error('Blocked static resource');if(u.search&&rel!=='carmic/index.html')throw Error('Blocked static query');if(rel==='carmic/index.html'&&(u.searchParams.get('session_id')!==sid||u.searchParams.get('p')!==config.project||[...u.searchParams].length!==2))throw Error('Editor lease mismatch');return send(200,statics.get(rel),mime(rel));}
        if(req.method==='GET'&&['/assimilis/api/file','/assimilis/api/file/raw'].includes(route)){
          if(u.searchParams.get('session_id')!==sid||[...u.searchParams].length!==2)throw Error('Read lease mismatch');const p=u.searchParams.get('path');if(p!=='.assimilis-library/index.json'&&p!=='carmic-projects/index.json'&&!(typeof p==='string'&&p.startsWith(prefix)))throw Error('Blocked read path');if(p.startsWith(prefix))safe(p.slice(prefix.length));if(!files.has(p))return send(404,'{}');return route.endsWith('/raw')?send(200,files.get(p),mime(p)):json({content:files.get(p).toString('utf8')});
        }
        if(req.method!=='POST'||u.search||!['/assimilis/api/file/save','/assimilis/api/file/create','/assimilis/api/workspace/upload'].includes(route))throw Error('Blocked broker route');
        const chunks=[];let size=0;for await(const b of req){size+=b.length;if(size>MAX_ASSET+65536)throw Error('Request body limit');chunks.push(b);}const body=Buffer.concat(chunks);if(!active)throw Error('Job lease revoked');
        if(route==='/assimilis/api/workspace/upload'){
          const form=await new Request(origin,{method:'POST',headers:{'Content-Type':req.headers['content-type']},body}).formData();
          if([...form.keys()].sort().join(',')!=='file,path,session_id'||form.get('session_id')!==sid||form.get('path')!==prefix.slice(0,-1))throw Error('Upload lease or path mismatch');const blob=form.get('file');if(!(blob instanceof Blob)||!['proof.png','export.mp4'].includes(blob.name))throw Error('Blocked upload');const b=Buffer.from(await blob.arrayBuffer());put(blob.name,b);return json({filename:blob.name,path:prefix+blob.name,size:b.length,extracted:false});
        }
        const b=JSON.parse(body);if(Object.keys(b).sort().join(',')!=='content,path,session_id'||b.session_id!==sid||b.path!==prefix+'scene.yaml'||typeof b.content!=='string'||Buffer.byteLength(b.content)>MAX_SCENE)throw Error('Save lease or path mismatch');adapter.validate(YAML.parse(b.content,{maxAliasCount:20}));put('scene.yaml',Buffer.from(b.content));return json({ok:true,path:b.path});
      }catch(e){fail(e);active=false;send(403,JSON.stringify({error:String(e.message)}));}
    });
    server.requestTimeout=15000;server.headersTimeout=10000;server.maxConnections=32;
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
    const puppeteer=require(puppeteerPath());
    browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',userDataDir:path.join(job,'.browser'),timeout:15000,protocolTimeout:70000,env:{PATH:'/usr/bin:/bin',HOME:job,TMPDIR:path.join(job,'.tmp'),LANG:'C.UTF-8'},args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-component-update','--disable-extensions','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--renderer-process-limit=2']});
    const page=await browser.newPage();await page.setExtraHTTPHeaders({'x-carmic-job':token});await page.setRequestInterception(true);await page.setBypassServiceWorker(true);
    page.on('request',req=>{if(!active||!req.url().startsWith(origin+'/assimilis/')){fail(Error('Blocked browser request: '+req.url().slice(0,250)));req.abort().catch(()=>{});}else req.continue().catch(()=>{});});
    page.on('pageerror',fail);page.on('dialog',dialog=>{fail(Error('Unexpected browser dialog'));dialog.dismiss().catch(()=>{});});page.on('popup',popup=>{fail(Error('Unexpected popup'));popup.close().catch(()=>{});});
    await page.setViewport({width:1400,height:900});await page.goto(origin+'/assimilis/',{waitUntil:'load',timeout:15000});await page.evaluate(project=>window.AssimilisCarmic.open(null,{project}),config.project);
    const frame=await(await page.waitForSelector('iframe',{timeout:10000})).contentFrame();await frame.waitForFunction(()=>!!window.CarmicEditor,{timeout:30000});
    await frame.evaluate(async operation=>{await CarmicEditor.save();await CarmicEditor.proofSheet();if(operation==='render')await CarmicEditor.exportMp4();if(CarmicEditor.prepareClose)await CarmicEditor.prepareClose();if(CarmicEditor.state?.().error)throw Error(CarmicEditor.state().error);},config.operation);
    if(!written.has('proof.png')||(config.operation==='render'&&!written.has('export.mp4')))throw Error('Expected real renderer output missing');
    const png=written.get('proof.png');if(png.length<8||png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Invalid PNG output');
    if(config.operation==='render'){const mp4=written.get('export.mp4');if(mp4.length<12||mp4.toString('ascii',4,8)!=='ftyp')throw Error('Invalid MP4 output');}
    if(errors.length)throw Error('Job recorded browser or broker errors');result.ok=true;
  }catch(e){fail(e);}finally{
    active=false;clearTimeout(timeout);if(browser){const killer=setTimeout(()=>browser.process()?.kill('SIGKILL'),3000);try{await browser.close();}catch(e){fail(e);result.ok=false;}finally{clearTimeout(killer);}}
    if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
    for(const [rel,b]of written)result.files.push({path:'output/'+rel,bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex')});result.files.sort((a,b)=>a.path.localeCompare(b.path));
    try{fs.writeFileSync(path.join(job,'result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});}catch(e){fail(e);result.ok=false;}
  }
  return result;
}
module.exports={preflight,safe,run,LIMITS};
if(require.main===module){if(process.argv.length!==3){console.error('Usage: node render_job.cjs ABS_JOB_DIR');process.exitCode=1;}else run(process.argv[2]).then(result=>{console.log(JSON.stringify(result));process.exitCode=result.ok?0:1;},e=>{console.log(JSON.stringify({ok:false,files:[],errors:[String(e.message)]}));process.exitCode=1;});}
