'use strict';
const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),express=require('express'),{execFileSync}=require('child_process');
const {createPlatform}=require('../modules/platform/createPlatform');
const {AccessService}=require('../modules/access/accessService');
const {installPlatformRoutes}=require('../modules/platform/routes');
const {compileSkill}=require('../modules/platform/collaboration');
const {deliverables,packageZip}=require('../modules/platform/deliverables');
const {digest}=require('../modules/platform/contracts');
function wav(){const n=16000,data=Buffer.alloc(44+n*2);data.write('RIFF',0);data.writeUInt32LE(36+n*2,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(16000,24);data.writeUInt32LE(32000,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)data.writeInt16LE(Math.round(Math.sin(2*Math.PI*440*i/16000)*1000),44+i*2);return data;}
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eden-collective-'));let server;
try{
 const runtime=createPlatform({root:path.join(dir,'platform'),env:{FAKE_KEY:'test-secret-not-for-output'},initialize:false});let verdict='approve';const calls=[];
 const png=await require('sharp')({create:{width:32,height:32,channels:3,background:{r:50,g:120,b:200}}}).png().toBuffer();
 runtime.registry.registerAdapter('fixture',{execute:async({provider,request})=>{
   calls.push({provider:provider.id,capability:request.capability,text:request.input.text});
   if(request.capability==='image')return {text:'Image fixture',artifacts:[{name:'poster.png',mime:'image/png',data:png}],costUsd:0};
   if(request.capability==='speech')return {text:'Speech fixture',artifacts:[{name:'voice.wav',mime:'audio/wav',data:wav()}],costUsd:0};
   if(request.instructions.includes('Workflow role: Evaluate'))return {text:JSON.stringify(verdict==='malformed'?{approved:'yes'}:{approved:verdict==='approve',issues:verdict==='reject'?['Unsupported claim']:[],summary:'Fixture review'}),costUsd:0};
   if(request.json)return {text:JSON.stringify({caption:'Approved caption',voiceover:'Island Kitchen lunch is ready.',visualPrompt:'A simple food illustration'}),costUsd:0};
   return {text:request.instructions.includes('Workflow role: Revise')?'Correct result':'Draft result',costUsd:0};
 }});
 for(const key of ['alpha-model','beta-model'])runtime.registry.registerProvider({id:key,adapter:'fixture',model:key,capabilities:['text','image','speech','vision'],credentials:[{id:key+'-key',variable:'FAKE_KEY',tenants:['alpha'],account:key}],pricing:{text:{perRequest:0},image:{perRequest:0},speech:{perRequest:0},vision:{perRequest:0}}});
 runtime.registry.registerBot({id:'studio',tenant:'alpha',name:'Studio',capabilities:['text','image','speech','video','vision'],providers:['alpha-model','beta-model'],tools:['media-compose'],maxSteps:16,jobBudgetUsd:1});
 const actor={role:'owner',username:'owner',instances:['alpha']};
 const request={botId:'studio',input:{text:'Make a campaign using approved facts'},contributors:[{providerId:'alpha-model'}],reviewer:{providerId:'beta-model'},options:{budgetUsd:1}};
 const reviewed=await runtime.run(actor,compileSkill(runtime,actor,'review-refine',request));assert.equal(reviewed.status,'completed',JSON.stringify(reviewed.error));assert.equal(reviewed.output.text,'Correct result');assert.equal(reviewed.review.approved,true);assert.equal(reviewed.output.steps['final-check'].provider,'beta-model');assert.equal(deliverables(runtime,actor,reviewed.id).distinctModels,2);
 const pinDenied=()=>runtime.submit(actor,{botId:'studio',input:{text:'Attack'},steps:[{id:'attack',capability:'text',providerId:'unassigned',input:{text:'Attack'}}]});assert.throws(pinDenied,/Provider is not assigned/);
 verdict='reject';const rejected=await runtime.run(actor,compileSkill(runtime,actor,'review-refine',request));assert.equal(rejected.status,'needs_review');assert.equal(deliverables(runtime,actor,rejected.id).releaseEligible,false);
 verdict='malformed';const malformed=await runtime.run(actor,compileSkill(runtime,actor,'review-refine',request));assert.equal(malformed.status,'failed');assert.equal(malformed.error.code,'invalid_review');verdict='approve';
 const contributors=Array.from({length:10},(_,i)=>({providerId:i%2?'beta-model':'alpha-model'}));const ensemble=await runtime.run(actor,compileSkill(runtime,actor,'compare-synthesize',{...request,contributors}));assert.equal(ensemble.status,'completed',JSON.stringify(ensemble.error));assert.equal(ensemble.steps.length,12);assert.equal(deliverables(runtime,actor,ensemble.id).distinctModels,2);assert(!JSON.stringify(ensemble).includes('test-secret-not-for-output'));
 runtime.registry.registerProvider({...runtime.registry.providers.get('alpha-model'),id:'same-model-copy'});runtime.registry.registerBot({...runtime.registry.bot('studio'),providers:['alpha-model','beta-model','same-model-copy']});const sameModel=await runtime.run(actor,{botId:'studio',steps:[{id:'one',capability:'text',providerId:'alpha-model',input:{text:'Draft'}},{id:'two',capability:'text',providerId:'same-model-copy',input:{text:'Draft'}}]});assert.equal(deliverables(runtime,actor,sameModel.id).distinctModels,1);
 const savedProvider=runtime.registry.providers.get('alpha-model');runtime.registry.registerProvider({...savedProvider,adapter:'openai'});assert.equal(deliverables(runtime,actor,reviewed.id).participants.find(p=>p.provider==='alpha-model').adapter,'fixture');runtime.registry.registerProvider(savedProvider);
 const media=await runtime.run(actor,compileSkill(runtime,actor,'creative-pack',request));assert.equal(media.status,'completed',JSON.stringify(media.error));assert.equal(media.output.artifacts.length,3);assert(calls.some(c=>c.capability==='speech'&&c.text==='Island Kitchen lunch is ready.'));const pack=deliverables(runtime,actor,media.id);assert.equal(pack.mediaReviewRequired,true);assert(pack.files.every(f=>f.preview));
 const output=media.output.steps.video;assert(output.data.durationSeconds>0&&output.data.durationSeconds<=15);assert(output.data.streams.some(s=>s.codec_type==='video'&&s.width===640));
 const zipFile=path.join(dir,'package.zip');const chunks=[];for await(const chunk of packageZip(runtime,actor,media.id))chunks.push(chunk);fs.writeFileSync(zipFile,Buffer.concat(chunks));
 const pythonCandidate = () => {
   for (const [bin, args] of [['python3', []], ['py', ['-3']], ['python', []]]) {
     try { execFileSync(bin, [...args, '--version']); return { bin, args }; } catch {}
   }
   return { bin: 'python3', args: [] };
 };
 const py = pythonCandidate();
 const entries=JSON.parse(execFileSync(py.bin,[...py.args,'-c','import zipfile,json,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps(z.namelist()))',zipFile],{encoding:'utf8'}));assert(entries.includes('manifest.json'));assert(entries.some(n=>n.endsWith('video.mp4')));assert(entries.every(n=>!n.startsWith('/')&&!n.includes('..')));
 const videoId=media.output.artifacts.find(a=>a.mime==='video/mp4').id;const trimmed=await runtime.registry.tools.get('media-compose').execute({input:{operation:'trim',durationSeconds:1,attachments:[{artifactId:videoId}]},tenant:'alpha'});assert(trimmed.artifacts[0].data.length>0);
 await assert.rejects(()=>runtime.registry.tools.get('media-compose').execute({input:{durationSeconds:'1; echo attack',attachments:[{artifactId:videoId}]},tenant:'alpha'}));
 await assert.rejects(()=>runtime.registry.tools.get('media-compose').execute({input:{attachments:[{artifactId:videoId}]},tenant:'foreign'}),/another business/);
 assert.throws(()=>compileSkill(runtime,{...actor,toolPermissions:[]},'creative-pack',request),/Tool permission/);
 runtime.registry.registerBot({id:'missing',tenant:'alpha',capabilities:['text','image','speech','video','vision'],providers:[],tools:['media-compose']});assert.throws(()=>compileSkill(runtime,actor,'creative-pack',{...request,botId:'missing',contributors:[{}],reviewer:{}}),/eligible text provider/);
 runtime.registerSkill({id:'custom-review',name:'Custom skill',build:({root,input})=>[{id:'custom',botId:root.id,capability:'text',input}]});assert.equal((await runtime.run(actor,compileSkill(runtime,actor,'custom-review',request))).status,'completed');assert.throws(()=>runtime.registerSkill({id:'review-refine',build:()=>[]}),/new skill/);
 const noGrant=runtime.registry.registerBot({id:'foreign-worker',tenant:'foreign',capabilities:['text'],providers:['alpha-model']});assert.throws(()=>compileSkill(runtime,actor,'review-refine',{...request,reviewer:{botId:noGrant.id}}),/Cross-business delegation/);
 runtime.registry.registerBot({...runtime.registry.bot('studio'),collaboration:true,delegates:['foreign-worker']});
 runtime.store.put('grants',digest({from:'studio',to:'foreign-worker'}),{from:'studio',to:'foreign-worker',enabled:true,allowBilling:true,capabilities:['text'],fields:['text']});
 const handoff=(extra)=>runtime.submit(actor,{botId:'studio',steps:[{id:'draft',capability:'text',input:{text:'Draft'}},{id:'consumer',botId:'foreign-worker',capability:'text',dependsOn:['draft'],input:{text:'Read the permitted packet'},...extra}]});
 assert.throws(()=>handoff({textFrom:{step:'draft',field:'data.voiceover'}}),/data sharing grant/);
 assert.throws(()=>handoff({inheritArtifacts:true}),/attachments sharing grant/);
 const {reviewVerdict}=require('../modules/platform/collaboration');assert.throws(()=>reviewVerdict({data:{approved:true,issues:['Unresolved'],summary:'Contradictory'}}),/unresolved issues/);
 const access=new AccessService({file:path.join(dir,'users.json'),env:{ SEED_DEMO_USERS: "true", DASHBOARD_USER:'root',DASHBOARD_PASS:'test'}});access.upsert({username:'owner',role:'owner',instances:['alpha'],password:'test'});access.upsert({username:'foreign',role:'owner',instances:['foreign'],password:'test'});const app=express();access.install(app);installPlatformRoutes(app,runtime);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const get=(user,url,method='GET',body)=>fetch(base+'/api/platform/'+url,{method,headers:{authorization:'Basic '+Buffer.from(user+':test').toString('base64'),'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
 const compare=await get('root','evaluations/compare','POST',{...request,skillId:'review-refine',baselineProviderId:'alpha-model',cases:[{input:{text:'Write the approved answer'},equals:'Correct result'}]});assert.equal(compare.status,200);assert.equal((await compare.json()).summary.wins,1);assert.equal((await get('owner','evaluations/compare','POST',{...request,cases:[]})).status,403);
 assert.equal((await get('owner','skills')).status,200);assert.equal((await get('owner','skills/review-refine/plan','POST',request)).status,200);assert.equal((await get('foreign','jobs/'+media.id+'/package')).status,404);assert.equal((await get('foreign','artifacts/'+videoId+'/preview')).status,404);
 const preview=await get('owner','artifacts/'+videoId+'/preview');assert.equal(preview.status,200);assert(preview.headers.get('content-security-policy').includes('sandbox'));
 assert.equal((await get('owner','jobs/'+media.id+'/package')).headers.get('content-type'),'application/zip');
 const html=runtime.artifacts.save({tenant:'alpha',jobId:media.id,name:'unsafe.html',mime:'text/html',data:'<script>attack()</script>'});assert.equal((await get('owner','artifacts/'+html.id+'/preview')).status,415);assert((await get('owner','artifacts/'+html.id)).headers.get('content-disposition').includes('attachment'));
 console.log('PASS: pinned multi-model roles, bounded ten-worker synthesis, strict review gates, exact media bindings, real local FFmpeg assembly/trim, organized valid ZIP, setup checks, tool/tenant isolation and safe previews. No external model calls.');
}finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
