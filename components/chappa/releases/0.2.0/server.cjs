'use strict';
const http=require('node:http'),fs=require('node:fs');
const {Chappa}=require('./app.cjs');
function createServer(app){
 const server=http.createServer(async(req,res)=>{
  const send=(status,value)=>{if(res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
  try{
   if(req.method==='GET'&&req.url==='/overview')return send(200,{ok:true,...app.overview()});
   const routes={'/case':b=>app.createCase(b),'/scan':b=>app.start(b),'/investigate':b=>app.investigate(b),'/investigateMany':b=>app.investigateMany(b),'/batch':b=>app.batch(b),'/upload':b=>app.upload(b),'/report':b=>app.report(b.caseId),'/revoke':b=>app.revoke(b.caseId),'/cancel':b=>app.cancel(b.id)};
   if(req.method!=='POST'||!Object.hasOwn(routes,req.url))return send(404,{ok:false,error:'Unknown action.'});
   let total=0,chunks=[];for await(const c of req){total+=c.length;if(total>3000000){send(413,{ok:false,error:'Request exceeds photo/body limit.'});req.destroy();return;}chunks.push(c);}
   const input=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');if(!input||Array.isArray(input)||typeof input!=='object')return send(400,{ok:false,error:'Expected a JSON object.'});
   return send(200,{ok:true,result:routes[req.url](input)});
  }catch(e){send(Number.isInteger(e.status)?e.status:400,{ok:false,error:e instanceof SyntaxError?'Invalid JSON.':String(e.message).slice(0,500)});}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;return server;
}
if(require.main===module){
 const socket=process.env.CHAPPA_SOCKET||'/run/assimilis-chappa/http.sock';
 const app=new Chappa();const server=createServer(app);
 if(fs.existsSync(socket))fs.unlinkSync(socket);
 server.listen(socket,()=>{fs.chmodSync(socket,0o600);console.log('Chappa owner-only Unix worker ready.');});
 const stop=()=>{app.close();server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),5000).unref();};process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
module.exports={createServer};
