"""Owner Carmic tool backend. Data-only edits; fixed isolated renderer, no caller code."""
from __future__ import annotations
import contextlib,fcntl,hashlib,importlib.util,json,os,re,shutil,stat,subprocess,time,uuid
from pathlib import Path
import yaml
COMPONENT=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('carmic_paths',COMPONENT/'carmic.py')
assert spec and spec.loader
paths=importlib.util.module_from_spec(spec);spec.loader.exec_module(paths)
LIMITS=paths.LIMITS
MAX=LIMITS['sceneFileBytes'] # scene.yaml on disk; the scene itself is bounded by adapter.mjs validate
# The server's node; anywhere else (a developer's machine, the tests) the one on PATH.
NODE='/usr/bin/node' if os.path.exists('/usr/bin/node') else (shutil.which('node') or '/usr/bin/node')
NAME=re.compile(r'^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}$')
def checked_name(value):
 if not isinstance(value,str) or not NAME.fullmatch(value):raise ValueError('Unsafe project name')
 return value
def digest(raw):return hashlib.sha256(raw).hexdigest()
@contextlib.contextmanager
def workspace_fd(workspace):
 p=Path(workspace)
 if not p.is_absolute() or any(x in ('.','..') for x in str(p).split('/') if x):raise ValueError('Explicit workspace required')
 fd=os.open('/',os.O_RDONLY|os.O_DIRECTORY)
 try:
  for part in p.parts[1:]:
   n=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd);os.close(fd);fd=n
  yield fd
 finally:os.close(fd)
def atomic(fd,name,raw):
 temp='write-'+uuid.uuid4().hex+'.tmp'
 try:
  paths.write(fd,temp,raw);os.replace(temp,name,src_dir_fd=fd,dst_dir_fd=fd)
 finally:
  try:os.unlink(temp,dir_fd=fd)
  except FileNotFoundError:pass
 if paths.read(fd,name,len(raw)+1)!=raw:raise ValueError('Write verification failed')
def parse_scene(raw):
 if len(raw)>MAX:raise ValueError(f'Scene file exceeds {MAX//(1024*1024)} MB')
 if sum(isinstance(t,yaml.tokens.AliasToken) for t in yaml.scan(raw))>20:raise ValueError('Too many YAML aliases')
 scene=yaml.safe_load(raw);validate(scene);return scene
def validate(scene):
 try:raw=json.dumps(scene,allow_nan=False,separators=(',',':')).encode()
 except (TypeError,ValueError,RecursionError) as e:raise ValueError('Invalid scene data') from e
 if len(raw)>MAX:raise ValueError(f'Scene exceeds {MAX//(1024*1024)} MB')
 # Own dependency-free adapter, never eval user-supplied JavaScript.
 code="import {validate} from './adapter.mjs';import fs from 'node:fs';validate(JSON.parse(fs.readFileSync(0,'utf8')));"
 r=subprocess.run([NODE,'--input-type=module','-e',code],cwd=COMPONENT,input=raw,capture_output=True,timeout=30,env={'PATH':'/usr/bin:/bin','HOME':'/nonexistent'})
 if r.returncode:raise ValueError('Scene failed Carmic bounds/schema validation')
 return scene
def summary(scene):
 out=[f"# {scene.get('name','Project')}",f"{scene['format']}, {scene['duration']}s, {scene['fps']} fps",'Source of truth: scene.yaml','']
 for layer in scene['layers']:
  out.append(f"- {layer.get('id','?')}: {layer.get('name',layer.get('type','image'))}"+(' [LOCKED: DO NOT MODIFY]' if layer.get('lock') else ''))
  out.append('  '+json.dumps({k:layer[k] for k in ('text','src','x','y','scale','opacity','keys','skill') if k in layer},ensure_ascii=False))
 return ('\n'.join(out)+'\n').encode()
