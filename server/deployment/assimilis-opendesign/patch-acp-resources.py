#!/usr/bin/env python3
"""Pinned OpenDesign 0.25.1 ACP compatibility repair (Apache-2.0 upstream).

Fail closed on unknown builds. No customer data, credentials or prompts touched.
"""
import hashlib
import os
from pathlib import Path
import sys
import tempfile

RELATIVE = Path('apps/daemon/dist/agent-protocol/acp/session-params.js')
ORIGINAL = '1fceb2f4d9d8af6e0d45afa47461d001a52ac7163a90858f8837f6027ae0e501'
PATCHED = 'dac968ccecd240a58a7de3881de461c2feba9fc15e717c38022d8b2354c9a3c7'
OLD = b"blocks.push({ type: 'resource_link', uri: resourcePath });"
NEW = b"blocks.push({ type: 'resource_link', name: path.basename(resourcePath), uri: resourcePath });"


def apply(root):
    target = Path(root) / RELATIVE
    if target.is_symlink() or any(p.is_symlink() for p in target.parents):
        raise ValueError('refusing symlinked OpenDesign target')
    data = target.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if digest == PATCHED or NEW in data:
        return 'already patched'
    if data.count(OLD) != 1:
        raise ValueError('unsupported OpenDesign build; attachment patch not applied')
    fixed = data.replace(OLD, NEW)
    if digest == ORIGINAL and hashlib.sha256(fixed).hexdigest() != PATCHED:
        raise ValueError('patch output mismatch')
    st = target.stat()
    # A sibling temp file makes replacement atomic and preserves source metadata.
    fd, temporary = tempfile.mkstemp(prefix='.acp-resource-', dir=target.parent)
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write(fixed)
            out.flush()
            os.fchmod(out.fileno(), st.st_mode & 0o7777)
            if os.geteuid() == 0:
                os.fchown(out.fileno(), st.st_uid, st.st_gid)
            os.fsync(out.fileno())
        os.replace(temporary, target)
    finally:
        Path(temporary).unlink(missing_ok=True)
    return 'patched ACP resource names'


if __name__ == '__main__':
    print(apply(sys.argv[1] if len(sys.argv) > 1 else '/opt/assimilis/components/opendesign'))
