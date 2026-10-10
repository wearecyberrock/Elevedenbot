'use strict';
const fs = require('fs'), path = require('path');
function toolReadiness(tool) {
  if (!tool) return {state:'not_implemented',reason:'Implementation is not registered.'};
  if (tool.enabled === false) return {state:'disabled', reason:'Disabled by the administrator.'};
  if (tool.implemented === false || typeof tool.execute !== 'function') return {state:'not_implemented',reason:'No implementation is registered yet.'};
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const binary of tool.requiredBinaries || (tool.binary ? [tool.binary] : [])) {
    const found = (process.env.PATH || '').split(path.delimiter).some(dir => {
      return exts.some(ext => {
        try { fs.accessSync(path.join(dir, binary.endsWith(ext) ? binary : binary + ext), fs.constants.X_OK); return true; } catch { return false; }
      });
    });
    if (!found) return {state:'needs_setup',reason:'Required executable is not installed in this runtime.'};
  }
  return {state:'ready',reason:'Local implementation is available.'};
}
function botReadiness(runtime, bot) {
  if (!bot.enabled) return {state:'disabled',reason:'Disabled by the owner or administrator.', capabilities:{}};
  if (bot.implemented === false) return {state:'not_implemented',reason:'No implementation is registered yet.',capabilities:{}};
  const capabilities = {};
  for (const cap of bot.capabilities) {
    const local = bot.tools.some(id => {const t=runtime.registry.tools.get(id);return t && !t.sideEffects && !t.adminOnly && t.capabilities.includes(cap) && toolReadiness(t).state==='ready';});
    let configured=false;
    const provider = bot.providers.some(id => {const p=runtime.registry.providers.get(id); if(!p?.enabled || !p.pricing[cap] || !runtime.registry.adapters.has(p.adapter) || !p.capabilities.includes(cap))return false;
      if(p.adapter==='ollama'&&!p.credentials.length){configured=true;return true;}
      return p.credentials.some(c => {if(!c.tenants.includes(bot.tenant)||!runtime.env[c.variable])return false;configured=true;return runtime.router.healthy('credential:'+c.id+':'+p.id)&&runtime.router.healthy('account:'+c.account);});});
    capabilities[cap] = local ? {state:'ready',reason:'Available locally.'} : provider ? {state:'ready',reason:'Provider configured; live connectivity and quota require testing.'} : configured ? {state:'unavailable',reason:'Configured providers are temporarily unavailable. Check provider health.'} : {state:'needs_setup',reason:'Assign a working tool or configure an eligible provider.'};
  }
  const ready=Object.values(capabilities).filter(c=>c.state==='ready').length;
  return {state:ready===bot.capabilities.length?'ready':!ready&&Object.values(capabilities).some(c=>c.state==='unavailable')?'unavailable':'needs_setup',reason:ready ? `${ready} of ${bot.capabilities.length} task capabilities configured. Open the dashboard for details.` : 'No task capability is configured yet.',capabilities};
}
module.exports={toolReadiness,botReadiness};
