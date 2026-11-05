'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os'),{spawn}=require('node:child_process');
const pin=require('./toolchain.json'),ROOT=pin.runtime;
const TOOLS=[
 {id:'nose',name:'Nose',category:'Built-in',description:'Existing bounded multi-source lookups, references and case-authorized photo metadata.',targetTypes:['person','domain','email','ip','phone','crypto','darkweb','file'],version:'1',license:'Owner code'},
 {id:'sherlock',name:'Sherlock',category:'Username OSINT',description:'Real Sherlock engine, four pinned public profile endpoints. Candidate matches only; blocks and rate limits stay failures.',targetTypes:['person'],version:'0.16.2',license:'MIT'},
 {id:'subfinder',name:'Subfinder',category:'Domain OSINT',description:'Real passive Subfinder engine using certificate-transparency records. No active port or host probing; source failure is not a clean result.',targetTypes:['domain'],version:'2.17.0',license:'MIT'}
];
let verifiedRoot='',verifiedStats='';
function verifyRuntime(force=false){
 const real=fs.realpathSync(ROOT),stats=Object.keys(pin.files).map(rel=>{const p=path.join(real,rel),s=fs.lstatSync(p);if(!s.isFile()||s.isSymbolicLink())throw Error('Untrusted tool runtime path.');return [rel,s.size,s.mtimeMs,s.ctimeMs,s.ino];}),signature=JSON.stringify(stats);
 if(!force&&verifiedRoot===real&&verifiedStats===signature)return real;
 for(const rel of Object.keys(pin.files))if(crypto.createHash('sha256').update(fs.readFileSync(path.join(real,rel))).digest('hex')!==pin.files[rel])throw Error('Tool runtime hash mismatch: '+rel);
 verifiedRoot=real;verifiedStats=signature;return real;
}
function listTools(){let reason='';try{verifyRuntime();}catch(e){reason='Runtime unavailable or changed; adapter remains disabled.';}
 return TOOLS.map(t=>{let installed=t.id==='nose';if(!installed)try{const rel=t.id==='subfinder'?'subfinder':'vendor/sherlock_project/sherlock.py';installed=fs.statSync(path.join(ROOT,rel)).isFile();}catch{}return {...t,installed,available:t.id==='nose'||!reason,reason:t.id==='nose'?'':reason};});
}
function validateTool(id='nose',target){
 const t=TOOLS.find(t=>t.id===id);if(!t)throw Error('Unknown OSINT tool.');
 if(target&&!t.targetTypes.includes(target.kind))throw Error(t.name+' supports '+t.targetTypes.join(', ')+', not '+target.kind+'.');
 if(id==='sherlock'&&target&&!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(target.value))throw Error('Sherlock requires a plain username, not flags, paths or commands.');
 if(id==='subfinder'&&target&&(!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(target.value)||/\.(local|internal|localhost)$/i.test(target.value)))throw Error('Subfinder requires a public domain name.');
 return t;
}
function plan(id,target,home,root=ROOT){validateTool(id,target);
 if(id==='sherlock')return {binary:'/usr/bin/python3',args:['-I',path.join(__dirname,'sherlock_adapter.py'),target.value]};
 if(id==='subfinder')return {binary:path.join(root,'subfinder'),args:['-d',target.value,'-s','crtsh','-json','-cs','-duc','-nc','-timeout','8','-max-time','1','-rl','2','-v']};
 throw Error('Use the built-in executor for Nose.');
}
function normalizeSubfinder(target,stdout,stderr,exitCode){
 const hosts=new Set();let malformed=false;
 for(const line of stdout.split(/\r?\n/).filter(Boolean))try{const h=JSON.parse(line).host?.toLowerCase();if(typeof h==='string'&&h.endsWith('.'+target)&&/^[a-z0-9.-]+$/.test(h)&&hosts.size<50)hosts.add(h);}catch{malformed=true;}
 const result={target,type:'domain',dns:{},subdomains:[...hosts],http_headers:{},sources:[{module:'http',name:'Certificate transparency',url:'https://crt.sh/',status:hosts.size?'completed':'unavailable'}],tool:{id:'subfinder',version:'2.17.0'},limitations:['Passive certificate observations are not proof of current DNS resolution or ownership.','No live host or port probing. Empty output does not establish that a provider completed successfully.']};
 if(exitCode!==0||malformed||!hosts.size||/\[(?:ERR|FTL)\]|\berror\b|timeout/i.test(stderr))result.error='Subfinder returned incomplete or unverified source output. See source status; no clean result is inferred.';
 return result;
}
function execute(job,{signal,onProgress=()=>{}}={}){return new Promise((resolve,reject)=>{
 let root;try{validateTool(job.toolId,job.target);root=verifyRuntime(true);}catch(e){reject(e);return;}
 if(signal?.aborted)return reject(Error('Investigation cancelled.'));
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'chappa-tool-')),p=plan(job.toolId,job.target,home,root);
 const child=spawn(p.binary,p.args,{shell:false,cwd:home,stdio:['ignore','pipe','pipe'],env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',HOME:home,XDG_CONFIG_HOME:home,TMPDIR:home,PYTHONDONTWRITEBYTECODE:'1',PYTHONNOUSERSITE:'1'}});
 let stdout='',stderr='',total=0,limited=false,done=false;const stop=()=>child.kill('SIGKILL'),timer=setTimeout(stop,80000);signal?.addEventListener('abort',stop,{once:true});
 const finish=(error,code)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',stop);fs.rmSync(home,{recursive:true,force:true});if(error)return reject(error);const rawStdout=stdout;if(job.toolId==='subfinder')stdout=JSON.stringify(normalizeSubfinder(job.target.value,stdout,stderr,code));resolve({stdout,rawStdout,stderr,exitCode:code,outputTruncated:limited});};
 child.on('error',e=>finish(e));child.on('close',code=>finish(null,code));
 child.stdout.on('data',chunk=>{total+=chunk.length;if(total>131072){limited=true;stop();return;}stdout+=chunk.toString('utf8');onProgress({bytes:chunk.length,stream:'stdout',chunk:chunk.toString('utf8')});});
 child.stderr.on('data',chunk=>{onProgress({bytes:chunk.length,stream:'stderr',chunk:chunk.toString('utf8')});if(stderr.length<16000)stderr+=chunk.toString('utf8').slice(0,16000-stderr.length);});
 });}
module.exports={listTools,validateTool,plan,normalizeSubfinder,execute,verifyRuntime};
