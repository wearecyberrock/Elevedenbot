import importlib.util
import json
from pathlib import Path
import unittest

MODULE = Path(__file__).resolve().parents[1] / 'api/model_routing.py'

class ModelRoutingTests(unittest.TestCase):
    def test_role_projection_is_private_and_has_real_configured_models(self):
        self.assertTrue(MODULE.is_file(), 'A per-runtime, secret-free model routing projection is missing')
        spec = importlib.util.spec_from_file_location('fixture_model_routing', MODULE)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        config = {'model': {'provider': 'fixture-provider', 'default': 'fixture-primary', 'api_key': 'SECRET_SENTINEL'},
                  'delegation': {'provider': 'openrouter', 'model': 'qwen/qwen3-coder-next', 'api_key': 'SECRET_SENTINEL',
                                 'request_overrides': {'max_tokens': 4096}},
                  'fallback_providers': [{'provider': 'openrouter', 'model': 'deepseek/deepseek-v4.1-flash', 'api_key': 'SECRET_SENTINEL'}],
                  'auxiliary': {'vision': {'provider': 'openrouter', 'model': 'google/gemini-3.8-flash', 'base_url': 'SECRET_SENTINEL'},
                                'review': {'provider': 'openrouter', 'model': 'anthropic/claude-sonnet-5.5'},
                                'compression': {'provider': 'openrouter', 'model': 'deepseek/deepseek-v4.1-flash'}},
                  'model_aliases': {'manual-opus': {'provider': 'openrouter', 'model': 'anthropic/claude-opus-5.5', 'api_key': 'SECRET_SENTINEL'}},
                  'personal_information': 'SECRET_SENTINEL'}
        result = module.public_model_routing(config)
        self.assertNotIn('SECRET_SENTINEL', json.dumps(result))
        self.assertEqual(result['primary']['model'], 'fixture-primary')
        self.assertEqual(result['delegation']['model'], 'qwen/qwen3-coder-next')
        self.assertEqual(result['delegation']['max_output_tokens'], 4096)
        self.assertEqual(result['auxiliary']['vision']['model'], 'google/gemini-3.8-flash')
        self.assertEqual(result['auxiliary']['title_generation']['source'], 'inherit_primary')
        self.assertEqual(result['fallbacks'][0]['provider'], 'openrouter')
        self.assertEqual(result['aliases'][0]['name'], 'manual-opus')
        self.assertEqual(result['scope'], 'current_runtime_profile')
        self.assertFalse(result['running_agents_reloaded'])

if __name__ == '__main__':
    unittest.main()
