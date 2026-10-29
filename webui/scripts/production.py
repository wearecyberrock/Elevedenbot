#!/usr/bin/env python3
"""Production: explicitly publish finished workspace files to its private Library.
No scanning, external uploads, secrets, executable formats, or runtime/tool reloads.
"""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
import time

TYPES = {'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif',
         '.zip':'application/zip','.pdf':'application/pdf','.mp4':'video/mp4','.mp3':'audio/mpeg',
         '.wav':'audio/wav','.txt':'text/plain','.csv':'text/csv',
         '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
         '.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation'}
MAX_BYTES = 100 * 1024 * 1024

def private_dir(path):
    if path.is_symlink(): raise ValueError('Symlinked Library directories are refused')
    path.mkdir(mode=0o700, exist_ok=True)
    if not path.is_dir() or path.stat().st_uid != os.getuid(): raise ValueError('Unsafe Library directory')
    os.chmod(path,0o700)

def atomic(path, data):
    fd, temp = tempfile.mkstemp(prefix='.publish-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(data); f.flush(); os.fsync(f.fileno())
        os.replace(temp,path)
    finally:
        if os.path.exists(temp): os.unlink(temp)

def publish(workspace, files, title=None):
    rawroot=Path(workspace).absolute()
    if rawroot.is_symlink() or any(p.is_symlink() for p in rawroot.parents): raise ValueError('Symlinked workspace refused')
    root=rawroot.resolve(strict=True)
    if not root.is_dir(): raise ValueError('Workspace must be a directory')
    if title is not None and (len(files)!=1 or not 1<=len(title)<=160): raise ValueError('--title requires exactly one file and 1–160 characters')
    prepared=[]
    for source in files:
        path=Path(source).absolute()
        rel=path.relative_to(root)
        if '..' in rel.parts or not rel.parts: raise ValueError('Input must stay inside the workspace')
        if path.is_symlink() or any((root / Path(*rel.parts[:i])).is_symlink() for i in range(1,len(rel.parts))):
            raise ValueError('Symlinked input refused')
        suffix=path.suffix.lower()
        if suffix not in TYPES: raise ValueError('Unsupported file type: '+path.name)
        # Anchored O_NOFOLLOW walk prevents symlink replacement between validation and read.
        directory=os.open(root,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            for component in rel.parts[:-1]:
                nxt=os.open(component,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=directory)
                os.close(directory);directory=nxt
            fd=os.open(rel.name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=directory)
        finally: os.close(directory)
        with os.fdopen(fd,'rb') as f:
            info=os.fstat(f.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_size>MAX_BYTES: raise ValueError('Input must be a regular file below 100 MiB')
            data=f.read(MAX_BYTES+1)
        if len(data)>MAX_BYTES: raise ValueError('Input exceeds 100 MiB')
        digest=hashlib.sha256(data).hexdigest()
        prepared.append((path,data,digest,suffix))
    library=root/'.assimilis-library';private_dir(library)
    assets=library/'assets';private_dir(assets)
    lock=os.open(library/'.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    try:
        fcntl.flock(lock,fcntl.LOCK_EX)
        index=library/'index.json'
        if index.is_symlink(): raise ValueError('Symlinked index refused')
        current=json.loads(index.read_text()) if index.exists() else {'version':1,'items':[]}
        if current.get('version')!=1 or not isinstance(current.get('items'),list): raise ValueError('Invalid Library index')
        rows={r['id']:r for r in current['items']}
        published=[]
        for path,data,digest,suffix in prepared:
            filename=digest+suffix
            target=assets/filename
            if target.is_symlink(): raise ValueError('Symlinked asset refused')
            atomic(target,data)
            label=title or re.sub(r'^\d+[-_ ]*','',path.stem).replace('-',' ').replace('_',' ').upper()
            row={'id':digest,'title':label,'filename':path.name,'path':'.assimilis-library/assets/'+filename,
                 'mime':TYPES[suffix],'bytes':len(data),'sha256':digest,'published_at':time.time()}
            rows[digest]=row;published.append(row)
        if len(rows)>500: raise ValueError('Library limit reached (500 files)')
        atomic(index,(json.dumps({'version':1,'items':list(rows.values())},indent=2)+'\n').encode())
        return published
    finally: os.close(lock)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    commands=parser.add_subparsers(dest='command',required=True)
    add=commands.add_parser('publish',help='Publish explicitly selected finished files')
    add.add_argument('--workspace',default=os.getcwd())
    add.add_argument('--title')
    add.add_argument('files',nargs='+')
    args=parser.parse_args()
    try:
        rows=publish(args.workspace,args.files,args.title)
        print(json.dumps({'published':len(rows),'files':[{'id':r['id'],'filename':r['filename']} for r in rows]}))
    except (ValueError,OSError,KeyError,TypeError) as e:
        print('Production: '+str(e),file=sys.stderr);return 1
    return 0
if __name__=='__main__':sys.exit(main())
