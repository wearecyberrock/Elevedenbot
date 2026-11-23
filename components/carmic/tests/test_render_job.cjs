'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
test('real isolated browser proof/render (explicit opt-in)',{skip:process.env.CARMIC_RENDER_INTEGRATION!=='1'},()=>{
  assert.equal(process.getuid(),0,'systemd integration launcher requires root; renderer remains nobody');
  const job=fs.mkdtempSync(path.join(__dirname,'j-'));
  try{
    fs.mkdirSync(path.join(job,'assets'));
    fs.writeFileSync(path.join(job,'config.json'),JSON.stringify({project:'job-test',scene_file:'scene.json',asset_root:'assets',operation:process.env.CARMIC_RENDER_OPERATION||'proof'}));
    fs.writeFileSync(path.join(job,'scene.json'),JSON.stringify({duration:1,fps:4,format:'proof',background:'#101820',camera:{x:0,y:0,zoom:1,rot:0,keys:[]},layers:[{id:'title',name:'Title',type:'text',text:'Real isolated render',size:52,x:0,y:0,keys:[]}]}));
    fs.chownSync(job,65534,65534);fs.chmodSync(job,0o700);
    const proc=spawnSync('systemd-run',['--quiet','--wait','--pipe','--collect','-p','User=nobody','-p','Group=nogroup','-p','PrivateNetwork=yes','-p','ProtectSystem=strict','-p','ProtectHome=yes','-p','PrivateTmp=yes','-p','NoNewPrivileges=yes','-p','ReadWritePaths='+job,'-p','RuntimeMaxSec=90','-p','MemoryMax=2G','-p','CPUQuota=150%','-p','TasksMax=256','/usr/bin/env','-i','PATH=/usr/bin:/bin','HOME='+job,'/usr/bin/node',runner,job],{encoding:'utf8',timeout:100000,maxBuffer:1000000});
    assert.equal(proc.status,0,proc.stdout+'\n'+proc.stderr);
    const result=JSON.parse(fs.readFileSync(path.join(job,'result.json'),'utf8'));assert.equal(result.ok,true);assert.deepEqual(result.errors,[]);
    for(const file of result.files){const bytes=fs.readFileSync(path.join(job,file.path));assert.equal(file.bytes,bytes.length);assert.equal(file.sha256,require('node:crypto').createHash('sha256').update(bytes).digest('hex'));}
    assert.ok(result.files.some(f=>f.path==='output/proof.png'));console.log(JSON.stringify(result));
  }finally{fs.rmSync(job,{recursive:true,force:true});}
});
const runner=path.resolve(__dirname,'../render_job.cjs');
test('runner exists and exposes preflight without loading renderer dependencies',()=>{
  assert.ok(fs.existsSync(runner),'render job runner missing');
  assert.equal(typeof require(runner).preflight,'function');
});
test('CLI refuses root before loading any browser/source dependencies',{skip:process.getuid?.()!==0},()=>{
  const result=spawnSync(process.execPath,[runner,'/definitely-not-a-job'],{encoding:'utf8'});
  assert.equal(result.status,1);assert.match(JSON.parse(result.stdout).errors[0],/Refusing renderer execution as root/);
});
test('preflight rejects malicious project names and relative paths',()=>{
  const {preflight}=require(runner),tmp=fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR||os.tmpdir()),'carmic-security-')); // the real path: a Mac's temp folder sits behind a link, and links are refused
  try {
    fs.mkdirSync(path.join(tmp,'assets'));fs.writeFileSync(path.join(tmp,'scene.json'),'{}');
    const base={project:'safe-job',scene_file:'scene.json',asset_root:'assets',operation:'proof'};
    const run=c=>{fs.writeFileSync(path.join(tmp,'config.json'),JSON.stringify(c));return preflight(tmp);};
    assert.equal(run(base).config.project,'safe-job');
    for(const bad of ['../escape','a/b','.','..','a%2fb','<script>','a\\b','a'.repeat(65)])assert.throws(()=>run({...base,project:bad}),/Unsafe/);
    for(const key of ['scene_file','asset_root'])for(const bad of ['../escape','/etc/passwd','a/../b','a%2fb','a\\b',''])assert.throws(()=>run({...base,[key]:bad}),/Unsafe/);
    assert.throws(()=>run({...base,operation:'eval'}),/operation/);
    assert.throws(()=>run({...base,extra:true}),/config/);
    fs.symlinkSync('/etc/passwd',path.join(tmp,'linked.json'));
    assert.throws(()=>run({...base,scene_file:'linked.json'}),/symlink/);
    fs.symlinkSync('/etc',path.join(tmp,'assets','linked'));
    assert.throws(()=>run(base),/symlink/);
    fs.unlinkSync(path.join(tmp,'assets','linked'));
    fs.writeFileSync(path.join(tmp,'scene.json'),'x'.repeat(1000001));assert.equal(run(base).source.length,1000001,'a scene over the old 1 MB bound is read');
    fs.writeFileSync(path.join(tmp,'scene.json'),'x'.repeat(require(runner).LIMITS.sceneFileBytes+1));assert.throws(()=>run(base),/limit/);
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
