(() => {
  'use strict';
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  function init(ui=window.ChappaUI){
    if(!ui||ui.__settingsMounted)return;ui.__settingsMounted=true;
    const root=node('section','chappa-settings'),head=node('header','chappa-section-head');
    head.append(node('span','chappa-kicker','WORKSPACE SETTINGS'),node('h1','','Keep the work in focus'),node('p','','Runtime information, saved jobs and advanced tools live here. Opening a section does not run a command.'));
    const grid=node('div','chappa-settings-grid'),host=node('article','chappa-settings-card'),viewer=node('article','chappa-settings-card');
    host.append(node('h2','','Execution environment'));const hostInfo=node('dl','chappa-runtime-details');host.append(hostInfo);
    viewer.append(node('h2',"","God’s Eye viewer"));const viewerStatus=node('p','','Checking configuration…'),refresh=node('button','','Refresh status');refresh.type='button';viewer.append(viewerStatus,refresh);
    const sections=node('article','chappa-settings-card');sections.append(node('h2','','Jobs and advanced tools'),node('p','','Use a saved job as a starting point. Review it before choosing Run.'));
    const actions=node('div','chappa-help-actions');for(const [id,label] of [['jobs','Job editor'],['tools','Tool catalog'],['history','Execution history'],['presets','Saved presets'],['files','Files']]){const b=node('button','',label);b.type='button';b.onclick=()=>ui.openAdvanced?.(id);actions.append(b);}sections.append(actions);
    const appearance=node('article','chappa-settings-card');appearance.append(node('h2','','Motion and appearance'),node('p','','Chappa follows the shared app theme. Low power keeps the assistant available with a static core.'));
    const power=node('button','','Toggle low power');power.type='button';power.onclick=()=>{let view=window;try{while(view.parent!==view){if(view.parent.EdenWorkspace?.power){const next=view.parent.document.body.dataset.lowPower!=='true';view.parent.EdenWorkspace.power(next);power.textContent='Low power '+(next?'on':'off');return;}view=view.parent;}}catch{}window.dispatchEvent(new CustomEvent('chappa:low-power'));power.textContent='Low power toggled';};appearance.append(power);
    grid.append(host,viewer,sections,appearance);root.append(head,grid);
    function renderHost(){const r=ui.getRuntime?.()||{};hostInfo.replaceChildren();for(const [label,value] of [['Host',r.hostname||'Unavailable'],['Shell',r.platform==='win32'?'WSL / Bash':r.platform==='linux'?'Linux / Bash':'Runtime unavailable'],['Workspace',r.commandWorkspace||r.workspace||'Unavailable'],['Desktop apps',r.desktopActions?'Available on the server desktop':'Unavailable on this server']]){hostInfo.append(node('dt','',label),node('dd','',value));}}
    async function status(){refresh.disabled=true;try{const r=await fetch('/api/godeye/status'),d=await r.json();if(!r.ok)throw Error(d.error||'Viewer status unavailable');viewerStatus.textContent=(d.state||'Unknown')+(d.reason?' · '+d.reason:'')+'. Map status does not affect Nose findings.';}catch(e){viewerStatus.textContent=e.message;}finally{refresh.disabled=false;}}
    refresh.onclick=status;ui.mountView('settings',{title:'Settings',element:root,onShow:()=>{renderHost();status();}});ui.on?.('runtime',renderHost);renderHost();
    return {root,renderHost};
  }
  window.ChappaSettings={init};if(window.ChappaUI)init();else window.addEventListener('chappa:ready',()=>init(),{once:true});
})();
