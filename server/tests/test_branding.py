"""DAOP 8.4, the branding audit: the Assimilis icon on every surface, true to AGENTS.md section 6.

docs/BRANDING-AUDIT.md lists every surface and what it shows. These tests keep the fixes in place:
* the vector icon has seven arms on one hub, in Assimilis green;
* every Assimilis page has a tab icon, the signed-out pages included (they inline it: their root has no favicon);
* the install icon Android crops (maskable) keeps every arm inside the safe zone;
* the desktop's window, tray, notification and installer icons are the brand icon;
* every plugin object carries the Assimilis icon.
"""
import json
import math
import re
import unittest
from collections import Counter
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / 'server' / 'static'
DEPLOY = ROOT / 'server' / 'deployment'
DESKTOP = ROOT / 'desktop'   # Assimilis V2
FAVICON = (STATIC / 'favicon.svg').read_text(encoding='utf-8')
JS = (STATIC / 'assimilis-notes.js').read_text(encoding='utf-8')
CSS = (STATIC / 'assimilis-notes.css').read_text(encoding='utf-8')

GREEN, NAVY = (0x3d, 0x8c, 0x6e), (0x17, 0x1b, 0x26)
SIGNED_OUT = ['login', 'access', 'privacy', 'app', 'account']          # Assimilis's own signed-out pages

try:
    from PIL import Image
except ImportError:                                                   # the server's test venv may not have Pillow
    Image = None


def close(a, b, tol=10):
    return all(abs(x - y) <= tol for x, y in zip(a, b))


def main_colours(path):
    """The most common solid colour, and the most common green one (the arms)."""
    im = Image.open(path).convert('RGBA')
    pixels = im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata()
    solid = Counter(p[:3] for p in pixels if p[3] > 250)
    greens = Counter({c: k for c, k in solid.items() if c[1] - c[0] > 30})
    return solid.most_common(1)[0][0], greens.most_common(1)[0][0]


class IconTests(unittest.TestCase):
    def test_the_vector_icon_has_seven_arms_on_one_hub_in_assimilis_green(self):
        self.assertEqual(FAVICON.count('<path'), 7)
        self.assertEqual(FAVICON.count('<circle'), 1)
        self.assertEqual(set(re.findall(r'#[0-9a-fA-F]{6}', FAVICON)), {'#3d8c6e'})
        self.assertIn('stroke-linecap="round"', FAVICON)                # smooth, rounded arms

    def test_every_assimilis_page_has_a_tab_icon(self):
        for name in ('notes.html', 'devices.html', 'design-system.html', 'share.html'):
            page = (STATIC / name).read_text(encoding='utf-8')
            self.assertRegex(page, r'<link rel="icon"[^>]*favicon\.svg', name)

    def test_the_signed_out_pages_inline_the_same_icon(self):
        # nginx answers /favicon.ico at the site root with 404, so these pages carry the icon themselves, as a data URI
        # their image policy allows. It must be the vector icon above, unchanged.
        want = re.sub(r'>\s+<', '><', FAVICON.strip()).replace('"', "'")
        for name in SIGNED_OUT:
            page = (DEPLOY / f'{name}.html').read_text(encoding='utf-8')
            m = re.search(r'<link rel="icon" type="image/svg\+xml" href="data:image/svg\+xml,([^"]+)">', page)
            self.assertIsNotNone(m, name)
            self.assertEqual(unquote(m.group(1)), want, name)
            self.assertNotIn('href="data:,"', page, name)

    def test_the_install_manifest_has_separate_maskable_icons(self):
        manifest = json.loads((STATIC / 'manifest.json').read_text(encoding='utf-8'))
        purposes = {i['src']: i['purpose'] for i in manifest['icons']}
        self.assertEqual(purposes['static/assimilis-app-512.png'], 'any')
        self.assertEqual(purposes['static/assimilis-app-maskable-512.png'], 'maskable')
        self.assertEqual(purposes['static/assimilis-app-maskable-192.png'], 'maskable')
        for src in purposes:
            self.assertTrue((STATIC / src.removeprefix('static/')).is_file(), src)
        self.assertIn('manifest.json?v=install-v4', (STATIC / 'notes.html').read_text(encoding='utf-8'))

    @unittest.skipIf(Image is None, 'Pillow is not installed')
    def test_the_maskable_icon_keeps_every_arm_in_the_safe_zone(self):
        for size in (512, 192):
            im = Image.open(STATIC / f'assimilis-app-maskable-{size}.png').convert('RGB')
            px = im.load()
            self.assertEqual(im.size, (size, size))
            for corner in ((0, 0), (size - 1, 0), (0, size - 1), (size - 1, size - 1)):
                self.assertTrue(close(px[corner], NAVY, 2), (size, corner))          # navy fills the whole square
            far = max(math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / size
                      for y in range(size) for x in range(size) if px[x, y][1] - px[x, y][0] > 30)
            self.assertLess(far, 0.40, size)                                      # the safe zone's radius

    @unittest.skipIf(Image is None, 'Pillow is not installed')
    def test_the_raster_icons_are_green_on_navy(self):
        on_navy = ['assimilis-app-192.png', 'assimilis-app-512.png', 'apple-touch-icon.png',
                   'brand/assimilis-app-icon-64.png', 'brand/assimilis-app-icon-512.png', 'brand/assimilis-icon-64.png']
        for name in on_navy:
            most, green = main_colours(STATIC / name)
            self.assertTrue(close(most, NAVY), (name, most))
            self.assertTrue(close(green, GREEN), (name, green))
        for name in ('favicon-32.png', 'favicon-192.png', 'brand/assimilis-tendrils-64.png'):      # transparent
            most, green = main_colours(STATIC / name)
            self.assertTrue(close(most, GREEN) and close(green, GREEN), (name, most))


