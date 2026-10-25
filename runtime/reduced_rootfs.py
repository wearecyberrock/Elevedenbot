"""New fixture rootfs: original bytes minus cached bytecode/Berkeley DB module.

No original tar/image is changed. Notice additions are independently hash-bound.
No download or build execution; Docker import has no RUN instruction.
"""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parent
STATE = Path('/root/.local/state/assimilis-build/wahgwan')
ROOTFS_SHA256 = 'e27e1925d206b4422c665f38705e40e9f1141ae30045ec51814384d9c6d01a21'


def excluded(name):
    return ('__pycache__' in Path(name).parts or name.endswith(('.pyc','.pyo'))
            or name == 'python/lib/python3.14/lib-dynload/_dbm.cpython-314-x86_64-linux-gnu.so')


def inventory(path):
    entries = {}
    with tarfile.open(path) as source:
        for member in source:
            name = member.name.rstrip('/')
            if name in entries or Path(name).is_absolute() or '..' in Path(name).parts:
                raise RuntimeError('unsafe rootfs member')
            if not (member.isfile() or member.isdir() or member.issym() or member.islnk()):
                raise RuntimeError('unsupported rootfs member')
            entries[name] = dict(type=member.type.decode(),mode=member.mode,link=member.linkname,
                sha256=hashlib.file_digest(source.extractfile(member),'sha256').hexdigest() if member.isfile() else None)
    return entries


def verify_tar(original, derived, notices):
    expected = {k:v for k,v in inventory(original).items() if not excluded(k)}
    for name, digest in notices.items():
        if not name.startswith('licenses/scoped-broker/') or name in expected or '..' in Path(name).parts:
            raise RuntimeError('invalid rootfs notice')
        expected[name] = dict(type='0', mode=0o444, link='', sha256=digest)
    actual = inventory(derived)
    if actual != expected:
        raise RuntimeError('reduced rootfs drift')
    return dict(retained_files=sum(v['type']=='0' for k,v in expected.items() if k not in notices),
                added_notices=len(notices), excluded_berkeley_db=True, excluded_cached_bytecode=True)


def stage():
    original = ROOT/'probe-image/rootfs.tar'
    assert hashlib.file_digest(original.open('rb'),'sha256').hexdigest() == ROOTFS_SHA256
    destination = STATE/'03-quarantine/rootfs-reduced-text.tar'
    manifest = STATE/'03-reduced-rootfs.json'
    # Retain every verified source notice; source archives stay quarantined, not
    # installed/executed. A distribution packager must also supply source offers.
    base = STATE/'03-license-quarantine'
    sources = [p for p in base.rglob('*.txt') if p.is_file() and p.name != 'pbs-downloads-source.txt']
    sources += [ROOT/'native-libs-quarantine'/n for n in ('libgcc-s1-COPYRIGHT','GPL-3')]
    notices = {}
    data = {}
    for source in sorted(sources):
        raw = source.read_bytes()
        if len(raw)>2000000:
            raise RuntimeError('oversized notice')
        # Content-addressed paths preserve all original texts without basename
        # collisions. The external inventory records original source filenames.
        digest = hashlib.sha256(raw).hexdigest()
        name = 'licenses/scoped-broker/'+digest+'.txt'
        notices[name] = digest
        data[name] = raw
    with tarfile.open(original) as source, tarfile.open(destination,'w') as output:
        for member in source:
            if not excluded(member.name):
                output.addfile(member,source.extractfile(member) if member.isfile() else None)
        for name, raw in data.items():
            member = tarfile.TarInfo(name)
            member.size, member.mode = len(raw), 0o444
            output.addfile(member,io.BytesIO(raw))
    verification = verify_tar(original,destination,notices)
    result = subprocess.run(['docker','image','import','--change','USER 65532:65532',
        '--change','WORKDIR /work',str(destination)],check=True,capture_output=True,text=True,timeout=120)
    image = result.stdout.strip()
    assert image.startswith('sha256:') and len(image)==71
    report = dict(promotion_approved=False,original_rootfs_sha256=ROOTFS_SHA256,
        derived_rootfs_sha256=hashlib.file_digest(destination.open('rb'),'sha256').hexdigest(),
        path=str(destination), docker_image_id=image, notices_sha256=notices,
        notice_sources=[str(p) for p in sources],verification=verification)
    manifest.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k not in ('notices_sha256','notice_sources')},indent=2))


if __name__ == '__main__':
    stage()
