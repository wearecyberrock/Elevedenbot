"""Legacy bot import: extract reads only, apply is idempotent and scoped."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT.parent / 'organelle/channels/wahgwan'))
import legacy_import
from hub import HubStore

NUMBER = '1876' + '5550101'


def fixture_bot(root):
    (root / 'knowledge').mkdir()
    (root / 'knowledge/playbook.md').write_text('Be warm. Sell the course.')
    (root / 'knowledge/business.md').write_text('Course: 25,000 JMD.')
    (root / 'knowledge/pending_lessons.md').write_text('- RULE: Always greet by name.\n')
    (root / 'contacts.json').write_text(json.dumps({'111222333': {'name': 'Ann', 'number': NUMBER},
                                                    '444555666': {'name': '', 'number': ''}}))
    (root / 'chat_memory.json').write_text(json.dumps({
        '111222333@lid': [{'role': 'user', 'time': 1700000000000, 'sender': 'customer', 'parts': [{'text': 'Price?'}]},
                          {'role': 'model', 'time': 1700000005000, 'sender': 'bot', 'parts': [{'text': '25,000 JMD'}]},
                          {'role': 'user', 'time': 1700000009000, 'sender': 'staff', 'parts': [{'text': 'Ann, call me'}]},
                          {'role': 'user', 'time': 1700000010000, 'parts': [{'text': ''}]}],
        '444555666@lid': [{'role': 'user', 'time': 1700000100, 'sender': 'customer', 'parts': [{'text': 'Hi'}]}],
        '120363000@g.us': [{'role': 'user', 'time': 1700000000000, 'parts': [{'text': 'group chatter'}]}]}))
    (root / 'knowledge/examples.md').write_text('Q: Price? A: 25,000 JMD.')
    (root / 'prompts').mkdir()
    (root / 'prompts/system_prompt.txt').write_text('You are the BURMONTE assistant.')
    shop = root / 'data/instances/island-kitchen'
    shop.mkdir(parents=True)
    (shop / 'config.json').write_text(json.dumps({'id': 'island-kitchen', 'label': 'Island Kitchen', 'playbook': 'Sell jerk chicken.'}))
    (shop / 'state.json').write_text(json.dumps({'profiles': {'18765550199@c.us': {'name': 'Bo'}}, 'chats': {
        '18765550199@c.us': [{'role': 'user', 'text': 'Open today?', 'at': 1700000200000},
                             {'role': 'assistant', 'text': 'Yes, till 9.', 'at': 1700000201000},
                             {'role': 'assistant', 'text': 'Bo, I will call', 'at': 1700000202000, 'sender': 'staff'}]}}))
    (shop / 'secrets.json').write_text('{"key": "not-a-real-key"}')
    (root / 'sessions/device_1').mkdir(parents=True)
    (root / 'sessions/device_1/auth').write_text('whatsapp login')


def digest(root):
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(root.rglob('*')) if p.is_file()}


class LegacyImportCliTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.source = Path(self.tmp.name) / 'old-bot'
        self.source.mkdir()
        fixture_bot(self.source)

    def test_extract_reads_only_and_maps_chats_contacts_and_learning(self):
        before = digest(self.source)
        bundle = legacy_import.extract(self.source)
        self.assertEqual(digest(self.source), before, 'source files are never changed')
        self.assertEqual(bundle['skipped_groups'], 1)
        self.assertIn('Be warm', bundle['playbook']); self.assertIn('25,000 JMD', bundle['playbook'])
        self.assertIn('Always greet by name', bundle['pending_lessons'])
        chats = {c['conversation_id']: c for c in bundle['conversations']}
        ann = chats['wa:+' + NUMBER]
        self.assertEqual((ann['address'], ann['name']), ('+' + NUMBER, 'Ann'))
        self.assertEqual([(e['role'], e['text'], e['at']) for e in ann['entries']],
                         [('customer', 'Price?', 1700000000.0), ('bot', '25,000 JMD', 1700000005.0), ('staff', 'Ann, call me', 1700000009.0)])
        unknown = chats['wa-lid:444555666']
        self.assertEqual((unknown['address'], unknown['name'], unknown['entries'][0]['at']), ('lid:444555666', None, 1700000100.0))

    def test_apply_creates_the_workspace_once_with_lessons_as_an_unapproved_draft(self):
        bundle = legacy_import.extract(self.source)
        hub_root = Path(self.tmp.name) / 'hub'
        first = legacy_import.apply(bundle, hub_root, tenant='burmonte', label='BURMONTE')
        second = legacy_import.apply(bundle, hub_root, tenant='burmonte', label='BURMONTE')
        self.assertEqual((first['messages_stored'], second['messages_stored'], second['messages_duplicate']), (4, 0, 4))
        self.assertEqual((first['draft_created'], second['draft_created']), (True, False))
        actor = {'id': 'owner'}
        hub = HubStore(hub_root, {'owner': dict(id='owner', role='client', tenant_id='burmonte', enabled=True)}.get)
        accounts, bots = hub.accounts(actor), hub.bots(actor)
        self.assertEqual(len(accounts), 1); self.assertEqual(len(bots), 1)
        self.assertEqual((accounts[0]['channel'], accounts[0]['connection_mode']), ('whatsapp', 'qr'))
        config = hub.bot_config(actor, bots[0]['id'])
        self.assertEqual((config['approved_version'], config['playbook_version']), (1, 2))
        self.assertNotIn('Always greet', config['approved_playbook'], 'pending lessons are not live')
        self.assertEqual(hub.customers(actor, {})['total'], 2)
        other = HubStore(hub_root, {'x': dict(id='x', role='client', tenant_id='other', enabled=True)}.get)
        self.assertEqual(other.accounts({'id': 'x'}), [], 'another tenant sees nothing')

    def test_extract_includes_business_bots_and_review_notes(self):
        bundle = legacy_import.extract(self.source)
        self.assertIn('Examples from the old bot', bundle['review_notes'])
        self.assertIn('System prompt from the old bot', bundle['review_notes'])
        shop = bundle['instances'][0]
        self.assertEqual((shop['id'], shop['label'], shop['playbook']), ('island-kitchen', 'Island Kitchen', 'Sell jerk chicken.'))
        chat = shop['conversations'][0]
        self.assertEqual((chat['address'], chat['name']), ('+18765550199', 'Bo'))
        self.assertEqual([e['role'] for e in chat['entries']], ['customer', 'bot', 'staff'])
        self.assertNotIn('not-a-real-key', json.dumps(bundle), 'business bot secrets never enter the bundle')

    def test_review_notes_are_a_draft_never_the_live_playbook(self):
        hub_root = Path(self.tmp.name) / 'hub'
        legacy_import.apply(legacy_import.extract(self.source), hub_root, tenant='burmonte', label='BURMONTE')
        actor = {'id': 'owner'}
        hub = HubStore(hub_root, {'owner': dict(id='owner', role='client', tenant_id='burmonte', enabled=True)}.get)
        config = hub.bot_config(actor, hub.bots(actor)[0]['id'])
        self.assertNotIn('System prompt from the old bot', config['approved_playbook'])
        self.assertIn('System prompt from the old bot', config['playbook'])

    def test_business_bot_imports_into_its_own_scope_once(self):
        bundle = legacy_import.extract(self.source)
        hub_root = Path(self.tmp.name) / 'hub'
        first = legacy_import.apply_instance(bundle, hub_root, instance='island-kitchen', tenant='island-kitchen', label='Island Kitchen')
        second = legacy_import.apply_instance(bundle, hub_root, instance='island-kitchen', tenant='island-kitchen', label='Island Kitchen')
        self.assertEqual((first['messages_stored'], second['messages_stored']), (3, 0))
        with self.assertRaises(ValueError):
            legacy_import.apply_instance(bundle, hub_root, instance='missing', tenant='x1', label='X')
        burmonte = HubStore(hub_root, {'b': dict(id='b', role='client', tenant_id='burmonte', enabled=True)}.get)
        self.assertEqual(burmonte.accounts({'id': 'b'}), [], 'a business bot lands only in its own tenant')

    def test_archive_reads_only_keeps_every_data_file_and_skips_sessions(self):
        import tarfile
        before = digest(self.source)
        out = Path(self.tmp.name) / 'old-bot.tar.gz'
        result = legacy_import.archive(self.source, out)
        self.assertEqual(digest(self.source), before, 'source files are never changed')
        self.assertEqual(oct(out.stat().st_mode & 0o777), '0o600')
        with tarfile.open(out) as tar:
            names = set(tar.getnames())
            manifest = json.loads(tar.extractfile('legacy-bot/MANIFEST.json').read())
            self.assertIn('legacy-bot/chat_memory.json', names)
            self.assertIn('legacy-bot/data/instances/island-kitchen/state.json', names)
            self.assertFalse(any('sessions/' in n for n in names), 'WhatsApp logins stay out unless asked for')
            for entry in manifest['files']:
                data = tar.extractfile('legacy-bot/' + entry['path']).read()
                self.assertEqual(hashlib.sha256(data).hexdigest(), entry['sha256'])
        self.assertEqual(result['files'], len(manifest['files']))
        with self.assertRaises(FileExistsError):
            legacy_import.archive(self.source, out)
        with_sessions = Path(self.tmp.name) / 'with-sessions.tar.gz'
        legacy_import.archive(self.source, with_sessions, include_sessions=True)
        with tarfile.open(with_sessions) as tar:
            self.assertIn('legacy-bot/sessions/device_1/auth', tar.getnames())


if __name__ == '__main__':
    unittest.main()
