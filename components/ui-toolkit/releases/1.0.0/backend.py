"""Owner-scoped, deterministic UI builders. No upstream code executes in Python."""
import hashlib
from html import escape
import json
import os
from pathlib import Path
import re

SLUG=re.compile(r'[a-z][a-z0-9-]{0,63}\Z')
MAX_ASSET=2_000_000


def _digest(data):
    return hashlib.sha256(data).hexdigest()


def _safe_asset(root, item):
    name=item['path']
    if not isinstance(name,str) or name.startswith('/') or any(p in ('','.','..') for p in name.split('/')):
        raise ValueError('Invalid asset path')
    fd=os.open(root,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        parts=name.split('/')
        for part in parts[:-1]:
            child=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd);os.close(fd);fd=child
        leaf=os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW,dir_fd=fd)
        with os.fdopen(leaf,'rb') as stream:data=stream.read(MAX_ASSET+1)
    finally:os.close(fd)
    if len(data)>MAX_ASSET or _digest(data)!=item['sha256']:
        raise ValueError('Asset integrity verification failed')
    return data


def _output(workspace, name, files):
    if not isinstance(name,str) or not SLUG.fullmatch(name):raise ValueError('Invalid project slug')
    root=os.open(workspace,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    parent=project=None;written=[]
    try:
        try:os.mkdir('.assimilis-ui',0o700,dir_fd=root)
        except FileExistsError:pass
        parent=os.open('.assimilis-ui',os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=root)
        os.mkdir(name,0o700,dir_fd=parent)
        project=os.open(name,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=parent)
        for filename,data in files.items():
            if not re.fullmatch(r'[A-Za-z0-9_.-]+',filename):raise ValueError('Invalid output filename')
            if len(data)>MAX_ASSET:raise ValueError('Output exceeds bound')
            fd=os.open(filename,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=project)
            written.append(filename)
            with os.fdopen(fd,'wb') as stream:stream.write(data)
        return [{'path':'.assimilis-ui/'+name+'/'+filename,'sha256':_digest(data),'bytes':len(data)} for filename,data in files.items()]
    except Exception:
        if project is not None:
            for filename in written:os.unlink(filename,dir_fd=project)
            if parent is not None:os.rmdir(name,dir_fd=parent)
        raise
    finally:
        if project is not None:os.close(project)
        if parent is not None:os.close(parent)
        os.close(root)


def render_html(engine,title,preset):
    title=escape(title,quote=True)
    script='<script src="engine.js"></script>' if engine!='native' else ''
    if engine=='motion':
        run="const lib=window.Motion||window.motion;if(!lib||!lib.animate)throw Error('Motion unavailable');const control=lib.animate(tiles,{opacity:[0,1],y:[18,0]},{duration:0.45,delay:lib.stagger(0.08)});controls=[control];Promise.resolve(control).then(done).catch(()=>{});"
        cancel="if(c.stop)c.stop();else if(c.cancel)c.cancel();"
    elif engine=='anime':
        run="const lib=window.anime;if(!lib||!lib.animate)throw Error('Anime.js unavailable');const control=lib.animate(tiles,{opacity:[0,1],translateY:[18,0],duration:450,delay:lib.stagger(80),onComplete:done});controls=[control];"
        cancel="if(c.cancel)c.cancel();else if(c.pause)c.pause();"
    else:
        run="controls=tiles.map((el,i)=>el.animate([{opacity:0,transform:'translateY(18px)'},{opacity:1,transform:'translateY(0)'}],{duration:450,delay:i*80,fill:'none'}));Promise.all(controls.map(c=>c.finished)).then(done).catch(()=>{});"
        cancel="c.cancel();"
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title>
<style>*{{box-sizing:border-box}}body{{background:#101014;color:#eee;font:16px system-ui;margin:0;padding:24px}}main{{max-width:800px;margin:auto}}.tiles{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:16px}}.tile{{background:#641925;border:1px solid #eb6879;border-radius:12px;padding:28px}}button{{min-height:44px;background:#92283a;color:white;border:1px solid #ffaaaa;border-radius:8px;padding:10px 24px;cursor:pointer}}.controls{{display:flex;flex-wrap:wrap;gap:12px;margin-top:24px}}@media(prefers-reduced-motion:reduce){{*{{animation-duration:0.01ms!important;transition-duration:0.01ms!important}}}}</style></head><body><main><h1>{title}</h1><p>Reusable local {engine} · {preset} starter</p><div class="tiles"><div class="tile">Discover</div><div class="tile">Build</div><div class="tile">Verify</div></div><div class="controls"><button id="animate" type="button">Animate</button><button id="reset" type="button">Reset</button></div><p id="status" role="status">Ready</p><small>Assimilis integration by Shakir Russell. Third-party notices supplied separately.</small></main>{script}<script>
'use strict';const tiles=[...document.querySelectorAll('.tile')];const statusText=document.getElementById('status');const preference=matchMedia('(prefers-reduced-motion: reduce)');let controls=[];let generation=0;
function clearStyles(){{for(const el of tiles){{el.style.removeProperty('opacity');el.style.removeProperty('transform');}}}}
function hardReset(){{generation++;for(const c of controls){{{cancel}}}controls=[];clearStyles();return generation;}}
function reset(){{const id=hardReset();requestAnimationFrame(()=>{{if(generation===id)clearStyles();}});statusText.textContent='Reset complete';}}
function play(){{hardReset();if(preference.matches){{statusText.textContent='Motion reduced: animation skipped';return;}}const id=generation;const done=()=>{{if(generation===id)statusText.textContent='Animation complete';}};statusText.textContent='Animating';try{{{run}}}catch(e){{statusText.textContent='Animation unavailable';throw e;}}}}
preference.addEventListener('change',()=>{{if(preference.matches)reset();}});document.getElementById('animate').addEventListener('click',play);document.getElementById('reset').addEventListener('click',reset);
</script></body></html>'''.encode()


class Toolkit:
    def __init__(self,root):self.root=Path(root)
    def catalog(self):
        return json.loads((self.root/'assets.json').read_text())
    def operate(self,workspace,args):
        if not isinstance(args,dict) or set(args)-{'action','name','title','engine','preset','query','component'}:raise ValueError('Unknown arguments')
        action=args.get('action','catalog');catalog=self.catalog()
        if action=='catalog':return {'ok':True,'engines':list(catalog['engines']),'sources':catalog.get('sources',[]),'components':list(catalog.get('components',{}))}
        if action=='search':
            query=args.get('query','')
            if not isinstance(query,str) or len(query)>256:raise ValueError('Invalid search query')
            rows=[r for r in catalog.get('sources',[]) if query.casefold() in json.dumps(r).casefold()]
            return {'ok':True,'results':rows[:10]}
        if action not in ('build','export_component'):raise ValueError('Unknown action')
        name=args.get('name');title=args.get('title','Assimilis UI starter')
        if not isinstance(name,str) or not SLUG.fullmatch(name):raise ValueError('Invalid project slug')
        if not isinstance(title,str) or len(title)>2048:raise ValueError('Invalid title')
        if action=='export_component':
            key=args.get('component');component=catalog.get('components',{}).get(key)
            if not component:raise ValueError('Unknown reviewed component')
            files={item['output']:_safe_asset(self.root,item) for item in component['files']}
            files['USAGE.json']=json.dumps({'component':key,'source':component['source'],'mode':'source-export','dependencies':component['dependencies'],'runtime_render_tested':component.get('runtime_render_tested',False)},indent=2).encode()
            return {'ok':True,'mode':'source-export','files':_output(workspace,name,files),'dependencies':component['dependencies']}
        engine=args.get('engine','native');preset=args.get('preset','card-reveal')
        if engine not in catalog['engines']:raise ValueError('Unknown or unapproved engine')
        if preset!='card-reveal':raise ValueError('Unknown preset')
        files={item['output']:_safe_asset(self.root,item) for item in catalog['engines'][engine]['files']}
        files['index.html']=render_html(engine,title,preset)
        files['BUILD.json']=json.dumps({'engine':engine,'version':catalog['engines'][engine]['version'],'preset':preset,'network_dependencies':False},indent=2).encode()
        output=_output(workspace,name,files)
        return {'ok':True,'engine':engine,'html':'.assimilis-ui/'+name+'/index.html','files':output,'runtime_code_executed_by_builder':False}
