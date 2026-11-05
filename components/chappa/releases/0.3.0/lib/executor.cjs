'use strict';
const {spawn}=require('node:child_process'),path=require('node:path');
function execute(job,{signal,onProgress=()=>{}}={}){
 if(job.toolId && job.toolId!=='nose')return require('./external-tools.cjs').execute(job,{signal,onProgress});
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(new Error('Investigation cancelled.'));
  const script=path.join(__dirname,'safe_scanner.py');
  const child=spawn('/usr/bin/python3',['-I',script,job.target.value,'--type',job.target.kind,'--json','--progress'],{shell:false,cwd:__dirname,stdio:['ignore','pipe','pipe'],env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONDONTWRITEBYTECODE:'1',PYTHONNOUSERSITE:'1',HOME:'/nonexistent',TMPDIR:process.env.TMPDIR||'/var/lib/assimilis-chappa/tmp'}});
  let stdout='',stderr='',total=0,outputTruncated=false,settled=false,progress='';
  const abort=()=>child.kill('SIGKILL');signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,90000);
  function finish(error,code){if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);if(error)reject(error);else resolve({stdout,stderr,exitCode:code,outputTruncated});}
  child.on('error',e=>finish(e));child.on('close',code=>finish(null,code));
  child.stdout.on('data',chunk=>{total+=chunk.length;if(total>524288){outputTruncated=true;abort();return;}stdout+=chunk.toString('utf8');onProgress({bytes:chunk.length,stream:'stdout',chunk:chunk.toString('utf8')});});
  child.stderr.on('data',chunk=>{if(stderr.length<16000)stderr+=chunk.toString('utf8').slice(0,16000-stderr.length);progress+=chunk.toString('utf8');let end;while((end=progress.indexOf('\n'))>=0){const line=progress.slice(0,end);progress=progress.slice(end+1);if(line.startsWith('NOSE_PROGRESS '))try{onProgress({source:JSON.parse(line.slice(14))});}catch{}}if(progress.length>16000)progress='';});
 });
}
module.exports={execute};
