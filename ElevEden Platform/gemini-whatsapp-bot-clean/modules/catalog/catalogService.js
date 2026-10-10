'use strict';
const {assert,id,capabilities,clone,botDefinition} = require('../platform/contracts');
const {toolReadiness,botReadiness}=require('./readiness');
function registerDefinition(runtime, input, {persist=true}={}) {
  const registry=runtime.registry, key=id(input.id);
  const previous=runtime.store.get('tool-definitions',key);
  assert(!registry.tools.has(key) || previous, 'reserved_id','This tool ID belongs to a built-in implementation.',409);
  const source=input.implementationId ? registry.tools.get(id(input.implementationId)) : null;
  assert(!input.implementationId || source, 'unknown_implementation','Select a registered implementation.');
  assert(!source?.implementationId && !runtime.store.get('tool-definitions',input.implementationId || 'none'), 'alias_source','Select an original implementation, not another copy.');
  assert(!source || source.id !== key,'alias_cycle','A tool cannot implement itself.');
  const caps=capabilities(input.capabilities || source?.capabilities || ['text']);
  assert(!source || caps.every(cap=>source.capabilities.includes(cap)), 'invalid_capabilities','A copy cannot add capabilities to its implementation.');
  const meta={id:key,name:String(input.name||key).slice(0,120),description:String(input.description||'').slice(0,1000),category:'software_tool',capabilities:caps,
    implementationId:source?.id||null, enabled:input.enabled!==false, implemented:!!source && source.implemented!==false,
    adminOnly:source?.adminOnly===true,sideEffects:source?.sideEffects===true,workspace:source?.workspace||null,binary:source?.binary||null,
    openSource:input.openSource===true,license:String(input.license||'').slice(0,100)};
  const execute=async args=>{
    const current=registry.tools.get(key), original=meta.implementationId && registry.tools.get(meta.implementationId);
    assert(toolReadiness(current).state==='ready','tool_unavailable',toolReadiness(current).reason,503);
    assert(original && toolReadiness(original).state==='ready','tool_unavailable','Original implementation is unavailable.',503);
    return original.execute(args);
  };
  registry.registerTool({...meta,execute});
  if(persist)runtime.store.put('tool-definitions',key,meta);
  return clone(meta);
}
function loadTools(runtime){for(const definition of runtime.store.list('tool-definitions')) {
  if(definition.implementationId && !runtime.registry.tools.has(definition.implementationId)) {
    // Retain discovery when an optional module is removed; execution remains denied.
    runtime.registry.registerTool({...definition,implemented:false,execute:async()=>{assert(false,'not_implemented','Install the original implementation.',503);}});
  } else registerDefinition(runtime,definition,{persist:false});
}}
function duplicateBot(runtime,sourceId,input){
  const source=runtime.registry.bots.get(id(sourceId));
  assert(source,'not_found','Bot not found.',404);
  assert(source.category!=='business_bot','business_duplicate','Duplicate business bots through the business workflow.');
  const key=id(input.id);assert(!runtime.registry.bots.has(key),'duplicate_id','Bot ID already exists.',409);
  assert(!['system','primary','chappa','quantgent'].includes(input.tenant||key) && ![...runtime.registry.bots.values()].some(b=>b.tenant===(input.tenant||key)), 'duplicate_tenant','A copy requires a new tenant scope.',409);
  const bot=botDefinition({...source,id:key,name:input.name||source.name+' (Copy)',tenant:id(input.tenant||key),providers:[],delegates:[],collaboration:false,workspace:null});
  return runtime.registry.registerBot(bot);
}
module.exports={registerDefinition,loadTools,duplicateBot,toolReadiness,botReadiness};
