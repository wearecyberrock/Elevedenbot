"""Fresh-process real registration/dispatch tests. No active-turn tool mutations."""
import hashlib,importlib.util,json,os,shutil,tempfile
from pathlib import Path
from unittest.mock import patch
from hermes_cli.plugins import PluginContext,PluginManager,PluginManifest
from tools.registry import registry
from gateway.session_context import set_session_vars,clear_session_vars
from agent.runtime_cwd import set_session_cwd,reset_session_cwd

ROOT=Path(__file__).resolve().parents[1]
source=Path('/root/.hermes/plugins/assimilis-ui-toolkit/__init__.py') if os.environ.get('UI_INSTALLED_TEST')=='1' else ROOT/'plugin/__init__.py'
spec=importlib.util.spec_from_file_location('ui_registration_fixture',source);assert spec and spec.loader
plugin=importlib.util.module_from_spec(spec);spec.loader.exec_module(plugin)
manager=PluginManager(scope_key='/root/.hermes')
ctx=PluginContext(PluginManifest(name='assimilis-ui-toolkit',key='assimilis-ui-toolkit',source='user'),manager)
plugin.register(ctx)
release=None
entry=registry.get_entry('ui_toolkit',scope='/root/.hermes');assert entry and entry.toolset=='assimilis_ui_tools'
with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as temp:
 workspace=Path(temp)/'workspace';workspace.mkdir()
 if os.environ.get('UI_INSTALLED_TEST')!='1':
  release=Path(temp)/'fixture-release';release.mkdir()
  for name in ('backend.py','assets.json'):shutil.copy2(ROOT/name,release/name)
  # Approved test fixture only; not an approval of the staged/live artifact.
  receipt={'status':'approved','files':{name:hashlib.sha256((release/name).read_bytes()).hexdigest() for name in ('backend.py','assets.json')}}
  (release/'RELEASE.json').write_text(json.dumps(receipt));setattr(plugin,'RELEASE',release)
 cwd_token=set_session_cwd(str(workspace));tokens=set_session_vars(platform='local',source='cli',cwd=str(workspace))
 try:
  listed=json.loads(entry.handler({'action':'catalog'}));assert listed['ok'],listed
  built=json.loads(entry.handler({'action':'build','engine':'native','name':'registered','title':'Registered tool output'}));assert built['ok'],built
  assert (workspace/built['html']).is_file()
  for args in ({'action':'execute'},{'action':'build','name':'../escape'},{'action':'build','name':'bad','code':'alert(1)'}):assert json.loads(entry.handler(args))['ok'] is False
  set_session_vars(platform='whatsapp',source='whatsapp');assert json.loads(entry.handler({'action':'catalog'}))['ok'] is False
  set_session_vars(platform='local',source='cli')
  with patch('hermes_constants.get_hermes_home',return_value=Path('/root/.hermes/profiles/foreign')):assert json.loads(entry.handler({'action':'catalog'}))['ok'] is False
  with patch('os.geteuid',return_value=1000):assert json.loads(entry.handler({'action':'catalog'}))['ok'] is False
  if os.environ.get('UI_INSTALLED_TEST')!='1':
   assert release is not None
   (release/'assets.json').write_text('{}');assert json.loads(entry.handler({'action':'catalog'}))['ok'] is False
  print(json.dumps({'tool':'ui_toolkit','registration':True,'native_dispatch_and_file_readback':True,'messaging_denied':True,'foreign_profile_denied':True,'nonroot_denied':True,'arbitrary_code_denied':True,'installed_source':os.environ.get('UI_INSTALLED_TEST')=='1','current_active_turn_modified':False}))
 finally:reset_session_cwd(cwd_token);clear_session_vars(tokens);manager.unload()
