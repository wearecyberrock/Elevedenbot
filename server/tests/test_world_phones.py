"""DAOP 6.4: the World's phone panel and its one-tap stop.

The panel shows each paired phone with its check code and the capabilities its owner switched on. The World can
switch one off but has no button to switch one on, it can stop the agent but not turn it back on, and a chip above
the prompt bar stops every phone in one tap while any phone gives the agent access.
"""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / 'server' / 'static'
WORLD_JS = (STATIC / 'assimilis-notes.js').read_text(encoding='utf-8')

SCRIPT = r"""
const src = require('fs').readFileSync(process.argv[1], 'utf8');
const start = src.indexOf('  // ---- Phones (DAOP 6.4)');
const end = src.indexOf('  // ---- Usage and Full Auto', start);
globalThis.location = { origin: 'https://assimilis.example.com' };
globalThis.document = { addEventListener() {}, hidden: false, getElementById: () => null };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = new Function('assimilisApi', 'loadingHtml', 'escHtml', 'jsStr', 'svgIcon', 'renderMeter',
  src.slice(start, end) + '\nreturn { phonesHtml, pairCode, phonesWithAccess, set: (p, o) => { settingsPhones = p; phoneOffer = o; } };')(
  async () => ({}), () => 'loading', esc, esc, () => '<svg></svg>', () => {});
const caps = (on) => Object.fromEntries(['notifications', 'sms', 'calls', 'calendar', 'contacts', 'apps', 'tap_type', 'location', 'files', 'photos'].map((c) => [c, on.includes(c)]));
const out = {};
out.loading = api.phonesHtml();
api.set({ phones: [] }, null);
out.none = api.phonesHtml();
api.set({ phones: [
  { id: 'ph-aaaaaaaaaaaa', label: 'My <Android>', platform: 'android', check_code: '042917', killed: false, revoked: false, caps: caps(['sms', 'location']) },
  { id: 'ph-bbbbbbbbbbbb', label: 'Old phone', platform: 'ios', check_code: '111111', killed: false, revoked: true, caps: caps([]) },
] }, { offer: 'of-0123456789abcdef', secret: 's3cret_value_long_enough', core_key: 'AAAA', label: 'Work phone' });
out.live = api.phonesHtml();
out.access = api.phonesWithAccess().map((p) => p.id);
out.code = api.pairCode({ offer: 'of-0123456789abcdef', secret: 's3cret', core_key: 'K-y_' });
api.set({ phones: [{ id: 'ph-aaaaaaaaaaaa', label: 'P', platform: 'android', check_code: '1', killed: true, revoked: false, caps: caps(['sms']) }] }, null);
out.killed = api.phonesHtml();
out.accessKilled = api.phonesWithAccess().length;
api.set({ phones: [{ id: 'ph-cccccccccccc', label: 'Full', platform: 'android', check_code: '2', killed: false, revoked: false, full_auto: true, caps: caps(['sms']) }] }, null);
out.full = api.phonesHtml();
api.set({ phones: [{ id: 'ph-cccccccccccc', label: 'Full', platform: 'android', check_code: '2', killed: true, revoked: false, full_auto: true, caps: caps(['sms']) }] }, null);
out.fullKilled = api.phonesHtml();
console.log(JSON.stringify(out));
"""


