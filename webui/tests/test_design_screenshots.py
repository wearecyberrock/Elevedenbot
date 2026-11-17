"""DAOP 8.8: the design system's screenshot set (docs/DESIGN-SYSTEM.md, Screenshots; design/screenshots.py).

Checks that every shot the doc lists is in the repo and is the size the script takes it at, and that the script and
the doc list the same shots. Retaking them needs Chrome, so that isn't run here.
"""
import ast
import re
import struct
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOC = (ROOT / 'docs' / 'DESIGN-SYSTEM.md').read_text(encoding='utf-8')
SCRIPT = ROOT / 'design' / 'screenshots.py'


def script_shots():
    tree = ast.parse(SCRIPT.read_text(encoding='utf-8'))
    for node in tree.body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], 'id', '') == 'SHOTS':
            consts = {'PHONE_W': 375}
            shots = {}
            for elt in node.value.elts:
                name, w, h = (consts[e.id] if isinstance(e, ast.Name) else e.value for e in elt.elts[:3])
                shots[name] = (w, h)
            return shots
    raise AssertionError('SHOTS not found in design/screenshots.py')


def png_size(path):
    head = path.read_bytes()[:24]
    assert head[:8] == b'\x89PNG\r\n\x1a\n', path
    return struct.unpack('>II', head[16:24])


class DesignScreenshotTests(unittest.TestCase):
    def setUp(self):
        section = DOC[DOC.index('## Screenshots'):]
        section = section[:section.index('\n## ', 3)] if '\n## ' in section[3:] else section
        self.listed = re.findall(r'`docs/screenshots/([a-z0-9-]+)\.png`', section)

    def test_the_doc_and_the_script_list_the_same_shots(self):
        self.assertEqual(sorted(self.listed), sorted(script_shots()))

    def test_every_listed_shot_is_saved_at_its_size(self):
        shots = script_shots()
        for name in self.listed:
            path = ROOT / 'docs' / 'screenshots' / f'{name}.png'
            self.assertTrue(path.is_file(), path)
            # Chrome on a Retina Mac may save at twice the size; either way the shape is the script's.
            w, h = png_size(path)
            sw, sh = shots[name]
            self.assertIn((w, h), {(sw, sh), (sw * 2, sh * 2)}, name)
            self.assertGreater(path.stat().st_size, 15_000, f'{name} looks blank')

    def test_the_script_sends_nothing_off_the_machine(self):
        src = SCRIPT.read_text(encoding='utf-8')
        self.assertIn("Server(('127.0.0.1', 0)", src)
        self.assertIn('--user-data-dir=', src)                       # a throwaway profile, never the user's
        self.assertNotRegex(src, r'https?://(?!127\.0\.0\.1)[a-z]')


if __name__ == '__main__':
    unittest.main()
