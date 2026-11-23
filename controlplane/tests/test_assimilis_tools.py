"""Assimilis tool keys and MCP servers: validation and the encrypted vault."""
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assimilis_tools as tools
from storage import Store

PASSWORD = 'Disposable-tools-password-123'


class ToolKeyTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.s = Store(Path(self.tmp.name), 'SHAKIRCREATOR')
        creator = self.s.developer()
        self.alice = self.s.create_user(creator, dict(username='alice', role='client', tenant_id='a', password=PASSWORD))
        self.bob = self.s.create_user(creator, dict(username='bob', role='client', tenant_id='b', password=PASSWORD))

    def test_tool_keys_are_encrypted_per_person_and_never_mixed_with_ai_keys(self):
        self.s.save_credential(self.alice, 'openai', 'sk-fixture-openai-key-000')
        self.s.save_tool_key(self.alice, 'AGENTMAIL_API_KEY', 'am_fixture_agentmail_key')
        self.s.save_tool_key(self.alice, 'MCP_NOTES', 'mcp-fixture-token-1234')
        self.assertEqual([c['provider'] for c in self.s.credentials(self.alice)], ['openai'])
        self.assertEqual(self.s.credential_env(self.alice['id']), {'OPENAI_API_KEY': 'sk-fixture-openai-key-000'}, 'single AI key still inferred')
        self.assertEqual([k['name'] for k in self.s.tool_keys(self.alice)], ['AGENTMAIL_API_KEY', 'MCP_NOTES'])
        self.assertEqual(self.s.tool_env(self.alice['id']), {'AGENTMAIL_API_KEY': 'am_fixture_agentmail_key', 'MCP_NOTES': 'mcp-fixture-token-1234'})
        self.assertEqual(self.s.tool_env(self.bob['id']), {})
        self.assertNotIn(b'am_fixture_agentmail_key', self.s.db_path.read_bytes())
        for bad in ('PATH', 'HERMES_HOME', 'SUDO_PASSWORD', 'mcp_lower', 'TOOL_GATEWAY_URL'):
            with self.assertRaises(ValueError):
                self.s.save_tool_key(self.alice, bad, 'value-value')
        with self.assertRaises(ValueError):
            self.s.save_tool_key(self.alice, 'FAL_KEY', 'two\nlines')
        self.s.delete_tool_key(self.alice, 'AGENTMAIL_API_KEY')
        self.assertEqual(list(self.s.tool_env(self.alice['id'])), ['MCP_NOTES'])

    def test_catalog_names_are_real_hermes_keys(self):
        hermes = Path(__file__).resolve().parents[2] / 'runtime/hermes-release/hermes-agent'
        text = (hermes / 'hermes_cli/config_defaults.py').read_text() + ''.join(
            p.read_text(errors='ignore') for p in [*hermes.glob('skills/**/SKILL.md'), *hermes.glob('optional-skills/**/SKILL.md')])
        ours = ''.join(p.read_text() for p in (Path(__file__).resolve().parents[2] / 'organelle/channels/wahgwan/link/skills').rglob('*.*'))
        for name in tools.TOOL_KEYS:
            self.assertIn(name, ours if name in tools.ASSIMILIS_KEYS else text, name + ' is read by a Hermes or Assimilis tool or skill')
        for name in tools.OPTIONAL_SKILLS:
            self.assertTrue((hermes / 'optional-skills' / name / 'SKILL.md').is_file(), name)
        for name in tools.ASSIMILIS_SKILLS:
            self.assertTrue((Path(__file__).resolve().parents[2] / 'organelle/channels/wahgwan/link/skills' / name / 'SKILL.md').is_file(), name)

    def test_payment_options_are_https_links_or_short_instructions(self):
        ok = tools.payments([dict(method='wipay', link='https://wipayfinancial.com/pay/x'), dict(method='bank', details='NCB 123456, Burmonte Ltd')])
        self.assertEqual([o['label'] for o in ok], ['WiPay (cards, Caribbean)', 'Bank transfer'])
        for bad in ([dict(method='bitcoin', link='https://x.example')], [dict(method='paypal', link='javascript:alert(1)')],
                    [dict(method='paypal')], [dict(method='cash', details='x' * 401)], [dict(method='cash', details='ok')] * 9):
            with self.assertRaises(ValueError):
                tools.payments(bad)


class McpTests(unittest.TestCase):
    def test_servers_are_https_or_npm_and_secrets_come_only_from_tool_keys(self):
        ok = tools.mcp_servers({'notes': dict(url='https://mcp.example.com/sse', headers={'Authorization': 'Bearer ${MCP_NOTES}'}),
                                'everything': dict(npm='@modelcontextprotocol/server-everything', args=['stdio'])})
        self.assertEqual(tools.hermes_mcp_config(ok)['everything'], dict(command='npx', args=['-y', '@modelcontextprotocol/server-everything', 'stdio']))
        self.assertEqual(tools.hermes_mcp_config(ok)['notes']['headers'], {'Authorization': 'Bearer ${MCP_NOTES}'})
        for bad in ({'x': dict(url='http://169.254.169.254/')}, {'x': dict(url='file:///etc/passwd')},
                    {'x': dict(url='https://a.example', headers={'A': '${OPENAI_API_KEY}'})},
                    {'x': dict(npm='left-pad; rm -rf /')}, {'x': dict(command='bash', args=['-c', 'id'])},
                    {'Bad Name': dict(url='https://a.example')}, {'x%d' % i: dict(url='https://a.example') for i in range(tools.MAX_MCP + 1)}):
            with self.assertRaises(ValueError):
                tools.mcp_servers(bad)




class ClawLinkTests(unittest.TestCase):
    def test_a_saved_clawlink_key_plugs_in_its_mcp_server_without_exposing_the_key(self):
        config = tools.hermes_mcp_config({}, {'CLAWLINK_API_KEY': 'cl-fixture-secret'})
        self.assertEqual(config['clawlink'], dict(url='https://claw-link.dev/api/mcp', headers={'x-clawlink-api-key': '${CLAWLINK_API_KEY}'}))
        self.assertNotIn('cl-fixture-secret', str(config))
        self.assertEqual(tools.hermes_mcp_config({}, {}), {})
        own = {'clawlink': dict(url='https://own.example/mcp')}
        self.assertEqual(tools.hermes_mcp_config(own, {'CLAWLINK_API_KEY': 'k'}), own, 'a workspace server of that name wins')


if __name__ == '__main__':
    unittest.main()
