#!/usr/bin/env python3
"""Deterministic Wha Gwan asset bundle. No package manager, hooks or network.
Invoke against a reviewed candidate only; promotion is a separate operation.
"""
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
DEPLOY = ROOT
VENDOR = ROOT / 'vendor' / 'wahgwan'
EXPECTED = {
    'motion.js': '9d626ab329c703b3fa824651166973900fd425a84b752f2f53411ad85b3e923e',
    'motion-LICENSE.md': '1bf0dc3f7727723e5a032ed12164a47cf92c05204cb1a3485f123c24e2833ed1',
}
for name, expected in EXPECTED.items():
    path = VENDOR / name
    if path.is_symlink() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise SystemExit('Vendor integrity mismatch: ' + name)
license_text = (VENDOR / 'motion-LICENSE.md').read_text()
app = (DEPLOY / 'wahgwan-app.js').read_text()
engine = (VENDOR / 'motion.js').read_text()
js = '/*! Wha Gwan Motion integration · motion@14.7.1\n' + license_text + '\n*/\n' + engine + '\n;\n' + app
base = (DEPLOY / 'wahgwan-base.css').read_text()
pattern = re.search(r'\.thread::before\{[^\n]*?background:(url\("data:image/svg\+xml,[^\n]*?"\))', base)
if not pattern:
    raise SystemExit('Original chat doodle asset missing')
css = base + '\n:root{--wahgwan-doodles:' + pattern.group(1) + '}\n' + (DEPLOY / 'wahgwan-flagship.css').read_text()
def replace_asset(name, text):
    target = DEPLOY / name
    pending = DEPLOY / ('.' + name + '.build-pending')
    # Exclusive creation avoids concurrent builders silently sharing a partial file.
    import os
    fd = os.open(pending, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644)
    try:
        with os.fdopen(fd, 'w') as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(pending, target)
    finally:
        pending.unlink(missing_ok=True)
replace_asset('wahgwan.js', js)
replace_asset('wahgwan.css', css)
receipt = {name: {'sha256': hashlib.sha256((DEPLOY / name).read_bytes()).hexdigest(), 'bytes': (DEPLOY / name).stat().st_size} for name in ['wahgwan.html','wahgwan.js','wahgwan.css']}
receipt['vendor'] = EXPECTED
(ROOT / 'wahgwan-assets.json').write_text(json.dumps(receipt, indent=2))
print(json.dumps(receipt, indent=2))