def new_scene(project):return {'carmic':1,'name':project,'fps':12,'duration':2,'format':'proof','background':'#10182d','camera':{'keys':[]},'autoSfx':False,'layers':[{'id':'title','name':'Title','type':'text','text':'CARMIC / ASSIMILIS','size':38,'bubble':False,'y':-55,'keys':[]},{'id':'motion','name':'Motion','type':'text','text':'EDITED BY ASSIMILIS','size':26,'color':'#6cf4d0','bubble':False,'keys':[{'t':0,'x':-120,'y':55},{'t':2,'x':120,'y':55,'ease':'linear'}]}]}
def list_projects(fd):
 result=[]
 for name in os.listdir(fd):
  if not NAME.fullmatch(name):continue
  try:
   with paths.directory(fd,name,False) as project:
    raw=paths.read(project,'scene.yaml',MAX);result.append({'project':name,'sha256':digest(raw)})
  except (FileNotFoundError,NotADirectoryError,OSError):continue
 return sorted(result,key=lambda x:x['project'])
def asset_bytes(project,relative):
 if not isinstance(relative,str) or not relative.startswith('assets/') or '\\' in relative:raise ValueError('Only project assets are renderable')
 parts=relative.split('/')
 if any(not re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_.-]*',x) or x in ('.','..') for x in parts):raise ValueError('Unsafe asset path')
 with contextlib.ExitStack() as stack:
  fd=project
  for part in parts[:-1]:fd=stack.enter_context(paths.directory(fd,part,False))
  return paths.read(fd,parts[-1],LIMITS['uploadBytes'])
def sources(scene):
 found=set()
 def walk(o):
  if isinstance(o,dict):
   for k,v in o.items():
    if k=='src':found.add(v)
    else:walk(v)
  elif isinstance(o,list):
   for v in o:walk(v)
 walk(scene);return found

def sandbox_refusal(scene):
 """Why the sandboxed render will not take this scene, or ''. It is the bound the render unit was proven at
 (LIMITS.sandbox); longer and larger scenes are exported in the editor until the render queue is built."""
 box=LIMITS['sandbox'];w,h=paths.output_size(scene)
 if scene['duration']<=box['duration'] and scene['fps']<=box['fps'] and w*h<=box['pixels']:return ''
 return f"The sandboxed render takes up to {box['duration']} s, {box['fps']} fps and {box['pixels']} pixels a frame today. This scene is {scene['duration']} s, {scene['fps']} fps, {w}x{h}. Export it in the editor; the render queue for long and large scenes is not built yet."
