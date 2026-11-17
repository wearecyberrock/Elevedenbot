"""Open Higgsfield's own app, working on this server: the stand-in for Higgsfield's platform.

The app sends every run to "the platform" (src/generation/platform.ts). api/open_higgsfield/platform.py answers the
same calls from this server's studio. One test runs the ORIGINAL client (platform.ts and credentials.ts, types
erased, nothing else changed) and the original mapper (to-platform.ts) against it over HTTP.
"""
import json
import shutil
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

import pytest  # noqa: E402

from api import open_higgsfield as ohf, world_studio  # noqa: E402
from api.open_higgsfield import platform  # noqa: E402

SRC = REPO.parent / 'components' / 'open-higgsfield' / 'src'
VENDOR = REPO / 'static' / 'vendor' / 'open-higgsfield' / 'open-higgsfield.js'


class Studio:
    """A stand-in for the studio's runs: no model is called. It refuses what the real studio refuses."""

    def __init__(self):
        self.started, self.state = [], {}

    def start(self, body):
        if not ohf.runs_here(body['model']):
            raise world_studio.StudioError(f"{ohf.get_model(body['model'])['label']} isn't on this server.")
        self.started.append(body)
        ids = [f'job-{len(self.started)}-{i}' for i in range(body.get('count') or 1)]
        for i in ids:
            self.state[i] = {'id': i, 'status': 'queued'}
        return {'ok': True, 'jobs': [dict(self.state[i]) for i in ids]}

    def jobs(self, ids):
        return {'jobs': [dict(self.state[i]) for i in ids]}

    def finish(self, url, status='done', error=''):
        for j in self.state.values():
            j.update({'status': status, **({'run': {'url': url}} if status == 'done' else {'error': error})})


@pytest.fixture
def studio(tmp_path, monkeypatch):
    monkeypatch.setenv('ASSIMILIS_STUDIO_DIR', str(tmp_path))
    s = Studio()
    monkeypatch.setattr(world_studio, 'start', s.start)
    monkeypatch.setattr(world_studio, 'jobs', s.jobs)
    platform._requests.clear()
    return s


def call(method, path, body=None, key=None):
    return platform.handle(method, path, {'Authorization': 'Key ' + (platform.key() if key is None else key)}, body)


def test_the_key_is_made_once_kept_private_and_required(studio, tmp_path):
    k = platform.key()
    assert k == platform.key() and len(k.split(':')) == 2
    f = tmp_path / 'open-higgsfield-platform-key.json'
    assert f.stat().st_mode & 0o777 == 0o600
    for bad in ('aa:bb', '', k[:-1]):
        assert call('GET', '/requests/req-0000000000000000/status', key=bad) == ({'detail': "This isn't this server's platform key"}, 401)
    assert platform.handle('POST', '/flux-2-pro', {}, {'prompt': 'x'})[1] == 401          # no key at all
    assert studio.started == []


def test_every_model_of_the_catalog_has_its_platform_paths_from_the_originals_mapper():
    assert set(platform.PATHS.values()) == {m['id'] for m in ohf.MODELS}
    assert platform.PATHS['kling-video/v3.0/pro/text-to-video'] == 'kling-3-pro'
    assert platform.PATHS['higgsfield-ai/soul/v2/standard'] == 'soul-2'
    out = subprocess.run(['node', str(REPO / 'scripts' / 'gen_open_higgsfield.mjs'), '--check'], capture_output=True, text=True)
    assert out.returncode == 0, out.stdout                                                # the generated files are current


def test_a_run_starts_in_the_studio_with_the_models_own_settings(studio):
    path = next(p for p, m in platform.PATHS.items() if m == 'kling-3-pro' and p.endswith('text-to-video'))
    out, status = call('POST', '/' + path, {'prompt': 'A red kite over a harbour', 'sound': 'on', 'duration': 5,
                                            'cfg_scale': 0.5, 'multi_shots': False, 'aspect_ratio': '16:9'})
    assert status == 200 and out['status'] == 'queued' and platform.REQUEST_RE.fullmatch(out['request_id'])
    assert out['status_url'] == f"/requests/{out['request_id']}/status"
    sent = studio.started[0]
    assert (sent['model'], sent['prompt'], sent['count']) == ('kling-3-pro', 'A red kite over a harbour', 1)
    assert sent['settings']['sound'] is True and sent['settings']['aspectRatio'] == '16:9' and sent['settings']['duration'] == 5
    assert set(sent['settings']) <= set(ohf.get_model('kling-3-pro')['settings'])       # only settings the model has


