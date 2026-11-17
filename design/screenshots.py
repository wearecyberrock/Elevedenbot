#!/usr/bin/env python3
"""The design system's screenshot set (DAOP 8.8; docs/DESIGN-SYSTEM.md, Screenshots).

    python3 design/screenshots.py            # every shot
    python3 design/screenshots.py world-dark # just these

It serves this checkout's webui/ itself, on a free port on 127.0.0.1, with the few paths the VPS maps differently
(/devices, the sign-in page and its /assimilis-brand/ files, and the desktop app's pages under /desktop/). Each shot is
taken by the Chrome already on this Mac, headless, in a fresh throwaway profile, never the user's own.

* Nothing leaves the machine. The pages' API calls get a 404, so each screen shows its empty, signed-out state, with
  no one's data in it. The devices page alone gets an invented sample list (SAMPLE_DEVICES), so its list shows.
* Each page is shown in a frame of the shot's size, on a small start page that sets any settings first (the World's
  light theme) and holds its own load event back for the shot's wait. Headless Chrome shoots when the page has
  loaded, and the World needs a few seconds more to finish its start-up.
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

# name, width, height, path, settings (localStorage), wait (ms). The World starts up, then fills its sidebar.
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


def start_page(query):
    """/__start?src=…&w=…&h=…&ms=…&ls=<json>: sets the settings, shows the page in a w×h frame, and holds the load
    event back for ms (an image the server answers late)."""
    q = urllib.parse.parse_qs(query)
    src = q.get('src', ['/'])[0]
    if not src.startswith('/') or src.startswith('//'):
        src = '/'
    w, h, ms = (int(q.get(k, ['0'])[0] or 0) for k in ('w', 'h', 'ms'))
    settings = urllib.parse.quote(q.get('ls', ['{}'])[0])
    return ('<!doctype html><meta charset="utf-8">'
            '<body style="margin:0;padding:1px 0 0 1px;background:#000">'
            '<script>try{var s=JSON.parse(decodeURIComponent("%s"));'
            'Object.keys(s).forEach(function(k){localStorage.setItem(k,s[k])})}catch(e){}</script>'
            '<iframe src="%s" style="width:%dpx;height:%dpx;border:0;display:block"></iframe>'
            '<img src="/__wait?ms=%d" alt="" style="position:absolute;left:0;top:0;width:1px;height:1px;opacity:0">'
            % (settings, html.escape(src), w, h, ms))


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass                                  # Chrome closing mid-request (a broken pipe) isn't worth a traceback


class Handler(SimpleHTTPRequestHandler):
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
        return super().do_GET()

    def translate_path(self, path):
        p = urllib.parse.unquote(urllib.parse.urlsplit(path).path)
        if p in ALIASES:
            return str(ALIASES[p])
        folder, name = p.rsplit('/', 1)
        if folder + '/' in FOLDERS and name not in ('', '.', '..'):
            return str(FOLDERS[folder + '/'] / name)
        return super().translate_path(path)


def shoot(base, name, width, height, path, settings, wait_ms):
    url = base + '/__start?' + urllib.parse.urlencode(
        {'src': path, 'w': width, 'h': height, 'ms': wait_ms, 'ls': json.dumps(settings)})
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
