"""DAOP 8.2: screens read their colours from the design tokens, and hand-written colours don't come back.

design/colour_report.py counts the six-digit hex colours still typed into each surface (token fallbacks such as
var(--as-bg, #121820) don't count). Each count may only go down: when a slice moves more onto the tokens, lower the
ceiling here to the new number. The report is in docs/DESIGN-SYSTEM.md.
"""
import importlib.util
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('colour_report', ROOT / 'design' / 'colour_report.py')
colour_report = importlib.util.module_from_spec(spec)
spec.loader.exec_module(colour_report)

# Distinct hand-written colours allowed per surface (2026-11-17, after 8.2's second slice).
CEILING = {
    'World styles': 20,                            # the mascot, dark media stages, paper; skins, syntax and the brain stage moved out
    'World script': 71,                            # graph curves, ink, canvas drawing
    'Classic stylesheet (share page only)': 419,   # the retired classic shell; only share.html loads it
    'Desktop pages': 9,
    'Other web pages': 80,
    'Shared components': 0,                        # brand/assimilis-components.css: tokens only, always
}


def css_var(text, name):
    m = re.search(r'--' + re.escape(name) + r':\s*([^;]+);', text)
    return m.group(1).strip() if m else None


class HardCodedColourTests(unittest.TestCase):
    def test_no_surface_gains_hand_written_colours(self):
        result = colour_report.scan()
        self.assertEqual(set(result), set(CEILING))
        for name, s in result.items():
            self.assertGreater(s['files'], 0, name)
            self.assertLessEqual(s['distinct'], CEILING[name], f'{name}: new hard-coded colours; use the tokens')

    def test_fallbacks_inside_token_references_do_not_count(self):
        tmp = ROOT / 'design' / '.colour_probe.css'
        try:
            tmp.write_text('a { color: var(--as-text, #e8eaee); background: #123456; }', encoding='utf-8')
            self.assertEqual(dict(colour_report.colours(tmp)), {'#123456': 1})
        finally:
            tmp.unlink(missing_ok=True)


class ContrastFixTests(unittest.TestCase):
    """The four AA failures listed in DESIGN-SYSTEM.md (Contrast), fixed in 8.2."""
    css = (ROOT / 'webui' / 'static' / 'assimilis-notes.css').read_text(encoding='utf-8')

    def test_buttons_with_white_text_use_the_deep_green(self):
        for rule in ('\n.aw-btn.primary {', '\n.o-btn.go {', '\n.aw-cmd-send { background'):
            start = self.css.index(rule)
            body = self.css[start:self.css.index('}', start)]
            self.assertIn('background: var(--accent-fill)', body, rule)
            self.assertIn('color: var(--on-accent)', body, rule)
        self.assertEqual(css_var(self.css, 'accent-fill'), 'var(--as-accent-fill)')
        # Hover darkens the fill, so the white label never drops below AA.
        self.assertNotIn('var(--accent) 86%, #fff', self.css)

    def test_the_brand_green_is_never_text(self):
        self.assertIsNone(re.search(r'(?<![-\w])color:\s*var\(--accent\)', self.css))
        self.assertEqual(css_var(self.css, 'accent-text'), 'var(--as-accent-text)')
        # Skins keep their own accent for both roles.
        self.assertIn(':root[data-skin] { --accent-text: var(--accent); --accent-fill: var(--accent); }', self.css)

    def test_dim_and_the_light_warn_are_raised_to_aa(self):
        tokens = (ROOT / 'design' / 'tokens.json').read_text(encoding='utf-8')
        for pair in ('{ "fg": "dim", "bg": "bg", "min": 4.5 }', '{ "fg": "dim", "bg": "panel2", "min": 4.5 }',
                     '{ "fg": "warn", "bg": "bg", "min": 4.5 }'):
            self.assertIn(pair, tokens)          # test_design_tokens.py checks every pair in both themes


class PagesLoadTheTokensTests(unittest.TestCase):
    def test_the_desktop_pages_and_the_device_page_link_the_token_file(self):
        for page in ('components/assimilis-desktop/app/quick.html', 'components/assimilis-desktop/app/setup.html',
                     'components/assimilis-desktop/app/welcome.html'):
            html = (ROOT / page).read_text(encoding='utf-8')
            self.assertLess(html.index('brand/assimilis-tokens.css'), html.index('quick.css'), page)
        devices = (ROOT / 'webui' / 'static' / 'devices.html').read_text(encoding='utf-8')
        self.assertIn('href="static/brand/assimilis-tokens.css"', devices)
        self.assertNotIn('#ff1f3d', devices)                                  # the old red accent
        quick = (ROOT / 'components' / 'assimilis-desktop' / 'app' / 'quick.css').read_text(encoding='utf-8')
        self.assertIn('--green: var(--as-accent-fill', quick)


if __name__ == '__main__':
    unittest.main()
