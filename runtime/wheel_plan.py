"""Operator-only quarantine planning. Reads registry metadata; executes no package code.
Target is the existing CPython 3.14.7 Linux probe, not the owner's environment.
"""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import re
import urllib.parse
import urllib.request
from packaging import tags
from packaging.markers import default_environment
from packaging.requirements import Requirement
from packaging.specifiers import SpecifierSet
from packaging.utils import canonicalize_name,parse_wheel_filename
from packaging.version import Version

TARGET='3.14.7'

def parse_locked(text):
    environment=default_environment() | {'python_full_version':TARGET,'python_version':'3.14','implementation_version':TARGET,'implementation_name':'cpython','platform_python_implementation':'CPython','sys_platform':'linux','os_name':'posix','platform_machine':'x86_64','extra':''}
    result=[]
    for line in text.replace('\\\n',' ').splitlines():
        if not line.strip() or line.lstrip().startswith('#'):continue
        hashes=re.findall(r'--hash=sha256:([a-f0-9]{64})(?=\s|$)',line)
        head=re.split(r'\s+--hash=',line.strip(),maxsplit=1)[0]
        requirement=Requirement(head)
        pins=list(requirement.specifier)
        if requirement.marker and not requirement.marker.evaluate(environment):continue
        if requirement.url or requirement.extras or len(pins)!=1 or pins[0].operator!='==' or '*' in pins[0].version or not hashes:
            raise ValueError('Every requirement must be an exact hashed package pin')
        result.append({'name':canonicalize_name(requirement.name),'version':pins[0].version,'hashes':sorted(set(hashes))})
    return result

def allowed_url(url,host):
    parsed=urllib.parse.urlsplit(url)
    return parsed.scheme=='https' and parsed.hostname==host and parsed.port in (None,443) and not parsed.username and not parsed.password and not parsed.fragment

def target_tags():
    platforms=list(dict.fromkeys(t.platform for t in tags.sys_tags() if t.platform=='any' or 'linux' in t.platform))
    return list(tags.cpython_tags((3,14),abis=['cp314'],platforms=platforms))+list(tags.compatible_tags((3,14),interpreter='cp314',platforms=platforms))

def select_wheel(row,metadata):
    ranking={tag:i for i,tag in enumerate(target_tags())};candidates=[]
    for file in metadata.get('urls',[]):
        if file.get('packagetype')!='bdist_wheel' or file.get('yanked') or file.get('digests',{}).get('sha256') not in row['hashes']:continue
        if not allowed_url(file.get('url',''),'files.pythonhosted.org'):continue
        if file.get('requires_python') and not SpecifierSet(file['requires_python']).contains(TARGET):continue
        try:name,version,_,wheel_tags=parse_wheel_filename(file['filename'])
        except ValueError:continue
        scores=[ranking[tag] for tag in wheel_tags if tag in ranking]
        if name!=row['name'] or version!=Version(row['version']) or not scores:continue
        candidates.append((min(scores),file))
    if not candidates:raise ValueError('No compatible pinned binary wheel')
    file=min(candidates,key=lambda item:item[0])[1]
    return {'name':row['name'],'version':row['version'],'filename':file['filename'],'url':file['url'],'sha256':file['digests']['sha256'],'bytes':file['size']}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        raise ValueError('Registry redirects are refused')

def registry_plan(row):
    try:
        url='https://pypi.org/pypi/'+urllib.parse.quote(row['name'],safe='')+'/'+urllib.parse.quote(row['version'],safe='')+'/json'
        request=urllib.request.Request(url,headers={'User-Agent':'Assimilis-quarantine-planner/1'})
        with urllib.request.build_opener(NoRedirect).open(request,timeout=20) as response:
            data=response.read(8*1024*1024+1)
        if len(data)>8*1024*1024:raise ValueError('Registry metadata size limit')
        metadata=json.loads(data);wheel=select_wheel(row,metadata)
        info=metadata.get('info',{})
        wheel['license_metadata']={'expression':info.get('license_expression'),'text':str(info.get('license') or '')[:2000],'classifiers':[v for v in info.get('classifiers',[]) if v.startswith('License ::')]}
        return wheel | {'status':'planned-not-downloaded'}
    except Exception as error:
        return {'name':row['name'],'version':row['version'],'status':'blocked','error':str(error)[:200]}

def download_wheels(records,destination,fetcher=None):
    """Download bytes into quarantine only. Never install/import any distribution."""
    destination=Path(destination)
    if any(p.is_symlink() for p in (destination,*destination.parents)):raise ValueError('Symlinked quarantine refused')
    destination.mkdir(parents=True,exist_ok=True,mode=0o700)
    def fetch(url,limit):
        with urllib.request.build_opener(NoRedirect).open(urllib.request.Request(url,headers={'User-Agent':'Assimilis-quarantine/1'}),timeout=30) as response:return response.read(limit)
    fetcher=fetcher or fetch
    result=[]
    for record in records:
        filename=record['filename'];size=record['bytes'];want=record['sha256']
        if Path(filename).name!=filename or not filename.endswith('.whl') or not 0<size<=64*1024*1024 or not re.fullmatch('[a-f0-9]{64}',want) or not allowed_url(record['url'],'files.pythonhosted.org'):
            raise ValueError('Unsafe wheel record')
        target=destination/filename
        if target.is_symlink():raise ValueError('Symlinked wheel refused')
        data=target.read_bytes() if target.exists() else fetcher(record['url'],size+1)
        if len(data)!=size or hashlib.sha256(data).hexdigest()!=want:raise ValueError('Wheel bytes do not match frozen metadata')
        if not target.exists():
            with target.open('xb') as output:output.write(data)
        result.append({'filename':filename,'sha256':want,'bytes':size})
    return result

def main():
    root=Path(__file__).resolve().parent;source=root/'core-requirements.txt'
    rows=parse_locked(source.read_text())
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:results=list(pool.map(registry_plan,rows))
    report={'purpose':'Quarantine binary wheel plan only; no install or package execution','target_python':TARGET,'requirements_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'requirements':len(rows),'planned':sum(r['status']=='planned-not-downloaded' for r in results),'blocked':sum(r['status']=='blocked' for r in results),'results':results}
    (root/'wheel-plan.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({key:value for key,value in report.items() if key!='results'},indent=2))
    for result in results:
        if result['status']=='blocked':print(json.dumps(result))
    return 1 if report['blocked'] else 0

if __name__=='__main__':raise SystemExit(main())
