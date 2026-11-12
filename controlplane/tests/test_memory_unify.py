"""Older memories (Eden, Hermes, Angel) come into Assimilis Memory through the accounts service only."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
from storage import Store
from hub import HubStore
from wahgwan_link import LinkService
import memory_unify

EDEN = """# Eden Persistent Memory

## Operator Profile
- **Name:** Test Owner
- **Role:** Founder, Test Media

## Learned Procedures
1. **Git:** run the unit tests before pushing to `origin/main`.
2. tiny

```bash
- not a fact inside code
```
| table | row |
"""


class MemoryUnifyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        self.root = root = Path(temp.name)
        self.store = Store(root / 'store', 'SHAKIRCREATOR')
        self.creator = self.store.developer()
        self.client = self.store.create_user(self.creator, dict(username='burmonte', role='client', tenant_id='burmonte',
                                                                password='Fixture-password-only'))
        self.hub = HubStore(root / 'hub', self.store.user)
        self.memory_path = root / 'memory.sock'
        self.service = LinkService(self.store, self.hub, socket_path=root / 'link.sock', link_uid=os.getuid(), owner_uid=os.getuid(),
                                   memory_socket_path=self.memory_path, workers=1, poll=0.05).start()
        self.addCleanup(self.service.close)
        (root / 'eden.md').write_text(EDEN)
        memories = root / 'hermes' / 'memories'
        memories.mkdir(parents=True)
        (memories / 'USER.md').write_text('Prefers short answers in plain words\n§\nWorks late at night')
        (memories / 'MEMORY.md').write_text('The server restarts eleveden with systemctl')
        (root / 'board.json').write_text(json.dumps({'memory': [{'text': 'Tests need Chrome via PUPPETEER_EXECUTABLE_PATH'}]}))

    def facts(self, actor=None):
        return self.service.agent_response(actor or self.creator, 'GET', 'memory', {}, {})[1]['memory']['facts']

    def test_markdown_bullets_become_tagged_facts_and_the_rest_is_skipped(self):
        facts = memory_unify.facts_from_markdown(EDEN, 'eden-memory')
        texts = [f['text'] for f in facts]
        self.assertEqual(texts, ['Name: Test Owner', 'Role: Founder, Test Media',
                                 'Git: run the unit tests before pushing to origin/main.'])
        self.assertEqual(facts[0]['tags'], ['operator-profile'])

    def test_notepad_and_angel_stay_out_unless_asked(self):
        base = memory_unify.gather(eden=self.root / 'eden.md', hermes_home=self.root / 'hermes')
        self.assertEqual({f['source'] for f in base}, {'eden-memory', 'hermes-user'})
        full = memory_unify.gather(eden=self.root / 'eden.md', hermes_home=self.root / 'hermes', include_notepad=True,
                                   angel_board=self.root / 'board.json')
        self.assertEqual({f['source'] for f in full}, {'eden-memory', 'hermes-user', 'hermes-notepad', 'angel-memory'})

    def test_apply_goes_through_the_service_records_the_source_and_reruns_safely(self):
        facts = memory_unify.gather(eden=self.root / 'eden.md', hermes_home=self.root / 'hermes')
        first = memory_unify.apply(facts, self.memory_path)
        self.assertEqual((first['sent'], first['kept'], first['refused']), (5, 5, []))
        kept = self.facts()
        self.assertEqual(len(kept), 5)
        self.assertTrue(all('imported' in f['tags'] for f in kept))
        self.assertIn('import:eden-memory', {f.get('source') for f in kept})
        memory_unify.apply(facts, self.memory_path)
        self.assertEqual(len(self.facts()), 5, 'a rerun merges identical facts instead of duplicating them')
        self.assertEqual(self.facts(self.client), [], 'imports land only in the creator workspace')

    def test_secrets_and_unknown_sources_are_refused(self):
        refused = memory_unify.apply([dict(source='eden-memory', text='API key sk-abcdefghijklmnop for the bot', tags=[])], self.memory_path)
        self.assertEqual(refused['kept'], 0)
        self.assertIn('never holds keys', refused['refused'][0]['error'])
        bad = memory_unify.send(dict(source='somewhere-else', text='A fact from nowhere known', tags=[]), self.memory_path)
        self.assertFalse(bad['ok'])
        self.assertEqual(self.facts(), [])


if __name__ == '__main__':
    unittest.main()
