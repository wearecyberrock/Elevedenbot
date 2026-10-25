"""Verify the reduced offline fixture's retained licenses/provenance as data.

This is not legal approval, distribution approval or a security scan. It never
imports wheel code. Frozen originals remain unchanged; release review must bind
this source and its input reports. No network/download or package execution.
"""
import hashlib
import json
from pathlib import Path
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parent
STATE = Path('/root/.local/state/assimilis-build/wahgwan')


def require_notice(path, digest):
    path = Path(path)
    if path.is_symlink() or not path.is_file():
        raise RuntimeError('missing or linked notice: '+str(path))
    with path.open('rb') as source:
        actual = hashlib.file_digest(source, 'sha256').hexdigest()
    if actual != digest:
        raise RuntimeError('notice/artifact drift: '+str(path))
    return actual


def verify():
    from reduced_dependencies import EXCLUSIONS, verify_tree
    from reduced_rootfs import excluded, inventory, verify_tar, ROOTFS_SHA256
    from verify_tenant_turn import preflight
    _, original_counts = preflight()
    deps = STATE/'03-quarantine/deps-reduced-text'
    binding = verify_tree(ROOT/'sealed-deps-quarantine', deps)
    wheels = json.loads((ROOT/'dependency-license-inventory.json').read_text())['packages']
    packages, native, required_notices = [], set(), set()
    for item in wheels:
        wheel = ROOT/'wheelhouse-quarantine'/item['wheel']
        require_notice(wheel, item['wheel_sha256'])
        with zipfile.ZipFile(wheel) as archive:
            metadata = [n for n in archive.namelist() if n.endswith('.dist-info/METADATA')]
            if len(metadata) != 1:
                raise RuntimeError('ambiguous wheel metadata')
            distribution = metadata[0].split('/')[0]
            if distribution in EXCLUSIONS:
                continue
            if not (item.get('license_expression') or item.get('license_field') or item.get('license_classifiers')):
                raise RuntimeError('unknown retained wheel license')
            candidates = item['archive_license_notice_candidates']
            if not candidates:
                raise RuntimeError('missing retained wheel notice')
            for notice in candidates:
                if hashlib.sha256(archive.read(notice['path'])).hexdigest() != notice['sha256']:
                    raise RuntimeError('wheel notice provenance drift')
                require_notice(deps/notice['path'], notice['sha256'])
            for name in archive.namelist():
                if name.endswith('/'):
                    continue
                target = deps/name
                if not target.is_file() or target.read_bytes() != archive.read(name):
                    raise RuntimeError('wheel byte provenance drift: '+name)
                if name.endswith('.so'):
                    native.add(name)
            packages.append(dict(name=item['name'], version=item['version'],
                wheel_sha256=item['wheel_sha256'], notices=len(candidates)))
    if len(packages) != len(list(deps.glob('*.dist-info'))):
        raise RuntimeError('unaccounted retained distribution')
    if native != {str(p.relative_to(deps)) for p in deps.rglob('*.so')}:
        raise RuntimeError('unaccounted native wheel')

    cargo = json.loads((STATE/'03-cargo-license-closure.json').read_text())
    supplement = json.loads((STATE/'03-supplemental-notices.json').read_text())
    supplemental = {r['component']:r for r in supplement['results']}
    cargo_by_purl = {r['purl']:r for r in cargo['results']}
    components, local = set(), set()
    for sbom in deps.rglob('*cyclonedx.json'):
        for component in json.loads(sbom.read_text())['components']:
            purl = component.get('purl','')
            if not component.get('licenses'):
                raise RuntimeError('unknown embedded component license')
            if purl == 'pkg:cargo/jiter@0.16.0?download_url=file://../jiter':
                # Local workspace crate belongs to the already byte-pinned jiter
                # wheel, declares MIT, and shares its retained original notice.
                if component['licenses'] != [{'expression':'MIT'}]:
                    raise RuntimeError('local jiter license drift')
                local.add(purl)
                continue
            record = cargo_by_purl[purl]
            hashes = [h['content'] for h in component['hashes'] if h['alg']=='SHA-256']
            if hashes != [record['expected_sha256']]:
                raise RuntimeError('embedded source hash drift')
            name, version = component['name'], component['version']
            source = STATE/'03-license-quarantine/cargo'/(name+'-'+version)/'source.crate'
            require_notice(source, hashes[0])
            notices = record['notices']
            if purl == 'pkg:cargo/wit-bindgen-rt@0.39.0':
                extra = supplemental['wit-bindgen-rt@0.39.0']
                with tarfile.open(source) as archive:
                    vcs = json.load(archive.extractfile('wit-bindgen-rt-0.39.0/.cargo_vcs_info.json'))
                if vcs['git']['sha1'] != extra['source_vcs_commit']:
                    raise RuntimeError('supplemental notice VCS drift')
                notices = extra['notices']
            if not notices:
                raise RuntimeError('missing embedded notice')
            for notice in notices:
                required_notices.add(require_notice(notice['path'], notice['sha256']))
            components.add(purl)

    python = json.loads((STATE/'03-python-byte-linkage.json').read_text())
    require_notice(STATE/'03-license-quarantine/cpython-full.tar.zst', python['upstream_full_sha256'])
    if not python['python_executable_matches'] or not python['python_shared_library_matches']:
        raise RuntimeError('unbound Python executable')
    if any(not excluded(name) for name in python['differences']+python['frozen_files_not_in_full']):
        raise RuntimeError('unbound retained Python file')
    for name, digest in python['notices_sha256'].items():
        require_notice(STATE/'03-license-quarantine/python-notices'/name, digest)
        if name.endswith('.txt'):
            required_notices.add(digest)
    for name in ('zstd','zlib-ng'):
        record = supplemental[name]
        require_notice(STATE/'03-license-quarantine'/(name+'-source.tar.gz'),record['expected_sha256'])
        for notice in record['notices']:
            required_notices.add(require_notice(notice['path'],notice['sha256']))
    ubuntu = json.loads((STATE/'03-ubuntu-native-linkage.json').read_text())
    for record in ubuntu['results']:
        require_notice(STATE/'03-license-quarantine'/(record['package']+'.deb'),record['sha256'])
        if not record['all_frozen_bytes_matched'] or len(record['matches']) != record['expected_files']:
            raise RuntimeError('unbound system library')
        for notice in record['notices']:
            required_notices.add(require_notice(notice['path'],notice['sha256']))
    for name in ('libgcc-s1-COPYRIGHT','GPL-3'):
        path = ROOT/'native-libs-quarantine'/name
        required_notices.add(hashlib.sha256(path.read_bytes()).hexdigest())

    rootfs = json.loads((STATE/'03-reduced-rootfs.json').read_text())
    original = ROOT/'probe-image/rootfs.tar'
    derived = STATE/'03-quarantine/rootfs-reduced-text.tar'
    require_notice(original,ROOTFS_SHA256)
    require_notice(derived,rootfs['derived_rootfs_sha256'])
    rootfs_check = verify_tar(original,derived,rootfs['notices_sha256'])
    if required_notices-set(rootfs['notices_sha256'].values()):
        raise RuntimeError('required supplemental notices absent from reduced rootfs')
    # Every retained non-Python rootfs file must bind the Ubuntu package report.
    system_hashes = {v['sha256'] for r in ubuntu['results'] for v in r['matches'].values()}
    for name, entry in inventory(derived).items():
        if name == 'probe.py' and entry['sha256'] == hashlib.sha256((ROOT/'containment_probe.py').read_bytes()).hexdigest():
            continue  # Retained first-party fixture, not a downloaded native library.
        if entry['type']=='0' and not name.startswith(('python/','licenses/')) and entry['sha256'] not in system_hashes:
            raise RuntimeError('unbound rootfs native file: '+name)
    report = dict(verified=True, promotion_approved=False, distribution_approved=False,
        scope='reduced tool-free text fixture only; not full communication/media dependencies',
        original_counts=original_counts, derived_binding=binding, wheel_packages=packages,
        retained_wheel_count=len(packages), native_wheel_files=len(native),
        embedded_cargo_sources=len(components), local_workspace_components=sorted(local),
        required_supplemental_notice_hashes=len(required_notices), rootfs=rootfs_check,
        rootfs_sha256=rootfs['derived_rootfs_sha256'], unresolved_license_identities=[],
        release_gates=['Independent security/license review of exact artifacts and reports',
            'Supply corresponding glibc/GCC source, relinking provisions and distribution notices before redistribution',
            'Excluded media/browser/cryptography dependencies require separate adoption before use'],
        evidence_sha256={name:hashlib.sha256((STATE/name).read_bytes()).hexdigest() for name in (
            '03-cargo-license-closure.json','03-supplemental-notices.json','03-python-byte-linkage.json',
            '03-python-full-provenance.json','03-ubuntu-native-linkage.json','03-reduced-rootfs.json')})
    return report


if __name__ == '__main__':
    report = verify()
    (STATE/'03-reduced-license-closure.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='wheel_packages'},indent=2))