def test_the_status_follows_the_studios_jobs(studio, monkeypatch):
    path = next(p for p, m in platform.PATHS.items() if m == 'flux-2')
    rid = call('POST', '/' + path, {'prompt': 'A sample picture'})[0]['request_id']
    assert call('GET', f'/requests/{rid}/status')[0] == {'request_id': rid, 'status': 'queued'}
    for j in studio.state.values():
        j['status'] = 'running'
    assert call('GET', f'/requests/{rid}/status')[0]['status'] == 'in_progress'
    studio.finish('https://example.com/a.png')
    assert call('GET', f'/requests/{rid}/status')[0] == {'request_id': rid, 'status': 'completed',
                                                           'images': [{'url': 'https://example.com/a.png'}]}
    studio.finish('api/media?path=%2Ftmp%2Fa.png')                                        # a file on this server
    assert call('GET', f'/requests/{rid}/status')[0]['images'] == [{'url': '/assimilis/api/media?path=%2Ftmp%2Fa.png'}]
    monkeypatch.setenv('ASSIMILIS_WORLD_PUBLIC_BASE', '/')
    assert call('GET', f'/requests/{rid}/status')[0]['images'] == [{'url': '/api/media?path=%2Ftmp%2Fa.png'}]
    studio.finish('', 'failed', 'The backend failed (Timeout)')
    assert call('GET', f'/requests/{rid}/status')[0] == {'request_id': rid, 'status': 'failed', 'error': 'The backend failed (Timeout)'}
    studio.finish('', 'failed', 'Refused by the safety filter')
    assert call('GET', f'/requests/{rid}/status')[0]['status'] == 'nsfw'
    studio.finish('', 'canceled')
    assert call('GET', f'/requests/{rid}/status')[0]['status'] == 'canceled'


def test_a_video_run_answers_with_one_video(studio):
    path = next(p for p, m in platform.PATHS.items() if m == 'wan-3' and 'text' in p)
    rid = call('POST', '/' + path, {'prompt': 'Waves', 'duration': 5})[0]['request_id']
    studio.finish('https://example.com/v.mp4')
    assert call('GET', f'/requests/{rid}/status')[0] == {'request_id': rid, 'status': 'completed', 'video': {'url': 'https://example.com/v.mp4'}}


def failed_reason(path, body):
    """A run this server can't make is taken, then reported as failed with the reason (the app shows that)."""
    out, status = call('POST', '/' + path, body)
    assert status == 200 and out['status'] == 'queued'
    after, code = call('GET', f"/requests/{out['request_id']}/status")
    assert code == 200 and after['status'] == 'failed' and after['request_id'] == out['request_id']
    return after['error']


def test_what_this_server_cannot_do_fails_with_the_reason(studio):
    soul = next(p for p, m in platform.PATHS.items() if m == 'soul-2')
    assert "isn't on this server" in failed_reason(soul, {'prompt': 'x', 'batch_size': 4})    # 20 of the 38 models
    kling = next(p for p, m in platform.PATHS.items() if m == 'kling-3-pro' and 'image-to-video' in p)
    assert 'words only' in failed_reason(kling, {'prompt': 'x', 'image_url': 'https://example.com/start.png'})   # no media inputs yet
    assert call('POST', '/not/a/model', {'prompt': 'x'})[1] == 404
    assert call('POST', '/' + kling, 'not a body')[1] == 400
    assert call('GET', '/requests/req-ffffffffffffffff/status')[1] == 404
    assert call('GET', '/requests/../../etc/status')[1] == 404
    assert call('DELETE', '/requests/x/status')[1] == 404
    assert studio.started == []


def test_the_real_studio_refuses_a_model_that_is_not_on_this_server(tmp_path, monkeypatch):
    monkeypatch.setenv('ASSIMILIS_STUDIO_DIR', str(tmp_path))
    soul = next(p for p, m in platform.PATHS.items() if m == 'soul-2')
    assert "isn't on this server" in failed_reason(soul, {'prompt': 'A sample picture'})


