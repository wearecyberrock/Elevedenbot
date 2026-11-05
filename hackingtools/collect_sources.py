#!/usr/bin/python3
"""Collect pinned source archives as data; never execute upstream code/installers."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tarfile
import urllib.request

MAX_ARCHIVE = 90 * 1024 * 1024
MAX_EXPANDED = 500 * 1024 * 1024
PERMITTED = {
    'MIT': ('permission is hereby granted, free of charge',),
    'Apache-2.0': ('apache license', 'version 2.0'),
    'AGPL-3.0': ('gnu affero general public license', 'version 3'),
    'GPL-3.0': ('gnu general public license', 'version 3'),
    'GPL-2.0': ('gnu general public license', 'version 2'),
    'LGPL-3.0': ('gnu lesser general public license', 'version 3'),
    'LGPL-2.1': ('gnu lesser general public license', 'version 2.1'),
    'BSD': ('redistribution and use in source and binary forms', 'with or without modification'),
    'ISC': ('permission to use, copy, modify, and/or distribute', 'for any purpose with or without fee'),
    'MPL-2.0': ('mozilla public license', 'version 2.0'),
    'CC0-1.0': ('cc0 1.0 universal',),
}
SECRET = re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|(?:gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16})')
PAYLOAD_SUFFIX = {'.exe','.dll','.apk','.msi','.dmg','.deb','.rpm','.whl','.pyd','.so'}

def licence(text):
    lower=text.lower()
    if any(s in lower for s in ('non-commercial','noncommercial','all rights reserved. no part')):
        return None
    for name in sorted(PERMITTED,key=lambda name:0 if name.startswith(('LGPL','AGPL')) else 1):
        if all(t in lower for t in PERMITTED[name]): return name
    return None

def inspect_archive(file):
    licenses=[];issues=[];expanded=0;count=0
    with tarfile.open(file,'r:gz') as archive:
        for member in archive:
            count+=1
            p=PurePosixPath(member.name)
            if p.is_absolute() or '..' in p.parts or member.issym() or member.islnk() or member.isdev():
                issues.append('unsafe archive member: '+member.name);continue
            if not member.isfile():continue
            expanded+=member.size
            if expanded>MAX_EXPANDED or count>100000:raise ValueError('Expanded source exceeds collection inspection limit')
            if p.suffix.lower() in PAYLOAD_SUFFIX:issues.append('bundled executable/package needs separate review: '+member.name)
            if member.size>2*1024*1024:
                if p.suffix.lower() in {'.py','.js','.ts','.sh','.c','.cpp','.go','.rs','.rb','.json','.yaml','.yml','.txt'}:
                    issues.append('oversized text requires separate scan: '+member.name)
                continue
            handle=archive.extractfile(member)
            if handle is None:issues.append('unreadable archive member: '+member.name);continue
            raw=handle.read()
            if SECRET.search(raw):issues.append('potential key/test-key material needs review: '+member.name)
            if len(p.parts)<=3 and re.match(r'^(licen[cs]e|copying)(\.|$)',p.name,re.I):
                kind=licence(raw.decode('utf-8',errors='replace'))
                if kind:licenses.append({'path':member.name,'license':kind})
    root=[l for l in licenses if len(PurePosixPath(l['path']).parts)==2]
    if not root:issues.append('No recognised redistributable root licence; manual review required')
    return {'files':count,'expandedBytes':expanded,'licenses':root,'issues':issues}

def collect(record, quarantine, output):
    result={**record,'state':'pending'}
    repo=record['repository']
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+',repo):return {**result,'state':'blocked','reason':'Invalid repository identifier'}
    slug=repo.replace('/','--')
    try:
        env={'PATH':'/usr/bin:/bin','HOME':'/nonexistent','GIT_CONFIG_GLOBAL':'/dev/null','GIT_CONFIG_NOSYSTEM':'1','GIT_TERMINAL_PROMPT':'0'}
        process=subprocess.run(['/usr/bin/git','ls-remote','https://github.com/'+repo+'.git','HEAD'],env=env,capture_output=True,text=True,timeout=35)
        if process.returncode:raise ValueError('Public repository unavailable or Git transport failed')
        tokens=process.stdout.split()
        if not tokens:raise ValueError('No resolvable public HEAD for supplied repository')
        commit=tokens[0]
        if not re.fullmatch('[0-9a-f]{40}',commit):raise ValueError('Could not pin an immutable commit')
        result['commit']=commit
        target=quarantine/(slug+'--'+commit+'.tar.gz')
        url='https://codeload.github.com/'+repo+'/tar.gz/'+commit
        result['sourceUrl']=url
        if not target.exists():
            req=urllib.request.Request(url,headers={'User-Agent':'Assimilis-source-collector/1.0'})
            partial=target.with_suffix('.partial')
            try:
                with urllib.request.urlopen(req,timeout=45) as response, partial.open('wb') as dest:
                    size=0
                    if int(response.headers.get('Content-Length','0'))>MAX_ARCHIVE:raise ValueError('Archive exceeds 90 MiB publication/inspection limit')
                    while chunk:=response.read(1024*1024):
                        size+=len(chunk)
                        if size>MAX_ARCHIVE:raise ValueError('Archive exceeds 90 MiB publication/inspection limit')
                        dest.write(chunk)
                partial.replace(target)
            finally:partial.unlink(missing_ok=True)
        result['bytes']=target.stat().st_size
        result['sha256']=hashlib.sha256(target.read_bytes()).hexdigest()
        check=inspect_archive(target);result['inspection']=check
        if check['issues']:
            result.update(state='quarantined',reason='Source is downloaded, but licence/scan review blocks publication and execution')
        else:
            dest=output/'sources'/target.name;dest.parent.mkdir(exist_ok=True)
            shutil.copyfile(target,dest)
            result.update(state='source-downloaded',archive=str(dest.relative_to(output)),license=check['licenses'][0]['license'])
        return result
    except Exception as exc:
        return {**result,'state':'blocked','reason':type(exc).__name__+': '+str(exc)[:300]}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--manifest',type=Path,required=True);parser.add_argument('--output',type=Path,required=True);parser.add_argument('--quarantine',type=Path,required=True);args=parser.parse_args()
    manifest=json.loads(args.manifest.read_text());args.quarantine.mkdir(parents=True,exist_ok=True);args.output.mkdir(parents=True,exist_ok=True)
    receipt=args.output/'collection.json'
    previous={r['repository']:r for r in json.loads(receipt.read_text()).get('repositories',[])} if receipt.exists() else {}
    results=list(previous.values())
    def save():
        data={'sourceOnly':True,'notInstalled':True,'scope':'GitHub source repositories referenced by the catalogue; documentation and other hosts remain links','repositories':sorted(results,key=lambda r:r['repository']),'counts':{}}
        for r in results:data['counts'][r['state']]=data['counts'].get(r['state'],0)+1
        tmp=receipt.with_suffix('.tmp');tmp.write_text(json.dumps(data,indent=2)+'\n');tmp.replace(receipt)
    work=[r for r in manifest['repositories'] if r['repository'] not in previous]
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures=[pool.submit(collect,r,args.quarantine,args.output) for r in work]
        for future in as_completed(futures):
            r=future.result();results.append(r);save();print(r['repository']+': '+r['state'],flush=True)
    save()
    if len(results)!=len(manifest['repositories']):raise SystemExit('Collected count does not match inventory')
    print(json.dumps({'complete':True,'counts':json.loads(receipt.read_text())['counts'],'receipt':str(receipt)}),flush=True)

if __name__=='__main__':main()