def render(workspace,project,scene,raw,operation,publish):
 if operation=='render':
  refusal=sandbox_refusal(scene)
  if refusal:raise ValueError(refusal)
 token='assimilis-carmic-job-'+uuid.uuid4().hex
 job=Path('/var/lib')/token;job.mkdir(mode=0o700)
 inp=job/'input';out=job/'output';inp.mkdir();(inp/'media').mkdir()
 (inp/'scene.yaml').write_bytes(raw)
 total=0
 with workspace_fd(workspace) as w,paths.directory(w,'carmic-projects',False) as root,paths.directory(root,project,False) as p:
  for rel in sources(scene):
   blob=asset_bytes(p,rel);total+=len(blob)
   if total>LIMITS['assetsBytes']:raise ValueError(f"Project assets exceed {LIMITS['assetsBytes']//(1024*1024)} MB")
   dest=inp/'media'/rel;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(blob)
 (job/'config.json').write_text(json.dumps({'project':project,'scene_file':'input/scene.yaml','asset_root':'input/media','operation':operation}))
 command=['systemd-run','--wait','--pipe','--quiet','-p','DynamicUser=yes','-p',f'StateDirectory={token}','-p','StateDirectoryMode=0700','-p','PrivateNetwork=yes','-p','PrivateTmp=yes','-p','ProtectHome=yes','-p','ProtectSystem=strict','-p','NoNewPrivileges=yes','-p','RuntimeMaxSec=100','-p','MemoryMax=2G','-p','CPUQuota=150%','-p','TasksMax=256','-p',f'BindPaths={job}:/run/carmic-job','/usr/bin/env','-i','PATH=/usr/bin:/bin','HOME=/tmp','/usr/bin/node',str(COMPONENT/'render_job.cjs'),'/run/carmic-job']
 r=subprocess.run(command,capture_output=True,text=True,timeout=120)
 if r.returncode:raise RuntimeError('Isolated render failed: '+(r.stderr or r.stdout)[-1500:])
 result_path=job/'result.json'
 if result_path.is_symlink() or not stat.S_ISREG(result_path.lstat().st_mode) or result_path.stat().st_nlink!=1 or result_path.stat().st_size>1024*1024:raise ValueError('Unsafe result')
 result=json.loads(result_path.read_text());records=result.get('files',[])
 if not result.get('ok') or result.get('errors') or not isinstance(records,list) or not 1<=len(records)<=3:raise ValueError('Renderer did not confirm outputs')
 if out.is_symlink() or not out.is_dir() or not stat.S_ISREG(result_path.lstat().st_mode):raise ValueError('Unsafe job output directory')
 prefix=command[:command.index('/usr/bin/env')]
 def media_run(args):
  run=subprocess.run(prefix+['/usr/bin/env','-i','PATH=/usr/bin:/bin','HOME=/tmp',*map(str,args)],capture_output=True,text=True,timeout=90)
  if run.returncode:raise ValueError('Independent media decode failed')
  return run.stdout
 accepted=[]
 for record in records:
  name=Path(record.get('path','')).name
  if record.get('path')!='output/'+name or name not in ('scene.yaml','proof.png','export.mp4'):raise ValueError('Unexpected render output')
  f=out/name
  if f.is_symlink() or not f.is_file() or f.stat().st_nlink!=1 or f.stat().st_size>100*1024*1024:raise ValueError('Unsafe output file')
  blob=f.read_bytes();sha=digest(blob)
  if record.get('sha256')!=sha or record.get('bytes')!=len(blob):raise ValueError('Render output checksum mismatch')
  if name=='scene.yaml':parse_scene(blob);continue
  target='/run/carmic-job/output/'+name
  metadata=json.loads(media_run([COMPONENT/'ffprobe','-v','error','-count_frames','-show_entries','stream=codec_name,width,height,r_frame_rate,nb_read_frames,duration','-of','json',target]))
  stream=metadata['streams'][0]
  if name.endswith('.mp4'):
   expected=paths.output_size(scene)
   if stream.get('codec_name')!='h264' or (stream.get('width'),stream.get('height'))!=expected or int(stream.get('nb_read_frames','0'))!=int(scene['fps']*scene['duration']+0.5):raise ValueError('Video metadata differs from the requested scene')
   rows=[line for line in media_run([COMPONENT/'ffmpeg','-v','error','-i',target,'-an','-f','framemd5','-']).splitlines() if line and not line.startswith('#')]
   if len(rows)!=int(scene['fps']*scene['duration']+0.5):raise ValueError('Full decoded frame count differs')
   metadata['decoded_frames']=len(rows);metadata['distinct_frames']=len({row.rsplit(',',1)[-1].strip() for row in rows})
  else:
   if stream.get('codec_name')!='png' or stream.get('width') not in (1200,1800):raise ValueError('Invalid proof sheet dimensions')
   media_run([COMPONENT/'ffmpeg','-v','error','-i',target,'-f','null','-'])
  accepted.append((name,blob,sha,metadata))
 if not any(n=='proof.png' for n,_,_,_ in accepted) or (operation=='render' and not any(n=='export.mp4' for n,_,_,_ in accepted)):raise ValueError('Required decoded output is missing')
 outputs=[]
 with workspace_fd(workspace) as w,paths.directory(w,'carmic-projects',False) as root,paths.directory(root,project,False) as p:
  with paths.directory(p,'renders') as renders:
   for name,blob,sha,metadata in accepted:
    target=sha[:20]+'.'+name.rsplit('.',1)[-1]
    try:paths.write(renders,target,blob)
    except FileExistsError:
     if paths.read(renders,target,100*1024*1024)!=blob:raise ValueError('Existing render mismatch')
    outputs.append({'path':f'carmic-projects/{project}/renders/{target}','sha256':sha,'bytes':len(blob),'verification':metadata})
 # Publication is explicit and occurs only after actual renderer verification.
 if publish:
  cmd=['/usr/bin/python3',str(COMPONENT.parents[1]/'server'/'scripts'/'production.py'),'publish','--workspace',str(workspace),*[str(Path(workspace)/x['path']) for x in outputs]]
  published=subprocess.run(cmd,capture_output=True,text=True,timeout=30)
  if published.returncode:raise RuntimeError('Rendered, but Library publication failed')
 return {'ok':True,'project':project,'operation':operation,'outputs':outputs,'published':bool(publish),'job':str(job),'render_evidence':result}