class _Http(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _go(self, method):
        n = int(self.headers.get('Content-Length') or 0)
        body = json.loads(self.rfile.read(n) or b'{}') if n else None
        payload, status = platform.handle(method, self.path, self.headers, body)
        raw = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        self._go('GET')

    def do_POST(self):
        self._go('POST')


ORIGINAL_CLIENT = r'''
const { stripTypeScriptTypes } = require('node:module');
const fs = require('fs'), path = require('path');
const [src, vendor, base, key] = process.argv.slice(1);
const strip = (f) => stripTypeScriptTypes(fs.readFileSync(path.join(src, f), 'utf8'), { mode: 'strip' });
const cred = strip('generation/credentials.ts').replace(/^export /gm, '');
const plat = strip('generation/platform.ts').replace(/^import .*$/m, '').replace(/^export /gm, '');
console.info = () => {};                                   // the client logs each request
const mod = new Function(cred + '\n' + plat + '\nreturn { createPlatformClient };')();
const O = require(vendor);
const plane = (id, text) => ({ model: id, prompt: { text }, settings: O.parseSettings(O.getModel(id), {}), media: {} });
(async () => {
  const client = mod.createPlatformClient({ apiKey: key, baseUrl: base });
  const out = {};
  const a = O.toPlatform(plane('flux-2', 'A red kite over a harbour'));
  out.path = a.path;
  out.queued = await client.submit(a.path, a.body);
  out.status = await client.status(out.queued.requestId);
  const b = O.toPlatform(plane('soul-2', 'x'));
  out.refused = await client.status((await client.submit(b.path, b.body)).requestId);
  try { await mod.createPlatformClient({ apiKey: 'aa:bb', baseUrl: base }).status(out.queued.requestId); }
  catch (e) { out.badKey = { status: e.status, message: e.message }; }
  process.stdout.write(JSON.stringify(out));
})().catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
'''


@pytest.mark.skipif(not shutil.which('node'), reason='node is not installed')
def test_open_higgsfields_own_client_and_mapper_work_against_this_server(studio):
    server = ThreadingHTTPServer(('127.0.0.1', 0), _Http)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        studio.start_real = studio.start

        def start_and_finish(body):                          # the run is done by the time the client asks
            out = studio.start_real(body)
            studio.finish('https://example.com/kite.png')
            return out
        world_studio.start = start_and_finish
        run = subprocess.run(['node', '-e', ORIGINAL_CLIENT, str(SRC), str(VENDOR),
                              f'http://127.0.0.1:{server.server_address[1]}', platform.key()],
                             capture_output=True, text=True, timeout=60)
        assert run.returncode == 0, run.stderr
        out = json.loads(run.stdout)
    finally:
        server.shutdown()
        server.server_close()
    assert platform.PATHS[out['path']] == 'flux-2'
    assert out['queued']['status'] == 'queued' and out['queued']['statusUrl'].endswith('/status')
    assert out['status'] == {'status': 'completed', 'requestId': out['queued']['requestId'],
                             'images': [{'url': 'https://example.com/kite.png'}]}
    assert out['refused']['status'] == 'failed'
    assert "isn't on this server" in out['refused']['error']          # the app puts a failed run's reason on its tile
    assert out['badKey'] == {'status': 401, 'message': "This isn't this server's platform key"}
    assert studio.started[0]['model'] == 'flux-2' and studio.started[0]['prompt'] == 'A red kite over a harbour'


def test_the_route_is_public_only_by_key_and_the_studio_says_where_the_app_is(monkeypatch):
    auth = (REPO / 'api' / 'auth.py').read_text(encoding='utf-8')
    assert "parsed.path.startswith('/api/public/higgsfield/')" in auth
    routes = (REPO / 'api' / 'routes.py').read_text(encoding='utf-8')
    assert routes.count('ohf_platform.handle(') == 2                                    # GET and POST
    monkeypatch.setenv('ASSIMILIS_OPEN_HIGGSFIELD_PORT', '1')                           # nothing listens there
    assert platform.gui() == {'url': '/higgsfield', 'up': False, 'port': 1}


def test_the_card_opens_the_apps_own_screen_when_this_server_runs_it():
    js = (REPO / 'static' / 'assimilis-notes.js').read_text(encoding='utf-8')
    assert "own: (obj, spec) => (spec.id === 'open-higgsfield' && studioState && studioState.gui && studioState.gui.up" in js
    assert "if (own && obj.id === maximizedObjId && obj.plugOwn !== false) return plugOwnHtml(obj, spec, own);" in js
    own = js[js.index('function plugOwnHtml('):js.index('function buildPluginBodyHtml(')]
    assert 'sandbox' not in own.split('return `')[1]          # its own page behind the owner gate keeps its cookie and storage
    assert 'referrerpolicy="same-origin"' in own and 'Assimilis studio' in own and 'Own window' in own
    assert 'plugOwn(objId, on) {' in js


def test_the_deployment_runs_the_original_app_against_this_servers_studio():
    d = REPO / 'deployment' / 'assimilis-open-higgsfield'
    unit = (d / 'assimilis-open-higgsfield.service').read_text(encoding='utf-8')
    assert 'HF_API_BASE_URL=http://127.0.0.1:8790/api/public/higgsfield' in unit
    assert 'IPAddressAllow=localhost' in unit and 'IPAddressDeny=any' in unit           # it can reach nothing but this machine
    assert 'ListenStream=127.0.0.1:7466' in (d / 'assimilis-open-higgsfield.socket').read_text(encoding='utf-8')
    assert platform.gui()['port'] == 7466                                               # the port the World looks at
    nginx = (d / 'nginx-open-higgsfield.conf').read_text(encoding='utf-8')
    rules = '\n'.join(line for line in nginx.splitlines() if not line.lstrip().startswith('#'))
    assert 'auth_request /_assimilis_owner_check;' in rules and 'proxy_hide_header Set-Cookie;' in rules
    assert 'include /etc/nginx/snippets/assimilis-open-higgsfield-key.conf;' in rules
    assert 'api/public/higgsfield' not in rules                                         # the platform route is never published
    assert 'location ~ ^/higgsfield(/.*)?$ {' in rules and 'return 302' not in rules   # no redirect to fight Next's own
    install = (d / 'install.sh').read_text(encoding='utf-8')
    assert 'basePath: "/higgsfield"' in install and "rsync -a --delete --exclude node_modules --exclude .next" in install
    assert '0o600' in install                                                           # the key snippet is root's alone
    # The repo's copy of the original stays as it came: its config is still the empty one.
    assert 'basePath' not in (REPO.parent / 'components' / 'open-higgsfield' / 'next.config.ts').read_text(encoding='utf-8')
