"""DAOP phase 8.1: one token file is the source of truth for every screen.

design/tokens.json -> design/build_tokens.mjs -> the World's CSS (brand/assimilis-tokens.css), the desktop's copy
(sync-brand), Android resources and Swift constants. The World's colours come only from it, its colour pairs meet
WCAG AA, motion is 150-400 ms with no overshoot, and the violet is the helper's accent, used through its roles.
"""
import json
import re
import shutil
import subprocess
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / 'webui' / 'static'
TOKENS = json.loads((ROOT / 'design' / 'tokens.json').read_text(encoding='utf-8'))
TOKENS_CSS = (STATIC / 'brand' / 'assimilis-tokens.css').read_text(encoding='utf-8')
WORLD_CSS = (STATIC / 'assimilis-notes.css').read_text(encoding='utf-8')


def luminance(hex_colour):
    channels = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def theme(name):
    return {**TOKENS['color']['dark'], **(TOKENS['color']['light'] if name == 'light' else {})}


def block(css, selector):
    start = css.index(selector + ' {')
    return css[start:css.index('}', start)]


class DesignTokenTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which('node'), 'node is not installed')
    def test_every_generated_file_is_up_to_date(self):
        run = subprocess.run(['node', str(ROOT / 'design' / 'build_tokens.mjs'), '--check'],
                             capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)

    def test_the_brand_colours_are_the_ones_in_agents_md(self):
        agents = (ROOT / 'AGENTS.md').read_text(encoding='utf-8')
        brand = TOKENS['brand']
        for key, value in (('green', '#3d8c6e'), ('navy', '#171b26'), ('world', '#121820'), ('magenta', '#e61478')):
            self.assertEqual(brand[key], value, key)
            self.assertIn(value, agents, key)
        self.assertEqual(TOKENS['color']['dark']['accent'], brand['green'])
        self.assertEqual(TOKENS['color']['dark']['bg'], brand['world'])

    def test_text_colour_pairs_meet_wcag_aa_in_both_themes(self):
        for name in ('dark', 'light'):
            colours = theme(name)
            for pair in TOKENS['contrast']:
                ratio = contrast(colours[pair['fg']], colours[pair['bg']])
                self.assertGreaterEqual(ratio, pair['min'], f"{name}: {pair['fg']} on {pair['bg']} is {ratio:.2f}")

    def test_motion_is_slow_smooth_and_never_bouncy(self):
        durations = TOKENS['motion']['duration'].values()
        self.assertTrue(all(150 <= d <= 400 for d in durations), durations)
        for name, (x1, y1, x2, y2) in TOKENS['motion']['ease'].items():
            self.assertTrue(0 <= x1 <= 1 and 0 <= x2 <= 1, name)
            self.assertTrue(0 <= y1 <= 1 and 0 <= y2 <= 1, f'{name} overshoots')        # no overshoot: no bounce
        reduced = TOKENS_CSS[TOKENS_CSS.index('@media (prefers-reduced-motion: reduce)'):]
        for key in TOKENS['motion']['duration']:
            self.assertIn(f'--as-dur-{key}: 0ms;', reduced)

    def test_the_world_takes_every_colour_from_the_tokens(self):
        defined = set(re.findall(r'--(as-[\w-]+):', TOKENS_CSS))
        for selector in (':root', ':root[data-theme="light"]'):
            body = block(WORLD_CSS, selector)
            self.assertIsNone(re.search(r'#[0-9a-fA-F]{3,8}\b|rgba?\(', body), selector)
            for name, value in re.findall(r'--([\w-]+):\s*([^;]+);', body):
                ref = re.fullmatch(r'var\(--(as-[\w-]+)\)', value.strip())
                self.assertIsNotNone(ref, f'{selector} --{name}: {value}')
                self.assertIn(ref.group(1), defined, name)
        self.assertIn('--as-bg: #f4f5f7;', block(TOKENS_CSS, ':root[data-theme="light"]'))

    def test_the_page_the_workers_and_the_desktop_load_the_tokens(self):
        notes = (STATIC / 'notes.html').read_text(encoding='utf-8')
        v = re.search(r'assimilis-notes\.css\?v=([\d.]+)', notes).group(1)
        tokens_at = notes.index(f'href="brand/assimilis-tokens.css?v={v}"')
        self.assertLess(tokens_at, notes.index(f'href="assimilis-notes.css?v={v}"'))         # tokens first
        self.assertIn(f"'brand/assimilis-tokens.css?v={v}'", (STATIC / 'service_worker.js').read_text(encoding='utf-8'))
        self.assertIn(f"'./static/brand/assimilis-tokens.css?v={v}'", (STATIC / 'sw.js').read_text(encoding='utf-8'))
        sync = (ROOT / 'components' / 'assimilis-desktop' / 'scripts' / 'sync-brand.js').read_text(encoding='utf-8')
        self.assertIn("'assimilis-tokens.css'", sync)

    def test_the_violet_is_the_helpers_accent(self):
        # Decided 2026-11-17 (tokens.json "helper"): the violet marks the helper, the command deck and the brain.
        self.assertNotIn('proposed', TOKENS)
        self.assertEqual(TOKENS['brand']['violet'], '#9051e1')
        self.assertEqual(TOKENS['color']['dark']['helper-fill'], TOKENS['brand']['violet'])
        self.assertIn('--as-helper: #bb94f4;', TOKENS_CSS)
        self.assertIn('--as-stage-helper: #bb94f4;', TOKENS_CSS)                     # the brain stays dark in both themes
        # The World uses the roles, never the raw brand violet, so one token file changes it everywhere.
        world_js = (STATIC / 'assimilis-notes.js').read_text(encoding='utf-8')
        for text in (WORLD_CSS, world_js):
            self.assertNotIn('as-brand-violet', text)
        self.assertIn('var(--as-helper)', WORLD_CSS)

    def test_android_and_swift_files_carry_the_same_values(self):
        res = ROOT / 'design' / 'generated' / 'android' / 'res'
        day = {e.get('name'): e.text for e in ET.parse(res / 'values' / 'assimilis_tokens.xml').getroot()}
        night = {e.get('name'): e.text for e in ET.parse(res / 'values-night' / 'assimilis_tokens.xml').getroot()}
        self.assertEqual(day['as_bg'], TOKENS['color']['light']['bg'])
        self.assertEqual(night['as_bg'], TOKENS['color']['dark']['bg'])
        self.assertEqual(day['as_brand_magenta'], '#e61478')
        self.assertEqual(night['as_glass'], '#b8181d29')                               # rgba -> #AARRGGBB
        self.assertEqual(day['as_dur_slow'], '400')
        swift = (ROOT / 'design' / 'generated' / 'ios' / 'AssimilisTokens.swift').read_text(encoding='utf-8')
        self.assertIn('public static let magenta = AssimilisTokens.RGBA(r: 230, g: 20, b: 120, a: 1)', swift)
        self.assertNotIn('import UIKit', swift)


if __name__ == '__main__':
    unittest.main()
