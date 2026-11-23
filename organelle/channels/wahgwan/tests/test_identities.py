"""Bot identities: each line's bot can be the normal assistant, a marketer, sales, customer service,
a receptionist, a natural human-sounding voice or a custom soul; honesty rules always apply."""
import os
from pathlib import Path
import re
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from engine import identities
from hub import HubStore

ROOT = Path(__file__).resolve().parents[4]


class IdentityTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        users = {'owner': dict(id='owner', role='client', tenant_id='one', enabled=True)}
        self.store = HubStore(Path(self.tmp.name) / 'hub', users.get, has_credential=lambda u, p: False)
        self.owner = {'id': 'owner'}
        account = self.store.create_account(self.owner, dict(label='Phone 1', channel='whatsapp', connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Shop', account_id=account['id'], playbook='Rice J$400'))

    def test_existing_bots_are_the_normal_assistant(self):
        config = self.store.bot_config(self.owner, self.bot['id'])
        self.assertEqual((config['identity'], config['identity_name'], config['identity_soul']), ('assistant', '', ''))
        self.assertIn('helpful WhatsApp assistant', identities.prompt(config))

    def test_identity_is_saved_per_bot_and_validated(self):
        config = self.store.update_bot_settings(self.owner, self.bot['id'], dict(
            revision=0, identity='sales', identity_name='Kim', identity_soul='Mention free delivery in Kingston.'))
        self.assertEqual((config['identity'], config['identity_name']), ('sales', 'Kim'))
        for bad in (dict(identity='scammer'), dict(identity_name='x' * 61), dict(identity_soul=7), dict(identity_soul='x' * 8001)):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.store.update_bot_settings(self.owner, self.bot['id'], dict(revision=config['revision'], **bad))

    def test_prompt_has_name_soul_owner_words_and_honesty(self):
        text = identities.prompt(dict(identity='marketer', identity_name='Kim', identity_soul='We open at 8.'))
        self.assertIn('Your name is Kim.', text)
        self.assertIn('bring in new clients', text)
        self.assertIn('The owner adds: We open at 8.', text)
        self.assertIn('say honestly that you are the business\'s AI assistant', text)
        custom = identities.prompt(dict(identity='custom', identity_soul='You are a calm barber who loves football.'))
        self.assertIn('calm barber', custom)
        self.assertNotIn('The owner adds', custom)
        self.assertIn('helpful WhatsApp assistant', identities.prompt(dict(identity='custom')))   # empty custom falls back
        for key in identities.IDENTITIES:
            self.assertIn(identities.HONESTY, identities.prompt(dict(identity=key, identity_soul='x')))

    def test_web_settings_list_matches_the_server(self):
        js = (ROOT / 'server/deployment/wahgwan.js').read_text(encoding='utf-8')
        block = js[js.index('const BOT_IDENTITIES=['):js.index(']];', js.index('const BOT_IDENTITIES=['))]
        keys = re.findall(r"\['([a-z_]+)','", block)
        self.assertEqual(keys, list(identities.IDENTITIES))
        for key, label, summary in identities.choices():
            self.assertIn("'%s','%s','%s'" % (key, label, summary.replace("'", "\\'")), block)
        self.assertIn('identity:identity.value', js)


if __name__ == '__main__':
    unittest.main()
