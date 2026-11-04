"""Scoped presentation adapter must retain the owner authentication boundary."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]

class DesignToolSurfaceTests(unittest.TestCase):
    def test_tool_surface_keeps_gate_and_composer(self):
        text = (ROOT / 'webui/deployment/assimilis-opendesign/nginx-opendesign.conf').read_text()
        block = text.split('location ^~ /design/ {', 1)[1].split('\n}', 1)[0]
        self.assertIn('auth_request /_assimilis_owner_check;', block)
        self.assertIn('proxy_set_header Authorization "";', block)
        self.assertIn('proxy_set_header Accept-Encoding "";', block)
        self.assertIn('data-testid=entry-cloud-signin-tip', block)
        self.assertIn('.home-hero__title,.home-hero__subtitle', block)
        self.assertNotIn('.home-hero{display:none', block)
        self.assertIn('Assimilis Design', block)
        self.assertIn('sub_filter_once on;', block)

if __name__ == '__main__':
    unittest.main()
