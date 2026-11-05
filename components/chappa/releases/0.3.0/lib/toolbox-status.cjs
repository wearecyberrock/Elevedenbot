'use strict';
const fs=require('node:fs');
const FILE='/var/lib/assimilis-toolbox/status.json';
function read(){
 try{
  const stat=fs.statSync(FILE);if(stat.size>1000000||Date.now()-stat.mtimeMs>30000)throw Error('stale inventory');
  const data=JSON.parse(fs.readFileSync(FILE,'utf8'));
  if(data.available!==true||!Array.isArray(data.catalog)||data.catalog.length!==219)throw Error('inventory unavailable');
  return {available:true,checkedAt:data.checkedAt,catalog:data.catalog};
 }catch{return {available:false,catalog:[],error:'Dedicated toolbox is unavailable; owner-host shell is not substituted.'};}
}
module.exports={read};
