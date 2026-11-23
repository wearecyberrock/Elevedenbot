"""Build a no-network, no-RUN scratch image from already-local Python/libc.
Only writes below this directory; does not install packages or change upstream.
Docker image is a feasibility probe, not a distributable or ready Hermes release.
"""
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parent
BUNDLE = ROOT / "hermes-release"
SOURCE = Path('/opt/Elevedenbot/ElevEden Platform/eden-agent')
REVISION = '61675f1c0ccd9615934e2d88e585576c954752d5'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    engine = BUNDLE / 'hermes-agent'
    prefix = subprocess.check_output(['git', '-C', str(SOURCE), 'rev-parse', '--show-prefix'], text=True).strip()
    top = subprocess.check_output(['git', '-C', str(SOURCE), 'rev-parse', '--show-toplevel'], text=True).strip()
    archive = subprocess.check_output(['git', '-C', top, 'archive', REVISION, prefix])
    matched, mismatches, excluded, line_endings = [], [], [], []
    with tarfile.open(fileobj=io.BytesIO(archive)) as tf:
        for member in tf:
            if not member.isfile() or not member.name.startswith(prefix):
                continue
            name = member.name[len(prefix):]
            local = engine / name
            if not local.exists():
                excluded.append(name)
                continue
            stream = tf.extractfile(member)
            assert stream is not None
            original = stream.read()
            expected = hashlib.sha256(original).hexdigest()
            if (not local.is_symlink() and name.endswith('.ps1') and
                    local.read_bytes().replace(b'\r\n', b'\n') == original.replace(b'\r\n', b'\n') and
                    sha(local) != expected):
                line_endings.append({'file': name, 'git_sha256': expected, 'snapshot_sha256': sha(local)})
            elif local.is_symlink() or sha(local) != expected:
                mismatches.append(name)
            else:
                matched.append(name)
    if mismatches:
        raise RuntimeError(f'Snapshot does not match pinned commit: {mismatches}')
    # Every Python file used by import must be tracked, not an unrecorded injection.
    unknown_py = [str(p.relative_to(engine)) for p in engine.rglob('*.py')
                  if str(p.relative_to(engine)) not in set(matched)]
    if unknown_py:
        raise RuntimeError(f'Untracked Python source: {unknown_py}')
    (ROOT / 'engine-files.sha256.json').write_text(json.dumps(
        {name: sha(engine / name) for name in matched}, indent=2) + '\n')
    runtime = next((BUNDLE / 'tools').glob('python*'))
    executable = runtime / 'bin/python3.14'
    ldd = subprocess.check_output(['ldd', str(executable)], text=True)
    libraries = sorted(set(re.findall(r'(/[^\s()]+)', ldd)))
    out = ROOT / 'probe-image'
    out.mkdir(exist_ok=True)
    with tarfile.open(out / 'rootfs.tar', 'w') as tf:
        tf.add(runtime, arcname='python')
        for lib in libraries:
            # Dereference libc symlinks; archive the precise path the loader needs.
            p = Path(lib)
            info = tf.gettarinfo(str(p.resolve()), arcname=lib.lstrip('/'))
            with p.open('rb') as stream:
                tf.addfile(info, stream)
        tf.add('/usr/share/doc/libc6/copyright', arcname='licenses/glibc-copyright')
        tf.add(ROOT / 'containment_probe.py', arcname='probe.py')
        for directory in ['state', 'work', 'tmp', 'engine']:
            info = tarfile.TarInfo(directory)
            info.type = tarfile.DIRTYPE
            info.mode = 0o755
            tf.addfile(info)
    completed = subprocess.run(['docker', 'image', 'import', '--change', 'USER 65532:65532',
                                 '--change', 'WORKDIR /work', str(out / 'rootfs.tar')],
                                check=True, capture_output=True, text=True)
    image = completed.stdout.strip()
    provenance = {
        'status': 'containment-probe-only; Hermes core dependencies missing',
        'source_path': str(SOURCE), 'source_git_commit': REVISION,
        'snapshot': str(engine), 'verified_tracked_files': len(matched),
        'mismatches': mismatches, 'powershell_line_ending_changes': line_endings,
        'absent_from_snapshot': excluded,
        'engine_entrypoint_sha256': sha(engine / 'run_agent.py'),
        'uv_lock_sha256': sha(engine / 'uv.lock'), 'license_sha256': sha(engine / 'LICENSE'),
        'vendored_sha256': sha(engine / 'VENDORED.md'),
        'python_executable_sha256': sha(executable),
        'python_license': 'python/lib/python3.14/LICENSE.txt in rootfs.tar',
        'glibc_libraries': {p: sha(Path(p)) for p in libraries},
        'glibc_copyright': 'licenses/glibc-copyright in rootfs.tar',
        'rootfs_sha256': sha(out / 'rootfs.tar'), 'docker_image_id': image,
        'official_bundle_complete': (BUNDLE / 'manifest.json').exists(),
        'third_party_distribution_review': 'required before distribution; local probe only',
    }
    (ROOT / 'probe-provenance.json').write_text(json.dumps(provenance, indent=2) + '\n')
    print(json.dumps({k:v for k,v in provenance.items() if k not in ['absent_from_snapshot','glibc_libraries']}, indent=2))


if __name__ == '__main__':
    main()
