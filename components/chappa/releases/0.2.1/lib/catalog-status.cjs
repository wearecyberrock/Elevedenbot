'use strict';
// Installation discovery only. Never execute catalogue commands or their installers.
const fs=require('node:fs'),path=require('node:path');
const records=require('./catalog-inventory.json');
function executablePath(name){
 if(typeof name!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.+-]*$/.test(name))return null;
 for(const dir of ['/usr/local/bin','/usr/bin','/bin']){
  const p=path.join(dir,name);try{if(fs.statSync(p).isFile()){fs.accessSync(p,fs.constants.X_OK);return p;}}catch{}
 }return null;
}
function inventory(tools){
 const checkedAt=new Date().toISOString();
 return records.map(r=>{
  const adapter=r.adapterId&&tools.find(t=>t.id===r.adapterId),binary=executablePath(r.executable);
  const ready=!!adapter?.available,installed=adapter?(adapter.installed??!!adapter.available):r.executable?!!binary:null;
  const status=ready?'ready':installed===true?'installed-not-enabled':installed===false?'executable-missing':'not-verified';
  return {...r,installed,ready,status,version:adapter?.version||null,license:adapter?.license||null,
   executablePath:binary,checkedAt,batchMode:ready?'per-target-process':'unavailable',
   reason:ready?'Verified adapter. Separate bounded process per target; public-source network access enabled.':adapter?.reason||
    (installed===true?'Executable found in worker PATH; version, provenance and runnable adapter are not verified.':installed===false?'Executable not found in worker PATH. Source downloads do not establish installation.':'No reliable executable probe for this script, tool group or reference. Not marked installed.'),
  };
 });
}
module.exports={inventory,executablePath};
