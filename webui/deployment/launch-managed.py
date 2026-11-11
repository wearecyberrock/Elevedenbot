"""Launch WebUI through Hermes's supported runtime bootstrap, never mix Python ABIs."""
import json,os,subprocess
from pathlib import Path

def command():
    raw=subprocess.run(['/root/.local/bin/hermes','--print-runtime-command'],capture_output=True,text=True,check=True)
    args=json.loads(raw.stdout)
    target="runpy.run_module('hermes_cli.main', run_name='__main__', alter_sys=True)"
    if len(args)!=4 or target not in args[-1]:
        raise RuntimeError('Hermes bootstrap shape changed; refusing an unverified launch')
    args[-1]=args[-1].replace(target,"sys.path.insert(0, '/opt/assimilis/components/uwi-academic'); sys.path.insert(0, '/opt/assimilis/webui'); sys.argv=['/opt/assimilis/webui/server.py']; runpy.run_path('/opt/assimilis/webui/server.py',run_name='__main__')")
    return args
if __name__=='__main__':
    args=command();os.environ['HERMES_WEBUI_PYTHON']=args[0]
    os.execv(args[0],args)
