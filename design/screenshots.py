#!/usr/bin/env python3
"""The design system's screenshot set (DAOP 8.8; docs/DESIGN-SYSTEM.md, Screenshots).

    python3 design/screenshots.py            # every shot
    python3 design/screenshots.py world-dark # just these

It serves this checkout's webui/ itself, on a free port on 127.0.0.1, with the few paths the VPS maps differently
(/devices, the sign-in page and its /assimilis-brand/ files, and the desktop app's pages under /desktop/). Each shot is
taken by the Chrome already on this Mac, headless, in a fresh throwaway profile, never the user's own.

* Nothing leaves the machine. The pages' API calls get a 404, so each screen shows its empty, signed-out state, with
  no one's data in it. The devices page alone gets an invented sample list (SAMPLE_DEVICES), so its list shows, and
  the Core's shots get invented sample answers (SAMPLE_*: a live map, memory stores, a snapshot, promises), so its
  nodes and readouts show. Each Core shot turns the samples on for itself only.
* Each page is shown in a frame of the shot's size, on a small start page that sets any settings first (the World's
  light theme) and holds its own load event back for the shot's wait. Headless Chrome shoots when the page has
  loaded, and the World needs a few seconds more to finish its start-up.
* A shot can carry steps the start page runs on the frame's own AssimilisWorld at set times (no eval, so the
  World's script policy is kept): go to a depth, set the Core's state or theme, show which nodes it is reading.
* The frame sits 1 px in from the corner, and sips crops the shot to it. Headless Chrome won't make a window narrower
  than about 500 px, and sips ignores a crop offset of 0,0 (it crops from the centre).
* Standard library only (plus Chrome and macOS's sips).
"""
import html
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEBUI = ROOT / 'webui'
DESKTOP = ROOT / 'components' / 'assimilis-desktop' / 'app'
OUT = ROOT / 'docs' / 'screenshots'
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
PHONE_W = 375

# name, width, height, path, settings (localStorage), wait (ms), and optionally {'samples': True, 'steps': [...]}.
# The World starts up, then fills its sidebar. Steps are [ms after the start page loads, action, argument].
CORE_UP = [[9000, 'depth', 'brain']]
CORE_STEPS = {
    'idle': CORE_UP,
    'thinking': CORE_UP + [[15500, 'state', 'thinking'], [15500, 'read', ['tools', 'memory', 'records']]],
    'amber': CORE_UP + [[12000, 'theme', 'amber']],
}
SHOTS = [
    ('components-dark', 1280, 2000, '/static/design-system.html', {}, 3000),
    ('components-light', 1280, 2000, '/static/design-system.html?theme=light', {}, 3000),
    ('components-phone', PHONE_W, 1600, '/static/design-system.html', {}, 3000),
    ('world-dark', 1440, 900, '/static/notes.html', {}, 15000),
    ('world-light', 1440, 900, '/static/notes.html', {'hermes-theme': 'light'}, 15000),
    ('world-phone', PHONE_W, 812, '/static/notes.html', {}, 15000),
    ('devices-dark', 1280, 900, '/devices', {}, 3000),
    ('devices-phone', PHONE_W, 812, '/devices', {}, 3000),
    ('signin-dark', 1280, 900, '/assimilis-login', {}, 3000),
    ('signin-phone', PHONE_W, 812, '/assimilis-login', {}, 3000),
    ('desktop-quick', 760, 560, '/desktop/quick.html', {}, 3000),
    ('core-idle', 1440, 900, '/static/notes.html', {}, 17000, {'samples': True, 'steps': CORE_STEPS['idle']}),
    ('core-thinking', 1440, 900, '/static/notes.html', {}, 17000, {'samples': True, 'steps': CORE_STEPS['thinking']}),
    ('core-amber', 1440, 900, '/static/notes.html', {}, 17000, {'samples': True, 'steps': CORE_STEPS['amber']}),
    ('core-phone', PHONE_W, 812, '/static/notes.html', {}, 17000, {'samples': True, 'steps': CORE_STEPS['idle']}),
]

# The VPS's own paths for these pages (webui/deployment/nginx-site.conf and api/routes.py).
ALIASES = {
    '/devices': WEBUI / 'static' / 'devices.html',
    '/assimilis-login': WEBUI / 'deployment' / 'login.html',
    '/assimilis-login.css': WEBUI / 'deployment' / 'login.css',
    '/assimilis-login.js': WEBUI / 'deployment' / 'login.js',
    '/assimilis-brand.css': WEBUI / 'deployment' / 'assimilis-brand.css',
}
FOLDERS = {
    '/assimilis-brand/': WEBUI / 'static' / 'brand',
    '/desktop/': DESKTOP,
    '/desktop/brand/': DESKTOP / 'brand',
}

