'use strict';
const express=require('express'),path=require('path'),fs=require('fs'),crypto=require('crypto');
const {pipeline}=require('stream/promises');
const {Transform}=require('stream');
const {assert,id,botDefinition}=require('../platform/contracts');
const {canAccessTenant}=require('../access/policy');
const {registerDefinition,duplicateBot}=require('./catalogService');
function installCatalogRoutes(app,{runtime,instances,sync=()=>{}}) {
  const router=express.Router();
  const admin=req=>assert(req.actor.role==='admin','admin_required','Administrator access required.',403);
  const wrap=fn=>async(req,res)=>{try{await sync();await fn(req,res);}catch(e){if(!res.headersSent)res.status(e.status||400).json({error:e.code?e.message:'Catalog operation failed.',code:e.code||'operation_failed'});}};
  const allowed=(actor,d)=>actor.role==='admin' || (d.roles.includes(actor.role) && (!d.tenants.length || d.tenants.some(t=>canAccessTenant(actor,t))));
  const root=path.join(runtime.store.root,'download-files');fs.mkdirSync(root,{recursive:true,mode:0o700});
  const getDownload=key=>{const d=runtime.store.get('downloads',id(key));assert(d,'not_found','Download not found.',404);return d;};
  router.get('/downloads',wrap((req,res)=>res.json({downloads:runtime.store.list('downloads').map(({file,...d})=>({...d,accessible:allowed(req.actor,d),readiness:d.enabled===false?{state:'disabled',reason:'Disabled by the administrator.'}:!file?{state:'not_implemented',reason:'No package has been uploaded.'}:!fs.existsSync(path.join(root,file))?{state:'unavailable',reason:'The stored package is missing. Upload it again.'}:{state:'ready',reason:'Package uploaded.'}}))})));
  // Streaming upload avoids holding large installers in memory. Random internal names prohibit arbitrary paths.
  router.put('/downloads/:id/file',wrap(async(req,res)=>{
    admin(req);const d=getDownload(req.params.id), file=crypto.randomUUID(),target=path.join(root,file), hash=crypto.createHash('sha256');let size=0;
    const filename=path.basename(String(req.headers['x-file-name']||'package.bin')).replace(/[^A-Za-z0-9_.-]/g,'_').slice(0,120)||'package.bin';
    const limit=new Transform({transform(chunk,encoding,callback){size+=chunk.length;if(size>512*1024*1024)return callback(Object.assign(new Error('Package exceeds 512 MB.'),{code:'file_too_large',status:413}));hash.update(chunk);callback(null,chunk);}});
    try{await pipeline(req,limit,fs.createWriteStream(target,{flags:'wx',mode:0o600}));assert(size>0,'empty_file','Upload a nonempty package.');runtime.store.put('downloads',d.id,{...getDownload(d.id),file,filename,size,sha256:hash.digest('hex'),uploadedAt:new Date().toISOString()});}
    catch(e){fs.rmSync(target,{force:true});throw e;}
    // Previous blobs may be referenced by duplicates; keep immutable packages until local cleanup.
    res.json({ok:true,size});
  }));
  router.get('/downloads/:id/file',wrap(async(req,res)=>{
    const d=getDownload(req.params.id);assert(allowed(req.actor,d),'access_denied','Download permission required.',403);
    assert(d.enabled!==false && d.file && fs.existsSync(path.join(root,d.file)),'not_implemented','No enabled package is available.',503);
    res.set({'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+d.filename+'"','X-Content-Type-Options':'nosniff','Content-Length':String(d.size)});
    await pipeline(fs.createReadStream(path.join(root,d.file)),res);
  }));
  router.use(express.json({limit:'64kb'}));
  router.put('/downloads/:id',wrap((req,res)=>{
    admin(req);const key=id(req.params.id),old=runtime.store.get('downloads',key)||{},b=req.body;
    const roles=b.roles||old.roles||['owner','staff'];assert(Array.isArray(roles)&&roles.every(r=>['owner','staff'].includes(r)),'invalid_roles','Choose owner and/or staff.');
    const tenants=b.tenants||old.tenants||[];assert(Array.isArray(tenants)&&tenants.length<=128,'invalid_tenants','Use at most 128 tenant scopes.');
    const d={...old,id:key,name:String(b.name||old.name||key).slice(0,120),description:String(b.description??old.description??'').slice(0,1000),version:String(b.version??old.version??'1').slice(0,100),platform:String(b.platform??old.platform??'Any').slice(0,100),license:String(b.license??old.license??'').slice(0,100),openSource:b.openSource??old.openSource??false,category:'download',enabled:b.enabled??old.enabled??true,roles,tenants:tenants.map(id)};
    assert(typeof d.enabled==='boolean'&&typeof d.openSource==='boolean','invalid_flags','Use boolean flags.');
    runtime.store.put('downloads',key,d);res.json({id:key});
  }));
  router.post('/downloads/:id/duplicate',wrap((req,res)=>{admin(req);const d=getDownload(req.params.id),key=id(req.body.id);assert(!runtime.store.get('downloads',key),'duplicate_id','Download ID already exists.',409);runtime.store.put('downloads',key,{...d,id:key,name:String(req.body.name||d.name+' (Copy)').slice(0,120),roles:[],tenants:[]});res.status(201).json({id:key});}));
  router.put('/tools/:id',wrap((req,res)=>{admin(req);res.json(registerDefinition(runtime,{...req.body,id:req.params.id}));}));
  router.post('/tools/:id/duplicate',wrap((req,res)=>{admin(req);const t=runtime.registry.tools.get(id(req.params.id));assert(t,'not_found','Tool not found.',404);assert(!runtime.registry.tools.has(id(req.body.id)),'duplicate_id','Tool ID already exists.',409);res.status(201).json(registerDefinition(runtime,{...t,id:req.body.id,name:req.body.name||t.name+' (Copy)',implementationId:t.implemented===false?null:t.implementationId||t.id}));}));
  router.post('/bots',wrap(async(req,res)=>{
    admin(req);const b=req.body;
    if(b.category==='business_bot') {
      assert(instances,'unavailable','Business service unavailable.',503);
      const template=botDefinition({id:'business:'+b.id,tenant:b.id,name:b.name,capabilities:b.capabilities||['text','math'],tools:b.tools||['calculator'],providers:b.providers||[]});
      assert(template.tools.every(t=>runtime.registry.tools.has(t)) && template.providers.every(p=>runtime.registry.providers.has(p)), 'missing_resource','Select registered tools and providers.');
      const bot=instances.create({id:b.id,label:b.name,playbook:b.instructions||'Provide helpful customer service. Escalate unknown information to staff.',credentials:[],dailyBudgetUsd:b.dailyBudgetUsd??5});
      runtime.store.put('business-templates',b.id,{tools:template.tools,capabilities:template.capabilities,providers:template.providers});
      await sync();return res.status(201).json(bot);
    }
    const key=id(b.id);assert(!key.startsWith('business:')&&!runtime.registry.bots.has(key),'duplicate_id','Use a new software ID.',409);
    assert(b.tenant || ![...runtime.registry.bots.values()].some(bot=>bot.tenant===key), 'duplicate_tenant','Choose a new tenant ID.',409);
    // AI workflows use the existing runtime. A future module has no executable implementation.
    const implemented=b.implementation==='ai';
    res.status(201).json(runtime.registry.registerBot({...b,id:key,tenant:b.tenant||key,category:'software_tool',implemented,providers:implemented?(b.providers||[]):[],tools:implemented?(b.tools||[]):[],workspace:null,delegates:[],collaboration:false}));
  }));
  router.post('/bots/:id/duplicate',wrap(async(req,res)=>{admin(req);if(req.params.id.startsWith('business:')){assert(instances,'unavailable','Business service unavailable.',503);const copy=instances.duplicate(req.params.id.slice(9),{id:req.body.id,label:req.body.name});await sync();return res.status(201).json(copy);}res.status(201).json(duplicateBot(runtime,req.params.id,req.body));}));
  app.use('/api/catalog',router);
  app.get('/catalog',(req,res)=>res.sendFile(path.join(__dirname,'public.html')));
}
module.exports={installCatalogRoutes};
