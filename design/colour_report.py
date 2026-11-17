#!/usr/bin/env python3
"""Counts the colours still written by hand on each Assimilis surface (DAOP 8.2).

Every screen should read its colours from the design tokens (design/tokens.json -> brand/assimilis-tokens.css).
This finds the six-digit hex colours that are still typed into the CSS, HTML and JS, leaving out:
  * the token files themselves;
  * fallbacks inside a token reference, such as var(--as-bg, #121820), which are the same value.

    python3 design/colour_report.py          # a Markdown table for docs/DESIGN-SYSTEM.md
    python3 design/colour_report.py --list   # every colour left, file by file, most used first

webui/tests/test_hardcoded_colours.py keeps each count from growing.
"""
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HEX = re.compile(r'#[0-9a-fA-F]{6}\b')
FALLBACK = re.compile(r'var\(--as-[\w-]+\s*,\s*#[0-9a-fA-F]{6}\s*\)')

# Each surface, the files it is made of, and what it is.
SURFACES = {
    'World styles': ['webui/static/assimilis-notes.css'],
    'World script': ['webui/static/assimilis-notes.js'],
    'Classic stylesheet (share page only)': ['webui/static/style.css'],
    'Desktop pages': ['components/assimilis-desktop/app/*.html', 'components/assimilis-desktop/app/*.css'],
    'Other web pages': ['webui/static/chappa.html', 'webui/static/devices.html', 'webui/static/share.html',
                        'webui/static/uwi.html', 'webui/static/assimilis-uwi.css', 'webui/static/design-system.html'],
    'Shared components': ['webui/static/brand/assimilis-components.css'],
}


def colours(path):
    """Every hand-written hex colour in one file, with how often it appears."""
    text = FALLBACK.sub('', Path(path).read_text(encoding='utf-8', errors='replace'))
    return Counter(c.lower() for c in HEX.findall(text))


def scan():
    """{surface: {'files': n, 'distinct': n, 'uses': n, 'by_file': {path: Counter}}}."""
    out = {}
    for name, globs in SURFACES.items():
        by_file = {}
        for g in globs:
            for p in sorted(ROOT.glob(g)):
                by_file[str(p.relative_to(ROOT))] = colours(p)
        total = Counter()
        for c in by_file.values():
            total.update(c)
        out[name] = {'files': len(by_file), 'distinct': len(total), 'uses': sum(total.values()), 'by_file': by_file}
    return out


def main(argv):
    result = scan()
    if '--list' in argv:
        for name, s in result.items():
            print(f'## {name}')
            for path, c in s['by_file'].items():
                if c:
                    print(f'{path}: ' + ', '.join(f'{k} x{v}' for k, v in c.most_common()))
        return 0
    print('| Surface | Files | Distinct colours | Uses |')
    print('|---|---:|---:|---:|')
    for name, s in result.items():
        print(f"| {name} | {s['files']} | {s['distinct']} | {s['uses']} |")
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