# Invented, so the devices page shows its list rather than an error. No real device or server ID.
SAMPLE_DEVICES = {
    'available': True, 'server_id': 'SAMPLE0-SERVER0-NOT0REAL-0000000', 'two_way': False,
    'devices': [
        {'id': 'SAMPLE1-PHONE00-NOT0REAL-0000000', 'name': 'Sample phone', 'words': 'Connected · up to date'},
        {'id': 'SAMPLE2-LAPTOP0-NOT0REAL-0000000', 'name': 'Sample laptop', 'words': 'Last seen yesterday',
         'protected': True},
    ],
    'pending': [{'id': 'SAMPLE3-TABLET0-NOT0REAL-0000000', 'name': 'Sample tablet'}],
}

# Invented, for the Core's shots: a server of example parts, three example memory stores, a day's spend and three
# promises. No real server, store, spend or person.
SAMPLE_STORES = [{'store': 'example-notes', 'name': 'Example notes', 'count': 640},
                 {'store': 'example-clients', 'name': 'Example clients', 'count': 310},
                 {'store': 'example-howto', 'name': 'Example how-tos', 'count': 95}]


def sample_live_map():
    parts = [('web', 'Web app'), ('gateway', 'Gateway'), ('memory', 'Memory service'), ('jobs', 'Scheduled jobs')]
    nodes = [{'id': 'assimilis', 'label': 'Assimilis', 'state': 'ok', 'layer': 0}]
    for i, (key, label) in enumerate(parts):
        nodes.append({'id': key, 'label': label, 'state': 'active' if i == 1 else 'ok', 'layer': 1,
                      'parent': 'assimilis', 'summary': 'Example part'})
        for k in range(2):
            nodes.append({'id': f'{key}-{k}', 'label': f'{label} part {k + 1}', 'state': 'ok', 'layer': 2,
                          'parent': key, 'summary': 'Example'})
    return {'generated': time.time(), 'nodes': nodes, 'edges': [], 'mood': {'working': True}, 'recent': [],
            'hud': {'reported': len(nodes), 'healthy': len(nodes), 'working': 1, 'attention': 0, 'chats': 1,
                    'devices': 2, 'devices_ready': 2}}


def sample_snapshot():
    return {'at': time.time(), 'alerts': [], 'plan': [], 'security': {'available': False},
            'money': {'today': {'cost': 1.84, 'tokens': 412000, 'calls': 57},
                      'month': {'cost': 38.2, 'tokens': 9000000, 'calls': 1200}},
            'agents': {'full_auto': False, 'jobs': 3, 'jobs_on': 3, 'runs': []},
            'health': {'services': 6, 'services_up': 6, 'services_failed': [], 'devices': [], 'memory_pct': 48.0,
                       'disk_pct': 31.0, 'load': 0.62, 'cpus': 4},
            'deck': [{'id': 'example-1', 'name': 'Example digest', 'running': True}]}


def sample_promises():
    now = int(time.time())
    said = [('Call Sam', 3 * 3600), ('Send the invoice to Dana', 20 * 3600), ('Buy stamps', None)]
    return [{'id': f'pr-example{i}', 'text': text, 'due': now + due if due else None, 'created': now - 600,
             'source': 'chat', 'conv': 'Example chat', 'said': f"I'll {text[0].lower() + text[1:]}.", 'done': False,
             'done_at': None, 'reminded': None} for i, (text, due) in enumerate(said, 1)]


def start_page(query):
    """/__start?src=…&w=…&h=…&ms=…&ls=<json>&steps=<json>: sets the settings, shows the page in a w×h frame, runs the
    steps on the frame's AssimilisWorld, and holds the load event back for ms (an image the server answers late)."""
    q = urllib.parse.parse_qs(query)
    src = q.get('src', ['/'])[0]
    if not src.startswith('/') or src.startswith('//'):
        src = '/'
    w, h, ms = (int(q.get(k, ['0'])[0] or 0) for k in ('w', 'h', 'ms'))
    settings = urllib.parse.quote(q.get('ls', ['{}'])[0])
    steps = urllib.parse.quote(q.get('steps', ['[]'])[0])
    return ('<!doctype html><meta charset="utf-8">'
            '<body style="margin:0;padding:1px 0 0 1px;background:#000">'
            '<script>try{var s=JSON.parse(decodeURIComponent("%s"));'
            'Object.keys(s).forEach(function(k){localStorage.setItem(k,s[k])})}catch(e){}</script>'
            '<iframe src="%s" style="width:%dpx;height:%dpx;border:0;display:block"></iframe>'
            '<script>try{var f=document.querySelector("iframe"),steps=JSON.parse(decodeURIComponent("%s"));'
            'steps.forEach(function(s){setTimeout(function(){try{var W=f.contentWindow.AssimilisWorld,'
            'v=W.coreView&&W.coreView();if(s[1]==="depth")W.depth(s[2]);else if(s[1]==="theme")W.coreTheme(s[2]);'
            'else if(v&&s[1]==="state")v.setState(s[2]);else if(v&&s[1]==="read")v.reading(v.nodes().filter('
            'function(n){return s[2].indexOf(n.ring)>=0}).slice(0,8).map(function(n){return n.id}))}catch(e){}},s[0])})'
            '}catch(e){}</script>'
            '<img src="/__wait?ms=%d" alt="" style="position:absolute;left:0;top:0;width:1px;height:1px;opacity:0">'
            % (settings, html.escape(src), w, h, steps, ms))


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass                                  # Chrome closing mid-request (a broken pipe) isn't worth a traceback


