const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),vm=require('vm');
const {EventEmitter}=require('events');
const {fetchPreviousContext,mergeHistory}=require('../modules/whatsapp/historyContext');
const {updateCustomerProfile,editCustomerProfile,profileContext}=require('../customerProfile');
const {InstanceService}=require('../modules/instances/instanceService');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const chat='18765551234@c.us',now=Math.floor(Date.now()/1000);
 const old=[{id:{_serialized:'old-name'},timestamp:now-200,from:chat,to:'business@c.us',body:'My name is Jamal Brown',type:'chat'},
 {id:{_serialized:'old-response'},timestamp:now-190,fromMe:true,from:'business@c.us',to:chat,body:'Thanks Jamal. How can we help?',type:'chat'},
 {id:{_serialized:'old-account'},timestamp:now-180,from:chat,to:'business@c.us',body:'I already have a Deriv account. My age is 32. My address is 12 Hope Road, Kingston 6. My CR number is CR12345678.',type:'chat'},
 {id:{_serialized:'receipt'},timestamp:now-160,from:chat,hasMedia:true,type:'image',body:''},
 {id:{_serialized:'private'},timestamp:now-150,from:chat,body:'My password is NEVER_STORE_THIS',type:'chat'},
 {id:{_serialized:'cross-chat'},timestamp:now-130,from:'other@c.us',to:'business@c.us',body:'Someone else private',type:'chat'},
 {id:{_serialized:'incoming'},timestamp:now,from:chat,body:'Continue please',type:'chat'},
 {id:{_serialized:'future'},timestamp:now+1,from:chat,body:'Later incoming message',type:'chat'}];
 const incoming={id:{_serialized:'incoming'},timestamp:now,from:chat,getChat:async()=>({isGroup:false,fetchMessages:async({limit})=>{assert([40,1000].includes(limit));return [...old,old[0]].reverse()}})};
 const result=await fetchPreviousContext(incoming);assert.equal(result.status,'imported');assert.equal(result.history.length,5);assert.equal(result.history[0].whatsappId,'old-name');assert.equal(result.history[1].role,'assistant');assert(!JSON.stringify(result).includes('NEVER_STORE_THIS'));assert(!JSON.stringify(result).includes('Someone else'));assert(!result.history.some(h=>['incoming','future'].includes(h.whatsappId)));assert.match(result.history.find(h=>h.whatsappId==='receipt').text,/unverified/);
 const alias=await fetchPreviousContext({...incoming,from:'109053598531679@lid',getChat:async()=>({id:{_serialized:'109053598531679@lid'},isGroup:false,getContact:async()=>({id:{_serialized:chat},number:'18765551234'}),fetchMessages:async()=>old})});
 assert.equal(alias.history.length,5);assert(!JSON.stringify(alias.history).includes('Someone else'));
 assert.equal(mergeHistory(result.history,result.history).length,5);
 assert.equal((await fetchPreviousContext({...incoming,getChat:async()=>{throw new Error('offline')}})).status,'unavailable');
 assert.equal((await fetchPreviousContext({...incoming,getChat:()=>new Promise(()=>{})},{timeoutMs:5})).status,'unavailable');
 assert.equal((await fetchPreviousContext({...incoming,getChat:async()=>({isGroup:true})})).status,'unavailable');
 let p={};for(const h of result.history.filter(h=>h.role==='user'))p=updateCustomerProfile(p,h.text,{at:h.at,messageId:h.whatsappId,returning:true});
 assert.equal(p.fields.name.value,'Jamal Brown');assert.equal(p.fields.age.value,32);assert.equal(p.fields.address.value,'12 Hope Road, Kingston 6');assert.equal(p.fields.accountStatus.value,'existing');assert.equal(p.fields.accountReference.value,'CR12345678');assert.equal(p.paymentVerified,undefined);assert(!JSON.stringify(p).includes('NEVER_STORE_THIS'));
 const privateSummary=profileContext(p);assert(!privateSummary.includes('Hope Road'));assert(!privateSummary.includes('CR12345678'));assert(!privateSummary.includes('32'));
 p=editCustomerProfile(p,{name:'Jamal Allen',age:null});p=updateCustomerProfile(p,'My name is Jamal Brown. My age is 32',{at:now*1000-20000});assert.equal(p.fields.name.value,'Jamal Allen');assert.equal(p.fields.age.value,null);assert.throws(()=>editCustomerProfile(p,{password:'bad'}));assert.throws(()=>editCustomerProfile(p,{age:-4}));assert.throws(()=>editCustomerProfile(p,{accountReference:'password: bad'}));
 assert.equal(updateCustomerProfile({},'I am 20 USD short.').fields.age,undefined);
 assert.equal(updateCustomerProfile({},'Mi name a Shak').fields.name.value,'Shak');assert.equal(updateCustomerProfile({},'Shak',{expectingName:true}).fields.name.value,'Shak');assert.equal(updateCustomerProfile({},'okay',{expectingName:true}).fields.name,undefined);
 assert.equal(updateCustomerProfile({},'My budget is 20,000 JMD').fields.statedBudget.value.amount,20000);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'eleveden-profile-'));
 try{
  class Phone extends EventEmitter{async initialize(){}async destroy(){}async sendMessage(){}async getChatById(id){assert.equal(id,chat);return{isGroup:false,fetchMessages:async()=>old}}}
  const requests=[];const service=new InstanceService({root,clientFactory:()=>new Phone(),providerFactory:()=>({status:()=>[],complete:async(config,history,text)=>{requests.push({config,history,text});return{text:'Thanks. Let us continue.',tokens:0,estimatedCostUsd:0}}})});
  service.create({id:'shop',playbook:'Approved shop playbook'});service.create({id:'other-shop',playbook:'Different business'});await service.start('shop');await sleep(1);service.entry('shop').client.emit('ready');
  await service.handle('shop',{id:'incoming',chat,text:'Continue please',previousContext:()=>fetchPreviousContext(incoming),contact:async()=>({number:'18765551234',pushname:'Display alias'})});
  assert.equal(requests[0].history.length,5);assert.equal(requests[0].config.customerProfile.fields.name.value,'Jamal Brown');assert.equal(requests[0].config.customerProfile.fields.number.value,'18765551234');assert.equal(service.entry('other-shop').state.profiles[chat],undefined);assert.equal(service.entry('shop').state.profiles[chat].relationship,'returning_conversation');
  service.editProfile('shop',chat,{name:'Jamal Allen',age:null});await service.handle('shop',{id:'followup',chat,text:'Another question',previousContext:()=>{throw new Error('Must not refetch automatically')}});assert.equal(service.entry('shop').state.profiles[chat].fields.name.value,'Jamal Allen');assert.equal(service.entry('shop').state.profiles[chat].fields.age.value,null);
  await service.refreshHistory('shop',chat);const size=service.entry('shop').state.chats[chat].length;await service.refreshHistory('shop',chat);assert.equal(service.entry('shop').state.chats[chat].length,size);await assert.rejects(service.refreshHistory('shop','group@g.us'));await service.stop('shop');
  const restored=new InstanceService({root});assert.equal(restored.entry('shop').state.profiles[chat].fields.name.value,'Jamal Allen');assert.equal(restored.entry('shop').state.historyStatus[chat].status,'imported');
  const source=fs.readFileSync(path.join(__dirname,'..','index.js'),'utf8'),ctx={primaryHandoffState:{},userHistories:{},require:()=>({fetchPreviousContext,mergeHistory}),saveMemory:()=>{},io:{emit:()=>{}}};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('const primaryHistoryImports ='),source.indexOf('async function handleIncomingMessage(')),ctx);await ctx.hydratePrimaryHistory(incoming);assert.equal(ctx.userHistories[chat].length,5);assert.equal(ctx.userHistories[chat][1].role,'model');await ctx.hydratePrimaryHistory(incoming);assert.equal(ctx.userHistories[chat].length,5);
  let refreshLimit;
  await ctx.hydratePrimaryHistory({...incoming,body:'when was Whats a cat said?',getChat:async()=>({isGroup:false,fetchMessages:async({limit})=>{refreshLimit=limit;return old}})});
  assert.equal(refreshLimit,1000,'History questions must refresh beyond the initial 40-message import');
  console.log('PASS: old-client context imported chronologically without replay/future/cross-chat data; sensitive details omitted; explicit names/age/address/accounts saved with provenance; corrections survive historical imports and restart; isolated profiles and primary hydration.');
 }finally{fs.rmSync(root,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
