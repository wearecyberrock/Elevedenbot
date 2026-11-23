"""DAOP 8.2: one set of shared components, built only from the design tokens, used by the web pages.

brand/assimilis-components.css holds the buttons, fields, options, cards, lists, notes, chips, toasts, empty and
loading states, tables and dialogs. static/design-system.html shows every one of them (the screenshot set uses it),
and the devices page is the first page made only from them.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / 'server' / 'static'
CSS = (STATIC / 'brand' / 'assimilis-components.css').read_text(encoding='utf-8')
TOKENS_CSS = (STATIC / 'brand' / 'assimilis-tokens.css').read_text(encoding='utf-8')
GALLERY = (STATIC / 'design-system.html').read_text(encoding='utf-8')
DEVICES = (STATIC / 'devices.html').read_text(encoding='utf-8')

COMPONENTS = ['as-page', 'as-muted', 'as-btn', 'as-input', 'as-field', 'as-option', 'as-card', 'as-list', 'as-header',
              'as-note', 'as-chip', 'as-toast', 'as-empty', 'as-loading', 'as-table', 'as-code', 'as-kbd',
              'as-backdrop', 'as-modal']


def rules(css):
    body = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    return body


class SharedComponentTests(unittest.TestCase):
    def test_every_value_is_a_design_token(self):
        body = rules(CSS)
        self.assertIsNone(re.search(r'#[0-9a-fA-F]{3,8}\b', body), 'a hex colour in the components')
        self.assertIsNone(re.search(r'rgba?\(|hsla?\(', body), 'a raw colour in the components')
        defined = set(re.findall(r'--(as-[\w-]+):', TOKENS_CSS))
        for name in set(re.findall(r'var\(--(as-[\w-]+)', body)) - {'as-note-tone'}:
            self.assertIn(name, defined, name)
        # The one written colour: black darkens the filled button on hover, keeping its white label above AA.
        self.assertEqual(re.findall(r'(?<![\w-])(black|white)(?![\w-])', body), ['black'])

    def test_every_component_is_defined_and_shown_in_the_gallery(self):
        for name in COMPONENTS:
            self.assertRegex(CSS, r'\.' + name + r'\b', name)
            self.assertIn(name, GALLERY, f'{name} is missing from design-system.html')
        for variant in ('.as-btn.primary', '.as-btn.danger', '.as-btn.ghost', '.as-btn.sm', '.as-note.ok',
                        '.as-note.warn', '.as-note.danger', '.as-chip.ok', '.as-chip.warn', '.as-chip.danger'):
            self.assertIn(variant, CSS)

    def test_keyboard_touch_and_contrast_rules(self):
        self.assertIn('.as-btn:focus-visible, .as-input:focus-visible', CSS)
        self.assertIn('outline: 2px solid var(--as-accent-text)', CSS)
        coarse = CSS[CSS.index('@media (pointer: coarse)'):]
        self.assertIn('.as-btn, .as-input { min-height: 44px; }', coarse)
        # White text only on the deep fill; red text only on the panel colour (both checked AA in the token file).
        primary = re.search(r'\.as-btn\.primary \{([^}]*)\}', CSS).group(1)
        self.assertIn('background: var(--as-accent-fill)', primary)
        self.assertIn('color: var(--as-on-accent)', primary)
        danger = re.search(r'\.as-btn\.danger \{([^}]*)\}', CSS).group(1)
        self.assertIn('background: var(--as-panel)', danger)
        self.assertIn('/brand/assimilis-eye-loading.svg', CSS.replace('…', ''))    # loading is the eye (AGENTS.md 6)

    def test_the_gallery_loads_the_tokens_then_the_components_with_no_inline_script(self):
        self.assertLess(GALLERY.index('href="brand/assimilis-tokens.css"'), GALLERY.index('href="brand/assimilis-components.css"'))
        self.assertIsNone(re.search(r'<script>(?!</script>)', GALLERY))
        self.assertIn('<script src="design-system.js"></script>', GALLERY)
        self.assertIn('src="brand/assimilis-eye-loading.svg"', GALLERY)
        self.assertNotRegex(rules(GALLERY), r'#[0-9a-fA-F]{6}\b')

    def test_the_devices_page_is_made_from_the_components(self):
        self.assertLess(DEVICES.index('href="static/brand/assimilis-tokens.css"'),
                        DEVICES.index('href="static/brand/assimilis-components.css"'))
        style = DEVICES[DEVICES.index('<style>'):DEVICES.index('</style>')]
        self.assertNotRegex(style, r'#[0-9a-fA-F]{3,6}\b|rgba?\(|var\(--as-[\w-]+,')   # layout only, no colours
        for part in ('<body class="as-page">', '<header class="as-header">', 'class="as-btn primary">Pair</button>',
                     'class="as-input" data-devices-id', 'class="as-note warn" data-devices-unavailable',
                     'class="as-list" data-devices-list', "rm.className = 'as-btn sm danger'",
                     "ok.className = 'as-btn sm primary'"):
            self.assertIn(part, DEVICES)


if __name__ == '__main__':
    unittest.main()
