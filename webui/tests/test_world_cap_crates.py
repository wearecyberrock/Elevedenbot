"""Cap's MIT crates (copy-first, 2026-11-17): the files are Cap's own, unchanged, and nothing AGPL came with them.

They are Rust and nothing builds them on this Mac, so these tests check the copy, not the code (components/cap/ASSIMILIS.md).
"""
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CAP = ROOT / 'components' / 'cap'
SOURCE = json.loads((CAP / 'SOURCE.json').read_text(encoding='utf-8'))


def test_every_file_is_caps_own_unchanged():
    on_disk = sorted(str(p.relative_to(CAP)) for p in CAP.rglob('*') if p.is_file() and p.name not in ('SOURCE.json', 'ASSIMILIS.md'))
    assert on_disk == sorted(SOURCE['files'])
    for name, digest in SOURCE['files'].items():
        assert hashlib.sha256((CAP / name).read_bytes()).hexdigest() == digest, name


def test_only_the_mit_crate_families_are_here():
    licence = (CAP / 'LICENSE').read_text(encoding='utf-8')
    assert 'All code residing in the `cap-camera*` and `scap-*` families of crates is licensed under the MIT License' in licence
    assert 'Copyright (c) 2023 Cap Software, Inc.' in (CAP / 'licenses' / 'LICENSE-MIT').read_text(encoding='utf-8')
    crates = sorted(p.name for p in (CAP / 'crates').iterdir())
    assert crates == sorted(SOURCE['crates']) and len(crates) == 12
    for crate in crates:
        name = re.search(r'^name = "([^"]+)"', (CAP / 'crates' / crate / 'Cargo.toml').read_text(encoding='utf-8'), re.M).group(1)
        assert name.startswith(('cap-camera', 'scap-')), name          # the two MIT families, nothing else


def test_the_left_out_model_is_recorded_and_the_kept_one_is_in_the_notice():
    assert not (CAP / 'crates/camera-effects/assets/modnet.onnx').exists()
    assert 'crates/camera-effects/assets/modnet.onnx' in SOURCE['left_out']
    assert 'include_bytes!("../assets/selfie_segmentation.onnx")' in (CAP / 'crates/camera-effects/src/segmentation.rs').read_text(encoding='utf-8')
    notice = (ROOT / 'NOTICE.md').read_text(encoding='utf-8')
    assert "Cap's MIT crates (CapSoftware/Cap" in notice and 'selfie_segmentation.onnx' in notice
