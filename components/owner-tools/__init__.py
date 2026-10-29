"""Owner-profile capability adapters. No model-controlled paths, identities or code."""
import importlib.util,json,os,sys
from functools import lru_cache
from pathlib import Path
BASE=Path('/opt/assimilis/components')
OWNER_HOME=Path('/root/.hermes')
LOCAL={'api_server','webui','cli','local','tui','desktop','tool'}

def _profile_ok():
 from hermes_constants import get_hermes_home
 return os.geteuid()==0 and Path(get_hermes_home()).resolve()==OWNER_HOME

def _workspace():
 if not _profile_ok():raise PermissionError('These tools are restricted to the owner default profile')
 from gateway.session_context import get_session_env
 identities=[str(get_session_env(k,'') or '').lower() for k in ('HERMES_SESSION_PLATFORM','HERMES_SESSION_SOURCE')]
 present=[x for x in identities if x]
 if not present or any(x not in LOCAL for x in present):raise PermissionError('Owner local/WebUI context required; messaging/client contexts are not enabled')
 from agent.runtime_cwd import resolve_agent_cwd
 directory=Path(resolve_agent_cwd())
 if not directory.is_absolute() or not directory.is_dir():raise ValueError('The calling session has no valid workspace')
 return directory

@lru_cache(maxsize=4)
def _load(name,file):
 spec=importlib.util.spec_from_file_location(name,file)
 if not spec or not spec.loader:raise RuntimeError('Component is not installed')
 module=importlib.util.module_from_spec(spec);sys.modules[name]=module;spec.loader.exec_module(module);return module

def call_carmic(arguments,**kwargs):
 try:
  workspace=_workspace();action=arguments.get('action','list')
  params={k:v for k,v in arguments.items() if k!='action'}
  return json.dumps(_load('assimilis_carmic_backend',BASE/'carmic/tool_backend.py').operate(workspace,action,params),ensure_ascii=False)
 except Exception as e:return json.dumps({'ok':False,'error':str(e)[:1200]})

def call_memory(arguments,**kwargs):
 try:
  workspace=_workspace();params=arguments.get('params',{})
  if not isinstance(params,dict):raise ValueError('params must be an object')
  return json.dumps(_load('assimilis_memory_backend',BASE/'memory-workspace/memory_workspace.py').operate(workspace,arguments.get('action','search'),params),ensure_ascii=False)
 except Exception as e:return json.dumps({'ok':False,'error':str(e)[:1200]})

CARMIC={
 'name':'carmic','description':'Create, inspect and edit Carmic motion scenes, import a selected Design Library image, and render proof sheets or real MP4 video in an isolated local job. Owner local/WebUI only. Read the current scene hash before editing; locked layers cannot be changed. This is deterministic editing/rendering, not a generative video model. No arbitrary code, paths or credentials accepted.',
 'parameters':{'type':'object','properties':{
  'action':{'type':'string','enum':['list','create','read','edit','import_image','proof','render']},
  'project':{'type':'string','description':'Project identifier inside the current session workspace'},
  'scene':{'type':'object','description':'Complete Carmic scene data for create/edit; never executable code'},
  'expected_sha256':{'type':'string','description':'Exact current hash returned by read; required to edit/import'},
  'library_id':{'type':'string','description':'Exact published Design Library image ID for import_image'},
  'publish':{'type':'boolean','description':'Explicitly publish successfully rendered outputs to Design Library; default false'}
 },'required':['action'],'additionalProperties':False}}
MEMORY={
 'name':'assimilis_memory','description':'Owner workspace notes, system understanding and Coordination in one tool. Search/read explicit notes, write with version checks, refresh indexes, inspect the system map and use the existing coordination authority. Does not replace Hermes persistent memory or silently merge customer/private history. Mutations require an explicit owner request; no arbitrary code or source path is accepted.',
 'parameters':{'type':'object','properties':{'action':{'type':'string','enum':['map','search','read_note','write_note','reindex','coordination','coordination_mutate','snapshot'],'description':'Use search/read before edits. Coordination uses the original board; snapshot refreshes its sanitized UI projection.'},'params':{'type':'object','description':'Action-specific data only; workspace and authority are supplied by the trusted runtime, never by model arguments'}},'required':['action'],'additionalProperties':False}}

def register(ctx):
 for name,schema,handler in [('carmic',CARMIC,call_carmic),('assimilis_memory',MEMORY,call_memory)]:
  ctx.register_tool(name=name,toolset='assimilis_owner_tools',schema=schema,handler=handler)
