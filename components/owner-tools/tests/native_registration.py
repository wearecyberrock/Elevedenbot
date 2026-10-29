"""Verify the real Hermes registration and dispatch in a fresh process only."""
import importlib.util,json,os,sys,tempfile
from pathlib import Path
ENGINE='/opt/Elevedenbot/ElevEden Platform/eden-agent';sys.path.insert(0,ENGINE)
from hermes_cli.plugins import PluginContext,PluginManager,PluginManifest
from tools.registry import registry
from gateway.session_context import set_session_vars,clear_session_vars
from agent.runtime_cwd import set_session_cwd,reset_session_cwd
source=Path('/opt/assimilis/components/owner-tools/__init__.py');spec=importlib.util.spec_from_file_location('native_owner_tools_test',source);assert spec and spec.loader
plugin=importlib.util.module_from_spec(spec);spec.loader.exec_module(plugin)
manager=PluginManager(scope_key='/root/.hermes');ctx=PluginContext(PluginManifest(name='assimilis-owner-tools',key='assimilis-owner-tools',source='user'),manager);plugin.register(ctx)
with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as d:
 cwd_token=set_session_cwd(d);session_tokens=set_session_vars(platform='local',source='cli',cwd=d)
 try:
  entry=registry.get_entry('carmic',scope='/root/.hermes');assert entry and entry.toolset=='assimilis_owner_tools'
  created=json.loads(entry.handler({'action':'create','project':'native-registration'}));assert created['ok'],created
  read=json.loads(entry.handler({'action':'read','project':'native-registration'}));read['scene']['layers'][0]['text']='Native registered tool edit'
  changed=json.loads(entry.handler({'action':'edit','project':'native-registration','scene':read['scene'],'expected_sha256':read['sha256']}));assert changed['ok']
  assert json.loads(entry.handler({'action':'read','project':'native-registration'}))['scene']['layers'][0]['text']=='Native registered tool edit'
  memory=registry.get_entry('assimilis_memory',scope='/root/.hermes');assert memory
  note='.assimilis-memory/notes/native-tool.md';result=json.loads(memory.handler({'action':'write_note','params':{'path':note,'content':'Native registry fixture note','expected_hash':None,'owner_intent':True}}));assert 'hash' in result
  found=json.loads(memory.handler({'action':'search','params':{'query':'Native registry'}}));assert found['count']==1
  native_render=False
  if os.environ.get('CARMIC_NATIVE_RENDER')=='1':
   rendered=json.loads(entry.handler({'action':'render','project':'native-registration','publish':False}));assert rendered.get('ok'),rendered
   video=next(x for x in rendered['outputs'] if x['path'].endswith('.mp4'));assert video['verification']['decoded_frames']==24 and video['verification']['distinct_frames']==24;native_render=True
  set_session_vars(platform='whatsapp',source='whatsapp');assert json.loads(entry.handler({'action':'list'}))['ok'] is False
  print(json.dumps({'native_registered_tools':sorted(manager._plugin_tool_names),'real_scene_edit':True,'real_note_write_search':True,'native_render':native_render,'messaging_denied':True,'current_process_only':True}))
 finally:reset_session_cwd(cwd_token);clear_session_vars(session_tokens);manager.unload()
