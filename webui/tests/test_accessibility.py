"""DAOP 8.5, the accessibility pass: contrast everywhere, keyboard reach and names in the World.

* Every skin passes WCAG AA (test_design_skins.py); the default red now passes on every panel (test_design_tokens.py).
* Surfaces that stay dark in both themes (the brain view) use the dark roles from design/tokens.json "stage".
* The sidebar's rows, a group's caret and the zoom label can be reached and used with the keyboard.
* The graph object's fields have names.
"""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / 'webui' / 'static'
TOKENS = json.loads((ROOT / 'design' / 'tokens.json').read_text(encoding='utf-8'))
TOKENS_CSS = (STATIC / 'brand' / 'assimilis-tokens.css').read_text(encoding='utf-8')
CSS = (STATIC / 'assimilis-notes.css').read_text(encoding='utf-8')
JS = (STATIC / 'assimilis-notes.js').read_text(encoding='utf-8')
NOTES = (STATIC / 'notes.html').read_text(encoding='utf-8')


def rgb(c):
    m = re.fullmatch(r'rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)', c)
    if m:
        return [int(m.group(i)) for i in (1, 2, 3)], float(m.group(4))
    return [int(c[i:i + 2], 16) for i in (1, 3, 5)], 1.0


def luminance(channels):
    lin = [(v / 255) / 12.92 if v / 255 <= 0.03928 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in channels]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


class DarkStageTests(unittest.TestCase):
    def test_text_on_the_dark_stage_meets_aa_in_both_themes(self):
        stage = TOKENS['stage']
        bg, _ = rgb(stage['bg'])
        glass, alpha = rgb(stage['glass'])
        over = [glass[i] * alpha + bg[i] * (1 - alpha) for i in range(3)]          # the status pills sit on glass
        dark = TOKENS['color']['dark']
        for role in stage['roles']:
            if role == 'line':
                continue
            fg, _ = rgb(dark[role])
            for name, surface in (('stage', bg), ('glass', over)):
                self.assertGreaterEqual(contrast(fg, surface), 4.5, f'{role} on {name}')

    def test_the_stage_tokens_are_written_once_and_used_by_the_brain(self):
        light = TOKENS_CSS[TOKENS_CSS.index(':root[data-theme="light"] {'):]
        self.assertIn(f'--as-stage-bg: {TOKENS["stage"]["bg"]};', TOKENS_CSS)
        self.assertNotIn('--as-stage-', light)                                # never overridden by the light theme
        stage = CSS[CSS.index('.sm-stage { position: relative;'):]
        stage = stage[:stage.index('}')]
        for role in ('text', 'muted', 'dim', 'warn', 'danger', 'accent-text'):
            self.assertIn(f'--{role}: var(--as-stage-{role});', stage)
        self.assertIn('background: var(--as-stage-glass);', CSS[CSS.index('.sm-stat {'):])

    def test_the_memory_error_reads_as_text_inside_its_red_box(self):
        rule = re.search(r'\.mpu-error \{([^}]*)\}', CSS).group(1)
        self.assertIn('color: var(--text)', rule)
        self.assertIn('var(--danger) 45%', rule)


class KeyboardTests(unittest.TestCase):
    def test_sidebar_rows_and_the_zoom_label_take_focus(self):
        self.assertIn('class="aw-canvas-item ${isActive ? \'active\' : \'\'}" role="button" tabindex="0"', JS)
        self.assertIn('class="aw-obj-item ${o.id === selectedObjId ? \'selected\' : \'\'}" role="button" tabindex="0"', JS)
        self.assertIn('<button type="button" class="aw-group-caret" aria-expanded="${g.open ? \'true\' : \'false\'}"', JS)
        self.assertIn('id="zoomLabel" onclick="AssimilisWorld.resetView()" class="aw-zoom-label" role="button" tabindex="0" aria-label=', NOTES)
        self.assertIn('.aw-canvas-item:focus-visible, .aw-obj-item:focus-visible, .aw-group-caret:focus-visible, .aw-zoom-label:focus-visible', CSS)
        self.assertIn('.aw-group-head:focus-within .aw-group-actions { display: inline-flex; }', CSS)   # rename, by keyboard

    def test_the_graph_fields_have_names(self):
        self.assertIn('aria-label="Function f(x)"', JS)
        self.assertIn('aria-label="Value of x"', JS)

    @unittest.skipUnless(shutil.which('node'), 'node is not installed')
    def test_enter_and_space_click_a_role_button_but_not_a_real_one(self):
        start = JS.index("  document.addEventListener('keydown', (e) => {\n    if (e.key !== 'Enter' && e.key !== ' ') return;")
        handler = JS[start:JS.index('  });', start) + 5]
        script = '''
let listener = null;
const document = { addEventListener: (type, fn) => { if (type === 'keydown') listener = fn; } };
''' + handler + '''
const clicks = [];
const el = (tag, role) => ({ tagName: tag, getAttribute: (k) => (k === 'role' ? role : null), click: () => clicks.push(tag + ':' + role) });
const press = (key, target) => { let stopped = false; listener({ key, target, preventDefault: () => { stopped = true; } }); return stopped; };
const out = [press('Enter', el('DIV', 'button')), press(' ', el('SPAN', 'button')), press('Enter', el('BUTTON', 'button')),
             press('Enter', el('DIV', null)), press('a', el('DIV', 'button'))];
console.log(JSON.stringify({ out, clicks }));
'''
        run = subprocess.run(['node', '-e', script], capture_output=True, text=True, timeout=30)
        self.assertEqual(run.returncode, 0, run.stderr)
        result = json.loads(run.stdout)
        self.assertEqual(result['out'], [True, True, False, False, False])
        self.assertEqual(result['clicks'], ['DIV:button', 'SPAN:button'])


if __name__ == '__main__':
    unittest.main()
