"""DAOP 8.2, second slice: the World's skins and the code editor's colours live in the token file.

design/tokens.json "skins" -> design/build_tokens.mjs -> brand/assimilis-skins.css (the World loads it after the
tokens), and "code" -> --as-code-* in brand/assimilis-tokens.css. The World's own CSS and script keep only the names.
Every skin's text pairs meet WCAG AA in both themes (the accessibility pass, 2026-11-17).
"""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / 'webui' / 'static'
TOKENS = json.loads((ROOT / 'design' / 'tokens.json').read_text(encoding='utf-8'))
SKINS = {k: v for k, v in TOKENS['skins'].items() if k != 'about'}
WORLD_CSS = (STATIC / 'assimilis-notes.css').read_text(encoding='utf-8')
WORLD_JS = (STATIC / 'assimilis-notes.js').read_text(encoding='utf-8')
SKINS_CSS = (STATIC / 'brand' / 'assimilis-skins.css').read_text(encoding='utf-8')
TOKENS_CSS = (STATIC / 'brand' / 'assimilis-tokens.css').read_text(encoding='utf-8')

# The pairs every skin must pass at WCAG AA (4.5:1), in both themes. With a skin on, the World uses --accent-text for
# green-role text and --accent-fill behind --on-accent; both follow the skin's accent unless the skin sets them
# (assimilis-notes.css, ":root[data-skin]"). Fixed in the accessibility pass, 2026-11-17 (docs/DESIGN-SYSTEM.md).
PAIRS = [('text', 'bg'), ('text', 'panel'), ('muted', 'bg'), ('muted', 'panel'), ('dim', 'bg'), ('dim', 'panel'),
         ('dim', 'panel2'), ('accent-text', 'bg'), ('accent-text', 'panel'), ('accent-text', 'panel2'),
         ('on-accent', 'accent-fill')] + [(role, bg) for role in ('cyan', 'ok', 'warn', 'danger')
                                          for bg in ('bg', 'panel', 'panel2')]   # status colours are text too


def luminance(hex_colour):
    channels = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def skin_colours(skin, theme):
    """The World's colours with this skin on, var(--x) resolved the way the browser does."""
    base = {**TOKENS['color']['dark'], **(TOKENS['color']['light'] if theme == 'light' else {})}
    own = {'accent-text': 'var(--accent)', 'accent-fill': 'var(--accent)', **skin.get('all', {}), **skin.get(theme, {})}

    def value(name, seen=()):
        if name not in own:
            return base.get(name)
        v = own[name]
        ref = re.fullmatch(r'var\(--([\w-]+)\)', v)
        if not ref:
            return v
        assert ref.group(1) not in seen + (name,), f'{name} refers to itself'
        return value(ref.group(1), seen + (name,))

    return {k: value(k) for k in set(base) | set(own)}


class SkinTokenTests(unittest.TestCase):
    def test_the_skins_come_from_the_token_file(self):
        self.assertEqual(list(SKINS)[0], 'default')
        for sid, skin in SKINS.items():
            self.assertTrue(skin['label'], sid)
            self.assertEqual(len(skin['swatch']), 2, sid)
            self.assertIn(f'.as-skin-swatch[data-swatch="{sid}"]', SKINS_CSS)
            if sid != 'default':
                self.assertIn(f':root[data-skin="{sid}"]', SKINS_CSS)
        # The World keeps only the names, in the same order, and draws the swatches from the generated file.
        names = re.search(r'const WORLD_SKINS = (\[[^;]+\]);', WORLD_JS).group(1)
        self.assertEqual(re.findall(r"\['([a-z]+)', '([^']+)'\]", names),
                         [(sid, s['label']) for sid, s in SKINS.items()])
        self.assertIn('const skins = WORLD_SKINS;', WORLD_JS)
        self.assertEqual(WORLD_JS.count('<i class="as-skin-swatch" data-swatch="${escHtml(id)}"></i>'), 2)
        self.assertNotIn('linear-gradient(135deg, ${b} 50%, ${a} 50%)', WORLD_JS)
        self.assertIsNone(re.search(r'\[data-skin="[a-z]+"\]\s*\{', WORLD_CSS), 'a skin is still in the World CSS')

    def test_no_skin_value_names_itself(self):
        # "--cyan: var(--cyan)" is invalid CSS: graphite and codex lost their cyan until 2026-11-17.
        for sid, skin in SKINS.items():
            for part in ('all', 'dark', 'light'):
                for k, v in skin.get(part, {}).items():
                    self.assertNotEqual(v.replace(' ', ''), f'var(--{k})', f'{sid} {part} --{k}')
        self.assertNotIn('--cyan: var(--cyan)', SKINS_CSS + WORLD_CSS)

    def test_the_world_loads_the_skins_after_the_tokens(self):
        notes = (STATIC / 'notes.html').read_text(encoding='utf-8')
        v = re.search(r'assimilis-notes\.css\?v=([\d.]+)', notes).group(1)
        tokens = notes.index(f'href="brand/assimilis-tokens.css?v={v}"')
        skins = notes.index(f'href="brand/assimilis-skins.css?v={v}"')
        self.assertLess(tokens, skins)
        self.assertLess(skins, notes.index(f'href="assimilis-notes.css?v={v}"'))
        self.assertIn(f"'brand/assimilis-skins.css?v={v}'", (STATIC / 'service_worker.js').read_text(encoding='utf-8'))
        self.assertIn(f"'./static/brand/assimilis-skins.css?v={v}'", (STATIC / 'sw.js').read_text(encoding='utf-8'))

    def test_the_code_colours_come_from_the_token_file(self):
        roles = [k for k in TOKENS['code']['dark'] if k != 'about']
        self.assertEqual(len(roles), 10)
        light = TOKENS_CSS[TOKENS_CSS.index(':root[data-theme="light"] {'):]
        for role in roles:
            self.assertIn(f'--as-code-{role}: {TOKENS["code"]["dark"][role]};', TOKENS_CSS)
            self.assertIn(f'--as-code-{role}: {TOKENS["code"]["light"][role]};', light)
            self.assertIn(f'color: var(--as-code-{role});', WORLD_CSS)
        self.assertIsNone(re.search(r'\.hl-[\w.-]+ \{ color: #', WORLD_CSS))

    def test_every_skin_meets_wcag_aa_in_both_themes(self):
        for sid, skin in SKINS.items():
            if sid == 'default':
                continue                    # the default theme is the colour tokens, checked in test_design_tokens
            for theme in ('dark', 'light'):
                c = skin_colours(skin, theme)
                for fg, bg in PAIRS:
                    ratio = contrast(c[fg], c[bg])
                    self.assertGreaterEqual(ratio, 4.5, f'{sid} {theme}: {fg} on {bg} is {ratio:.2f}')

    def test_the_world_lets_a_skin_set_its_own_text_and_fill(self):
        # The skins' per-theme rules (three attributes) outrank this default (two), so a skin's own values win.
        self.assertIn(':root[data-skin] { --accent-text: var(--accent); --accent-fill: var(--accent); }', WORLD_CSS)
        self.assertIn(':root[data-theme="dark"][data-skin="catppuccin"] {', SKINS_CSS)
        self.assertIn('--on-accent: #11111b;', SKINS_CSS)

if __name__ == '__main__':
    unittest.main()
