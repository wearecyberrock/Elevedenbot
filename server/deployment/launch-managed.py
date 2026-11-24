"""Launch WebUI through Hermes's supported runtime bootstrap, never mix Python ABIs."""
import json,os,subprocess
from pathlib import Path

def command():
    raw=subprocess.run(['/root/.local/bin/hermes','--print-runtime-command'],capture_output=True,text=True,check=True)
    args=json.loads(raw.stdout)
    target="runpy.run_module('hermes_cli.main', run_name='__main__', alter_sys=True)"
    if len(args)!=4 or target not in args[-1]:
        raise RuntimeError('Hermes bootstrap shape changed; refusing an unverified launch')
    handoff=(
        "from pathlib import Path as _P; "
        "_adir=os.environ.get('HERMES_WEBUI_AGENT_DIR','').strip(); "
        "_broot=str(_P(hermes_bootstrap.__file__).resolve().parent); "
        "(_adir and _P(_adir).is_dir() and str(_P(_adir).resolve())!=_broot) and ("
        "sys.meta_path.__setitem__(slice(None), [f for f in sys.meta_path if '__editable__' not in type(f).__module__ and '__editable__' not in getattr(f, '__module__', '')]), "
        "sys.path.__setitem__(slice(None), [p for p in sys.path if _broot not in str(p) and '__editable__' not in str(p)]), "
        "[sys.modules.pop(k, None) for k, m in list(sys.modules.items()) if k!='hermes_bootstrap' and getattr(m, '__file__', None) and _broot in str(m.__file__)], "
        "sys.path.insert(0, str(_P(_adir).resolve()))"
        "); "
        "sys.path.insert(0, '/opt/assimilis/server'); "
        "sys.argv=['/opt/assimilis/server/server.py']; "
        "runpy.run_path('/opt/assimilis/server/server.py',run_name='__main__')"
    )
    args[-1]=args[-1].replace(target, handoff)
    return args
if __name__=='__main__':
    args=command();os.environ['HERMES_WEBUI_PYTHON']=args[0]
    os.execv(args[0],args)
