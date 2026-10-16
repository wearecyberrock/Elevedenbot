(() => {
  'use strict';
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  function rank(entry,query,environment){
    if(!entry.examples?.[environment])return 0;
    const words=String(query).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
    const corpus=[entry.title,entry.id,entry.summary,...(entry.intents||[]),entry.examples[environment]].join(' ').toLowerCase();
    if(!words.length)return 1;
    const ignored=new Set(['i','want','to','the','a','my','please','how','do','can','me']);
    const useful=words.filter(w=>!ignored.has(w));
    return useful.length&&useful.every(w=>corpus.includes(w))?useful.length:0;
  }
  function init(ui=window.ChappaUI){
    if(!ui||ui.__helpMounted)return;ui.__helpMounted=true;
    const root=node('section','chappa-help'),head=node('header','chappa-section-head');
    head.append(node('span','chappa-kicker','COMMAND REFERENCE'),node('h1','','Find the right command'),node('p','','Search what you want to do, choose a shell, then copy or insert an example.'));
    const search=node('input');search.type='search';search.placeholder='Clear screen, go into a folder, see background processes…';search.setAttribute('aria-label','Search commands by intent');
    const select=node('select');select.setAttribute('aria-label','Command reference environment');
    const controls=node('div','chappa-help-controls'),note=node('p','chappa-help-note'),list=node('div','chappa-help-results');list.setAttribute('aria-live','polite');
    controls.append(search,select);root.append(head,controls,note,list);
    let catalog={entries:[],environments:[]},environment='linux',loading=true,loadError='';
    function render(){
      list.replaceChildren();const runtime=ui.getRuntime?.()||{},native=runtime.platform==='win32'?'wsl':runtime.platform==='linux'?'linux':null,supported=!!native&&environment===native;
      if(loading||loadError){note.textContent=loadError||'Loading the command reference…';return;}
      note.textContent=supported?`Examples target ${runtime.hostname||'the server'} · ${native==='wsl'?'WSL / Bash':'Linux / Bash'}. Insert creates a draft; Run is separate.`:!native?'Runtime information unavailable. Examples are reference only until the execution host is known.':'Reference only on this host. This shell has no execution adapter here. Copy or explain its syntax.';
      const matches=catalog.entries.filter(e=>rank(e,search.value,environment)>0);
      if(!matches.length){list.append(node('p','chappa-help-empty','No match. Try “processes”, “folder”, “files” or a command name.'));return;}
      for(const entry of matches){
        const card=node('article','chappa-command-card'),code=node('code','',entry.examples[environment]),actions=node('div','chappa-help-actions');
        card.append(node('h2','',entry.title),node('p','',entry.summary),code);
        const binary=code.textContent.trim().split(/\s+/)[0],builtin=['cd','pwd','jobs'].includes(binary),tool=(runtime.tools||[]).find(t=>t.binary===binary||t.id===binary);
        const availability=!supported?'Reference only':builtin?'Shell builtin':entry.availability?.state||tool?.state||tool?.binaryAvailability||'Not checked on this host';
        card.append(node('p','chappa-command-availability','Availability: '+availability));
        const copy=node('button','','Copy');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(code.textContent);copy.textContent='Copied';}catch{copy.textContent='Select the example to copy';}};
        const insert=node('button','','Insert in Command');insert.type='button';insert.disabled=!supported;insert.title=supported?'Create a command draft':'This environment is reference only';
        insert.onclick=()=>{ui.draftCommand(code.textContent,{source:'Help'});ui.showView('conversation');};
        const cwd=ui.getCommandContext?.().cwd||document.getElementById('chappa-command-cwd')?.value||runtime.commandWorkspace||runtime.workspace||'workspace';
        const details=node('details','chappa-command-explain'),summary=node('summary','','Explain');details.append(summary,node('p','',entry.effects),node('p','',`Privileges: ${entry.privilege}. ${supported?'Destination: '+(runtime.hostname||'server')+' · '+cwd+'.':'This example is reference only.'}`));
        if(entry.requiresReplacement)card.append(node('p','chappa-command-replacement','Replace the marked example fields before running this draft.'));
        for(const guidance of entry.notes||[])details.append(node('p','',guidance));
        if(entry.availability?.reason)details.append(node('p','',entry.availability.reason));
        if(entry.flags?.length)details.append(node('p','', 'Flags: '+entry.flags.join(', ')));
        for(const field of entry.fields||[])details.append(node('p','',field.label+': '+(field.needsReplacement?'replace '+field.exampleValue:'example '+field.exampleValue)+(field.required?' (required)':'')));
        const href=entry.docs?.[environment]||entry.docs?.linux;
        if(href&&/^https:\/\//.test(href)){const link=node('a','','Official reference');link.href=href;link.target='_blank';link.rel='noopener noreferrer';details.append(link);}
        actions.append(copy,insert);card.append(actions,details);list.append(card);
      }
    }
    select.onchange=()=>{environment=select.value;render();};search.oninput=render;
    ui.on?.('runtime',render);
    ui.mountView('help',{title:'Help',element:root,onShow:render});
    fetch('/api/chappa/commands').then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||'Command reference unavailable');return d;}).then(d=>{
      catalog=d;loading=false;for(const env of catalog.environments){const o=node('option','',env.label);o.value=env.id;select.append(o);}
      environment=(ui.getRuntime?.()||d.runtime||{}).platform==='win32'?'wsl':'linux';select.value=environment;render();
    }).catch(e=>{loading=false;loadError=e.message;render();});
    return {root,render};
  }
  window.ChappaHelp={init,rank};
  if(window.ChappaUI)init();else window.addEventListener('chappa:ready',()=>init(),{once:true});
})();
