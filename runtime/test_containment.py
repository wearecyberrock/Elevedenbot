"""Exercise two disposable isolated workers. No keys, network, ports or host state."""
import hashlib
import json
from pathlib import Path
import subprocess
import uuid

ROOT = Path(__file__).resolve().parent


def main():
    manifest = json.loads((ROOT / 'probe-provenance.json').read_text())
    file_hashes = json.loads((ROOT / 'engine-files.sha256.json').read_text())
    engine = ROOT / 'hermes-release/hermes-agent'
    for name, expected in file_hashes.items():
        target = engine / name
        assert not target.is_symlink() and hashlib.sha256(target.read_bytes()).hexdigest() == expected, name
    actual_python = {str(p.relative_to(engine)) for p in engine.rglob('*.py')}
    assert actual_python <= set(file_hashes), 'Unrecorded Python file in engine'
    results = []
    for tenant in ('tenant-a', 'tenant-b'):
        name = 'assimilis-containment-' + uuid.uuid4().hex[:12]
        command = ['docker', 'create', '-i', '--name', name, '--pull=never',
                   '--network=none', '--read-only', '--user=65532:65532', '--init',
                   '--cap-drop=ALL', '--security-opt=no-new-privileges=true',
                   '--pids-limit=64', '--memory=256m', '--memory-swap=256m', '--cpus=0.5',
                   '--ulimit=nofile=256:256',
                   '--tmpfs=/state:rw,noexec,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700',
                   '--tmpfs=/work:rw,noexec,nosuid,nodev,size=16m,uid=65532,gid=65532,mode=0700',
                   '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,uid=65532,gid=65532,mode=0700',
                   '--mount', f'type=bind,src={ROOT}/hermes-release/hermes-agent,dst=/engine,readonly',
                   '--env=HOME=/state', '--env=HERMES_HOME=/state/hermes',
                   '--env=XDG_CACHE_HOME=/state/cache', '--env=XDG_CONFIG_HOME=/state/config',
                   '--env=TMPDIR=/tmp', '--env=PYTHONDONTWRITEBYTECODE=1',
                   '--env=PYTHONUNBUFFERED=1',
                   manifest['docker_image_id'], '/python/bin/python3.14', '-B', '/probe.py']
        subprocess.run(command, check=True, capture_output=True, text=True)
        try:
            config = json.loads(subprocess.check_output(['docker', 'inspect', name], text=True))[0]
            host = config['HostConfig']
            assert host['NetworkMode'] == 'none' and host['ReadonlyRootfs']
            assert not host['Privileged'] and not host.get('PortBindings')
            assert len(config['Mounts']) == 1 and not config['Mounts'][0]['RW']
            assert host['PidMode'] != 'host' and host['IpcMode'] != 'host'
            assert host['CapDrop'] == ['ALL']
            assert config['Config']['User'] == '65532:65532'
            assert all(not v.startswith('OPENAI_API_KEY=') for v in config['Config']['Env'])
            request = {'tenant': tenant, 'fixture_key': 'not-a-real-key-fixture',
                       'entrypoint_sha256': manifest['engine_entrypoint_sha256']}
            completed = subprocess.run(['docker', 'start', '-ai', name],
                                       input=json.dumps(request), capture_output=True, text=True, timeout=45)
            state = json.loads(subprocess.check_output(['docker', 'inspect', name], text=True))[0]['State']
            stdout_lines = completed.stdout.splitlines()
            result: dict = json.loads(stdout_lines[-1]) if stdout_lines else {'error': completed.stderr}
            result['tenant'] = tenant
            result['container_exit_code'] = state['ExitCode']
            result['oom_killed'] = state['OOMKilled']
            result['docker_configuration_verified'] = True
            results.append(result)
        finally:
            subprocess.run(['docker', 'rm', '-f', name], check=True, capture_output=True)
    report = {'purpose': 'containment and import feasibility; no inference performed',
              'image': manifest['docker_image_id'], 'workers': results,
              'passed': all(r.get('containment_passed') and r['container_exit_code'] == 0 for r in results)}
    (ROOT / 'containment-results.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))
    if not report['passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