class SurfaceTests(unittest.TestCase):
    def test_the_desktop_uses_the_brand_icon_everywhere(self):
        main = (DESKTOP / 'main.js').read_text(encoding='utf-8')
        self.assertIn("function iconPath() { return path.join(APP_DIR, 'brand', 'assimilis-app-icon-64.png'); }", main)
        self.assertEqual(main.count('icon: iconPath()'), 5)               # the World, settings, welcome, notifications, owner password (V2)
        self.assertIn("nativeImage.createFromPath(path.join(APP_DIR, 'brand', 'assimilis-app-icon-64.png'))", main)  # tray
        self.assertEqual((DESKTOP / 'build' / 'icon.png').read_bytes(),          # installers
                         (STATIC / 'brand' / 'assimilis-app-icon-512.png').read_bytes())

    def test_web_notifications_use_the_icon(self):
        messages = (STATIC / 'messages.js').read_text(encoding='utf-8')
        self.assertIn("icon:'static/favicon-192.png',badge:'static/favicon-32.png'", messages)

    def test_every_plugin_object_carries_the_assimilis_icon(self):
        self.assertIn('const PLUG_MARK = \'<img class="plug-mark" src="brand/assimilis-icon-64.png" alt=""', JS)
        self.assertIn('<span class="app-tile">${svgIcon(spec.glyph, 28)}${PLUG_MARK}</span>', JS)   # the card
        self.assertIn('<div class="plug-full-bar">${PLUG_MARK}<b>', JS)                              # the full view
        self.assertIn('.plug-card .app-tile .plug-mark {', CSS)
        self.assertIn("'brand/assimilis-icon-64.png'", (STATIC / 'service_worker.js').read_text(encoding='utf-8'))
        catalog = json.loads((STATIC / 'assimilis-plugins.json').read_text(encoding='utf-8'))
        for plugin in catalog['plugins']:
            self.assertTrue(plugin['name'].endswith(' · assimilated'), plugin['name'])


if __name__ == '__main__':
    unittest.main()