@unittest.skipUnless(shutil.which('node'), 'node is not installed')
class WorldPhonePanelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        run = subprocess.run(['node', '-e', SCRIPT, str(STATIC / 'assimilis-notes.js')], capture_output=True,
                             text=True, timeout=60)
        if run.returncode:
            raise AssertionError(run.stderr)
        cls.out = json.loads(run.stdout.strip().splitlines()[-1])

    def test_an_empty_world_offers_pairing_and_no_stop(self):
        self.assertEqual(self.out['loading'], 'loading')
        self.assertIn('No phone is paired.', self.out['none'])
        self.assertIn('AssimilisWorld.pairPhone(this)', self.out['none'])
        self.assertNotIn('stopPhones', self.out['none'])
        self.assertIn('nothing can act on a phone', self.out['none'])

    def test_a_paired_phone_shows_its_check_code_and_can_only_be_switched_off(self):
        html = self.out['live']
        self.assertIn('check code <b>042917</b>', html)
        self.assertIn('My &lt;Android&gt;', html)                                      # escaped
        self.assertNotIn('Old phone', html)                                           # unpaired phones are gone
        self.assertIn("AssimilisWorld.phoneCapOff('ph-aaaaaaaaaaaa','sms')", html)
        self.assertIn("AssimilisWorld.phoneCapOff('ph-aaaaaaaaaaaa','location')", html)
        self.assertNotIn("'calls'", html)                                             # only what is on is listed
        self.assertNotRegex(html, r'capOn|cap_on|switch on</button>')                 # no way to switch one on
        self.assertIn('AssimilisWorld.stopPhones()', html)
        self.assertIn("AssimilisWorld.stopPhone('ph-aaaaaaaaaaaa')", html)
        self.assertIn("AssimilisWorld.revokePhone('ph-aaaaaaaaaaaa')", html)
        self.assertEqual(self.out['access'], ['ph-aaaaaaaaaaaa'])

    def test_the_pairing_code_is_shown_once_with_its_limits(self):
        html = self.out['live']
        self.assertIn('works once, for 10 minutes', html)
        self.assertIn('id="awPairCode"', html)
        code = self.out['code']
        self.assertTrue(code.startswith('assimilis-pair:?v=1&offer=of-0123456789abcdef&secret=s3cret&key=K-y_'), code)
        self.assertIn('server=https%3A%2F%2Fassimilis.example.com%2Fassimilis-link', code)

    def test_a_stopped_phone_can_only_be_turned_back_on_from_the_phone(self):
        html = self.out['killed']
        self.assertIn('Only the phone can turn it back on.', html)
        self.assertIn(' disabled>Stop the agent on every phone', html)
        self.assertNotIn("stopPhone('ph-", html)
        self.assertNotRegex(html, r'(?i)resume|turn (it )?back on</button>')
        self.assertEqual(self.out['accessKilled'], 0)


    def test_a_phones_own_full_auto_is_shown_and_can_only_be_switched_off_here(self):
        html = self.out['full']
        self.assertIn('Full Auto is on, on this phone.', html)
        self.assertIn('The phone still shows that the agent has access, and every action is logged.', html)
        self.assertIn("AssimilisWorld.phoneFullAutoOff('ph-cccccccccccc')", html)
        self.assertNotRegex(html, r'(?i)phoneFullAutoOn|full_auto_on|switch full auto on</button>')   # never on here
        self.assertNotIn('phoneFullAutoOff', self.out['live'])                         # only when it is on
        self.assertNotIn('phoneFullAutoOff', self.out['fullKilled'])                   # a stopped phone has none
        self.assertIn('unless you switch Full Auto on at the phone itself', self.out['none'])


class WorldPhoneWiringTests(unittest.TestCase):
    def test_the_chip_above_the_prompt_bar_stops_every_phone_in_one_tap(self):
        start = WORLD_JS.index('  function renderMeter() {')
        meter = WORLD_JS[start:WORLD_JS.index('\n  }\n', start)]
        self.assertIn('phonesWithAccess().length ?', meter)
        self.assertIn('class="phonelink"', meter)
        self.assertIn('onclick="AssimilisWorld.stopPhones()"', meter)
        self.assertIn('el.innerHTML = phone + fa + meter;', meter)

    def test_the_methods_call_only_the_owner_ops_the_core_allows(self):
        for name, op in (('stopPhones()', "op: 'kill', phone: 'all'"), ('stopPhone(id)', "op: 'kill', phone: id"),
                         ('revokePhone(id)', "op: 'revoke', phone: id"), ('pairPhone(form)', "op: 'offer', label"),
                         ('phoneCapOff(id, cap)', "op: 'cap_off', phone: id, capability: cap"),
                         ('phoneFullAutoOff(id)', "op: 'full_auto_off', phone: id")):
            start = WORLD_JS.index('    async ' + name + ' {')
            self.assertIn(op, WORLD_JS[start:WORLD_JS.index('\n    },\n', start)], name)
        self.assertNotIn("op: 'resume'", WORLD_JS)                                    # the World never resumes
        self.assertIn('<section id="set-phones"><h3>Phones', WORLD_JS)
        css = (STATIC / 'assimilis-notes.css').read_text(encoding='utf-8')
        chip = css[css.index('.aw-cmd-meter .phonelink {'):]
        self.assertIn('var(--as-danger)', chip[:chip.index('}')])                     # colours from the tokens


if __name__ == '__main__':
    unittest.main()