def operate(workspace,action,params):
 if not isinstance(params,dict):raise ValueError('Object parameters required')
 project=checked_name(params.get('project','untitled'))
 if action not in {'list','create','read','edit','import_image','proof','render'}:raise ValueError('Unsupported Carmic action')
 with workspace_fd(workspace) as w,paths.directory(w,'carmic-projects') as root:
  lock=os.open('.tool.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600,dir_fd=root)
  try:
   deadline=time.monotonic()+5
   while True:
    try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB);break
    except BlockingIOError:
     if time.monotonic()>=deadline:raise ValueError('Project editor is busy; no edit was performed')
     time.sleep(0.05)
   if action=='list':return {'ok':True,'projects':list_projects(root)}
   with paths.directory(root,project,action=='create') as p:
    if action=='create':
     scene=params.get('scene') or new_scene(project);validate(scene);raw=(json.dumps(scene,indent=2,ensure_ascii=False)+'\n').encode();paths.write(p,'scene.yaml',raw);paths.write(p,'summary.md',summary(scene))
     index=[x['project'] for x in list_projects(root)];atomic(root,'index.json',json.dumps(index).encode())
     return {'ok':True,'project':project,'sha256':digest(raw),'scene':scene}
    raw=paths.read(p,'scene.yaml',MAX);scene=parse_scene(raw);sha=digest(raw)
    if action=='read':return {'ok':True,'project':project,'sha256':sha,'scene':scene,'summary':summary(scene).decode()}
    if action=='import_image':
     if params.get('expected_sha256')!=sha:raise ValueError('Scene changed. Read its current hash before importing')
     with paths.directory(w,'.assimilis-library',False) as library:
      manifest=json.loads(paths.read(library,'index.json',MAX));matches=[i for i in manifest.get('items',[]) if i.get('id')==params.get('library_id')]
      if len(matches)!=1:raise ValueError('Select one published Library image')
      item=matches[0];relative=item.get('path','');leaf=relative.removeprefix('.assimilis-library/assets/')
      if relative!='.assimilis-library/assets/'+leaf or '/' in leaf or not re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(png|jpg|jpeg|webp)',leaf) or item.get('mime') not in ('image/png','image/jpeg','image/webp'):raise ValueError('Invalid Library image')
      with paths.directory(library,'assets',False) as source:blob=paths.read(source,leaf,25*1024*1024)
      if digest(blob)!=item.get('sha256'):raise ValueError('Published image checksum mismatch')
     filename='library-'+digest(blob)[:24]+'.'+leaf.rsplit('.',1)[-1]
     with paths.directory(p,'assets') as assets:
      try:paths.write(assets,filename,blob)
      except FileExistsError:
       if paths.read(assets,filename,25*1024*1024)!=blob:raise ValueError('Asset collision')
     layer={'id':'library-'+uuid.uuid4().hex[:12],'name':str(item.get('title','Library image'))[:200],'src':'assets/'+filename,'asset_sha256':digest(blob),'scale':.3,'keys':[]}
     scene['layers'].append(layer);validate(scene)
     changed=(json.dumps(scene,indent=2,ensure_ascii=False)+'\n').encode()
     with paths.directory(p,'revisions') as revisions:
      try:paths.write(revisions,sha+'.yaml',raw)
      except FileExistsError:pass
     atomic(p,'scene.yaml',changed);atomic(p,'summary.md',summary(scene))
     return {'ok':True,'project':project,'sha256':digest(changed),'layer':layer}
    if action=='edit':
     if params.get('expected_sha256')!=sha:raise ValueError('Scene changed. Read its current hash before editing')
     next_scene=params.get('scene');validate(next_scene)
     proposed={x.get('id'):x for x in next_scene['layers']}
     for layer in scene['layers']:
      if layer.get('lock') and proposed.get(layer.get('id'))!=layer:raise ValueError('Locked layer cannot be changed or removed')
     with paths.directory(p,'revisions') as revisions:
      try:paths.write(revisions,sha+'.yaml',raw)
      except FileExistsError:
       if paths.read(revisions,sha+'.yaml',MAX)!=raw:raise ValueError('Revision mismatch')
     changed=(json.dumps(next_scene,indent=2,ensure_ascii=False)+'\n').encode();atomic(p,'scene.yaml',changed);atomic(p,'summary.md',summary(next_scene))
     return {'ok':True,'project':project,'sha256':digest(changed),'previous_sha256':sha}
  finally:os.close(lock)
 return render(workspace,project,scene,raw,action,bool(params.get('publish',False)))
