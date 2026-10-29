import importlib.util,json,os,tempfile,unittest
from pathlib import Path
P=Path('/opt/assimilis/components/memory-workspace/memory_workspace.py')
spec=importlib.util.spec_from_file_location('memory_handoff',P);assert spec and spec.loader
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class HandoffTest(unittest.TestCase):
 def test_handoff_uses_same_board_and_denies_unknown_recipient(self):
  with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as d:
   root=Path(d);board=root/'fixture-board.json';agents={n:{'id':n,'name':n,'role':'Agent','lastSeen':0,'status':'idle','task':None} for n in ('assimilis','codex')}
   board.write_text(json.dumps({'version':1,'agents':agents,'tasks':[],'log':[],'memory':[],'nextId':1,'createdAt':0,'updatedAt':0}))
   a=m.Adapter(root,board=board)
   def mutate(op,args):return a.operate('coordination_mutate',{'operation':op,'arguments':args,'owner_intent':True})
   item=mutate('add',{'title':'Fixture handoff'})['task'];mutate('claim',{'task':item['id']})
   before=board.read_bytes()
   with self.assertRaises(ValueError):mutate('handoff',{'task':item['id'],'to':'unknown-agent','text':'No actor creation'})
   self.assertEqual(board.read_bytes(),before)
   result=mutate('handoff',{'task':item['id'],'to':'codex','text':'Verified test handoff'})
   self.assertTrue(result['verified']);self.assertEqual(result['task']['handoffTo'],'codex');self.assertEqual(result['task']['status'],'open')
   self.assertEqual(json.loads(board.read_text())['tasks'][0]['handoffTo'],'codex')
if __name__=='__main__':unittest.main()
