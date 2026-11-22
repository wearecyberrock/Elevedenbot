"""Web chat on Chatwoot's own website SDK (copy-first, 2026-11-17): its files, the chat page it opens, and its tests.

The SDK is Chatwoot's code, unchanged except for where its imports point (webui/scripts/gen_chatwoot.mjs); the chat
page inside its iframe is ours (controlplane/webchat_frame.js) and speaks the SDK's messages.
"""
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import os
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'controlplane'))
sys.path.insert(0, str(ROOT / 'organelle/channels/wahgwan'))
from storage import Store  # noqa: E402
from api import Application  # noqa: E402
from hub import HubStore  # noqa: E402

VISITOR = 'Vis1tor_' + 'y' * 20
SDK = ROOT / 'controlplane' / 'webchat_sdk'
CHATWOOT = ROOT / 'components' / 'chatwoot'
NODE = shutil.which('node')


class ChatwootSdkTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.store = Store(Path(self.tmp.name) / 'acc', 'SHAKIRCREATOR')
        self.owner = self.store.create_user(self.store.developer(), {'username': 'shop-b', 'role': 'client', 'tenant_id': 'b', 'password': 'Disposable-fixture-password'})
        self.hub = HubStore(Path(self.tmp.name) / 'hub', self.store.user)
        self.app = Application(self.store, origin='https://fixture.invalid', hub=self.hub)
        self.account = self.hub.create_account({'id': self.owner['id']}, dict(label='Website', channel='webchat', connection_mode='native'))
        self.hub.create_bot({'id': self.owner['id']}, dict(label='Shop', account_id=self.account['id'], playbook='p'))
        self.base = '/v1/wahgwan/webchat/'

    def call(self, method, path, body=None, query='', origin=None):
        raw = json.dumps(body).encode() if body is not None else b''
        env = dict(REQUEST_METHOD=method, PATH_INFO=path, QUERY_STRING=query, HTTP_HOST='fixture.invalid', REMOTE_ADDR='203.0.113.20',
                   CONTENT_TYPE='application/json', CONTENT_LENGTH=str(len(raw)), **{'wsgi.input': io.BytesIO(raw)})
        if origin:
            env['HTTP_ORIGIN'] = origin
        out = []
        data = b''.join(self.app(env, lambda status, headers: out.append((int(status.split()[0]), dict(headers)))))
        return out[0][0], data, out[0][1]

    def origins(self, value):
        with self.hub._tx() as db:
            row = db.execute('SELECT data FROM accounts WHERE id=?', (self.account['id'],)).fetchone()
            db.execute('UPDATE accounts SET data=? WHERE id=?', (json.dumps(dict(json.loads(row[0]), webchat_origins=value)), self.account['id']))

    def page(self, query):
        st, body, h = self.call('GET', self.base + 'widget', query=query)
        text = body.decode()
        config = re.search(r'<script type="application/json" id="cw-config">(.*?)</script>', text)
        return st, text, h, (json.loads(config.group(1)) if config else None)

    # --- the SDK's own files ---

    def test_any_website_can_load_the_sdk_as_it_was_generated(self):
        made = json.loads((SDK / 'GENERATED.json').read_text(encoding='utf-8'))
        st, body, h = self.call('GET', self.base + 'sdk/' + made['entry'], origin='https://shop-b.example')
        self.assertEqual(st, 200)
        self.assertEqual(body, (SDK / made['entry']).read_bytes())
        self.assertEqual((h['Content-Type'], h['Access-Control-Allow-Origin'], h['Cross-Origin-Resource-Policy']),
                         ('text/javascript; charset=utf-8', '*', 'cross-origin'))
        self.assertIn(b'window.chatwootSDK = {', body)
        st, body, h = self.call('GET', self.base + 'audio/widget/ding.mp3')
        self.assertEqual((st, h['Content-Type']), (200, 'audio/mpeg'))
        self.assertEqual(body, (CHATWOOT / 'public/audio/widget/ding.mp3').read_bytes())     # Chatwoot's sound, unchanged

    def test_only_the_generated_files_are_served(self):
        for path in ('sdk/../api.py', 'sdk/GENERATED.json', 'sdk/chatwoot/widget/i18n/locale/en.json', 'sdk/nope.mjs',
                     'sdk/', 'audio/widget/other.mp3', 'sdk/chatwoot/sdk/IFrameHelper.js'):
            self.assertEqual(self.call('GET', self.base + path)[0], 404, path)

    @unittest.skipUnless(NODE, "Node isn't installed")
    def test_the_sdk_is_what_the_originals_give(self):
        made = json.loads((SDK / 'GENERATED.json').read_text(encoding='utf-8'))
        major = subprocess.run([NODE, '-p', "process.versions.node.split('.')[0]"], capture_output=True, text=True).stdout.strip()
        if major != made['node']:
            self.skipTest(f"Made with Node {made['node']}; this is Node {major}")
        done = subprocess.run([NODE, str(ROOT / 'webui/scripts/gen_chatwoot.mjs'), '--check'], capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stdout)
        sources = {name: json.loads((ROOT / 'components' / name / 'SOURCE.json').read_text(encoding='utf-8')) for name in ('chatwoot', 'js-cookie', 'color2k')}
        for name, source in sources.items():
            self.assertEqual(made['sources'][name]['commit'], source['commit'])
        self.assertEqual((sources['js-cookie']['tag'], sources['color2k']['tag']), ('v3.0.5', 'v2.0.3'))   # Chatwoot's lockfile
        self.assertFalse([p for p in CHATWOOT.rglob('*') if 'enterprise' in p.relative_to(CHATWOOT).parts])

    @unittest.skipUnless(NODE, "Node isn't installed")
    def test_chatwoots_own_tests_for_the_sdk_pass(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as out:
            gen = subprocess.run([NODE, str(ROOT / 'webui/scripts/gen_chatwoot.mjs'), '--tests', out], capture_output=True, text=True, timeout=60)
            self.assertEqual(gen.returncode, 0, gen.stderr)
            # The test files are named one by one: Node 22 refuses a folder here, and later Nodes take either.
            tests = sorted(str(p) for p in Path(out).glob('*.test.mjs'))
            self.assertTrue(tests, 'the generator wrote no tests')
            done = subprocess.run([NODE, '--test', *tests], capture_output=True, text=True, timeout=120, env={'PATH': '', 'TZ': 'UTC'})
        self.assertEqual(done.returncode, 0, done.stdout[-3000:])
        self.assertIn('ℹ pass 67', done.stdout)
        self.assertIn('ℹ fail 0', done.stdout)

    def test_the_page_speaks_the_sdks_messages(self):
        """Every event the chat page sends is one the SDK handles, and every one it takes is one the SDK sends."""
        helper = (CHATWOOT / 'app/javascript/sdk/IFrameHelper.js').read_text(encoding='utf-8')
        entry = (CHATWOOT / 'app/javascript/entrypoints/sdk.js').read_text(encoding='utf-8')
        events = helper[helper.index('  events: {'):helper.index('  pushEvent:')]
        handled = set(re.findall(r'^    ([A-Za-z]+)(?:: |\()', events, re.M))
        sent_by_sdk = set(re.findall(r"sendMessage\('([a-z-]+)'", helper + entry))
        frame = (ROOT / 'controlplane/webchat_frame.js').read_text(encoding='utf-8')
        sends = set(re.findall(r"send\('([A-Za-z]+)'", frame))
        takes = set(re.findall(r"m\.event === '([a-z-]+)'", frame))
        self.assertEqual(sends, {'loaded', 'setBubbleLabel', 'handleNotificationDot', 'playAudio', 'closeWindow'})
        self.assertLessEqual(sends, handled)
        self.assertEqual(takes, {'config-set', 'toggle-open', 'toggle-close-button', 'set-user', 'set-color-scheme'})
        self.assertLessEqual(takes, sent_by_sdk)
        self.assertIn("'chatwoot-widget:'", frame)
        self.assertIn("'chatwoot-widget:'", helper.replace('`chatwoot-widget:', "'chatwoot-widget:'"))
        self.assertIn('e.source !== window.parent', frame)          # it listens to the window that framed it only
        self.assertNotIn('innerHTML', frame)                         # text is only shown as text

    # --- the chat page ---

    def test_the_chat_page_uses_chatwoots_words_and_a_strict_policy(self):
        st, text, h, config = self.page('website_token=' + self.account['id'] + '&cw_conversation=' + VISITOR)
        self.assertEqual(st, 200)
        csp = h['Content-Security-Policy']
        self.assertIn("script-src 'self';", csp)
        self.assertNotIn('unsafe', csp)
        self.assertTrue(csp.endswith('frame-ancestors *'))           # no list: any website, as widget.js
        self.assertEqual(config['visitor'], VISITOR)
        self.assertEqual(config['account'], self.account['id'])
        words = json.loads((CHATWOOT / 'app/javascript/widget/i18n/locale/en.json').read_text(encoding='utf-8'))
        self.assertEqual((config['words']['label'], config['words']['placeholder']), (words['BUBBLE']['LABEL'], words['CHAT_PLACEHOLDER']))
        self.assertIn('<script src="frame.js"></script>', text)
        st, js, h = self.call('GET', self.base + 'frame.js')
        self.assertEqual((st, h['Cross-Origin-Resource-Policy']), (200, 'same-origin'))
        self.assertEqual(self.call('GET', self.base + 'frame.css')[0], 200)

    def test_only_listed_websites_may_show_the_page(self):
        self.origins(['https://shop-b.example', 'https://www.shop-b.example:8443'])
        csp = self.page('website_token=' + self.account['id'])[2]['Content-Security-Policy']
        self.assertTrue(csp.endswith('frame-ancestors https://shop-b.example https://www.shop-b.example:8443'))
        self.origins(['javascript:alert(1)', "https://x.example; script-src *"])
        csp = self.page('website_token=' + self.account['id'])[2]['Content-Security-Policy']
        self.assertTrue(csp.endswith("frame-ancestors 'none'"))        # a list of only bad entries allows none, never any

    def test_bad_links_show_nothing(self):
        st, text, h, config = self.page('website_token=' + self.account['id'] + '&cw_conversation=short')
        self.assertEqual((st, config['visitor']), (200, ''))           # a bad visitor id is dropped: the page makes one
        self.assertEqual(self.page('website_token=nope')[0], 404)
        self.assertEqual(self.page('website_token=<x>')[0], 404)
        self.assertEqual(self.page('website_token=' + self.account['id'] + '&admin=1')[0], 400)
        self.assertEqual(self.page('')[0], 404)

    def test_the_config_cannot_close_its_script(self):
        st, text, h, config = self.page('website_token=' + self.account['id'])
        block = re.search(r'id="cw-config">(.*?)</script>', text).group(1)
        self.assertNotIn('<', block)
        self.assertEqual(config['color'], '#3d8c6e')

    def test_the_page_can_talk_to_the_inbox_when_websites_are_limited(self):
        self.origins(['https://shop-b.example'])
        url = self.base + self.account['id'] + '/messages'
        st, body, _ = self.call('POST', url, {'visitor': VISITOR, 'text': 'Open late?', 'client_id': 'msg10001', 'name': 'Ada'},
                                origin='https://fixture.invalid')    # the chat page, served from this server
        self.assertEqual((st, json.loads(body)['stored']), (200, True))
        self.assertEqual(self.call('POST', url, {'visitor': VISITOR, 'text': 'x', 'client_id': 'msg10002'}, origin='https://evil.example')[0], 403)
        st, body, _ = self.call('GET', url, query='visitor=' + VISITOR)
        self.assertEqual([m['text'] for m in json.loads(body)['messages']], ['Open late?'])

    def test_the_world_gives_chatwoots_embed_code(self):
        notes = (ROOT / 'webui/static/assimilis-notes.js').read_text(encoding='utf-8')
        made = json.loads((SDK / 'GENERATED.json').read_text(encoding='utf-8'))
        self.assertIn('g.src=BASE_URL+"/sdk/' + made['entry'] + '";', notes)
        self.assertIn('window.chatwootSDK.run({', notes)
        original = (CHATWOOT / 'app/models/channel/web_widget.rb').read_text(encoding='utf-8')
        self.assertIn('window.chatwootSDK.run({', original)            # the shape is Chatwoot's own


if __name__ == '__main__':
    unittest.main()
