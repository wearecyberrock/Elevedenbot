"""Data-only subtraction from frozen wheels; original artifacts never mutated.

Explicit exclusions apply only to tool-free text fixtures, not product parity.
Each retained byte is bound to the independently preflight-checked original.
"""
import csv
import hashlib
import json
from pathlib import Path
import shutil

EXCLUSIONS = {
    'resvg_py-0.4.0.dist-info': {'resvg_py','resvg_py-0.4.0.dist-info'},
    'pillow-12.3.0.dist-info': {'PIL','pillow.libs','pillow-12.3.0.dist-info'},
    'pillow_heif-1.6.0.dist-info': {'pillow_heif','pillow_heif.libs','pillow_heif-1.6.0.dist-info',
                                  '_pillow_heif.cpython-314-x86_64-linux-gnu.so'},
    'cryptography-50.0.1.dist-info': {'cryptography','cryptography-50.0.1.dist-info'},
    'cffi-2.1.1.dist-info': {'cffi','cffi-2.1.1.dist-info','_cffi_backend.cpython-314-x86_64-linux-gnu.so'},
    'fetch_use-0.4.0.dist-info': {'fetch_use','fetch_use-0.4.0.dist-info'},
    'firecrawl_anydoc-0.2.4.dist-info': {'anydoc','firecrawl_anydoc-0.2.4.dist-info'},
    'tqdm-4.70.0.dist-info': {'tqdm','tqdm-4.70.0.dist-info'},
    'nemo_relay-0.10.0.dist-info': {'nemo_relay','nemo_relay-0.10.0.dist-info','LICENSE'},
}


def retained(original, exclusions):
    baseline = json.loads((original/'.assimilis-dependency-hashes.json').read_text())['sha256']
    removed = set()
    for distribution, roots in exclusions.items():
        record = original/distribution/'RECORD'
        for row in csv.reader(record.read_text().splitlines()):
            name = row[0]
            relative = Path(name)
            if (relative.is_absolute() or '..' in relative.parts or name not in baseline
                    or relative.parts[0] not in roots):
                raise RuntimeError('unsafe exclusion RECORD')
            removed.add(name)
    for record in original.glob('*.dist-info/RECORD'):
        if record.parent.name not in exclusions:
            if any(row[0] in removed for row in csv.reader(record.read_text().splitlines())):
                raise RuntimeError('shared exclusion ownership')
    return {k:v for k,v in baseline.items() if k not in removed}, removed


def verify_tree(original, derived, exclusions=EXCLUSIONS):
    expected, removed = retained(original, exclusions)
    actual = {str(p.relative_to(derived)) for p in derived.rglob('*') if p.is_file()}
    if (any(p.is_symlink() for p in derived.rglob('*'))
            or actual-{'.assimilis-dependency-hashes.json'} != set(expected)):
        raise RuntimeError('reduced artifact file set')
    for name, want in expected.items():
        if hashlib.sha256((derived/name).read_bytes()).hexdigest() != want:
            raise RuntimeError('reduced artifact drift')
    return dict(files=len(expected), excluded_files=len(removed), excluded_distributions=sorted(exclusions))


def stage(original, derived):
    expected, _ = retained(original, EXCLUSIONS)
    if derived.exists():
        return verify_tree(original, derived)
    derived.mkdir(mode=0o700)
    for name in expected:
        target = derived/name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(original/name, target)
        target.chmod(0o444)
    (derived/'.assimilis-dependency-hashes.json').write_text(json.dumps({'sha256':expected}, indent=2)+'\n')
    (derived/'.assimilis-dependency-hashes.json').chmod(0o444)
    for path in derived.rglob('*'):
        if path.is_dir():
            path.chmod(0o555)
    derived.chmod(0o555)
    return verify_tree(original, derived)


if __name__ == '__main__':
    base = Path(__file__).resolve().parent
    destination = Path('/root/.local/state/assimilis-build/wahgwan/03-quarantine/deps-reduced-text')
    print(json.dumps(stage(base/'sealed-deps-quarantine', destination), indent=2))
