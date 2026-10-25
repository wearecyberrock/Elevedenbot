"""Offline quarantine wheel extraction. Run against real wheels only in a sandbox.
No setup hooks, entrypoints, .pth processing or package imports are performed.
"""
import hashlib
import json
import os
from pathlib import Path,PurePosixPath
import stat
import sys
import zipfile

LIMIT=256*1024*1024

def unpack_verified(source,records,destination):
    source=Path(source);destination=Path(destination)
    files=[];total=0
    # Preflight every archive before any destination mutation.
    for record in records:
        name=record['filename']
        if Path(name).name!=name:raise ValueError('Invalid wheel filename')
        path=source/name
        if path.is_symlink() or hashlib.sha256(path.read_bytes()).hexdigest()!=record['sha256']:raise ValueError('Changed wheel artifact')
        with zipfile.ZipFile(path) as archive:
            for info in archive.infolist():
                parts=PurePosixPath(info.filename).parts;mode=info.external_attr>>16
                if not parts or info.filename.startswith('/') or '\\' in info.filename or '..' in parts or '\x00' in info.filename or stat.S_ISLNK(mode):raise ValueError('Unsafe wheel path')
                if any(part.endswith('.data') for part in parts) or info.filename.endswith('.pth'):raise ValueError('Wheel requires separately reviewed installation behavior')
                if info.is_dir():continue
                if stat.S_IFMT(mode) not in (0,stat.S_IFREG):raise ValueError('Unsupported wheel member type')
                total+=info.file_size
                if total>LIMIT or info.file_size>64*1024*1024:raise ValueError('Wheel extraction resource limit')
                files.append((path,info.filename,mode))
    destination.mkdir(parents=True,exist_ok=True)
    if any(p.is_symlink() for p in (destination,*destination.parents)):raise ValueError('Symlinked extraction destination')
    written={}
    for path,name,mode in files:
        target=destination.joinpath(*PurePosixPath(name).parts)
        if any(p.is_symlink() for p in (target,*target.parents)):raise ValueError('Symlinked output path')
        target.parent.mkdir(parents=True,exist_ok=True)
        with zipfile.ZipFile(path) as archive:data=archive.read(name)
        digest=hashlib.sha256(data).hexdigest()
        if target.exists():
            if target.read_bytes()!=data:raise ValueError('Wheel output collision')
        else:
            with target.open('xb') as output:output.write(data)
            target.chmod(0o755 if mode&0o111 else 0o644)
        written[str(target.relative_to(destination))]=digest
    return {'files':len(written),'bytes':total,'sha256':written}

if __name__=='__main__':
    # Container-only fixed mount contract: callers cannot choose arbitrary host paths.
    report=unpack_verified('/wheels',json.load(sys.stdin)['wheels'],'/deps')
    Path('/deps/.assimilis-dependency-hashes.json').write_text(json.dumps(report,sort_keys=True))
    print(json.dumps({'files':report['files'],'bytes':report['bytes'],'package_code_executed':False}))
