const test=require('node:test'),assert=require('node:assert/strict');
const {Link}=require('./link.cjs');
const A='a'.repeat(32),B='b'.repeat(32);
test('media cache is account-bound and local voice needs no API key',async()=>{
 const link=new Link({speech:async()=>({ok:true,text:'A real local path fixture'})});
 for(const account of [A,B])link.clients.set(account,{client:{getMessageById:async()=>({downloadMedia:async()=>({mimetype:'audio/ogg',data:Buffer.from(account).toString('base64')})})}});
 await link.fetchMedia(A,'same');await link.fetchMedia(B,'same');
 const result=await link.describe({account:A,id:'same',kind:'voice',attempts:[]});assert.equal(result.ok,true);assert.equal(result.text,'A real local path fixture');
 assert.equal((await link.describe({account:A,id:'same',kind:'voice',attempts:[]})).ok,false);
 const other=link.takeMedia({account:B,id:'same'});assert.equal(Buffer.from(other.media.data,'base64').toString(),B);
 assert.equal(link.takeMedia({account:A,id:'same'}).ok,false);
});
test('a wrong account cannot export cached media',async()=>{
 const link=new Link({});link.clients.set(A,{client:{getMessageById:async()=>({downloadMedia:async()=>({mimetype:'image/png',data:'aGk='})})}});await link.fetchMedia(A,'one');
 assert.equal(link.takeMedia({account:B,id:'one'}).ok,false);assert.equal(link.takeMedia({account:A,id:'one'}).ok,true);
});
