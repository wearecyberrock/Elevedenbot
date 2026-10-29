import importlib.util,json,os,sys,tempfile,types,unittest
from pathlib import Path
from unittest.mock import patch
SOURCE=Path('/opt/assimilis/components/owner-tools/__init__.py')
def load():
 spec=importlib.util.spec_from_file_location('owner_tools_test',SOURCE);assert spec and spec.loader
 module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
class PluginTests(unittest.TestCase):
 def test_real_handler_create_read_edit_uses_trusted_workspace(self):
  plugin=load();registered={}
  class Context:
   def register_tool(self,**kw):registered[kw['name']]=kw
  plugin.register(Context());self.assertEqual(set(registered),{'carmic','assimilis_memory'})
  with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as d,patch.object(plugin,'_workspace',return_value=Path(d)):
   handler=registered['carmic']['handler'];a=json.loads(handler({'action':'create','project':'fixture'}));self.assertTrue(a['ok'])
   r=json.loads(handler({'action':'read','project':'fixture'}));scene=r['scene'];scene['layers'][0]['text']='Tool-dispatched edit'
   e=json.loads(handler({'action':'edit','project':'fixture','scene':scene,'expected_sha256':r['sha256']}));self.assertTrue(e['ok'])
   self.assertEqual(json.loads(handler({'action':'read','project':'fixture'}))['scene']['layers'][0]['text'],'Tool-dispatched edit')
   memory=registered['assimilis_memory']['handler'];note='.assimilis-memory/notes/tool-fixture.md'
   written=json.loads(memory({'action':'write_note','params':{'path':note,'content':'Fixture scoped tool memory','expected_hash':None,'owner_intent':True}}));self.assertIn('hash',written)
   found=json.loads(memory({'action':'search','params':{'query':'Fixture scoped'}}));self.assertEqual(found['count'],1)
   self.assertEqual(json.loads(memory({'action':'read_note','params':{'path':note}}))['content'],'Fixture scoped tool memory')
 def test_profile_and_messaging_context_fail_closed(self):
  plugin=load();constants=types.ModuleType('hermes_constants');constants.get_hermes_home=lambda:Path('/root/.hermes')
  context=types.ModuleType('gateway.session_context');values={'HERMES_SESSION_PLATFORM':'whatsapp','HERMES_SESSION_SOURCE':'whatsapp'};context.get_session_env=lambda name,default='':values.get(name,default)
  cwd=types.ModuleType('agent.runtime_cwd');cwd.resolve_agent_cwd=lambda:'/root/workspace'
  with patch.dict(sys.modules,{'hermes_constants':constants,'gateway.session_context':context,'agent.runtime_cwd':cwd}),patch.object(os,'geteuid',return_value=0):
   self.assertFalse(json.loads(plugin.call_carmic({'action':'list'}))['ok'])
   values.update(HERMES_SESSION_PLATFORM='api_server',HERMES_SESSION_SOURCE='webui');self.assertEqual(plugin._workspace(),Path('/root/workspace'))
   constants.get_hermes_home=lambda:Path('/root/.hermes/profiles/customer')
   self.assertFalse(json.loads(plugin.call_carmic({'action':'list'}))['ok'])
if __name__=='__main__':unittest.main()
