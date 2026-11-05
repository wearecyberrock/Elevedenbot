/* Owner-only authorized Nose workspace. No lookup on opening, case creation or model handoff. */
(() => {
'use strict';
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const mark=(n,key)=>{n.dataset[key]='';return n;};
let workspaceId=0;
const icon=name=>window.AssimilisChappa.icon(name);
const button=(label,name)=>{const b=node('button',null,'sk-btn');b.type='button';b.append(icon(name),node('span',label));return b;};
async function request(action,body){try{const r=await fetch(new URL('api/assimilis/chappa/nose'+(action?'/'+action:''),document.baseURI),{method:action?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},...(action?{body:JSON.stringify(body)}:{})});return await r.json();}catch{return {ok:false,error:'Investigation worker is unreachable.'};}}
function mount(body){
 const shell=node('section',null,'os-workspace gre-operate');body.append(shell);
 const lead=node('p','Public-source investigations with a recorded purpose, exact scope and permission. No private-network probes, identity verification or live tracking.');
 const status=mark(node('p','Loading saved cases…','os-status'),'noseStatus');status.setAttribute('role','status');
 const form=mark(node('form',null,'os-case-form'),'noseCaseForm');
 const field=(label,name,tag='input')=>{const wrap=node('label',label);const input=node(tag);input.name=name;input.className='sk-input';wrap.append(input);form.append(wrap);return input;};
 form.append(node('h4','New authorized case'));
 const title=field('Case title','caseTitle');title.required=true;title.maxLength=200;
 const purpose=field('Authorization basis','purpose','select');for(const [value,label]of [['self','My own exposure / material'],['business','My own business or systems'],['client_written','Client with written permission']]){const o=node('option',label);o.value=value;purpose.append(o);}
 const permission=field('Permission statement / written-permission reference','permission','textarea');permission.required=true;permission.minLength=20;permission.maxLength=2000;permission.rows=3;
 const type=field('Target type','targetType','select');for(const [value,label]of [['auto','Detect from input'],['person','Username candidates'],['domain','Domain infrastructure'],['email','Email references'],['ip','Public IP / PTR'],['phone','International phone syntax'],['crypto','Wallet references'],['darkweb','Indexed public references']]){const o=node('option',label);o.value=value;type.append(o);}
 const targets=field('Exact authorized targets (one per line, up to 20)','targets','textarea');targets.rows=3;targets.placeholder='your-domain.example\n+1876…';
 const photoLabel=node('label','I authorize analysis of photos I choose to upload');const photos=node('input');photos.type='checkbox';photos.name='allowPhotos';photoLabel.prepend(photos);form.append(photoLabel);
 form.append(node('p','Record a real permission statement/reference. This declaration is retained with results; the software does not verify legal authority.','sk-dim'));
 const create=mark(node('button','Create case','sk-btn'),'createCase');create.type='submit';form.append(create);
 const list=mark(node('div',null,'os-cases'),'noseCases'),scope=mark(node('section',null,'os-scope'),'noseScope'),jobs=mark(node('section',null,'os-jobs'),'noseJobs');scope.hidden=true;
 const jobList=node('div'),viewer=node('section',null,'os-viewer');
 const dialog=node('dialog',null,'gre-case-dialog');dialog.setAttribute('aria-label','New authorized case');
 const dialogHead=node('header'),cancel=button('Cancel','close');cancel.onclick=()=>dialog.close();dialogHead.append(node('strong','New investigation'),cancel);dialog.append(dialogHead,form);dialog.addEventListener('cancel',e=>e.stopPropagation());
 const toolbar=node('header',null,'gre-toolbar'),heading=node('div'),caseHeading=mark(node('h4','Your investigations'),'caseHeading');heading.append(node('span','GOD’S RED EYE · OPERATE','gre-eyebrow'),caseHeading);
 const caseSelect=mark(node('select',null,'sk-input gre-case-select'),'caseSelect');caseSelect.setAttribute('aria-label','Select investigation case');
 const newCase=mark(button('New case','plus'),'newCase');newCase.classList.add('gre-primary');newCase.onclick=()=>{dialog.showModal();title.focus();};
 const menu=node('details',null,'gre-action-menu'),menuLabel=node('summary');menuLabel.append(icon('more'),node('span','Case actions'));menu.append(menuLabel);const menuBody=node('div',null,'gre-menu-body');menu.append(menuBody);toolbar.append(heading,caseSelect,newCase,menu);
 const layout=node('div',null,'gre-layout'),caseRail=node('aside',null,'gre-case-rail');caseRail.setAttribute('aria-label','Investigation cases');
 const caseSearch=node('input',null,'sk-input');caseSearch.type='search';caseSearch.placeholder='Find a case…';caseSearch.setAttribute('aria-label','Filter cases');caseSearch.oninput=()=>data&&drawList();caseRail.append(caseSearch,list);
 const content=node('div',null,'gre-content'),tabs=node('nav',null,'gre-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','God Red Eye views');
 const pane=node('div',null,'gre-panes'),panels={},tabButtons={},prefix='gre-'+(++workspaceId);let activeView='investigate';
 for(const [id,label,symbol] of [['investigate','Investigate','search'],['evidence','Evidence','layers'],['map','God’s Eye','map'],['access','Case access','lock']]){
  const t=mark(button(label,symbol),'greTab');t.dataset.greTab=id;t.setAttribute('role','tab');t.id=prefix+'-tab-'+id;t.setAttribute('aria-controls',prefix+'-panel-'+id);if(id==='map')t.dataset.openGlobe='';
  const panel=node('section',null,'gre-panel');panel.id=prefix+'-panel-'+id;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',t.id);panel.tabIndex=0;t.onclick=()=>activate(id);tabButtons[id]=t;panels[id]=panel;tabs.append(t);pane.append(panel);
 }
 tabs.addEventListener('keydown',e=>{const keys=Object.keys(tabButtons),i=keys.indexOf(activeView);let next;if(e.key==='ArrowRight')next=keys[(i+1)%keys.length];if(e.key==='ArrowLeft')next=keys[(i+keys.length-1)%keys.length];if(e.key==='Home')next=keys[0];if(e.key==='End')next=keys[keys.length-1];if(next){e.preventDefault();activate(next);tabButtons[next].focus();}});
 const guidance=node('div',null,'gre-empty');guidance.append(icon('eye'),node('h4','Start with a scoped investigation'),node('p','Create a case for your own material or a client with recorded permission. Nose findings and God’s Eye location evidence stay together here.'));
 // Tools are actual overview metadata, never inferred from built-in target modules.
 let selectedTool='nose';
 const toolBrowser=node('aside',null,'gre-tool-browser'),toolSearchLabel=node('label','Find a tool'),toolSearch=mark(node('input',null,'sk-input'),'toolSearch'),toolList=mark(node('div',null,'gre-tool-list'),'toolList'),toolInspector=mark(node('section',null,'gre-tool-inspector'),'toolInspector');
 toolBrowser.setAttribute('aria-label','Investigation tools');toolSearch.type='search';toolSearch.placeholder='Name, category or purpose';toolSearchLabel.append(toolSearch);toolBrowser.append(node('h4','Tools'),toolSearchLabel,toolList);
 const knownTools=()=>Array.isArray(data?.tools)?data.tools.filter(t=>t&&typeof t.id==='string'&&typeof t.name==='string'):[{id:'nose',name:'Nose',description:'Built-in public-source lookup modules.',available:true,targetTypes:['auto'],category:'Built-in',reason:'Legacy overview: only Nose is advertised.'}];
 const currentTool=()=>knownTools().find(t=>t.id===selectedTool);
 function drawTools(){
  const focusedTool=toolList.contains(document.activeElement)?document.activeElement.dataset.toolId:null,previousType=externalType.value;
  const tools=knownTools();if(!tools.some(t=>t.id===selectedTool&&t.available===true))selectedTool=tools.find(t=>t.available===true)?.id||'';
  toolList.replaceChildren();const query=toolSearch.value.trim().toLowerCase();
  for(const t of tools.filter(t=>[t.id,t.name,t.description,t.category,t.reason].join(' ').toLowerCase().includes(query))){
   const row=mark(node('button',null,'gre-tool-row'),'toolId');row.dataset.toolId=t.id;row.type='button';row.disabled=t.available!==true;row.setAttribute('aria-pressed',String(t.id===selectedTool));
   row.append(node('strong',t.name),node('span',t.description||t.category||'No description supplied'),node('small',t.available===true?'Available':t.reason||'Unavailable'));
   row.onclick=()=>{selectedTool=t.id;drawTools();};toolList.append(row);
  }
  if(!toolList.children.length)toolList.append(node('p','No tools match your search.'));
  const t=currentTool();toolInspector.replaceChildren(node('span','SELECTED TOOL','gre-eyebrow'),node('h4',t?.name||'No available tool'),node('p',t?.description||'No tool is available in this overview.'));
  if(t){toolInspector.append(node('p',(t.version||'Version not supplied')+' · '+(t.license||'License not supplied'),'gre-tool-meta'));if(t.reason)toolInspector.append(node('p',t.reason));}
  moduleField.hidden=selectedTool!=='nose';moduleHelp.hidden=selectedTool!=='nose';externalTypeField.hidden=selectedTool==='nose';externalType.replaceChildren();
  for(const value of (t?.targetTypes||[]).filter(v=>['auto','domain','person','email','ip','phone','crypto','darkweb'].includes(v))){const o=node('option',value);o.value=value;externalType.append(o);}
  if([...externalType.options].some(o=>o.value===previousType))externalType.value=previousType;
  fuseRun.disabled=fuseRunMany.disabled=!t||t.available!==true||(selectedTool!=='nose'&&!externalType.value);drawPreview();
  if(focusedTool){const replacement=[...toolList.children].find(n=>n.dataset.toolId===focusedTool);(replacement||toolSearch).focus();}
 }
 toolSearch.oninput=drawTools;
 const fuse=node('section',null,'gre-fuse');
 fuse.append(node('h4','Run an investigation'),node('p','One tool. Exact scope. Evidence saved to this case.','gre-fuse-lead'));
 const moduleField=node('label','Built-in lookup module','gre-module-field'),moduleSelect=mark(node('select',null,'sk-input'),'lookupModule'),moduleHelp=mark(node('p',null,'gre-module-help'),'moduleHelp');moduleSelect.setAttribute('aria-label','Built-in lookup module');moduleHelp.id='gre-module-help-'+workspaceId;moduleSelect.setAttribute('aria-describedby',moduleHelp.id);moduleField.append(moduleSelect);fuse.append(moduleField,moduleHelp);
 function drawModules(){const previous=moduleSelect.value||'auto';moduleSelect.replaceChildren();const auto=node('option','Auto-detect module');auto.value='auto';moduleSelect.append(auto);for(const c of data?.capabilities||[]){if(!c.available||c.id==='file'||!['person','domain','email','ip','phone','crypto','darkweb'].includes(c.id))continue;const option=node('option',c.name);option.value=c.id;moduleSelect.append(option);}moduleSelect.value=[...moduleSelect.options].some(o=>o.value===previous)?previous:'auto';describeModule();}
 function describeModule(){moduleHelp.textContent=moduleSelect.value==='auto'?'Detect each target and use its built-in Nose module. External programs are not installed by this selector.':(data?.capabilities||[]).find(c=>c.id===moduleSelect.value)?.description||'';}
 moduleSelect.onchange=describeModule;
 const externalTypeField=node('label','Supported target type','gre-module-field'),externalType=mark(node('select',null,'sk-input'),'toolTargetType');externalTypeField.append(externalType);externalTypeField.hidden=true;fuse.append(externalTypeField);
 const runType=()=>selectedTool==='nose'?(moduleSelect.value||'auto'):externalType.value;
 const runnable=()=>{const t=currentTool();if(!t||t.available!==true||!runType()){say('Choose an available tool with a supported target type.',true);return false;}return true;};
 const fuseRow=node('div',null,'gre-fuse-row');
 const fuseInput=mark(node('input',null,'sk-input'),'fuseTarget');fuseInput.type='search';fuseInput.setAttribute('aria-label','Target to investigate');fuseInput.placeholder='jdoe@gmail.com · @handle · acme.example · 203.0.113.4 · +1876…';
 const fuseRun=mark(node('button',null,'sk-btn gre-primary'),'fuseRun');fuseRun.type='button';fuseRun.append(icon('search'),node('span','Run'));
 fuseRow.append(fuseInput,fuseRun);fuse.append(fuseRow);
 const singleLabel=node('label','Authorized target');fuseInput.id=prefix+'-target';singleLabel.htmlFor=fuseInput.id;fuse.insertBefore(singleLabel,fuseRow);
 const fuseMany=node('details',null,'gre-fuse-many');const fuseManySum=node('summary');fuseManySum.append(icon('layers'),node('span','Batch input & preview'));fuseMany.append(fuseManySum);
 const fuseManyBody=node('div',null,'gre-fuse-manybody');
 const fuseList=mark(node('textarea',null,'sk-input'),'fuseList');fuseList.rows=4;fuseList.setAttribute('aria-label','Multiple targets, one per line');fuseList.placeholder='One target per line (up to 20)…';
 const fuseCsvLabel=node('label','Upload a spreadsheet (CSV) of targets');const fuseCsv=mark(node('input'),'fuseCsv');fuseCsv.type='file';fuseCsv.accept='.csv,text/csv,text/plain';fuseCsvLabel.append(fuseCsv);
 const fuseRunMany=mark(node('button',null,'sk-btn'),'fuseRunAll');fuseRunMany.type='button';fuseRunMany.append(icon('search'),node('span','Run reviewed batch'));
 const preview=mark(node('div',null,'gre-batch-preview'),'batchPreview');preview.setAttribute('aria-live','polite');
 const batchLines=()=>[...new Set(fuseList.value.split('\n').map(s=>s.trim()).filter(Boolean))];
 function drawPreview(){const lines=batchLines();preview.replaceChildren(node('strong',lines.length+' unique target'+(lines.length===1?'':'s')+' · '+(currentTool()?.name||'No tool')));if(lines.length>20)preview.append(node('p','Maximum 20 targets. Remove targets before running.'));const ol=node('ol');for(const line of lines.slice(0,20))ol.append(node('li',line));preview.append(ol);}
 fuseList.oninput=drawPreview;
 const batchLabel=node('label','Targets · one per line');batchLabel.append(fuseList);
 fuseManyBody.append(batchLabel,fuseCsvLabel,preview,fuseRunMany);fuseMany.append(fuseManyBody);fuse.append(fuseMany);
 const needCase=()=>{if(selected&&data&&data.cases.some(c=>c.id===selected&&!c.revokedAt))return true;say('Record an authorization first — create a case.',true);dialog.showModal();title.focus();return false;};
 fuseRun.addEventListener('click',async()=>{const v=fuseInput.value.trim();if(!v)return say('Type a target to investigate.',true);if(!runnable()||!needCase())return;fuseRun.disabled=true;const r=await act('investigate',{caseId:selected,target:v,type:runType(),toolId:selectedTool});fuseRun.disabled=false;if(r){fuseInput.value='';say('Investigation started with '+currentTool().name+'.');activate('evidence');await refresh();}});
 fuseInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();fuseRun.click();}});
 fuseCsv.addEventListener('change',async()=>{
  const f=fuseCsv.files[0];if(!f)return;if(f.size>1000000){fuseCsv.value='';return say('Spreadsheet too large (1 MB max).',true);}
  try{
   const text=(await f.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'),first=text.split('\n')[0],delimiter=first.includes('\t')?'\t':first.includes(';')?';':',';
   const rows=[];let row=[],cell='',quoted=false;
   for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&(c===delimiter||c==='\n')){row.push(cell.trim());cell='';if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[];}}else cell+=c;}
   if(quoted)throw new Error('CSV has an unclosed quote. Fix the file and import again.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);
   const column=(rows[0]||[]).findIndex(v=>['target','targets','domain','username','email','ip','phone'].includes(v.toLowerCase()));
   if(column<0&&rows.some(r=>r.length>1))throw new Error('Multi-column CSV needs a target, domain, username, email, ip or phone header.');
   const cells=(column<0?rows:rows.slice(1)).map(r=>r[column<0?0:column]||'').filter(Boolean);
   if(cells.some(v=>v.includes('\n')))throw new Error('Each target must fit on one line.');
   fuseList.value=[...new Set([...batchLines(),...cells])].join('\n');fuseMany.open=true;drawPreview();say(cells.length+' target(s) imported. Review before running.');
  }catch(e){say(e.message||'Could not read CSV. Check the file and try again.',true);}finally{fuseCsv.value='';}
 });
 fuseRunMany.addEventListener('click',async()=>{const lines=batchLines();if(!lines.length)return say('Add targets or upload a spreadsheet.',true);if(lines.length>20)return say('Maximum 20 targets. Review and reduce this batch.',true);if(!runnable()||!needCase())return;fuseRunMany.disabled=true;const r=await act('investigateMany',{caseId:selected,targets:lines,type:runType(),toolId:selectedTool});fuseRunMany.disabled=false;if(r){say(r.scans.length+' lookup(s) started.');fuseMany.open=false;fuseList.value='';drawPreview();activate('evidence');await refresh();}});
 const runColumn=node('div',null,'gre-run-column');runColumn.append(toolInspector,fuse,guidance,scope);panels.investigate.classList.add('gre-investigation');panels.investigate.append(toolBrowser,runColumn);
 const filters=node('div',null,'gre-filters'),search=node('input',null,'sk-input'),stateFilter=node('select',null,'sk-input');search.type='search';search.placeholder='Search evidence…';search.setAttribute('aria-label','Search case evidence');stateFilter.setAttribute('aria-label','Filter scan status');for(const v of ['all','completed','partial','running','queued','failed','cancelled']){const o=node('option',v==='all'?'All scan states':v);o.value=v;stateFilter.append(o);}search.oninput=stateFilter.onchange=()=>drawJobs();filters.append(search,stateFilter);jobs.append(filters,jobList);panels.evidence.append(jobs);
 const mapHead=node('div',null,'gre-map-head'),mapTitle=node('div'),mapSummary=node('p',null,'gre-map-summary'),refreshMap=button('Refresh','refresh');refreshMap.setAttribute('aria-label','Refresh map from saved results');refreshMap.onclick=()=>renderMap(true);mapTitle.append(node('h4','God’s Eye · case geography'),node('p','Offline basemap · No live tracking','gre-map-state'),mapSummary);mapHead.append(mapTitle,refreshMap);const mapLegend=node('aside',null,'gre-map-legend');mapLegend.setAttribute('aria-label','Geographic evidence and map legend');panels.map.append(mapHead,viewer,mapLegend);
 const access=node('div',null,'gre-access');panels.access.append(access,lead);
 content.append(tabs,pane);layout.append(caseRail,content);shell.append(toolbar,status,layout,dialog);
 let data=null,selected=null,timer=null,stopped=false,disposeGlobe=null,mapSignature='';
 function activate(id){activeView=id;for(const key of Object.keys(panels)){panels[key].hidden=key!==id;tabButtons[key].setAttribute('aria-selected',String(key===id));tabButtons[key].tabIndex=key===id?0:-1;}if(id==='map')renderMap();else{disposeGlobe?.();disposeGlobe=null;viewer.replaceChildren();mapSignature='';}}
 async function renderMap(force=false){
  if(!data||activeView!=='map')return;
  const scans=data.jobs.filter(j=>j.caseId===selected),signature=selected+JSON.stringify(scans);
  if(!force&&signature===mapSignature)return;mapSignature=signature;
  disposeGlobe?.();disposeGlobe=null;viewer.replaceChildren();mapLegend.replaceChildren();
  const points=window.AssimilisChappaGlobe?.evidenceLocations(scans)||[];
  mapSummary.textContent=scans.length+' saved lookup'+(scans.length===1?'':'s')+' · '+points.length+' mapped · '+scans.filter(j=>j.status==='failed').length+' failed';
  if(!selected){viewer.append(node('p','Select or create an authorized case to explore its geographic evidence. Opening this view starts no lookup.'));return;}
  mapLegend.append(node('strong',points.length+' evidence-backed location'+(points.length===1?'':'s')));
  const key=node('p','Red dots: evidence pins · Cyan lines: boundaries · Fine grid: 15° graticule','gre-map-key');mapLegend.append(key);
  if(!points.length)mapLegend.append(node('p',scans.length?'No verified coordinates in this case’s saved results. Unlocated and failed findings remain in Evidence.':'No saved lookups for this case. Return to Investigate to start an authorized investigation.'));
  for(const {e,j} of points){const row=node('details',null,'gre-location'),summary=node('summary');summary.append(icon('map'),node('span',(e.type==='file'?'Photo metadata':e.label||e.type)+' · '+(j.target?.kind||'evidence')));row.append(summary,node('p',e.geo.lat.toFixed(4)+', '+e.geo.lon.toFixed(4)+' · '+(e.geo.approximate===false?'Editable file claim':'Approximate observation')+' · Source: '+e.geo.sourceId));mapLegend.append(row);}
  mapLegend.append(node('p','Editable file metadata and approximate observations are not live device positions. No coordinates are guessed.'));
  const host=node('div');viewer.append(host);
  if(!window.AssimilisChappaGlobe){host.append(node('p','Geographic module unavailable. Saved findings remain available in Evidence.'));return;}
  const cleanup=await window.AssimilisChappaGlobe.mount(host,scans);if(stopped||!host.isConnected)cleanup?.();else disposeGlobe=cleanup;
 }
 caseSelect.onchange=()=>selectCase(caseSelect.value);
 function selectCase(id){selected=id;drawList();drawScope();drawJobs();refresh();}
 const dismissMenus=e=>{if(!menu.contains(e.target))menu.open=false;};document.addEventListener('pointerdown',dismissMenus);
 shell.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){menu.open=false;e.preventDefault();e.stopPropagation();}});
 activate('investigate');
 const say=(text,bad=false)=>{status.textContent=text;status.dataset.bad=String(bad);};
 const date=s=>{const d=new Date(s);return isNaN(d)?'unknown':d.toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).replace(/\s*([ap]m)/i,(_,x)=>x.toLowerCase());};
 async function act(op,payload){const out=await request(op,payload);if(!out.ok){say(out.error||'Request was not completed.',true);return null;}return out.result;}
 async function refresh(){const out=await request();if(stopped||!shell.isConnected)return;if(!out.ok||!out.available){say(out.error||'Nose worker unavailable; no assessment is inferred.',true);return;}data=out;drawModules();drawTools();if(!selected&&out.cases.length){selected=out.cases[out.cases.length-1].id;drawScope();}if(selected){const report=await request('report',{caseId:selected});if(stopped||!shell.isConnected)return;if(report.ok){const combined=new Map(data.jobs.map(j=>[j.id,j]));for(const j of report.result.scans)combined.set(j.id,j);data.jobs=[...combined.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}}drawList();drawJobs();if(activeView==='map')renderMap();clearTimeout(timer);if(data.jobs.some(j=>['queued','running'].includes(j.status)))timer=setTimeout(refresh,1500);if(status.textContent==='Loading saved cases…')say('Ready. No lookup runs until you start it.');}
 function drawList(){list.replaceChildren(node('h4','Cases · '+data.cases.length));caseSelect.replaceChildren();if(!data.cases.length){const o=node('option','No case selected');o.value='';caseSelect.append(o);}for(const c of data.cases.slice().reverse()){const option=node('option',c.title+(c.revokedAt?' · revoked':''));option.value=c.id;caseSelect.append(option);if(!c.title.toLowerCase().includes(caseSearch.value.toLowerCase()))continue;const b=node('button',null,'gre-case-row');b.type='button';b.dataset.noseCase=c.id;b.setAttribute('aria-pressed',String(c.id===selected));b.append(icon('folder'),node('span',c.title),node('small',c.revokedAt?'Revoked':date(c.createdAt)));b.onclick=()=>selectCase(c.id);list.append(b);}caseSelect.value=selected||'';if(!data.cases.length)list.append(node('p','No cases yet. Create a permission-scoped investigation.'));}
 function drawScope(){disposeGlobe?.();disposeGlobe=null;viewer.replaceChildren();mapSignature='';const c=data.cases.find(c=>c.id===selected);scope.replaceChildren();access.replaceChildren();menuBody.replaceChildren();guidance.hidden=!!c;if(!c){scope.hidden=true;return;}scope.hidden=false;caseHeading.textContent=c.title;access.append(node('h4','Recorded authorization'),node('p',c.purpose+' · created '+date(c.createdAt)),node('p',c.permission));scope.append(node('h4','Investigate this case'),node('p','Choose an authorized target or upload case material. Opening a view never starts a lookup.'));if(c.revokedAt){const message='Authorization revoked. Existing records remain available for audit.';scope.append(node('p',message,'as-chappa-warn'));access.append(node('p',message,'as-chappa-warn'));}
  const actions=node('div',null,'sk-actions'),pick=node('select',null,'sk-input');pick.setAttribute('aria-label','Authorized target');
  for(const t of c.targets){const o=node('option',t.value);o.value=JSON.stringify(t);pick.append(o);}actions.append(pick);
  const scan=mark(node('button','Start selected lookup','sk-btn'),'startScan');scan.type='button';scan.disabled=!!c.revokedAt||!c.targets.length;scan.addEventListener('click',async()=>{scan.disabled=true;const t=JSON.parse(pick.value);const job=await act('scan',{caseId:c.id,target:t.value,type:t.kind});if(job)say('Lookup started. Sources may fail or return only references.');await refresh();scan.disabled=!!c.revokedAt;});actions.append(scan);
  if(c.targets.length>1){const batch=node('button','Start all scoped targets','sk-btn');batch.type='button';batch.disabled=!!c.revokedAt;batch.addEventListener('click',async()=>{batch.disabled=true;const result=await act('batch',{caseId:c.id,targets:c.targets.map(t=>({target:t.value,type:t.kind}))});if(result)say('Scoped batch started: '+result.scans.length+' lookups.');await refresh();batch.disabled=!!c.revokedAt;});actions.append(batch);}
  const reload=mark(node('button','Refresh results','sk-btn'),'noseRefresh');reload.type='button';reload.onclick=refresh;actions.append(reload);
  const exportButton=node('button','Export case report (JSON)','sk-btn');exportButton.type='button';exportButton.dataset.exportCase='';exportButton.addEventListener('click',async()=>{const report=await act('report',{caseId:c.id});if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download='chappa-'+c.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);say('Case report exported with authorization, evidence and limitations.');});exportButton.prepend(icon('download'));menuBody.append(exportButton);
  scan.prepend(icon('search'));reload.prepend(icon('refresh'));
  scope.append(actions);
  if(c.allowPhotos&&!c.revokedAt){const label=node('label','Upload your authorized JPEG/PNG (up to 2 MB)');const input=node('input');input.type='file';input.accept='image/jpeg,image/png';input.dataset.photoUpload='';label.append(input);scope.append(label);input.addEventListener('change',async()=>{const file=input.files[0];if(!file)return;if(file.size>2000000)return say('Photo must be 2 MB or smaller.',true);input.disabled=true;try{const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);const upload=await act('upload',{caseId:c.id,name:file.name,base64:btoa(binary)});if(upload){const job=await act('scan',{caseId:c.id,upload_id:upload.id});if(job)say('Authorized photo analysis started. Metadata is a claim, not live location.');await refresh();}}finally{input.disabled=false;}});}
  if(!c.revokedAt){const revoke=mark(node('button','Revoke authorization…','sk-btn'),'revoke');revoke.type='button';revoke.addEventListener('click',()=>{const confirm=mark(node('button','Confirm revocation and cancel pending lookups','sk-btn'),'confirmRevoke');confirm.type='button';confirm.addEventListener('click',async()=>{if(await act('revoke',{caseId:c.id})){say('Authorization revoked.');await refresh();drawScope();}});access.append(confirm);activate('access');menu.open=false;revoke.disabled=true;});revoke.prepend(icon('lock'));menuBody.append(revoke);}
 }
 function drawJobs(){jobList.replaceChildren();const all=(data?.jobs||[]).filter(j=>j.caseId===selected),query=search.value.toLowerCase();const scans=all.filter(j=>(stateFilter.value==='all'||j.status===stateFilter.value)&&(j.target.value+' '+(j.result?.summary||'')).toLowerCase().includes(query));if(!scans.length)jobList.append(node('p',all.length?'No evidence matches these filters.':'No lookup has run for this case.','gre-empty'));
  for(const j of scans){const block=node('article',null,'os-result');block.dataset.scanId=j.id;block.dataset.scanState=j.status;block.append(node('h4',j.target.kind+' · '+(j.target.kind==='file'?'uploaded photo':j.target.value)),node('p',j.status+' · '+date(j.createdAt)));
   if(['queued','running'].includes(j.status)){const cancel=node('button','Cancel lookup','sk-btn');cancel.type='button';cancel.addEventListener('click',async()=>{await act('cancel',{id:j.id});await refresh();});block.append(cancel);}
   for(const warning of [...(j.errors||[]),...(j.warnings||[])])block.append(node('p',warning,'as-chappa-warn'));
   if(j.result){block.append(node('p',j.result.summary));const ul=node('ul');for(const f of j.result.findings){const li=node('li',f.classification+': '+f.summary);if(typeof f.value==='string'&&f.value.startsWith('https://')){try{const u=new URL(f.value);if(u.protocol==='https:'&&!u.username&&!u.password){const a=node('a',' Open source');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';li.append(a);}}catch{}}if(f.limitations?.length)li.append(node('small',f.limitations.join(' ')));ul.append(li);}block.append(ul);const details=node('details'),summary=node('summary','Sources and evidence · '+j.result.sources.length);details.append(summary);for(const s of j.result.sources)details.append(node('p',s.name+' · '+s.status+(s.error?' · '+s.error:'')));block.append(details);}
   jobList.append(block);
  }
 }
 form.addEventListener('submit',async e=>{e.preventDefault();const lines=targets.value.split('\n').map(v=>v.trim()).filter(Boolean);if(!lines.length&&!photos.checked)return say('Add exact targets or authorize photo uploads.',true);create.disabled=true;const c=await act('case',{title:title.value,purpose:purpose.value,permission:permission.value,targets:lines.map(target=>({target,type:type.value})),allowPhotos:photos.checked});create.disabled=false;if(c){selected=c.id;dialog.close();form.reset();activate('investigate');await refresh();drawScope();say('Authorization case saved. No lookup has started.');}});
 refresh();return()=>{stopped=true;clearTimeout(timer);disposeGlobe?.();dialog.close();dialog.remove();document.removeEventListener('pointerdown',dismissMenus);};
}
window.AssimilisChappaOSINT=Object.freeze({mount});
})();
