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
        self.provider.initialize('session-1', agent_context='primary', platform='server')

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

    def test_note_language_in_a_chat_message(self):
        sent = []
        self.provider.send_hes = lambda ops, **kw: sent.extend(ops)
        block = self.provider.prefetch('remember(my COMP2201 exam is on Dec 3)\nplan(revision order)\n'
                                       'How should I revise counting? reason(check each formula) quiz(3)\n'
                                       'due(2026-11-20 3pm, COMP2140 assignment 2)\nMy grade so far is private(a C, keep it quiet)\n'
                                       'due(sometime, vague thing)')
        self.assertIn('numbered plan', block)
        self.assertIn('focus: revision order', block)
        self.assertIn('3 practice questions', block)
        self.assertIn('kept in Assimilis memory: my COMP2201 exam is on Dec 3', block)
        self.assertIn('added to the HES calendar: COMP2140 assignment 2 on 2026-11-20 at 15:00', block)
        self.assertIn('could not read the date in due(sometime, vague thing)', block)
        self.assertNotIn('keep it quiet', block, 'private text is not repeated to the model')
        self.assertEqual(sent, [dict(op='checkin', text='Due: COMP2140 assignment 2', date='2026-11-20', at='15:00', module='study')])
        wait(lambda: [f['content'] for f in self.memory()['facts']] == ['my COMP2201 exam is on Dec 3'])

    def test_private_parts_never_reach_memory_even_if_the_reply_tries(self):
        self.provider.prefetch('Note this. My locker code is private(4471 behind the gym)')
        self.provider.sync_turn('x', 'Ok.\n```remember\nLocker code 4471 behind the gym\nShakir uses a locker\n```')
        self.provider.on_memory_write('add', 'user', 'locker code is 4471 behind the gym')
        wait(lambda: len(self.memory()['facts']) == 1)
        time.sleep(0.3)
        self.assertEqual([f['content'] for f in self.memory()['facts']], ['Shakir uses a locker'])

    def test_compact_steers_the_summary_and_cron_calls_change_nothing(self):
        messages = [dict(role='user', content='Long derivation... compact(2h, the final formula only)')]
        self.assertIn('keep only the final formula only', self.provider.on_pre_compress(messages))
        sent = []
        self.provider.send_hes = lambda ops, **kw: sent.extend(ops)
        self.provider.initialize('session-3', agent_context='cron')
        self.provider.prefetch('remember(a cron fact)\ndue(2026-11-20, cron item)')
        time.sleep(0.3)
        self.assertEqual((sent, self.memory()['facts']), ([], []))

    def test_unreachable_service_is_not_an_error(self):
        provider = self.plugin.AssimilisMemoryProvider(str(self.memory_path) + '.missing')
        self.assertFalse(provider.is_available())
        self.assertEqual(provider.prefetch('anything about emails'), '')
        self.assertIsNone(provider.recall_status())


if __name__ == '__main__':
    unittest.main()
