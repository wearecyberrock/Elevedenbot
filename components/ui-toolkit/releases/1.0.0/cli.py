#!/usr/bin/env python3
"""Owner local CLI: deterministic UI tools, no model calls or package installs."""
import argparse,hashlib,json,os
from pathlib import Path


def main():
 if os.geteuid()!=0:raise PermissionError('Owner/operator CLI only')
 p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='action',required=True)
 sub.add_parser('catalog');s=sub.add_parser('search');s.add_argument('query')
 b=sub.add_parser('build');b.add_argument('name');b.add_argument('--engine',choices=['native','motion','anime'],default='native');b.add_argument('--title',default='Assimilis UI starter');b.add_argument('--preset',choices=['card-reveal'],default='card-reveal')
 c=sub.add_parser('export-component');c.add_argument('name');c.add_argument('component')
 args=vars(p.parse_args());args['action']=args['action'].replace('-','_')
 root=Path(__file__).resolve().parent
 receipt=json.loads((root/'RELEASE.json').read_text())
 if receipt.get('status')!='approved':raise PermissionError('Release not approved')
 for filename in ('backend.py','assets.json'):
  if hashlib.sha256((root/filename).read_bytes()).hexdigest()!=receipt['files'][filename]:raise ValueError('Release integrity check failed')
 from backend import Toolkit
 print(json.dumps(Toolkit(root).operate(Path.cwd(),args),indent=2))


if __name__=='__main__':main()
