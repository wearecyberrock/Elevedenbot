#!/usr/bin/env python3
"""Build a pinned Chappa tool runtime as DATA. Never runs upstream installers or code.

Usage: python3 install_osint_tools.py /absolute/new/staging-directory
After sandbox checks, promotion is a separate owner-authorized symlink operation.
"""
import hashlib,io,json,pathlib,sys,tarfile,urllib.request,zipfile
HERE=pathlib.Path(__file__).resolve().parent
PIN=json.loads((HERE/'lib/toolchain.json').read_text())
ARTIFACTS={
 'sherlock':('https://codeload.github.com/sherlock-project/sherlock/tar.gz/a38ba54fda799cd786a2ab67a50143e1a63169e6','a17e6381d694ae4ed0f946914a8ebf3ce3022f22fce0183ef5f518c006df5965'),
 'subfinder':('https://github.com/projectdiscovery/subfinder/releases/download/v2.17.0/subfinder_2.17.0_linux_amd64.zip','a39c3e5c7a26ef3c430915c4d6cbf7716a00f26769a75e9405aba796142eba37'),
 'futures':('https://files.pythonhosted.org/packages/91/23/7c1096731c15c83826cb0dd42078b561a838aed44c36f370aeb815168106/requests_futures-1.0.2-py2.py3-none-any.whl','a3534af7c2bf670cd7aa730716e9e7d4386497554f87792be7514063b8912897')}
def download(name):
 url,expected=ARTIFACTS[name]
 with urllib.request.urlopen(url,timeout=60)as r:data=r.read(50_000_001)
 if len(data)>50_000_000 or hashlib.sha256(data).hexdigest()!=expected:raise ValueError('Artifact hash/size mismatch: '+name)
 return data

def build(out):
 if not out.is_absolute() or out.exists():raise ValueError('Choose a new absolute staging directory; existing files are never overwritten.')
 out.mkdir(parents=True)
 payload={}
 with tarfile.open(fileobj=io.BytesIO(download('sherlock')),mode='r:gz')as archive:
  for m in archive.getmembers():
   rel=pathlib.PurePosixPath(m.name)
   if rel.is_absolute() or '..'in rel.parts or m.issym()or m.islnk():raise ValueError('Unsafe source archive member')
   short='/'.join(rel.parts[1:])
   if m.isfile()and(short.startswith('sherlock_project/')or short in ('pyproject.toml','LICENSE')):
    name='SHERLOCK-LICENSE'if short=='LICENSE'else'vendor/'+short
    if name in PIN['files']:payload[name]=archive.extractfile(m).read()
 with zipfile.ZipFile(io.BytesIO(download('subfinder')))as z:
  for source,dest in [('subfinder','subfinder'),('LICENSE.md','SUBFINDER-LICENSE')]:payload[dest]=z.read(source)
 with zipfile.ZipFile(io.BytesIO(download('futures')))as z:
  for n in z.namelist():
   if 'vendor/'+n in PIN['files']:payload['vendor/'+n]=z.read(n)
 p='vendor/sherlock_project/sherlock.py';s=payload[p].decode()
 assert s.count('import pandas as pd')==1 and s.count('        if args.xlsx:\n            usernames = []')==1
 s=s.replace('import pandas as pd','# Assimilis: pandas is optional; import it only for the upstream XLSX CLI path.').replace('        if args.xlsx:\n            usernames = []','        if args.xlsx:\n            import pandas as pd  # Optional export dependency; not used by the constrained adapter.\n            usernames = []');payload[p]=s.encode()
 p='vendor/sherlock_project/__init__.py';s=payload[p].decode();assert s.count('import tomli')==1;payload[p]=s.replace('import tomli','import tomllib as tomli  # Assimilis: use Python 3.11+ standard-library TOML reader.').encode()
 assert set(payload)==set(PIN['files']),'Runtime file set differs from reviewed manifest'
 for name,data in payload.items():
  if hashlib.sha256(data).hexdigest()!=PIN['files'][name]:raise ValueError('Runtime file differs from reviewed bytes: '+name)
  target=out/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data);target.chmod(0o755 if name=='subfinder'else 0o644)
 (out/'TOOLCHAIN.json').write_text(json.dumps(PIN,indent=2)+'\n')
 print(json.dumps({'staged':str(out),'verified_files':len(payload),'activated':False}))
if __name__=='__main__':
 if len(sys.argv)!=2:raise SystemExit(__doc__)
 build(pathlib.Path(sys.argv[1]))
