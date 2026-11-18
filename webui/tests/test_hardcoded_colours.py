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

# Distinct hand-written colours allowed per surface (2026-11-17, after 8.2's third slice).
CEILING = {
    'World styles': 15,                            # the mascot, paper; skins, syntax, the brain and media stages moved out
    'World script': 72,                            # graph curves, ink, canvas drawing (72 since main's Graph update, 6a73caea: its trace point, #ff0055)
    'Classic stylesheet (share page only)': 419,   # the retired classic shell; only share.html loads it
    'Desktop pages': 0,                            # the overlay and the buddy read the overlay tokens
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


class OverlayAndStageTokenTests(unittest.TestCase):
    """8.2, third slice: the desktop's overlay and character, the World's media stages and FULL AUTO's fill read the
    tokens, with the values they had when they were written by hand."""
    TOKENS = (ROOT / 'webui' / 'static' / 'brand' / 'assimilis-tokens.css').read_text(encoding='utf-8')
    APP = ROOT / 'components' / 'assimilis-desktop' / 'app'

    def test_the_new_tokens_keep_the_old_values(self):
        was = {'overlay-glass': 'rgba(10, 30, 32, 0.86)', 'overlay-edge': '#52b58f',
               'overlay-edge-dim': 'rgba(82, 181, 143, 0.45)', 'overlay-text': '#e6f4ee', 'overlay-dim': '#9cc7b7',
               'overlay-link': '#8fe3bf', 'overlay-button-text': '#e8fff4', 'overlay-axis': '#9fb3ab',
               'stage-media-preview': '#08090c', 'stage-media-wave': '#0a0c10', 'stage-media-video': '#050608',
               'stage-media-image': '#0b0f16', 'full-auto': '#b3124f', 'brand-magenta': '#e61478',
               'brand-green': '#3d8c6e'}
        for name, value in was.items():
            self.assertEqual(css_var(self.TOKENS, 'as-' + name), value, name)
        # One palette in both themes: the light theme doesn't override them.
        light = self.TOKENS.split(':root[data-theme="light"] {')[1].split('}')[0]
        for name in was:
            self.assertNotIn(f'--as-{name}:', light, name)

    def test_the_overlay_and_the_character_load_the_tokens_before_they_use_them(self):
        overlay = (self.APP / 'overlay.html').read_text(encoding='utf-8')
        self.assertLess(overlay.index('href="brand/assimilis-tokens.css"'), overlay.index('href="overlay.css"'))
        buddy = (self.APP / 'buddy.html').read_text(encoding='utf-8')
        self.assertLess(buddy.index('href="brand/assimilis-tokens.css"'), buddy.index('<style>'))
        css = (self.APP / 'overlay.css').read_text(encoding='utf-8')
        self.assertIn('--edge: var(--as-overlay-edge);', css)
        self.assertIn('--mag: var(--as-brand-magenta);', css)

    def test_every_token_a_desktop_page_names_exists(self):
        defined = set(re.findall(r'--(as-[\w-]+):', self.TOKENS))
        for p in sorted(list(self.APP.glob('*.html')) + list(self.APP.glob('*.css'))):
            for name in set(re.findall(r'var\(--(as-[\w-]+)', p.read_text(encoding='utf-8'))):
                self.assertIn(name, defined, f'{p.name} names --{name}, which the tokens do not define')

    def test_the_world_reads_the_media_stages_and_full_auto_from_the_tokens(self):
        world = (ROOT / 'webui' / 'static' / 'assimilis-notes.css').read_text(encoding='utf-8')
        for name in ('stage-media-preview', 'stage-media-wave', 'stage-media-video', 'stage-media-image', 'full-auto'):
            self.assertIn(f'var(--as-{name})', world)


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
