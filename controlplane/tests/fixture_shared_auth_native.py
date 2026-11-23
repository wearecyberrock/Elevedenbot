"""Synthetic-only native auth persistence fixture; run in a private-network sandbox.

Mount a disposable home at /audit/home and this repository at /audit/source.
Never points at or accesses the real owner auth store.
"""
import json
import os
from pathlib import Path
import sys

if os.environ.get('ASSIMILIS_AUTH_FIXTURE') != '1':
    raise SystemExit('Isolated fixture opt-in required')

sys.path.insert(0, '/audit/source/controlplane')
sys.path.insert(0, '/opt/assimilis/runtime/hermes-release/hermes-agent')
from shared_auth_persistence import atomic_save, install, make_server

home = Path('/audit/home')
endpoint = Path('/audit/socket/auth.sock')
if Path(os.environ['HERMES_HOME']) != home:
    raise SystemExit('Fixture home required')

if sys.argv[1] == 'writer':
    with make_server(endpoint, lambda store: atomic_save(store, home / 'auth.json')) as server:
        server.serve_forever()
elif sys.argv[1] == 'reader':
    from hermes_cli import auth
    assert auth._auth_file_path() == home / 'auth.json'
    original_save = auth._save_auth_store
    try:
        original_save({'providers': {'fixture': {}}})
    except OSError as error:
        assert error.errno == 30
    else:
        raise AssertionError('Baseline must be read-only')
    install(auth, endpoint)
    with auth._auth_store_lock():
        store = auth._load_auth_store()
        store['providers']['fixture'] = {'access_token': 'synthetic-only-not-a-credential'}
        assert auth._save_auth_store(store) == home / 'auth.json'
    assert auth._load_auth_store()['providers']['fixture']['access_token'] == 'synthetic-only-not-a-credential'
    assert (home / 'auth.json').stat().st_mode & 0o777 == 0o600
    for target in (home / 'config.yaml', home / 'memories/MEMORY.md', home / 'unrelated-new-file'):
        try:
            target.write_text('must not be written')
        except OSError as error:
            assert error.errno == 30
        else:
            raise AssertionError('Unrelated owner state became writable')
    print(json.dumps({'native_locked_save': 'passed', 'baseline_read_only': 'confirmed', 'config_memory_and_new_file_writes': 'denied', 'auth_mode': '0600', 'fixture_only': True, 'provider_calls': 0}))
else:
    raise SystemExit('Unknown fixture role')
