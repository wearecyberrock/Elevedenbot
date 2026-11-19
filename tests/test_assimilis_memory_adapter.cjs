'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
test('owner adapter reads actual scoped notes and excludes symlinks',()=>{
 const compDir=path.resolve(__dirname,'..','components','memory-workspace');
 const r=spawnSync('python3',['-c',`
import sys, tempfile, os, shutil, subprocess
from pathlib import Path
sys.path.insert(0,${JSON.stringify(compDir)})
sys.path.insert(0,'/opt/assimilis/components/memory-workspace')
import memory_workspace
_orig_run = subprocess.run
def _compat_run(cmd, *a, **kw):
 if isinstance(cmd, list) and cmd and cmd[0] == '/usr/bin/node' and not os.path.exists('/usr/bin/node'):
  cmd = [shutil.which('node') or '/usr/local/bin/node'] + cmd[1:]
 return _orig_run(cmd, *a, **kw)
subprocess.run = _compat_run
from memory_workspace import Adapter
with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as d:
 w=Path(d); (w/'.assimilis-system-map/notes').mkdir(parents=True)
 (w/'.assimilis-system-map/notes/a.md').write_text('# Actual\\nneedle')
 (w/'.assimilis-system-map/notes/link.md').symlink_to('/etc/passwd')
 a=Adapter(w)
 assert a.operate('search',{'query':'needle'})['results'][0]['path']=='.assimilis-system-map/notes/a.md'
 for p in ['../etc/passwd','.assimilis-system-map/notes/link.md']:
  try: a.operate('read_note',{'path':p})
  except ValueError: pass
  else: raise AssertionError(p)
 # Fresh lookup, conflict guards and derived manifests, not copied memory.
 note='.assimilis-memory/notes/owner.md'
 try: a.operate('write_note',{'path':note,'content':'one','expected_hash':None})
 except ValueError: pass
 else: raise AssertionError('intent gate')
 first=a.operate('write_note',{'path':note,'content':'one','expected_hash':None,'owner_intent':True})
 try: a.operate('write_note',{'path':note,'content':'stale','expected_hash':None,'owner_intent':True})
 except ValueError: pass
 else: raise AssertionError('conflict guard')
 a.operate('write_note',{'path':note,'content':'updated unique','expected_hash':first['hash'],'owner_intent':True})
 assert a.operate('search',{'query':'unique'})['count']==1
 assert len(a.operate('reindex',{'owner_intent':True})['notes'])==2
 (w/'.assimilis-memory/write.lock').unlink()
 outside=w/'untouched';outside.write_text('safe')
 (w/'.assimilis-memory/write.lock').symlink_to(outside)
 try: a.operate('write_note',{'path':note,'content':'bad','expected_hash':first['hash'],'owner_intent':True})
 except ValueError: pass
 else: raise AssertionError('symlink lock')
 (w/'.assimilis-memory/write.lock').unlink()
 outside.chmod(0o644)
 os.link(outside,w/'.assimilis-memory/write.lock')
 try: a.operate('write_note',{'path':note,'content':'bad','expected_hash':first['hash'],'owner_intent':True})
 except ValueError: pass
 assert outside.stat().st_mode & 0o777 == 0o644, 'must not chmod hardlinked lock target'
 # Disposable board only; seed shape without reading or copying the live board.
 import json
 board=w/'fixture-board.json'
 board.write_text(json.dumps({'version':1,'createdAt':1,'updatedAt':1,'nextId':1,'agents':{},'tasks':[],'memory':[],'log':[]}))
 a=Adapter(w,board=board)
 def mutate(op,args): return a.operate('coordination_mutate',{'operation':op,'arguments':args,'owner_intent':True})
 t=mutate('add',{'title':'SECRET CUSTOMER TEXT','detail':'SECRET'})['task']
 assert t['status']=='open'
 assert mutate('claim',{'task':t['id']})['task']['status']=='claimed'
 assert mutate('review',{'task':t['id'],'text':'review'})['task']['status']=='review'
 try: mutate('approve',{'task':t['id']})
 except ValueError: pass
 else: raise AssertionError('must not imply proposal approval')
 assert mutate('done',{'task':t['id'],'text':'done'})['task']['status']=='done'
 snapshot=a.operate('snapshot',{'owner_intent':True})
 assert 'SECRET' not in json.dumps(snapshot)
 assert json.loads((w/'.assimilis-memory/coordination.json').read_text())==snapshot
 for params in [{'operation':'sync','arguments':{},'owner_intent':True},{'operation':'note','arguments':{'actor':'you'},'owner_intent':True}]:
  try: a.operate('coordination_mutate',params)
  except ValueError: pass
  else: raise AssertionError('allowlist')
 missing=Adapter(w,board=w/'missing.json')
 try: missing.operate('coordination')
 except ValueError: pass
 else: raise AssertionError('missing board must not be invented')
 if board.exists():
  assert json.loads(board.read_text())['tasks'][0]['status']=='done'
 assert not (w/'missing.json').exists()
 # The map remains its existing workspace source, not a renamed copy.
 (w/'.assimilis-system-map/graph.json').write_text(json.dumps({'nodes':[{'id':'actual'}],'edges':[]}))
 assert a.operate('map')['nodes'][0]['id']=='actual'
 assert 'workspace' not in __import__('memory_workspace').api_schema()['properties']
 assert ((w/note).stat().st_mode & 0o777)==0o600
 print('scoped actual notes: OK; isolated canonical Angel lifecycle + sanitized snapshot: OK')
`],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/OK/);
});
