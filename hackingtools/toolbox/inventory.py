#!/opt/toolbox/venv/bin/python
"""Read-only toolbox inventory: no tool launches and no installer execution."""
import json
from pathlib import Path
import shutil
import sys


def inventory(records):
    directory=Path.home()/'.hackingtool/tools'
    config=Path.home()/'.hackingtool/config.json'
    try:
        if config.stat().st_size<65536:
            value=json.loads(config.read_text()).get('tools_dir')
            if isinstance(value,str):directory=Path(value).expanduser()
    except (OSError,ValueError):pass
    children={p.name.casefold():p for p in directory.iterdir() if p.is_dir()} if directory.is_dir() else {}
    rows=[]
    for r in records:
        executable=r.get('executable')
        found=shutil.which(executable) if executable else None
        source=r.get('source','')
        slug=source[3:] if source.startswith('gh:') else source.removeprefix('https://github.com/')
        name=slug.split('/tree/')[0].rstrip('/').split('/')[-1].removesuffix('.git')
        source_present=bool(name and name.casefold() in children)
        installed=True if found else False if executable else None
        rows.append({'key':r['key'],'installed':installed,'executablePath':found,'sourcePresent':source_present,
                     'manualMenuAvailable':True,'risk':r['risk'],'requirements':r['requirements'],
                     'hardwareRequired':r['hardwareRequired'],'defaultParallel':r['defaultParallel'],
                     'reason':'Executable found inside toolbox; manual execution does not need a dashboard adapter.' if found else
                      'Tool files exist, but a runnable executable was not verified.' if source_present else
                      'Use the native tool menu to install on demand, or read its device/platform instructions.'})
    return {'available':True,'sourceOnlyIsInstalled':False,'catalog':rows,
            'smokeExecutables':{name:bool(shutil.which(name)) for name in ['hello','git','python3']}}

if __name__=='__main__':
    p=Path(sys.argv[1] if len(sys.argv)>1 else '/opt/toolbox/catalog.json')
    print(json.dumps(inventory(json.loads(p.read_text()))))