class Handler(SimpleHTTPRequestHandler):
    samples = False                           # the Core's sample answers, on for its own shots only

    def log_message(self, *args):
        pass

    def reply(self, status, body=b'', kind='text/plain'):
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path == '/__start':
            return self.reply(200, start_page(parsed.query).encode(), 'text/html; charset=utf-8')
        if parsed.path == '/__wait':
            ms = urllib.parse.parse_qs(parsed.query).get('ms', ['0'])[0]
            time.sleep(min(int(ms) if ms.isdigit() else 0, 60000) / 1000)
            return self.reply(204)
        if parsed.path == '/api/assimilis/devices':
            return self.reply(200, json.dumps(SAMPLE_DEVICES).encode(), 'application/json')
        if parsed.path == '/api/assimilis/live-map' and self.samples:
            return self.reply(200, json.dumps(sample_live_map()).encode(), 'application/json')
        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlsplit(self.path)
        size = min(int(self.headers.get('Content-Length') or 0), 1 << 20)
        try:
            body = json.loads(self.rfile.read(size) or b'{}')
        except ValueError:
            body = {}
        op = body.get('op') if isinstance(body, dict) else None
        answer = None
        if self.samples and parsed.path == '/api/world/main':
            answer = sample_snapshot()
        elif self.samples and parsed.path == '/api/world/memory' and op == 'list':
            answer = {'stores': SAMPLE_STORES}
        elif self.samples and parsed.path == '/api/world/promises':
            answer = {'promises': sample_promises(), 'due': [], 'added': []}
        if answer is None:
            return self.reply(404, b'{}', 'application/json')
        return self.reply(200, json.dumps(answer).encode(), 'application/json')

    def translate_path(self, path):
        p = urllib.parse.unquote(urllib.parse.urlsplit(path).path)
        if p in ALIASES:
            return str(ALIASES[p])
        folder, name = p.rsplit('/', 1)
        if folder + '/' in FOLDERS and name not in ('', '.', '..'):
            return str(FOLDERS[folder + '/'] / name)
        return super().translate_path(path)


def shoot(base, name, width, height, path, settings, wait_ms, extra=None):
    extra = extra or {}
    Handler.samples = bool(extra.get('samples'))
    url = base + '/__start?' + urllib.parse.urlencode(
        {'src': path, 'w': width, 'h': height, 'ms': wait_ms, 'ls': json.dumps(settings),
         'steps': json.dumps(extra.get('steps') or [])})
    out = OUT / f'{name}.png'
    out.unlink(missing_ok=True)
    profile = tempfile.mkdtemp(prefix='assimilis-shot-')
    # Headless pages count as hidden, so Chrome would hold back their timers and animation frames (the World's
    # start-up screen would never leave) without the three --disable-…-throttling/backgrounding switches.
    proc = subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
                             '--no-default-browser-check', '--disable-background-timer-throttling',
                             '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
                             f'--user-data-dir={profile}', f'--window-size={max(width + 1, 500)},{height + 1}',
                             f'--timeout={wait_ms + 30000}', f'--screenshot={out}', url],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        # Chrome sometimes keeps running (or exits non-zero) after saving the shot, so the test is the file.
        deadline = time.monotonic() + wait_ms / 1000 + 90
        last = -1
        while proc.poll() is None and time.monotonic() < deadline:
            time.sleep(1)
            if out.is_file():
                if out.stat().st_size == last:
                    break
                last = out.stat().st_size
        if proc.poll() is None:
            time.sleep(3)
    finally:
        if proc.poll() is None:
            proc.kill()
        proc.wait()
        shutil.rmtree(profile, ignore_errors=True)
    if not out.is_file():
        raise SystemExit(f'Chrome saved no screenshot for {name}')
    subprocess.run(['sips', '--cropToHeightWidth', str(height), str(width), '--cropOffset', '1', '1', str(out)],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return out


def main(names):
    if not Path(CHROME).exists():
        sys.exit(f'Chrome not found at {CHROME} (set CHROME=…)')
    unknown = names - {s[0] for s in SHOTS}
    if unknown:
        sys.exit('No such shot: ' + ', '.join(sorted(unknown)))
    OUT.mkdir(parents=True, exist_ok=True)
    server = Server(('127.0.0.1', 0), partial(Handler, directory=str(WEBUI)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_address[1]}'
    try:
        for shot in SHOTS:
            if not names or shot[0] in names:
                print(shoot(base, *shot).relative_to(ROOT), flush=True)
    finally:
        server.shutdown()


if __name__ == '__main__':
    main(set(sys.argv[1:]))
