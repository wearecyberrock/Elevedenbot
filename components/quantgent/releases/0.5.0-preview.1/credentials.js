'use strict';
const net=require('node:net');
function validateCredentials(values){
 if(!values||typeof values!=='object'||Array.isArray(values)||!['DERIV_ACCOUNT_ID,DERIV_APP_ID,DERIV_PAT','DERIV_ACCOUNT_ID,DERIV_ACCOUNT_TYPE,DERIV_APP_ID,DERIV_PAT'].includes(Object.keys(values).sort().join(',')))throw Error('Provide PAT, App ID and demo account ID');
 if(values.DERIV_ACCOUNT_TYPE!==undefined&&!['demo','real'].includes(values.DERIV_ACCOUNT_TYPE))throw Error('Choose demo or real account environment');
 const pat=values.DERIV_PAT;
 if(typeof pat!=='string'||pat.length<8||pat.length>4096||/[^\x21-\x7e]/.test(pat))throw Error('PAT must not contain whitespace or control characters');
 for(const key of ['DERIV_APP_ID','DERIV_ACCOUNT_ID'])if(typeof values[key]!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(values[key]))throw Error('Enter a valid App ID and demo account ID');
 return values;
}
function persistCredentials(values){
 validateCredentials(values);
 return new Promise((resolve,reject)=>{
  const socket=net.createConnection('/run/assimilis-quantgent-credential-writer/writer.sock');let text='',settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);socket.destroy();error?reject(Error('Credential save could not be confirmed. Check settings before retrying.')):resolve(value);};
  const timer=setTimeout(()=>finish(true),6000);
  socket.on('connect',()=>socket.write(JSON.stringify(values)+'\n'));
  socket.on('data',chunk=>{text+=chunk;if(text.length>1024)return finish(true);if(!text.includes('\n'))return;try{const result=JSON.parse(text.split('\n')[0]);if(result.saved!==true||! /^[a-f0-9-]{36}$/.test(result.revision))return finish(true);finish(false,{saved:true,revision:result.revision});}catch{finish(true);}});
  socket.on('error',()=>finish(true));socket.on('end',()=>{if(!settled)finish(true);});
 });
}
module.exports={persistCredentials,validateCredentials};
