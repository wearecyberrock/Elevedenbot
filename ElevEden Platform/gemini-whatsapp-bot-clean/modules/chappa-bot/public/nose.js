/* Nose: evidence first, actor-scoped investigations. Opening this view never starts a scan. */
(function (global) {
  'use strict';
  const ACTIVE = new Set(['queued', 'running']);
  const TYPES = [['auto','Detect target'],['person','Username'],['domain','Domain'],['email','Email'],['ip','IP address'],['crypto','Crypto reference'],['file','File metadata'],['darkweb','Dark web references'],['phone','Phone · unavailable']];
  const TABS = ['Overview', 'Findings', 'Relationships', 'Map', 'Sources', 'Sekki Defense'];
  const WORLD_CACHE = new Map();
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const array = value => Array.isArray(value) ? value : [];
  const text = value => value == null ? '' : String(value);
  const human = value => text(value).replace(/[_-]/g, ' ');
  function el(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = text(content);
    return node;
  }
  function button(label, handler, className) {
    const node = el('button', className || 'nose-button', label);
    node.type = 'button';
    if (handler) node.addEventListener('click', handler);
    return node;
  }
  function badge(value, kind) { return el('span', 'nose-badge nose-badge--' + (kind || 'neutral'), human(value || 'unknown')); }
  function safeURL(value) {
    try { const url = new URL(value, global.location.href); return ['https:', 'http:'].includes(url.protocol) ? url.href : null; } catch (_) { return null; }
  }
  function link(value, label) {
    const url = safeURL(value);
    if (!url) return el('span', '', label || value || 'No source URL');
    const a = el('a', 'nose-link', label || value);
    a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  function date(value) {
    if (!value) return 'Not recorded';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? text(value) : d.toLocaleString();
  }
  function validGeo(entity) {
    const geo = entity && entity.geo;
    return !!geo && typeof geo.lat === 'number' && typeof geo.lon === 'number' && Number.isFinite(geo.lat) && Number.isFinite(geo.lon) && Math.abs(geo.lat) <= 90 && Math.abs(geo.lon) <= 180;
  }
  function svgEl(tag, attributes) {
    const node=document.createElementNS(SVG_NS,tag);
    Object.entries(attributes||{}).forEach(([name,value])=>node.setAttribute(name,String(value)));
    return node;
  }
  function project(lon,lat) { return [(lon+180)*1000/360,(90-lat)*500/180]; }
  // Unwrap and clip rings at the date line instead of drawing a stripe across the world.
  function countryPath(geometry) {
    const polygons=geometry&&geometry.type==='Polygon'?[geometry.coordinates]:geometry&&geometry.type==='MultiPolygon'?geometry.coordinates:[];
    let path='';
    function clip(points,boundary,keepGreater) {
      if(!points.length)return points;
      const output=[];let previous=points[points.length-1];let previousInside=keepGreater?previous[0]>=boundary:previous[0]<=boundary;
      points.forEach(point=>{
        const inside=keepGreater?point[0]>=boundary:point[0]<=boundary;
        if(inside!==previousInside){const ratio=(boundary-previous[0])/(point[0]-previous[0]);output.push([boundary,previous[1]+ratio*(point[1]-previous[1])]);}
        if(inside)output.push(point);
        previous=point;previousInside=inside;
      });return output;
    }
    array(polygons).forEach(polygon=>array(polygon).forEach(ring=>{
      let previous=null;const points=[];
      array(ring).forEach(point=>{if(!Array.isArray(point)||!Number.isFinite(point[0])||!Number.isFinite(point[1]))return;let lon=point[0];if(previous!==null){while(lon-previous>180)lon-=360;while(lon-previous< -180)lon+=360;}previous=lon;points.push([lon,Math.max(-90,Math.min(90,point[1]))]);});
      [-360,0,360].forEach(offset=>{const clipped=clip(clip(points.map(point=>[point[0]+offset,point[1]]),-180,true),180,false);if(clipped.length<3)return;path+=clipped.map((point,index)=>{const xy=project(point[0],point[1]);return(index?'L':'M')+xy[0].toFixed(2)+','+xy[1].toFixed(2);}).join('')+'Z';});
    }));return path;
  }
  function messageList(values) {
    return array(values).map(value => typeof value === 'string' ? value : value.message || value.error || value.summary || JSON.stringify(value));
  }
  function mount(root, options) {
    if (!root || !root.appendChild) throw new Error('Nose needs a mount element.');
    options = options || {};
    if (root.__chappaNose) return root.__chappaNose;
    const base = text(options.apiBase || '/api/chappa/nose').replace(/\/$/, '');
    const fetcher = options.fetch || global.fetch.bind(global);
    const state = { scans: [], scan: null, tab: 'Overview', selected: null, filter: '', classification: 'all', source: 'all', severity: 'all', sort: 'summary', timer: null, destroyed: false, starting: false, cancelling: false, generation: 0, viewer: options.viewerStatus || null, viewerElement: options.viewerElement || null, ownedViewer: false, lastViewerCheck: 0, capabilities: null, selectedGeo: null, worldRequested: false };
    const reported = new Set();
    const host = el('section', 'nose-workspace');
    host.setAttribute('aria-label', 'Nose investigation dashboard');
    const heading = el('header', 'nose-heading');
    const brand = el('div', 'nose-brand');
    const mark = el('span', 'nose-mark', 'N'); mark.setAttribute('aria-hidden', 'true');
    const identity = el('div'); identity.append(el('p', 'nose-eyebrow', 'GOD\'S REDEYE · RECON & DEFENSE'), el('h1', '', 'GOD\'S REDEYE'), el('p', 'nose-muted', 'Nose: OSINT recon & 3D intelligence · Sekki: Defensive shield & security tools'));
    brand.append(mark, identity);
    const recentWrap = el('label', 'nose-recent'); recentWrap.append(el('span', 'nose-label', 'Recent investigations'));
    const recent = el('select'); recent.setAttribute('aria-label', 'Recent investigations'); recent.append(new Option('No investigations yet', ''));
    recent.addEventListener('change', () => { if (recent.value) loadScan(recent.value); });
    recentWrap.append(recent); heading.append(brand, recentWrap);
    const form = el('form', 'nose-target-form');
    const targetLabel = el('label', 'nose-target-label'); targetLabel.append(el('span', 'nose-label', 'Investigation target'));
    const target = el('input'); target.type = 'text'; target.name = 'nose-target'; target.required = true; target.maxLength = 512; target.placeholder = 'Domain, IP, username or another supported target'; target.autocomplete = 'off'; target.spellcheck = false; targetLabel.append(target);
    const typeLabel = el('label', 'nose-type-label'); typeLabel.append(el('span', 'nose-label', 'Target type'));
    const type = el('select'); type.name = 'nose-type'; TYPES.forEach(([value, label]) => type.append(new Option(label, value))); typeLabel.append(type);
    const run = el('button', 'nose-button nose-button--primary', 'Run investigation'); run.type = 'submit';
    const cancel = button('Cancel scan', cancelScan); cancel.hidden = true;
    const actions = el('div', 'nose-run-actions'); actions.append(run, cancel);
    form.append(targetLabel, typeLabel, actions);
    const probeLabel = el('label', 'nose-probes'); const probes = el('input'); probes.type = 'checkbox'; probes.name = 'active-probes'; probeLabel.append(probes, el('span', '', 'Include active network probes (only when applicable to this target)'));
    const capability = el('p', 'nose-muted nose-scope-note', 'Public-source evidence. Candidate matches and reference links are not verified identities or incidents.');
    type.addEventListener('change', () => {
      const phone = type.value === 'phone';
      run.disabled = phone || state.starting || !!(state.scan && ACTIVE.has(state.scan.status));
      capability.textContent = phone ? 'Phone investigations are unavailable. No username scan will be substituted.' : 'Public-source evidence. Candidate matches and reference links are not verified identities or incidents.';
    });
    const notice = el('p', 'nose-notice'); notice.hidden = true; notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite');
    const status = el('div', 'nose-status'); status.setAttribute('aria-live', 'polite'); status.setAttribute('aria-atomic', 'true');
    const stats = el('div', 'nose-stats');
    const tabs = el('div', 'nose-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Investigation views');
    const tabButtons = new Map();
    const mapPanel = el('div', 'nose-panel nose-map-panel'); mapPanel.id = 'nose-map-' + Math.random().toString(36).slice(2); mapPanel.setAttribute('role', 'tabpanel'); mapPanel.tabIndex = 0; mapPanel.hidden = true;
    const evidenceMap = el('section', 'nose-evidence-map');
    const mapInfo = el('div'); const viewerSlot = el('div', 'nose-viewer-slot'); viewerSlot.hidden = true; const mapLocations = el('div');
    const mapCredits = el('footer', 'nose-map-attribution'); mapCredits.setAttribute('aria-label', 'Map data credits'); mapCredits.hidden = true;
    mapPanel.append(evidenceMap, mapLocations, mapInfo, viewerSlot, mapCredits);
    const evidenceHeading=el('div','nose-section-heading');evidenceHeading.append(el('h2','','Evidence map · approximate network locations'),el('p','nose-muted','Only coordinates recorded by this investigation are plotted. Network locations do not locate a person.'));
    const mapLayout=el('div','nose-local-map-layout');const mapCanvas=el('div','nose-local-map-canvas');
    const world=svgEl('svg',{viewBox:'0 0 1000 500',class:'nose-world',role:'group','aria-label':'Evidence world map with selectable investigation locations'});
    const countries=svgEl('g',{class:'nose-world-countries','aria-hidden':'true'});const graticule=svgEl('g',{class:'nose-world-graticule','aria-hidden':'true'});const pins=svgEl('g',{class:'nose-world-pins'});
    for(let longitude=-150;longitude<=150;longitude+=30){const x=project(longitude,0)[0];graticule.append(svgEl('line',{x1:x,y1:0,x2:x,y2:500}));}
    for(let latitude=-60;latitude<=60;latitude+=30){const y=project(0,latitude)[1];graticule.append(svgEl('line',{x1:0,y1:y,x2:1000,y2:y,class:latitude===0?'nose-world-equator':''}));}
    world.append(countries,graticule,pins);const mapCaption=el('p','nose-map-caption','Equirectangular · local Natural Earth boundaries · no remote map tiles');const worldStatus=el('p','nose-muted nose-world-status','Country outlines load when Map opens.');const mapSelection=el('aside','nose-evidence-detail nose-map-selection');mapSelection.id=mapPanel.id+'-evidence';mapSelection.setAttribute('aria-label','Map location evidence');mapSelection.setAttribute('aria-live','polite');mapSelection.tabIndex=-1;let mapSelectionKey=null;mapCanvas.append(world,mapCaption,worldStatus);mapLayout.append(mapCanvas,mapSelection);evidenceMap.append(evidenceHeading,mapLayout);
    if (state.viewerElement) viewerSlot.append(state.viewerElement);
    const panel = el('div', 'nose-panel'); panel.id = 'nose-panel-' + Math.random().toString(36).slice(2); panel.setAttribute('role', 'tabpanel'); panel.tabIndex = 0;
    TABS.forEach(name => {
      const b = button(name, () => showTab(name), 'nose-tab'); b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', name === 'Map' ? mapPanel.id : panel.id); b.id = panel.id + '-' + name.toLowerCase();
      b.addEventListener('keydown', event => {
        const keys = { ArrowRight: 1, ArrowLeft: -1 };
        if (!(event.key in keys) && !['Home','End'].includes(event.key)) return;
        event.preventDefault();
        const i = TABS.indexOf(state.tab);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : (i + keys[event.key] + TABS.length) % TABS.length;
        showTab(TABS[next]); tabButtons.get(TABS[next]).focus();
      });
      tabButtons.set(name, b); tabs.append(b);
    });
    host.append(heading, form, probeLabel, capability, notice, status, stats, tabs, panel, mapPanel);
    root.append(host);
    form.addEventListener('submit', event => { event.preventDefault(); startScan(); });
    async function request(path, body) {
      const response = await fetcher(base + path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: body === undefined ? {Accept:'application/json'} : {'Content-Type':'application/json',Accept:'application/json','X-Eleveden-Request':'1'}, ...(body === undefined ? {} : {body: JSON.stringify(body)}) });
      let data; try { data = await response.json(); } catch (_) { throw new Error('The investigation service returned an unreadable response.'); }
      if (!response.ok) throw new Error(text(data.error && (data.error.message || data.error) || data.message || 'Investigation request failed (' + response.status + ').'));
      return data;
    }
    function notify(message, error) { notice.textContent = text(message); notice.hidden = !message; notice.classList.toggle('nose-notice--error', !!error); }
    function getResult() { return state.scan && state.scan.result || {}; }
    function findings() { return array(getResult().findings); }
    function sources() { return array(getResult().sources); }
    function entities() { return array(getResult().entities); }
    function appendEntityRegion(container, entity) {
      const region = getResult().fusion?.entities?.[entity.id]?.region;
      if (!region || typeof region !== 'object') return;
      const values = [...new Set([region.admin1, region.country, region.iso2].filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
      if (values.length) container.append(el('p', 'nose-muted nose-entity-region', 'Region from map coordinates: ' + values.join(' · ') + ' (inferred; does not establish identity or ownership).'));
    }
    function renderMapCredits() {
      const credits = [...new Set(array(getResult().fusion?.attribution).filter(value => typeof value === 'string' && value.trim()))];
      mapCredits.replaceChildren(); mapCredits.hidden = !credits.length;
      if (!credits.length) return;
      mapCredits.append(el('h3', '', 'Map data credits'));
      const list = el('ul', 'nose-notes'); credits.forEach(value => list.append(el('li', '', value))); mapCredits.append(list);
    }
    function warnings() { return [...new Set([...messageList(state.scan && state.scan.warnings), ...messageList(getResult().warnings)])]; }
    function errors() { return [...new Set([...messageList(state.scan && state.scan.errors), ...messageList(getResult().errors)])]; }
    function updateRecent() {
      const selected = state.scan && state.scan.id;
      recent.replaceChildren();
      if (!state.scans.length) recent.append(new Option('No investigations yet', ''));
      state.scans.forEach(scan => recent.append(new Option(text(scan.target && scan.target.value || scan.id) + ' · ' + human(scan.status), scan.id)));
      if (selected && state.scans.some(scan => scan.id === selected)) recent.value = selected;
    }
    function rememberScan(scan) {
      const i = state.scans.findIndex(item => item.id === scan.id);
      if (i < 0) state.scans.unshift(scan); else state.scans[i] = scan;
      updateRecent();
    }
    function acceptScan(scan) {
      if (!scan || !scan.id) throw new Error('The investigation service did not return a scan ID.');
      state.scan = scan; rememberScan(scan);
      if (state.selected && !findings().some(f => f.id === state.selected)) state.selected = null;
      if (state.selectedGeo && !entities().some(entity => entity.id === state.selectedGeo && validGeo(entity))) state.selectedGeo=null;
      render(); schedule();
      if (!ACTIVE.has(scan.status) && !reported.has(scan.id + ':' + scan.status)) {
        reported.add(scan.id + ':' + scan.status);
        const result = scan.result || {};
        const summary = text(result.summary || 'Investigation ' + human(scan.status)) + ' · ' + findings().length + ' findings · ' + warnings().length + ' warnings';
        if (typeof options.onSummary === 'function') options.onSummary(summary, scan);
      }
    }
    function schedule() {
      global.clearTimeout(state.timer);
      if (!state.destroyed && state.scan && ACTIVE.has(state.scan.status)) state.timer = global.setTimeout(() => loadScan(state.scan.id, true), options.pollInterval || 1800);
    }
    async function loadScan(id, polling) {
      const generation = ++state.generation;
      try {
        const data = await request('/scans/' + encodeURIComponent(id));
        if (state.destroyed || generation !== state.generation) return;
        acceptScan(data.scan); if (!polling) notify(''); else if (!ACTIVE.has(data.scan.status)) notify('Investigation '+human(data.scan.status)+'. Collected evidence is retained.');
      } catch (error) { if (!state.destroyed && generation === state.generation) { notify(error.message, true); schedule(); } }
    }
    async function refresh() {
      if(state.starting || state.cancelling || state.destroyed)return;
      const generation=state.generation;
      try {
        const data = await request('/scans');
        if (state.destroyed || generation!==state.generation || state.starting || state.cancelling) return;
        state.scans = array(data.scans); updateRecent();
        if (!state.scan && state.scans.length) await loadScan(state.scans[0].id);
        else if (state.scan) await loadScan(state.scan.id);
      } catch (error) { if (!state.destroyed && generation===state.generation) notify(error.message, true); }
    }
    async function startScan() {
      if (state.starting || state.scan && ACTIVE.has(state.scan.status)) return;
      if (!target.value.trim()) { target.focus(); return; }
      if (type.value === 'phone') { notify('Phone investigations are unavailable. No scan was started.', true); return; }
      state.starting = true; run.disabled = true; notify('Starting investigation…');
      const generation=++state.generation;global.clearTimeout(state.timer);
      try {
        const data = await request('/scans', {target:target.value.trim(),type:type.value,activeProbes:probes.checked});
        if (state.destroyed || generation!==state.generation) return;
        state.selected = null; acceptScan(data.scan); notify(ACTIVE.has(data.scan.status)?'Investigation started. Findings appear as sources complete.':'Investigation '+human(data.scan.status)+'. Collected evidence is retained.');
      } catch (error) { if (!state.destroyed && generation===state.generation) notify(error.message, true); }
      finally { state.starting = false; if (!state.destroyed) run.disabled = type.value === 'phone' || !!(state.scan && ACTIVE.has(state.scan.status)); }
    }
    async function cancelScan() {
      if (!state.scan || !ACTIVE.has(state.scan.status)) return;
      cancel.disabled = true;state.cancelling=true;
      const generation=++state.generation;global.clearTimeout(state.timer);
      const id = state.scan.id;
      try { const data = await request('/scans/' + encodeURIComponent(id) + '/cancel', {}); if (!state.destroyed && generation===state.generation && state.scan && state.scan.id === id) { acceptScan(data.scan); notify('Cancellation requested. Collected evidence is retained.'); } }
      catch (error) { if (!state.destroyed && generation===state.generation) {notify(error.message, true);schedule();} }
      finally { cancel.disabled = false;state.cancelling=false; }
    }
    function empty(title, description) {
      const node = el('div', 'nose-empty'); node.append(el('span', 'nose-empty-symbol', '◎'), el('h2', '', title), el('p', 'nose-muted', description)); return node;
    }
    function render() {
      const scan = state.scan;
      const active = !!(scan && ACTIVE.has(scan.status));
      run.disabled = state.starting || active || type.value === 'phone'; cancel.hidden = !active;
      status.replaceChildren(); stats.replaceChildren();
      if (scan) {
        status.append(badge(scan.status, scan.status === 'completed' ? 'good' : ['failed','interrupted'].includes(scan.status) ? 'danger' : 'neutral'), el('strong', '', scan.target && scan.target.value || 'Investigation'), el('span', 'nose-muted', 'Started ' + date(scan.startedAt || scan.createdAt)));
        const list = findings();
        [['Observed facts',list.filter(f => f.classification === 'observed').length],['Candidate matches',list.filter(f => f.classification === 'candidate').length],['Sources completed',sources().filter(s => s.status === 'completed').length],['Warnings',warnings().length + errors().length]].forEach(([label,value]) => {
          const card = el('div', 'nose-stat'); card.append(el('span', 'nose-label', label), el('strong', '', value)); stats.append(card);
        });
      } else status.append(el('span', 'nose-muted', 'Ready when you are. Opening Nose does not run a scan.'));
      renderPanel();
    }
    function showTab(name) { if (!TABS.includes(name)) return; state.tab = name; renderPanel(); }
    function renderPanel() {
      const activeElement = document.activeElement;
      const focusedLabel = panel.contains(activeElement) && activeElement.getAttribute('aria-label');
      const selection = activeElement && typeof activeElement.selectionStart==='number' ? activeElement.selectionStart : null;
      tabButtons.forEach((b,name) => { b.setAttribute('aria-selected', String(name === state.tab)); b.tabIndex = name === state.tab ? 0 : -1; });
      panel.setAttribute('aria-labelledby', tabButtons.get(state.tab).id);
      mapPanel.setAttribute('aria-labelledby', tabButtons.get('Map').id);
      panel.hidden = state.tab === 'Map'; mapPanel.hidden = state.tab !== 'Map';
      if (state.tab === 'Map') { renderMap(); refreshViewer(); return; }
      panel.replaceChildren();
      if (!state.scan) { panel.append(empty('Start with a question. Investigate with evidence.', 'Choose a target and run an investigation. Nose will separate observed facts, candidate matches and source references.')); renderCapabilities(); return; }
      if (state.tab === 'Overview') renderOverview();
      if (state.tab === 'Findings') renderFindings();
      if (state.tab === 'Relationships') renderRelationships();
      if (state.tab === 'Sources') renderSources();
      if(focusedLabel){const next=[...panel.querySelectorAll('input,select')].find(node=>node.getAttribute('aria-label')===focusedLabel);if(next){next.focus({preventScroll:true});if(selection!==null&&typeof next.setSelectionRange==='function')try{next.setSelectionRange(selection,selection);}catch(_){}}}
    }
    function renderCapabilities() {
      const data = state.capabilities;
      const values = Array.isArray(data) ? data : data && typeof data === 'object' ? Object.entries(data).map(([id,value]) => typeof value === 'object' ? {id,...value} : {id,status:value}) : [];
      if (!values.length) return;
      const details = el('details', 'nose-details'); details.append(el('summary', '', 'Scanner capabilities and limitations'));
      const list = el('ul', 'nose-capabilities');
      values.forEach(value => { const li = el('li'); li.append(el('strong', '', human(value.label || value.name || value.id || value.type || 'Source')), badge(value.available === false ? 'unavailable' : value.referenceOnly ? 'reference only' : 'available'), el('span', 'nose-muted', text(value.description || value.summary || value.note || value.status || value.available === false && 'Unavailable' || 'See source limitations'))); list.append(li); });
      details.append(list); panel.append(details);
    }
    function section(title, description) {
      const block = el('section', 'nose-section'); const head = el('div', 'nose-section-heading'); head.append(el('h2', '', title)); if (description) head.append(el('p', 'nose-muted', description)); block.append(head); return block;
    }
    function renderOverview() {
      const result = getResult();
      const lead = section('Investigation brief');
      lead.append(el('p', 'nose-brief', result.summary || (ACTIVE.has(state.scan.status) ? 'Collecting public-source evidence. Findings will appear when available.' : 'No structured summary was collected. Inspect source status and errors below.')));
      const shortcuts = el('div', 'nose-shortcuts'); ['Findings','Relationships','Map','Sources'].forEach(name => shortcuts.append(button('View ' + name.toLowerCase(), () => showTab(name)))); shortcuts.append(button('Show 3D map ↗', () => open3DMap(), 'nose-button')); lead.append(shortcuts); panel.append(lead);
      const notes = [...warnings(),...errors()];
      if (notes.length) { const warningsBlock = section('Limitations & attention'); const list = el('ul', 'nose-notes'); notes.forEach(note => list.append(el('li','',note))); warningsBlock.append(list); panel.append(warningsBlock); }
      const modules = ACTIVE.has(state.scan.status) && array(state.scan.sourceProgress).length ? state.scan.sourceProgress : array(result.modules).length ? result.modules : array(state.scan.modules).length ? state.scan.modules : array(state.scan.sourceProgress);
      const progress = section('Source progress', 'Status comes from collected results; unavailable sources are not clean results.');
      if (modules.length) { const list = el('div', 'nose-module-list'); modules.forEach(module => { const row = el('div', 'nose-module'); row.append(el('strong','',module.name || human(module.id || module.module)), badge(module.status), el('span','nose-muted',module.error || module.message || module.detail || '')); list.append(row); }); progress.append(list); }
      else progress.append(el('p','nose-muted',ACTIVE.has(state.scan.status) ? 'The job is running. Per-source results have not arrived yet.' : 'No per-module progress was recorded.'));
      panel.append(progress);
      const top = findings().slice(0,4);
      if (top.length) { const block = section('Evidence at a glance'); const cards = el('div','nose-evidence-cards'); top.forEach(f => { const b = button('',() => {state.selected=f.id;showTab('Findings');},'nose-evidence-card'); b.append(badge(f.classification),el('strong','',f.summary || f.value || f.kind),el('span','nose-muted',human(f.kind))); cards.append(b); }); block.append(cards); panel.append(block); }
    }
    function selectedFinding() { return findings().find(f => f.id === state.selected) || null; }
    function selectFinding(f) {
      state.selected = f.id;
      if (typeof options.onSelectFinding === 'function') options.onSelectFinding(f, state.scan);
      renderPanel();
      const detail=panel.querySelector('.nose-evidence-detail');if(detail){detail.tabIndex=-1;detail.focus({preventScroll:true});}
    }
    function renderFindings() {
      const toolbar = el('div','nose-filters');
      const search = el('input'); search.type='search'; search.placeholder='Search evidence'; search.setAttribute('aria-label','Search findings'); search.value=state.filter;
      search.addEventListener('input',() => { state.filter=search.value; renderRows(); }); toolbar.append(search);
      function filterSelect(label,values,key) { const select=el('select'); select.setAttribute('aria-label',label); values.forEach(([value,name])=>select.append(new Option(name,value))); select.value=state[key]; select.addEventListener('change',()=>{state[key]=select.value;renderRows();}); toolbar.append(select); }
      filterSelect('Evidence classification',[['all','All evidence'],['observed','Observed facts'],['candidate','Candidates'],['reference','References']],'classification');
      filterSelect('Finding source',[['all','All sources'],...sources().map(source=>[source.id,source.name||source.module||source.id])],'source');
      const severities=[...new Set(findings().map(f=>f.severity).filter(Boolean))];
      if(severities.length) filterSelect('Finding severity',[['all','All severities'],...severities.map(v=>[v,human(v)])],'severity');
      filterSelect('Sort findings',[['summary','Sort by finding'],['kind','Sort by type'],['classification','Sort by classification']],'sort');
      const layout=el('div','nose-findings-layout'); const rows=el('div','nose-finding-results'); const detail=el('aside','nose-evidence-detail'); detail.setAttribute('aria-label','Selected finding evidence');
      layout.append(rows,detail);panel.append(toolbar,layout);
      function renderRows(){
        rows.replaceChildren();
        const query=state.filter.trim().toLowerCase();
        const list=findings().filter(f=>(state.classification==='all'||f.classification===state.classification)&&(state.source==='all'||array(f.evidenceIds).includes(state.source))&&(state.severity==='all'||f.severity===state.severity)&&(!query||[f.summary,f.kind,f.value,f.classification].some(v=>text(v).toLowerCase().includes(query)))).sort((a,b)=>text(a[state.sort]).localeCompare(text(b[state.sort])));
        const count=el('p','nose-muted nose-result-count',list.length+' of '+findings().length+' findings');rows.append(count);
        if(!list.length){rows.append(empty('No matching findings',findings().length?'Change the filters to see more evidence.':'No structured findings have been collected. Check Sources for unavailable modules or errors.'));return;}
        const table=el('table','nose-table');const caption=el('caption','nose-sr-only','Investigation evidence');table.append(caption);
        const head=el('thead');const hr=el('tr');['Finding','Type','Evidence','Confidence'].forEach(label=>{const th=el('th','',label);th.scope='col';hr.append(th);});head.append(hr);table.append(head);
        const body=el('tbody');list.forEach(f=>{const row=el('tr');row.classList.toggle('nose-selected',f.id===state.selected); const cells=[el('td'),el('td','',human(f.kind)),el('td'),el('td','',human(typeof f.confidence==='object'&&f.confidence?f.confidence.level:f.confidence||'Not assessed'))];
          const action=button(f.summary||f.value||f.id,()=>selectFinding(f),'nose-finding-link');action.setAttribute('aria-expanded',String(f.id===state.selected));cells[0].append(action);cells[2].append(badge(f.classification));cells.forEach((cell,i)=>{cell.dataset.label=['Finding','Type','Evidence','Confidence'][i];row.append(cell);});body.append(row);});table.append(body);rows.append(table);
      }
      renderRows(); renderDetail(detail,selectedFinding());
    }
    function renderDetail(container,finding) {
      if (!finding) {container.append(el('span','nose-eyebrow','EVIDENCE INSPECTOR'),el('h2','','Select a finding'),el('p','nose-muted','Inspect the original source, collection time, confidence and limitations.'));return;}
      container.append(el('span','nose-eyebrow','SELECTED EVIDENCE'),badge(finding.classification),el('h2','',finding.summary||finding.kind));
      if (finding.value != null && text(finding.value)!==text(finding.summary)) container.append(el('p','nose-evidence-value',typeof finding.value==='object'?JSON.stringify(finding.value):finding.value));
      const confidence = finding.confidence;
      const dl=el('dl','nose-facts');
      [['Type',human(finding.kind)],['Confidence',human(confidence&&typeof confidence==='object'?confidence.level:confidence||'Not assessed')],['Reason',confidence&&confidence.reason||'No confidence explanation recorded.']].forEach(([label,value])=>{dl.append(el('dt','',label),el('dd','',value));});container.append(dl);
      const limitations=messageList(finding.limitations);
      if(limitations.length){container.append(el('h3','','Limitations'));const list=el('ul','nose-notes');limitations.forEach(value=>list.append(el('li','',value)));container.append(list);}
      const evidence=sources().filter(source=>array(finding.evidenceIds).includes(source.id));
      container.append(el('h3','','Provenance'));
      if(!evidence.length) container.append(el('p','nose-muted','No source reference was attached to this finding.'));
      evidence.forEach(source=>{const item=el('div','nose-provenance');item.append(el('strong','',source.name||source.module||source.id),badge(source.status),el('p','nose-muted','Collected '+date(source.observedAt)));if(source.url)item.append(link(source.url));if(source.error)item.append(el('p','nose-error-text',source.error));container.append(item);});
      const related=entities().filter(entity=>array(finding.entityIds).includes(entity.id));
      if(related.length){container.append(el('h3','','Related entities'));related.forEach(entity=>{container.append(el('p','nose-entity-label',human(entity.type)+' · '+entity.value));appendEntityRegion(container,entity);});}
      if(related.some(validGeo)) container.append(button('Show network location',()=>{state.selectedGeo=related.find(validGeo).id;showTab('Map');}));
    }
    function renderRelationships() {
      const result=getResult();const all=entities();const byID=new Map(all.map(entity=>[entity.id,entity]));const edges=array(result.relationships).filter(edge=>byID.has(edge.fromEntityId)&&byID.has(edge.toEntityId));
      panel.append(section('Evidence relationships','Only relationships recorded by this investigation are shown. Dashed links are explicitly marked as inferred.'));
      if(!edges.length){panel.append(empty('No supported relationships yet','Standalone entities remain in Findings. Nose does not infer identity or ownership from a shared name.'));return;}
      const involved=new Set(edges.flatMap(edge=>[edge.fromEntityId,edge.toEntityId]));const nodes=all.filter(entity=>involved.has(entity.id)).slice(0,40);const shown=new Set(nodes.map(node=>node.id));
      const svgNS='http://www.w3.org/2000/svg';const svg=document.createElementNS(svgNS,'svg');const columns=3;const rows=Math.ceil(nodes.length/columns);const height=Math.max(220,rows*112+40);svg.setAttribute('viewBox','0 0 820 '+height);svg.setAttribute('role','img');svg.setAttribute('aria-label','Evidence relationship graph; complete relationships follow below');svg.classList.add('nose-graph');
      const positions=new Map(nodes.map((node,i)=>[node.id,{x:140+(i%columns)*270,y:62+Math.floor(i/columns)*112}]));
      edges.filter(edge=>shown.has(edge.fromEntityId)&&shown.has(edge.toEntityId)).forEach(edge=>{const from=positions.get(edge.fromEntityId),to=positions.get(edge.toEntityId);const line=document.createElementNS(svgNS,'path');line.setAttribute('d','M '+from.x+' '+from.y+' C '+from.x+' '+(from.y+48)+', '+to.x+' '+(to.y-48)+', '+to.x+' '+to.y);line.setAttribute('class','nose-graph-edge'+(edge.inferred?' nose-graph-edge--inferred':''));const title=document.createElementNS(svgNS,'title');title.textContent=human(edge.relation)+(edge.inferred?' (inferred)':'');line.append(title);svg.append(line);});
      nodes.forEach(node=>{const position=positions.get(node.id);const group=document.createElementNS(svgNS,'g');const rect=document.createElementNS(svgNS,'rect');rect.setAttribute('x',position.x-115);rect.setAttribute('y',position.y-30);rect.setAttribute('width','230');rect.setAttribute('height','60');rect.setAttribute('rx','10');group.append(rect);const label=document.createElementNS(svgNS,'text');label.setAttribute('x',position.x);label.setAttribute('y',position.y-3);label.setAttribute('text-anchor','middle');const value=text(node.value);label.textContent=value.length>27?value.slice(0,24)+'…':value;const subtype=document.createElementNS(svgNS,'text');subtype.setAttribute('x',position.x);subtype.setAttribute('y',position.y+16);subtype.setAttribute('text-anchor','middle');subtype.setAttribute('class','nose-graph-type');subtype.textContent=human(node.type);const title=document.createElementNS(svgNS,'title');title.textContent=value;group.append(label,subtype,title);svg.append(group);});panel.append(svg);
      if(involved.size>nodes.length)panel.append(el('p','nose-muted','Graph shows '+nodes.length+' of '+involved.size+' related entities. The complete relationship list follows.'));
      const list=el('ul','nose-relationships');edges.forEach(edge=>{const li=el('li');li.append(el('strong','',byID.get(edge.fromEntityId).value),el('span','nose-relation',human(edge.relation)+(edge.inferred?' · inferred':'')),el('strong','',byID.get(edge.toEntityId).value));const evidence=array(edge.evidenceIds);li.append(el('span','nose-muted',evidence.length+' source reference'+(evidence.length===1?'':'s')));list.append(li);});panel.append(list);
    }
    function loadWorldMap() {
      if(state.worldRequested)return;state.worldRequested=true;worldStatus.textContent='Loading local country outlines…';
      const url=options.worldMapURL||'/chappa/vendor/nose-map/world.json';
      if(!WORLD_CACHE.has(url))WORLD_CACHE.set(url,fetcher(url,{credentials:'same-origin',headers:{Accept:'application/json'}}).then(async response=>{if(!response.ok)throw new Error('Country outlines unavailable.');const data=await response.json();if(data.type!=='FeatureCollection'||!Array.isArray(data.features))throw new Error('Invalid country outline data.');return data;}));
      WORLD_CACHE.get(url).then(data=>{
        if(state.destroyed)return;countries.replaceChildren();
        data.features.forEach(feature=>{const path=countryPath(feature.geometry);if(!path)return;const shape=svgEl('path',{d:path,'fill-rule':'evenodd'});const title=svgEl('title');title.textContent=text(feature.properties&&(feature.properties.name||feature.properties.NAME||feature.properties.ADMIN)||'Country boundary');shape.append(title);countries.append(shape);});
        worldStatus.textContent='Select a red location or use its evidence card below. Overlapping locations remain selectable in the list.';
      }).catch(()=>{if(!state.destroyed)worldStatus.textContent='Country outlines are unavailable. Recorded coordinates remain plotted on the geographic grid.';});
    }
    function locationFinding(entity) {
      const related=findings().filter(item=>array(item.entityIds).includes(entity.id));
      return related.find(item=>item.kind==='network_location')||related.find(item=>array(item.evidenceIds).includes(entity.geo?.sourceId))||related[0];
    }
    function selectLocation(entity) {
      state.selectedGeo=entity.id;
      const finding=locationFinding(entity);
      if(finding){state.selected=finding.id;if(typeof options.onSelectFinding==='function')options.onSelectFinding(finding,state.scan);}
      renderMapSelection();
    }
    function renderMapSelection() {
      let selected=entities().find(entity=>entity.id===state.selectedGeo&&validGeo(entity));
      if(!selected&&state.selected){const finding=selectedFinding();selected=entities().find(entity=>validGeo(entity)&&finding&&array(finding.entityIds).includes(entity.id));if(selected)state.selectedGeo=selected.id;}
      pins.querySelectorAll('[data-entity-id]').forEach(pin=>{const active=!!selected&&pin.dataset.entityId===selected.id;pin.classList.toggle('nose-map-pin--selected',active);pin.setAttribute('aria-pressed',String(active));});
      mapLocations.querySelectorAll('[data-entity-id]').forEach(card=>card.classList.toggle('nose-location--selected',!!selected&&card.dataset.entityId===selected.id));
      const linked=selected&&locationFinding(selected);
      const key=JSON.stringify({scan:state.scan&&state.scan.id,selected,finding:linked,sources:sources(),region:getResult().fusion?.entities?.[selected?.id]?.region});if(mapSelectionKey===key)return;mapSelectionKey=key;
      mapSelection.replaceChildren();
      if(!selected){mapSelection.append(el('span','nose-eyebrow','LOCATION EVIDENCE'),el('h2','','Select a location'),el('p','nose-muted','Red pins come from recorded evidence. Choose a pin or a location below to inspect its provenance.'));return;}
      mapSelection.append(el('p','nose-map-selected-coordinate',selected.geo.lat.toFixed(5)+', '+selected.geo.lon.toFixed(5)));
      const finding=linked;
      if(finding){renderDetail(mapSelection,finding);mapSelection.append(button('Open linked finding',()=>{state.selected=finding.id;showTab('Findings');}));}
      else{mapSelection.append(el('h2','',selected.value),el('p','nose-muted','No finding is linked to this entity.'));appendEntityRegion(mapSelection,selected);const source=sources().find(item=>item.id===selected.geo.sourceId);if(source){mapSelection.append(el('p','nose-muted','Source: '+(source.name||source.module||source.id)));if(source.url)mapSelection.append(link(source.url));}}
    }
    function renderLocalMap() {
      loadWorldMap();const retained=new Set();
      entities().filter(validGeo).forEach(entity=>{
        retained.add(entity.id);let existing=[...pins.children].find(pin=>pin.dataset.entityId===entity.id);if(existing){const xy=project(entity.geo.lon,entity.geo.lat);existing.setAttribute('transform','translate('+xy[0]+' '+xy[1]+')');return;}
        const xy=project(entity.geo.lon,entity.geo.lat);const pin=svgEl('g',{class:'nose-map-pin',transform:'translate('+xy[0]+' '+xy[1]+')',tabindex:0,role:'button','aria-label':'Select approximate network location for '+entity.value,'aria-pressed':'false','aria-controls':mapSelection.id});pin.dataset.entityId=entity.id;
        pin.append(svgEl('circle',{r:20,class:'nose-map-pin-hit'}),svgEl('circle',{r:11,class:'nose-map-pin-ring'}),svgEl('circle',{r:5,class:'nose-map-pin-core'}));const title=svgEl('title');title.textContent=text(entity.value)+' · '+entity.geo.lat+', '+entity.geo.lon+' · approximate network location';pin.append(title);
        pin.addEventListener('click',()=>{const latest=entities().find(item=>item.id===entity.id);if(latest)selectLocation(latest);});pin.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();const latest=entities().find(item=>item.id===entity.id);if(latest)selectLocation(latest);}});pins.append(pin);
      });[...pins.children].forEach(pin=>{if(!retained.has(pin.dataset.entityId))pin.remove();});renderMapSelection();
    }
    function applyViewer(value) {
      state.viewer=value || {};
      // Only the authenticated same-origin route is embedded here. External origins need a verified bridge.
      if(state.viewer.running === true && state.viewer.serviceReachable === true && state.viewer.url) {
        try {
          const url=new URL(state.viewer.url,global.location.href);
          if(url.origin===global.location.origin && url.pathname.startsWith('/chappa/viewer/')) {
            url.searchParams.set('embed', '1');
            if(!state.viewerElement) {
              const frame=el('iframe'); frame.title="God’s Eye View 3D globe"; frame.loading='lazy'; frame.referrerPolicy='same-origin'; frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'");
              state.viewerElement=frame;state.ownedViewer=true;viewerSlot.append(frame);
            }
            if(state.ownedViewer && state.viewerElement.src!==url.href){state.viewerReady=false;state.bridge=null;state.viewerElement.src=url.href;}
          }
        }catch(_) { /* The status description remains useful if no safe viewer URL exists. */ }
      }
      if(state.tab==='Map')renderMap();
    }
    async function refreshViewer() {
      if(options.autoViewerStatus===false || state.destroyed || Date.now()-state.lastViewerCheck<3000)return;
      state.lastViewerCheck=Date.now();
      try {
        const response=await fetcher(options.viewerStatusURL||'/api/godeye/status',{credentials:'same-origin',headers:{Accept:'application/json'}});
        const value=await response.json();if(!response.ok)throw new Error(value.error||'Viewer status is unavailable.');
        if(!state.destroyed)applyViewer(value);
      }catch(error){if(!state.destroyed)applyViewer({state:'unavailable',reason:error.message,rendererReady:false,bridgeAvailable:false});}
    }
    // Evidence bridge: God's Red Eye fuses this investigation's findings into a God's Eye View "view" (camera + pins),
    // which is posted into the embedded globe through God's Eye's own embed API (gev:ready / gev:view / gev:view-applied).
    const viewerWindow=()=>state.ownedViewer&&state.viewerElement?state.viewerElement.contentWindow:null;
    async function sendFusedView() {
      const win=viewerWindow(),scan=state.scan;
      if(!win||!state.viewerReady||!scan||!scan.result||(state.bridge&&state.bridge.scanId===scan.id))return;
      state.bridge={scanId:scan.id,state:'sending'};
      try {
        const response=await fetcher('/api/chappa/fusion/'+encodeURIComponent(scan.id)+'/view',{credentials:'same-origin',headers:{Accept:'application/json'}});
        const data=await response.json();if(!response.ok)throw new Error(data.error||'The fusion for this investigation is unavailable.');
        const views=data.views||[],first=views[0];
        if(!state.scan||state.scan.id!==scan.id||viewerWindow()!==win){state.bridge=null;return;}
        if(!first)state.bridge={scanId:scan.id,state:'empty'};
        else{state.bridge={scanId:scan.id,state:'sent',id:first.message.id,pins:first.view.annotations.length,views:views.length};win.postMessage(first.message,global.location.origin);}
      }catch(error){if(state.bridge&&state.bridge.scanId===scan.id)state.bridge={scanId:scan.id,state:'failed',error:error.message};}
      if(state.tab==='Map'&&!state.destroyed)renderMap();
    }
    function onViewerMessage(event) {
      const win=viewerWindow();if(!win||event.source!==win||event.origin!==global.location.origin)return;
      const type=event.data&&event.data.type;
      if(type==='gev:ready'){state.viewerReady=true;state.bridge=null;sendFusedView();}
      else if(type==='gev:view-applied'&&state.bridge&&event.data.id===state.bridge.id){state.bridge={...state.bridge,state:event.data.ok?'applied':'partial',failed:(Array.isArray(event.data.steps)?event.data.steps:[]).filter(step=>step&&step.ok===false).map(step=>String(step.step)+(step.error?': '+String(step.error).slice(0,120):''))};if(state.tab==='Map')renderMap();}
    }
    global.addEventListener('message',onViewerMessage);
    async function get3DMapUrl() {
      const scan = state.scan;
      if (scan && scan.result) {
        try {
          const response = await fetcher('/api/chappa/fusion/' + encodeURIComponent(scan.id) + '/view', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
          if (response.ok) {
            const data = await response.json();
            const views = data.views || [];
            if (views.length && views[0].url) return views[0].url;
          }
        } catch (_) {}
      }
      const viewer = state.viewer || {};
      const fallback = viewer.url || '/chappa/viewer/';
      try {
        const u = new URL(fallback, global.location.href);
        u.searchParams.delete('embed');
        return u.pathname + (u.search ? u.search : '') + (u.hash ? u.hash : '');
      } catch (_) {
        return '/chappa/viewer/';
      }
    }
    function open3DMap() {
      const targetWindow = global.open ? global.open('', '_blank') : null;
      if (targetWindow) {
        try { targetWindow.opener = null; } catch (_) {}
      }
      get3DMapUrl().then(url => {
        if (targetWindow) targetWindow.location.href = url;
        else if (global.open) global.open(url, '_blank', 'noopener');
      }).catch(() => {
        const fallback = '/chappa/viewer/';
        if (targetWindow) targetWindow.location.href = fallback;
        else if (global.open) global.open(fallback, '_blank', 'noopener');
      });
    }
    function bridgeStatus() {
      const bridge=state.bridge&&state.scan&&state.bridge.scanId===state.scan.id?state.bridge:null;
      if(!state.scan||!state.scan.result)return 'Findings appear on the globe once this investigation has results.';
      if(!state.viewerReady)return 'Loading God’s Eye View… Click “Show 3D map ↗” to open with full GUI in a new tab.';
      if(!bridge||bridge.state==='sending')return 'Sending findings to God’s Eye View…';
      if(bridge.state==='empty')return 'No located findings to place on the globe.';
      if(bridge.state==='failed')return 'Findings could not be sent to the globe: '+bridge.error;
      const count=bridge.pins+' located '+(bridge.pins===1?'finding':'findings')+(bridge.views>1?' (the first 24)':'');
      return (bridge.state==='sent'?'Placing '+count+' on the globe…':count+' shown on God’s Eye View as pins'+(bridge.state==='partial'?'; not completed by the viewer: '+((bridge.failed||[]).join(', ')||'unknown step'):'')+'.') + ' Click “Show 3D map ↗” to view full GUI & pins in a separate tab.';
    }
    function renderMap() {
      mapInfo.replaceChildren(); mapLocations.replaceChildren();renderLocalMap();renderMapCredits();
      const map=section("God’s Eye View · 3D globe",'This investigation’s fused findings on God’s Eye View, by Bilawal Sidhu (MIT).');
      const viewer=state.viewer||{};const rawStatus=state.viewerReady&&state.ownedViewer?'renderer_ready':viewer.state||viewer.status||(viewer.configured===false?'not_configured':'unknown');const ready=viewer.rendererReady===true||rawStatus==='renderer_ready';const canEmbed=!!state.viewerElement&&(ready||viewer.serviceReachable===true);
      map.append(badge(rawStatus,ready?'good':'neutral'));
      const show3dBtn=button('Show 3D map ↗',()=>open3DMap(),'nose-button nose-button--primary nose-show-3d-btn');
      show3dBtn.setAttribute('title','Open God’s Eye View in a new browser tab with full GUI controls and investigation pins');
      show3dBtn.style.marginLeft='10px';
      map.append(show3dBtn);
      viewerSlot.hidden = !canEmbed;
      if(canEmbed&&!ready)map.append(el('p','nose-muted',viewer.reason||'Viewer service is reachable. Renderer, tiles and evidence bridge readiness are not verified.'));
      if(canEmbed&&state.ownedViewer)map.append(el('p','nose-muted',bridgeStatus()));
      else if(canEmbed&&viewer.bridgeAvailable!==true)map.append(el('p','nose-muted','Evidence bridge unavailable. Findings have not been sent to the viewer as pins.'));
      if(state.ownedViewer)sendFusedView();
      if(!canEmbed) {
        const fallback=el('div','nose-map-fallback');fallback.append(el('span','nose-map-symbol','⌖'),el('h3','',ready?'3D viewer connection available':'Optional 3D viewer is not ready'),el('p','nose-muted',viewer.error||viewer.message||viewer.reason||'The installed viewer and its evidence bridge must be configured and verified. Your findings remain available here.'));
        if(ready&&!state.viewerElement)fallback.append(el('p','nose-muted','No verified renderer bridge is attached. No evidence pins have been sent.'));
        if(typeof options.onSettings==='function')fallback.append(button('Viewer settings',options.onSettings));map.append(fallback);
      }
      mapInfo.append(map);
      const locationContent=section('Location evidence');
      const located=entities().filter(validGeo),unlocated=entities().filter(entity=>!validGeo(entity));
      locationContent.append(el('p','nose-muted',located.length+' located '+(located.length===1?'entity':'entities')+' · '+unlocated.length+' unlocated '+(unlocated.length===1?'entity':'entities')));
      if(located.length){const list=el('div','nose-location-list');located.forEach(entity=>{const row=el('article','nose-location');row.dataset.entityId=entity.id;row.append(el('strong','',entity.value),badge(entity.geo.approximate===false?'Location':'Approximate network location'),el('code','',entity.geo.lat.toFixed(5)+', '+entity.geo.lon.toFixed(5)),el('p','nose-muted',human(entity.geo.method||'Source coordinates')));appendEntityRegion(row,entity);const source=sources().find(item=>item.id===entity.geo.sourceId);if(source)row.append(el('p','nose-muted','Source: '+(source.name||source.module||source.id)));row.append(button('Select on map',()=>{selectLocation(entity);mapSelection.focus({preventScroll:true});}));const finding=locationFinding(entity);if(finding)row.append(button('Inspect evidence',()=>{state.selected=finding.id;showTab('Findings');}));list.append(row);});locationContent.append(list);}
      if(unlocated.length){const details=el('details','nose-details');details.append(el('summary','',unlocated.length+' entities without coordinates'));const list=el('ul','nose-notes');unlocated.forEach(entity=>list.append(el('li','',human(entity.type)+' · '+entity.value)));details.append(list);locationContent.append(details);}
      mapLocations.append(locationContent);renderMapSelection();
    }
    function renderSources() {
      const list=sources();const block=section('Sources & collection status','A failed or unavailable source means no conclusion can be drawn from it.');
      if(!list.length)block.append(empty('No sources recorded',ACTIVE.has(state.scan.status)?'Collection is in progress. Source status will appear when available.':'This investigation has no collected source references.'));
      const cards=el('div','nose-source-list');list.forEach(source=>{const item=el('article','nose-source');const heading=el('div','nose-source-heading');heading.append(el('h3','',source.name||source.module||source.id),badge(source.status,source.status==='completed'?'good':source.status==='failed'?'danger':'neutral'));item.append(heading,el('p','nose-muted',human(source.module)+' · Collected '+date(source.observedAt)));if(source.url)item.append(link(source.url));if(source.error)item.append(el('p','nose-error-text',source.error));cards.append(item);});block.append(cards);panel.append(block);
      const exports=el('div','nose-shortcuts');const exportLink=el('a','nose-button','Export investigation JSON');exportLink.href=base+'/scans/'+encodeURIComponent(state.scan.id)+'/export';exportLink.download='nose-investigation.json';exports.append(exportLink);
      if(state.scan.result){
        const fusionBase='/api/chappa/fusion/'+encodeURIComponent(state.scan.id);
        [['geojson','Export GeoJSON','nose-map.geojson'],['scene.json','Export globe flythrough','nose-flythrough.json'],['report.md','Export Markdown report','nose-report.md']].forEach(([endpoint,label,filename])=>{
          const a=el('a','nose-button nose-fusion-export',label);a.href=fusionBase+'/'+endpoint;a.download=filename;exports.append(a);
        });
      }
      panel.append(exports);
      const details=el('details','nose-details');details.append(el('summary','','Technical details / structured evidence'));
      const note=el('p','nose-muted','Recorded scan data is shown as text. Provider credentials and executable actions do not belong in evidence.');
      const pre=el('pre','nose-raw',JSON.stringify({scanId:state.scan.id,caseId:state.scan.caseId,status:state.scan.status,createdAt:state.scan.createdAt,finishedAt:state.scan.finishedAt,result:getResult(),warnings:state.scan.warnings,errors:state.scan.errors},null,2));details.append(note,pre);panel.append(details);
      const raw=el('details','nose-details');raw.append(el('summary','','Raw scanner artifacts'));const artifact=el('pre','nose-raw');raw.append(artifact);let requested=false;const scanId=state.scan.id;raw.addEventListener('toggle',async()=>{if(!raw.open||requested)return;requested=true;artifact.textContent='Loading recorded artifacts…';try{const data=await request('/scans/'+encodeURIComponent(scanId)+'/technical');artifact.textContent=JSON.stringify(data.artifact||{},null,2);}catch(error){artifact.textContent=error.message;requested=false;}});panel.append(raw);
    }
    const api={refresh,loadScan,showTab,open3DMap,get3DMapUrl,setViewerStatus:applyViewer,refreshViewer,bridgeState(){return {...(state.bridge||{}),ready:!!state.viewerReady};},mountViewer(element){if(state.viewerElement===element)return;state.viewerElement=element;state.ownedViewer=false;viewerSlot.replaceChildren();if(element)viewerSlot.append(element);if(state.tab==='Map')renderPanel();},getScan(){return state.scan;},destroy(){state.destroyed=true;++state.generation;global.removeEventListener('message',onViewerMessage);global.clearTimeout(state.timer);host.remove();delete root.__chappaNose;}};
    root.__chappaNose=api;render();
    request('/capabilities').then(data=>{if(!state.destroyed){state.capabilities=data.capabilities; if(!state.scan)renderPanel();}}).catch(()=>{});
    refresh();
    return api;
  }
  function init(ui, options) {
    if(!ui||typeof ui.mountView!=='function')return null;
    if(ui.__noseDashboard)return ui.__noseDashboard;
    const root=el('div','nose-host');
    const config=Object.assign({onSummary(summary,scan){if(typeof ui.appendResult==='function')ui.appendResult({title:'Nose · '+human(scan.status),text:summary,status:scan.status});},onSettings(){ui.showView('settings');}},options||{});
    const dashboard=mount(root,config);
    ui.mountView('skills',{title:'God\'s Red Eye · Nose & Sekki',element:root,onShow(){dashboard.refresh();}});
    ui.__noseDashboard=dashboard;
    return dashboard;
  }
  global.ChappaNose={mount,create(options){options=options||{};return mount(options.root,options);},init,validGeo};
  document.addEventListener('chappa:ready',event=>init(event.detail));
  if(global.ChappaUI&&typeof global.ChappaUI.mountView==='function')init(global.ChappaUI);
})(window);
