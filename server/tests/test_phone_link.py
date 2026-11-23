"""DAOP 6.4: the phone link's guardrails, enforced in the core (api/phone_link.py).

The test plays the phone with the same crypto the app will use: it pairs with an offer it "scanned", approves on the
phone, switches capabilities on in its own settings, opens the sealed commands and answers them.
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api import phone_link as pl  # noqa: E402
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey  # noqa: E402


class Phone:
    """What the phone app does, in a few lines."""

    def __init__(self, offer):
        self.offer = offer
        self.key = X25519PrivateKey.generate()
        self.public = pl._public(self.key)
        self.bearer = f"aphp_{offer['offer']}.{offer['secret']}"
        self.token = ''
        self.id = ''

    def pair(self, approved=True):
        out, status = pl.handle({'op': 'pair_complete', 'approved_on_phone': approved, 'phone_key': pl._b64(self.public),
                                 'platform': 'android'}, bearer=self.bearer)
        if status == 200:
            self.token, self.id = out['token'], out['phone']
        return out, status

    @property
    def aes(self):
        return pl.pair_key(self.key, pl._unb64(self.offer['core_key']), self.offer['offer'])

    def call(self, op, **body):
        return pl.handle({'op': op, **body}, bearer=self.token)

    def inbox(self):
        out, _ = self.call('poll')
        return out, [(m['id'], pl.open_sealed(self.aes, self.id, m['id'], m['box'])) for m in out['messages']]

    def answer(self, mid, state, op='result'):
        return self.call(op, id=mid, box=pl.seal(self.aes, self.id, mid, {'state': state, 'output': 'ok'}))


def owner(op, **body):
    return pl.handle({'op': op, **body}, owner=True)


class PhoneLinkTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        patcher = mock.patch.dict(os.environ, {'ASSIMILIS_PHONE_LINK_DIR': tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)

    def paired(self):
        phone = Phone(owner('offer', label="Darnell's phone")[0])
        self.assertEqual(phone.pair()[1], 200)
        return phone

    def test_pairing_is_approved_on_the_phone_works_once_and_shows_one_check_code(self):
        offer = owner('offer')[0]
        phone = Phone(offer)
        self.assertTrue(pl.bearer_ok(phone.bearer))
        self.assertFalse(pl.bearer_ok('aphp_of-0000000000000000.' + 'x' * 30))
        self.assertEqual(phone.pair(approved=False)[1], 400)                     # not approved on the phone
        out, status = phone.pair()
        self.assertEqual(status, 200)
        self.assertEqual(out['check_code'], pl.check_code(pl._unb64(offer['core_key']), phone.public))
        self.assertTrue(out['token'].startswith('aphn_'))
        self.assertEqual(Phone(offer).pair()[1], 403)                            # an offer works once
        self.assertNotEqual(owner('pair_complete', approved_on_phone=True)[1], 200)   # the World can't pair a phone
        stale = Phone(owner('offer')[0])
        with mock.patch.object(pl, '_now', return_value=pl._now() + pl.OFFER_SECONDS + 1):
            self.assertEqual(stale.pair()[1], 403)                               # 10 minutes, then gone
        stored = json.loads((self.dir / 'phones.json').read_text())
        self.assertNotIn(out['token'], json.dumps(stored))                       # only its hash is kept
        self.assertEqual((self.dir / 'phones.json').stat().st_mode & 0o777, 0o600)

    def test_an_unpaired_or_unknown_device_is_refused(self):
        self.assertEqual(pl.handle({'op': 'poll'}, bearer='aphn_' + 'x' * 40)[1], 401)
        self.assertEqual(pl.handle({'op': 'act'})[1], 401)                       # no owner, no token
        phone = self.paired()
        self.assertEqual(phone.call('act', phone=phone.id, capability='sms', action='read_sms')[1], 403)  # owner ops
        self.assertEqual(pl.handle({'op': 'poll'}, bearer=phone.bearer)[1], 403)  # the pairing bearer only pairs

    def test_every_capability_is_off_until_the_phone_switches_it_on(self):
        phone = self.paired()
        self.assertEqual(owner('list')[0]['phones'][0]['caps'], {c: False for c in pl.CAPABILITIES})
        self.assertEqual(owner('act', phone=phone.id, capability='sms', action='read_sms')[1], 403)
        self.assertEqual(owner('caps', phone=phone.id, caps={'sms': True})[1], 400)   # the World can't switch on
        phone.call('caps', caps={'sms': True, 'notifications': True, 'made_up': True})
        self.assertEqual(owner('act', phone=phone.id, capability='sms', action='read_sms')[1], 200)
        owner('cap_off', phone=phone.id, capability='sms')                       # the World can switch off
        self.assertEqual(owner('act', phone=phone.id, capability='sms', action='read_sms')[1], 403)
        self.assertEqual(owner('act', phone=phone.id, capability='notifications', action='read_recent')[1], 200)
        self.assertNotIn('made_up', owner('list')[0]['phones'][0]['caps'])

    def test_commands_are_end_to_end_encrypted(self):
        phone = self.paired()
        phone.call('caps', caps={'sms': True})
        owner('act', phone=phone.id, capability='sms', action='send_sms', args={'to': '+15550100', 'text': 'On my way'},
              summary='Text +15550100: On my way')
        disk = (self.dir / 'waiting.json').read_text()
        self.assertNotIn('+15550100', disk)
        self.assertNotIn('On my way', disk)
        _, inbox = phone.inbox()
        self.assertEqual(inbox[0][1]['args'], {'to': '+15550100', 'text': 'On my way'})
        mid = inbox[0][0]
        forged = pl.seal(b'\0' * 32, phone.id, mid, {'state': 'done'})
        self.assertEqual(phone.call('result', id=mid, box=forged)[1], 400)       # a wrong key can't answer
        other = self.paired()
        self.assertEqual(other.answer(mid, 'declined')[1], 403)                  # nor another phone
        phone.answer(mid, 'confirmed', op='confirm')                             # a send needs the owner's yes
        phone.call('result', id=mid, box=pl.seal(phone.aes, phone.id, mid, {'state': 'done', 'output': 'Sent to Sam'}))
        self.assertNotIn('Sent to Sam', (self.dir / 'results.json').read_text())   # results are sealed too
        self.assertEqual(owner('result_get', id=mid)[0]['output'], 'Sent to Sam')

    def test_high_risk_actions_wait_for_the_owner_on_the_phone(self):
        phone = self.paired()
        phone.call('caps', caps={c: True for c in pl.CAPABILITIES})
        for cap, action in (('sms', 'send_sms'), ('calls', 'call'), ('files', 'delete_file'), ('apps', 'post'),
                            ('apps', 'pay')):
            out = owner('act', phone=phone.id, capability=cap, action=action, confirm=False, mode='auto',
                        full_auto=True)[0]
            self.assertTrue(out['confirm'], action)                              # nothing the caller sends lowers it
        self.assertFalse(owner('act', phone=phone.id, capability='location', action='where_am_i')[0]['confirm'])
        for action in ('sendsms', 'reply_email', 'share_photo', 'buy_item', 'remove_contact', 'uninstall_app'):
            self.assertTrue(pl.needs_confirm(action), action)                   # any part of the name
        for action in ('read_sms', 'read_recent', 'list_events', 'where_am_i', 'open_app'):
            self.assertFalse(pl.needs_confirm(action), action)
        _, inbox = phone.inbox()
        mid, payload = inbox[0]
        self.assertTrue(payload['confirm'])
        self.assertEqual(phone.answer(mid, 'done')[1], 409)                      # not without the yes
        self.assertEqual(phone.answer(mid, 'confirmed', op='confirm')[1], 200)
        self.assertEqual(phone.answer(mid, 'done')[1], 200)
        self.assertEqual(owner('result_get', id=mid)[0]['state'], 'done')
        declined = inbox[1][0]
        phone.answer(declined, 'declined')
        self.assertEqual(owner('result_get', id=declined)[0]['state'], 'declined')
        self.assertNotIn(declined, [m for m, _ in phone.inbox()[1]])

    def test_full_auto_on_the_phone_is_off_until_the_phone_switches_it_on_with_its_access_notice(self):
        phone = self.paired()
        phone.call('caps', caps={'sms': True, 'files': True})
        self.assertFalse(owner('list')[0]['phones'][0]['full_auto'])            # off when paired
        self.assertEqual(owner('full_auto', phone=phone.id, on=True)[1], 400)     # the World can't switch it on
        self.assertEqual(phone.call('full_auto', on=True)[1], 409)               # not without the access notice
        self.assertEqual(phone.call('full_auto', on='yes', notice=True)[0], {'full_auto': False})   # only a real yes
        self.assertEqual(phone.call('full_auto', on=True, notice=True)[0], {'full_auto': True})
        out = owner('act', phone=phone.id, capability='sms', action='send_sms', args={'text': 'hi'})[0]
        self.assertEqual((out['confirm'], out['high_risk'], out['full_auto']), (False, True, True))
        poll, inbox = phone.inbox()
        self.assertEqual((poll['full_auto'], poll['show_access_notice']), (True, True))
        mid, payload = inbox[0]
        self.assertEqual((payload['confirm'], payload['high_risk'], payload['full_auto']), (False, True, True))
        self.assertEqual(phone.answer(mid, 'done')[1], 200)                      # it runs without the phone's yes
        raw = (self.dir / 'audit.jsonl').read_text()
        self.assertIn("high-risk, run by the phone's Full Auto", raw)            # and is still logged as high-risk
        self.assertIn('full_auto.on', raw)
        self.assertFalse(owner('act', phone=phone.id, capability='sms', action='read_sms')[0]['high_risk'])
        # The World can switch it off; the yes is back.
        self.assertEqual(owner('full_auto_off', phone=phone.id)[0], {'phone': phone.id, 'full_auto': False})
        self.assertTrue(owner('act', phone=phone.id, capability='files', action='delete_file')[0]['confirm'])
        # The kill switch switches it off, and turning the agent back on doesn't bring it back.
        phone.call('full_auto', on=True, notice=True)
        owner('kill', phone=phone.id)
        self.assertEqual(phone.call('full_auto', on=True, notice=True)[1], 423)  # not while stopped
        self.assertEqual(phone.inbox()[0]['full_auto'], False)
        phone.call('resume')
        self.assertTrue(owner('act', phone=phone.id, capability='sms', action='send_sms')[0]['confirm'])
        # The phone can switch it off itself, without the notice.
        phone.call('full_auto', on=True, notice=True)
        self.assertEqual(phone.call('full_auto', on=False)[0], {'full_auto': False})
        self.assertIn('full_auto.off', (self.dir / 'audit.jsonl').read_text())
        # A desktop can't touch it, and unpairing ends it.
        self.assertEqual(pl.handle({'op': 'full_auto_off', 'phone': phone.id}, device={'name': 'PC'})[1], 403)
        phone.call('full_auto', on=True, notice=True)
        owner('revoke', phone=phone.id)
        self.assertFalse(json.loads((self.dir / 'phones.json').read_text())[phone.id]['full_auto'])

    def test_the_kill_switch_cuts_access_at_once_and_only_the_phone_turns_it_back_on(self):
        phone = self.paired()
        phone.call('caps', caps={'location': True})
        mid = owner('act', phone=phone.id, capability='location', action='where_am_i')[0]['id']
        self.assertEqual(owner('kill', phone='all')[1], 200)
        out, inbox = phone.inbox()
        self.assertEqual((out['killed'], inbox), (True, []))                    # waiting actions are dropped
        self.assertEqual(owner('result_get', id=mid)[0]['state'], 'stopped')
        self.assertEqual(owner('act', phone=phone.id, capability='location', action='where_am_i')[1], 423)
        self.assertEqual(owner('resume', phone=phone.id)[1], 400)               # the World can't undo it
        self.assertEqual(phone.call('resume')[0], {'killed': False})
        self.assertEqual(owner('act', phone=phone.id, capability='location', action='where_am_i')[1], 200)
        phone.call('kill')                                                       # the phone's own switch
        self.assertEqual(owner('act', phone=phone.id, capability='location', action='where_am_i')[1], 423)

    def test_a_linked_desktop_can_stop_phones_and_nothing_else(self):
        phone = self.paired()
        phone.call('caps', caps={'location': True})
        desk = {'name': 'Home PC', 'device': 'pc-home'}
        for op in ('act', 'list', 'offer', 'revoke', 'cap_off', 'audit', 'resume', 'poll'):
            self.assertEqual(pl.handle({'op': op, 'phone': phone.id, 'capability': 'location', 'action': 'where_am_i'},
                                       device=desk)[1], 403, op)
        self.assertEqual(pl.handle({'op': 'kill', 'phone': 'all'}, device=desk)[0], {'killed': [phone.id]})
        self.assertEqual(owner('act', phone=phone.id, capability='location', action='where_am_i')[1], 423)
        self.assertIn('desktop (Home PC)', (self.dir / 'audit.jsonl').read_text())

    def test_revoking_a_token_ends_the_pairing(self):
        phone = self.paired()
        owner('revoke', phone=phone.id)
        self.assertEqual(phone.call('poll')[1], 401)
        self.assertFalse(pl.bearer_ok(phone.token))
        self.assertEqual(owner('act', phone=phone.id, capability='sms', action='read_sms')[1], 404)

    def test_every_step_is_audited_without_secrets(self):
        phone = self.paired()
        phone.call('caps', caps={'sms': True})
        owner('act', phone=phone.id, capability='calls', action='call')
        owner('act', phone=phone.id, capability='sms', action='send_sms', args={'text': 'secret words'})
        owner('kill', phone=phone.id)
        phone.call('resume')
        events = [e['event'] for e in owner('audit')[0]['entries']]
        for want in ('pair.offer', 'pair', 'caps', 'act.refused', 'act', 'kill', 'resume'):
            self.assertIn(want, events)
        raw = (self.dir / 'audit.jsonl').read_text()
        self.assertNotIn(phone.token, raw)
        self.assertNotIn(phone.offer['secret'], raw)
        self.assertNotIn('secret words', raw)
        self.assertIn('needs the owner on the phone', raw)

    def test_the_server_lets_only_phone_bearers_reach_the_phone_link(self):
        auth = (ROOT / 'api' / 'auth.py').read_text(encoding='utf-8')
        block = auth[auth.index("if parsed.path == '/api/phone-link':"):auth.index('# Not authorized')]
        self.assertIn('phone_link.bearer_ok(raw_bearer)', block)
        routes = (ROOT / 'api' / 'routes.py').read_text(encoding='utf-8')
        route = routes[routes.index('if parsed.path == "/api/phone-link":'):routes.index('if parsed.path == "/api/episode-pilot":')]
        self.assertIn('owner=not bearer', route)                                 # a bearer never speaks for the owner
        self.assertIn('startswith(("aphn_", "aphp_"))', route)
        self.assertIn('phone_link.handle(body, device=desktop)', route)                # a desktop: stop only
        self.assertIn("device_link.verify_token(raw_bearer)", block)
        nginx = (ROOT / 'deployment' / 'nginx-site.conf').read_text(encoding='utf-8')
        loc = nginx[nginx.index('location = /assimilis-link/api/phone-link {'):]
        loc = loc[:loc.index('\n    }\n')]
        for want in ('limit_except POST', '^Bearer (aph[np]|adlk)_', 'limit_req zone=assimilis_device_link',
                     'proxy_set_header X-Assimilis-Owner "";', 'proxy_set_header Cookie "";'):
            self.assertIn(want, loc)


if __name__ == '__main__':
    unittest.main()
