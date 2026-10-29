"""Owner default-profile UI toolkit integration. No credentials or arbitrary code inputs."""
import importlib.util
import json
import os
from pathlib import Path

RELEASE=Path('/opt/assimilis/components/ui-toolkit/releases/1.0.0')
OWNER_HOME=Path('/root/.hermes')
LOCAL={'api_server','webui','cli','local','tui','desktop','tool'}


def _workspace():
    from hermes_constants import get_hermes_home
    if os.geteuid()!=0 or Path(get_hermes_home()).resolve()!=OWNER_HOME:
        raise PermissionError('Owner default profile required')
    from gateway.session_context import get_session_env
    contexts=[str(get_session_env(key,'') or '').lower() for key in ('HERMES_SESSION_PLATFORM','HERMES_SESSION_SOURCE')]
    present=[value for value in contexts if value]
    if not present or any(value not in LOCAL for value in present):
        raise PermissionError('Trusted owner local/WebUI context required')
    from agent.runtime_cwd import resolve_agent_cwd
    root=Path(resolve_agent_cwd())
    if not root.is_absolute() or not root.is_dir() or root.is_symlink():
        raise ValueError('Valid trusted session workspace required')
    return root


def call_tool(arguments,**kwargs):
    try:
        workspace=_workspace()
        # Validate installed bytes before importing our original adapter. Vendor
        # JavaScript is copied as data; never executed in this Python runtime.
        import hashlib
        receipt=json.loads((RELEASE/'RELEASE.json').read_text())
        if receipt.get('status')!='approved':raise PermissionError('Toolkit release is not approved')
        for name in ('backend.py','assets.json'):
            if hashlib.sha256((RELEASE/name).read_bytes()).hexdigest()!=receipt['files'][name]:
                raise ValueError('Installed toolkit integrity check failed')
        spec=importlib.util.spec_from_file_location('assimilis_ui_backend',RELEASE/'backend.py')
        if not spec or not spec.loader:raise RuntimeError('Toolkit is unavailable')
        backend=importlib.util.module_from_spec(spec);spec.loader.exec_module(backend)
        return json.dumps(backend.Toolkit(RELEASE).operate(workspace,arguments),ensure_ascii=False)
    except Exception as error:
        return json.dumps({'ok':False,'error':str(error)[:500]})


SCHEMA={'name':'ui_toolkit','description':'Owner-only local UI builder: catalog/search pinned approved sources, build reusable native/Motion/Anime animation HTML, or export an allowlisted Kokonut React component with its license. Offline generation, no inference calls. Uses only the trusted current session workspace. Never accepts code, credentials or arbitrary paths. Does not install npm dependencies or deploy the generated project.','parameters':{'type':'object','properties':{'action':{'type':'string','enum':['catalog','search','build','export_component']},'query':{'type':'string','maxLength':256},'name':{'type':'string','pattern':'^[a-z][a-z0-9-]{0,63}$'},'title':{'type':'string','maxLength':2048},'engine':{'type':'string','enum':['native','motion','anime']},'preset':{'type':'string','enum':['card-reveal']},'component':{'type':'string','description':'Exact component identifier returned by catalog; reviewed source export only.'}},'required':['action'],'additionalProperties':False}}


def register(ctx):
    ctx.register_tool(name='ui_toolkit',toolset='assimilis_ui_tools',schema=SCHEMA,handler=call_tool)
