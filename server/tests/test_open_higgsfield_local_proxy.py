"""Open Higgsfield's own app on a computer that runs Assimilis by itself (the desktop app): the World's server passes
/higgsfield to the app on loopback and gives it its one cookie, this server's own platform key
(api/open_higgsfield/proxy.py). A stand-in app answers here; the real one was run on a Mac (ASSIMILIS.md).
"""
import io
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

import pytest  # noqa: E402

from api.open_higgsfield import platform, proxy  # noqa: E402

SEEN = []


class App(BaseHTTPRequestHandler):
    """A stand-in for the app: it records what reached it and tries to set a cookie."""

    def log_message(self, *a):
        pass

    def _go(self):
        n = int(self.headers.get('Content-Length') or 0)
        SEEN.append({'method': self.command, 'path': self.path, 'headers': {k.lower(): v for k, v in self.headers.items()},
                     'body': self.rfile.read(n).decode() if n else ''})
        body = b'<title>stand-in app</title>'
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.send_header('Set-Cookie', 'device=abc; Path=/')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = _go


class Handler:
    """What the World's server hands a route: the request line, headers and body, and a place to write the answer."""

    def __init__(self, method, path, headers=None, body=b''):
        self.command, self.path, self.rfile, self.wfile = method, path, io.BytesIO(body), io.BytesIO()
        self.headers = dict({'Host': '127.0.0.1:8941'}, **(headers or {}))
        if body:
            self.headers['Content-Length'] = str(len(body))
        self.status, self.sent = None, []

    def send_response(self, status):
        self.status = status

    def send_header(self, k, v):
        self.sent.append((k.lower(), v))

    def end_headers(self):
        pass


@pytest.fixture
def app(tmp_path, monkeypatch, allow_outbound_network):
    server = ThreadingHTTPServer(('127.0.0.1', 0), App)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv('ASSIMILIS_STUDIO_DIR', str(tmp_path))
    monkeypatch.setenv('ASSIMILIS_OPEN_HIGGSFIELD_PORT', str(server.server_address[1]))
    monkeypatch.setenv('ASSIMILIS_OPEN_HIGGSFIELD_PROXY', '1')
    SEEN.clear()
    yield server
    server.shutdown()
    server.server_close()


def test_a_page_reaches_the_app_with_its_key_and_nothing_of_the_worlds_sign_in(app):
    h = Handler('GET', '/higgsfield?tab=image', {'Cookie': 'assimilis_session=secret', 'Authorization': 'Bearer x',
                                                 'Accept-Encoding': 'gzip', 'Accept': 'text/html'})
    assert proxy.handle(h, 'GET') is True and h.status == 200
    got = SEEN[0]
    assert (got['method'], got['path']) == ('GET', '/higgsfield?tab=image')
    assert json.loads(unquote(got['headers']['cookie'].split('=', 1)[1])) == {'apiKey': platform.key()}
    assert 'assimilis_session' not in got['headers']['cookie'] and 'authorization' not in got['headers']
    assert got['headers']['host'] == '127.0.0.1:8941' and got['headers']['accept'] == 'text/html'
    sent = dict(h.sent)
    assert 'set-cookie' not in sent                                   # the app can't set cookies on the World's address
    assert [v for k, v in h.sent if k == 'x-frame-options'] == ['SAMEORIGIN']     # only the World's own card frames it
    assert h.wfile.getvalue() == b'<title>stand-in app</title>' and sent['content-length'] == '27'


def test_a_form_is_passed_on_with_its_body_and_origin(app):
    h = Handler('POST', '/higgsfield', {'Next-Action': 'abc', 'Origin': 'http://127.0.0.1:8941', 'Content-Type': 'text/plain'}, b'[{"x":1}]')
    assert proxy.handle(h, 'POST') and h.status == 200
    got = SEEN[0]
    assert got['body'] == '[{"x":1}]' and got['headers']['next-action'] == 'abc' and got['headers']['origin'] == 'http://127.0.0.1:8941'


def test_too_much_is_refused_and_a_missing_app_says_so(app, monkeypatch):
    big = Handler('POST', '/higgsfield', {'Content-Length': str(proxy.MAX_BODY + 1)})
    big.close_connection = False
    assert proxy.handle(big, 'POST') and big.status == 413 and SEEN == []
    monkeypatch.setenv('ASSIMILIS_OPEN_HIGGSFIELD_PORT', '1')        # nothing listens there
    gone = Handler('GET', '/higgsfield')
    assert proxy.handle(gone, 'GET') and gone.status == 502 and b"isn't answering" in gone.wfile.getvalue()


def test_it_is_off_unless_this_computer_runs_the_app(monkeypatch):
    monkeypatch.delenv('ASSIMILIS_OPEN_HIGGSFIELD_PROXY', raising=False)
    assert proxy.enabled() is False                                  # the VPS: nginx does this job there
    assert proxy.is_path('/higgsfield') and proxy.is_path('/higgsfield/_next/static/x.js') and proxy.is_path('/higgsfield?x=1')
    assert not proxy.is_path('/higgsfields') and not proxy.is_path('/api/higgsfield')
    routes = (REPO / 'api' / 'routes.py').read_text(encoding='utf-8')
    assert routes.count('if ohf_proxy.enabled():') == 2             # GET and POST, and only when it is on
    auth = (REPO / 'api' / 'auth.py').read_text(encoding='utf-8')
    assert "'/higgsfield" not in auth                                # not a public path: it sits behind the World's sign-in


def test_the_desktop_runtime_carries_the_app_and_starts_it():
    desk = REPO.parent / 'components' / 'assimilis-desktop'
    build = (desk / 'scripts' / 'build-runtime.sh').read_text(encoding='utf-8')
    assert 'basePath: "/higgsfield", output: "standalone"' in build and 'ASSIMILIS_SKIP_OPEN_HIGGSFIELD' in build
    assert 'cp -a "$OHF_BUILD/.next/standalone/." "$OUT/open-higgsfield/"' in build
    main = (desk / 'main.js').read_text(encoding='utf-8')
    assert "ohfProc = spawn(process.execPath, ['server.js']" in main     # this app's own Node: no Node install needed
    assert 'localServer.higgsfieldEnv(process.env, ohfPort, herePort)' in main and 'function stopHiggsfield()' in main
    # The repo's copy of the original is still as it came.
    assert 'standalone' not in (REPO.parent / 'components' / 'open-higgsfield' / 'next.config.ts').read_text(encoding='utf-8')
