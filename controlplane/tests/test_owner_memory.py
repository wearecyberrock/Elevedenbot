"""Assimilis memory in the owner's own Hermes: the plugin asks the accounts service on its memory socket."""
from dataclasses import dataclass
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import types
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
from storage import Store
from hub import HubStore
from wahgwan_link import LinkService


def wait(condition, timeout=10):
    end = time.monotonic() + timeout
    while not condition():
        if time.monotonic() > end:
            raise AssertionError('condition not met in time')
        time.sleep(0.02)


def load_plugin():
    """The plugin with a stand-in for Hermes' agent.memory_provider (the tests do not need Hermes)."""
    stub = types.ModuleType('agent.memory_provider')

    class MemoryProvider:
        pass

    @dataclass(frozen=True)
    class RecallStatus:
        provider_label: str
        count: int
        glyph: str = '🧠'

    stub.MemoryProvider, stub.RecallStatus = MemoryProvider, RecallStatus
    stub.spawn_context_thread = lambda target, *, name, daemon=True: threading.Thread(target=target, name=name, daemon=daemon)
    saved = {name: sys.modules.get(name) for name in ('agent', 'agent.memory_provider')}
    sys.modules.update({'agent': types.ModuleType('agent'), 'agent.memory_provider': stub})
    try:
        spec = importlib.util.spec_from_file_location('assimilis_hermes_plugin', ROOT / 'controlplane/hermes_plugins/assimilis/__init__.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    finally:
        # Other suites import the real agent package; never leave the stand-in behind.
        for name, original in saved.items():
            if original is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = original
    return module


class OwnerMemoryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.store = Store(root / 'store', 'SHAKIRCREATOR')
        self.creator = self.store.developer()
        self.client = self.store.create_user(self.creator, dict(username='burmonte', role='client', tenant_id='burmonte',
                                                                password='Fixture-password-only'))
        self.hub = HubStore(root / 'hub', self.store.user)
        self.memory_path = root / 'memory.sock'
        self.service = LinkService(self.store, self.hub, socket_path=root / 'link.sock', link_uid=os.getuid(), owner_uid=os.getuid(),
                                   memory_socket_path=self.memory_path, workers=1, poll=0.05).start()
        self.addCleanup(self.service.close)
        self.plugin = load_plugin()
        # The person's notes: a private vault for the test, never the real one or its cache.
        self.vault = root / 'assimilis-memory'
        (self.vault / 'school').mkdir(parents=True)
        self.notes = self.plugin.notes_recall.NotesRecall(self.vault, model_dir=root / 'no-model', cache_path=root / 'notes-index.json')
        self.provider = self.plugin.AssimilisMemoryProvider(str(self.memory_path), notes=self.notes)
        self.provider.initialize('session-1', agent_context='primary', platform='webui')

    def memory(self, actor=None):
        return self.service.agent_response(actor or self.creator, 'GET', 'memory', {}, {})[1]['memory']

    def test_main_chat_recalls_what_the_creator_kept_in_wahgwan(self):
        self.assertTrue(self.provider.is_available())
        self.service.agent_response(self.creator, 'POST', 'memory', {}, {'content': 'Shakir signs off emails with Bless up'})
        self.service.agent_response(self.client, 'POST', 'memory', {}, {'content': 'BURMONTE emails are signed by Jordon'})
        block = self.provider.prefetch('How should I sign off these emails?')
        self.assertIn('Shakir signs off emails with Bless up', block)
        self.assertNotIn('Jordon', block, 'only the creator workspace, never a client one')
        status = self.provider.recall_status()
        self.assertEqual((status.provider_label, status.count), ('Assimilis memory', 1))
        unrelated = self.provider.prefetch('Unrelated weather question')
        self.assertTrue(unrelated.startswith('Also in memory'), 'kept facts stay in reach as headlines')
        self.assertIsNone(self.provider.recall_status(), 'the indicator counts facts used in full, for the last turn only')
        self.assertIn('```remember', self.provider.system_prompt_block())

    def test_main_chat_also_recalls_matching_passages_from_the_notes(self):
        self.service.agent_response(self.creator, 'POST', 'memory', {}, {'content': 'Shakir studies at UWI Mona'})
        (self.vault / 'school' / 'Subnetting.md').write_text(
            '# Subnetting\nA subnet mask splits an IP address into network and host parts; /24 leaves 254 hosts.\n', encoding='utf-8')
        block = self.provider.prefetch('How many hosts does a /24 subnet mask leave for an IP address?')
        self.assertIn('From your notes', block)
        self.assertIn('- school/Subnetting › Subnetting: A subnet mask splits', block)
        status = self.provider.recall_status()
        self.assertEqual((status.provider_label, status.count), ('1 note · Assimilis memory', 1))
        self.provider.prefetch('Where does Shakir study, UWI?')
        status = self.provider.recall_status()
        self.assertEqual((status.provider_label, status.count), ('Assimilis memory', 1), 'facts alone keep the plain label')
        self.assertIn('From your notes', self.provider.system_prompt_block())

    def test_remember_blocks_and_profile_notes_are_learned(self):
        self.provider.sync_turn('We moved', 'Noted.\n```remember\nThe office is in Portmore now #location\n```')
        self.provider.on_memory_write('add', 'user', 'Shakir prefers short replies')
        self.provider.on_memory_write('add', 'memory', 'The webui listens on port 8790')
        wait(lambda: len(self.memory()['facts']) == 2)
        kept = {c['content']: c['tags'] for c in self.memory()['facts']}
        self.assertEqual(kept, {'The office is in Portmore now': ['location'], 'Shakir prefers short replies': ['hermes', 'profile']})
        self.assertIn('Portmore', self.provider.prefetch('Where is the office?'), 'learned facts are used at once')
        self.assertEqual(self.memory(self.client)['facts'], [], 'never another workspace')

    def test_cron_and_subagents_never_write_and_bad_requests_are_refused(self):
        self.provider.initialize('session-2', agent_context='cron')
        self.provider.sync_turn('x', 'ok\n```remember\nA cron fact\n```')
        self.provider.on_memory_write('add', 'user', 'A cron profile note')
        self.assertEqual(self.plugin.ask(dict(op='propose', text='key sk-abcdefghijklmnop'), str(self.memory_path))['ok'], False)
        self.assertEqual(self.service.owner_memory(dict(op='delete'))['ok'], False)
        self.assertEqual(self.plugin.ask(dict(op='nothing'), str(self.memory_path))['ok'], False)
        self.assertEqual((self.memory()['candidates'], self.memory()['facts']), ([], []))

    def test_kept_facts_are_listed_for_the_vault(self):
        self.service.agent_response(self.creator, 'POST', 'memory', {}, {'content': 'Invoices go out in JMD', 'why': 'clients pay locally'})
        self.service.agent_response(self.client, 'POST', 'memory', {}, {'content': 'BURMONTE emails are signed by Jordon'})
        facts = self.plugin.ask(dict(op='facts'), str(self.memory_path))['facts']
        self.assertEqual([(f['content'], f['why']) for f in facts], [('Invoices go out in JMD', 'clients pay locally')], 'only the creator workspace')
        self.assertEqual(set(facts[0]), {'id', 'content', 'why', 'tags', 'learned', 'source', 'updated_at'})

    def test_unreachable_service_is_not_an_error(self):
        provider = self.plugin.AssimilisMemoryProvider(str(self.memory_path) + '.missing')
        self.assertFalse(provider.is_available())
        self.assertEqual(provider.prefetch('anything about emails'), '')
        self.assertIsNone(provider.recall_status())


if __name__ == '__main__':
    unittest.main()
