#!/usr/bin/env python3
"""Private owner workspace Carmic seed/import. No execution of upstream code."""
import argparse,contextlib,fcntl,hashlib,json,os,re,sys
from pathlib import Path
SAFE=re.compile(r'^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,63}$')
def limits():
 """Carmic's limits, stage sizes and export sizes: the JSON block in adapter.mjs, the one place they live."""
 text=(Path(__file__).resolve().parent/'adapter.mjs').read_text(encoding='utf-8')
 found=re.search(r'/\*CARMIC-LIMITS\*/(.*?)/\*END-CARMIC-LIMITS\*/',text,re.S)
 if not found:raise ValueError('Carmic limits block missing from adapter.mjs')
 return json.loads(found.group(1))
LIMITS=limits()
def output_size(scene):
 """Export size of a scene, as adapter.mjs outputSize works it out: (width, height)."""
 stage=LIMITS['formats'].get(scene.get('format')) if isinstance(scene.get('format'),str) else None
 quality=scene.get('quality','720p')
 if not stage or not isinstance(quality,str) or quality not in LIMITS['qualities']:raise ValueError('Unknown format or export quality')
 k=1 if scene['format']=='proof' else LIMITS['qualities'][quality]
 return int(stage[0]*k+0.5),int(stage[1]*k+0.5)
def name(s):
 if not SAFE.fullmatch(s):raise ValueError('Unsafe identifier')
 return s
@contextlib.contextmanager
def directory(fd,n,create=True):
 if n!='.assimilis-library':name(n)
 if create:
  try:os.mkdir(n,0o700,dir_fd=fd)
  except FileExistsError:pass
 child=os.open(n,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
 try:yield child
 finally:os.close(child)
def read(fd,n,limit=LIMITS['uploadBytes']):
 f=os.open(n,os.O_RDONLY|os.O_NOFOLLOW,dir_fd=fd)
 with os.fdopen(f,'rb') as h:
  b=h.read(limit+1)
  if len(b)>limit:raise ValueError('File too large')
  return b
def write(fd,n,data,exclusive=True):
 f=os.open(n,os.O_WRONLY|os.O_CREAT|os.O_NOFOLLOW|(os.O_EXCL if exclusive else os.O_TRUNC),0o600,dir_fd=fd)
 with os.fdopen(f,'wb') as h:h.write(data)
 if read(fd,n)!=data:raise ValueError('Write readback mismatch')
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=['seed','import-image']);p.add_argument('--workspace',required=True);p.add_argument('--project',required=True);p.add_argument('--library-id');a=p.parse_args();name(a.project)
 # Require every workspace component be a real directory, not a symlink.
 if not a.workspace.startswith('/'):raise ValueError('Explicit absolute workspace required')
 fd=os.open('/',os.O_RDONLY|os.O_DIRECTORY)
 try:
  for part in a.workspace.strip('/').split('/'):
   if part in ('.','..',''):raise ValueError('Unsafe workspace')
   nextfd=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd);os.close(fd);fd=nextfd
  with directory(fd,'carmic-projects') as projects:
   lock=os.open('.carmic.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600,dir_fd=projects)
   try:
    fcntl.flock(lock,fcntl.LOCK_EX)
    with directory(projects,a.project) as project:
     if a.action=='seed':
      s={'carmic':1,'name':a.project,'fps':12,'duration':2,'format':'proof','background':'#10182d','camera':{'keys':[]},'autoSfx':False,'layers':[{'id':'title','name':'Integration proof','type':'text','text':'CARMIC / ASSIMILIS','bubble':False,'size':38,'color':'#ffffff','y':-55,'keys':[]},{'id':'moving','name':'Motion verified','type':'text','text':'PRIVATE • REAL RENDER','bubble':False,'size':28,'color':'#6cf4d0','keys':[{'t':0,'x':-170,'y':35,'scale':.7},{'t':2,'x':170,'y':35,'scale':1.1,'ease':'linear'}]}]}
      write(project,'scene.yaml',json.dumps(s,indent=2).encode())
      try:index=json.loads(read(projects,'index.json'))
      except FileNotFoundError:index=[]
      if a.project not in index:index.append(a.project)
      write(projects,'index.json',json.dumps(index).encode(),False)
     else:
      if not a.library_id:raise ValueError('--library-id required (approved published image only)')
      s=json.loads(read(project,'scene.yaml',LIMITS['sceneFileBytes'])) # Seed format JSON is valid YAML; editor YAML requires native UI import.
      with directory(fd,'.assimilis-library',False) as library:
       index=json.loads(read(library,'index.json',1000000));matches=[x for x in index.get('items',[]) if x.get('id')==a.library_id]
       if len(matches)!=1:raise ValueError('Unknown or duplicate published id')
       item=matches[0];path=item.get('path','');mime=item.get('mime');leaf=path.removeprefix('.assimilis-library/assets/')
       if path!='.assimilis-library/assets/'+leaf or '/' in leaf or mime not in ['image/png','image/jpeg','image/webp']:raise ValueError('Not an approved published image')
       # Content-addressed names may exceed project identifier length.
       if not re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(png|jpg|jpeg|webp)',leaf):raise ValueError('Unsafe asset path')
       with directory(library,'assets',False) as assets:b=read(assets,leaf)
       if hashlib.sha256(b).hexdigest()!=item.get('sha256'):raise ValueError('Published checksum mismatch')
       ext=leaf.rsplit('.',1)[1];target='library-'+hashlib.sha256(b).hexdigest()[:24]+'.'+ext
       with directory(project,'assets') as assets:
        try:write(assets,target,b)
        except FileExistsError:
         if read(assets,target)!=b:raise ValueError('Existing asset mismatch')
       s['layers'].append({'id':'library-'+str(len(s['layers'])),'name':'Approved Library image','src':'assets/'+target,'scale':.35,'keys':[]});write(project,'scene.yaml',json.dumps(s,indent=2).encode(),False)
     print(json.dumps({'project':a.project,'path':'carmic-projects/'+a.project+'/scene.yaml','sha256':hashlib.sha256(read(project,'scene.yaml')).hexdigest()}))
   finally:os.close(lock)
 finally:os.close(fd)
if __name__=='__main__':
 try:main()
 except (ValueError,OSError,KeyError,json.JSONDecodeError) as e:print(str(e),file=sys.stderr);sys.exit(1)
