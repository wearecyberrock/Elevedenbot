"""Assimilis on a phone (components/assimilis-phone): the Android shell carries the World's own files.

Nothing here builds an Android app: that needs Android Studio. This checks the part that can run anywhere: the copy
of the World the shell carries is complete and laid out so the World's page finds its files.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
PHONE = ROOT / 'components' / 'assimilis-phone'
STATIC = ROOT / 'server' / 'static'


@pytest.mark.skipif(not shutil.which('node'), reason='node is not installed')
def test_the_shell_carries_the_whole_world_where_its_page_looks_for_it(tmp_path):
    out = tmp_path / 'www'
    run = subprocess.run(['node', str(PHONE / 'scripts' / 'sync-world.js'), str(out)], capture_output=True, text=True)
    assert run.returncode == 0, run.stderr
    assert (out / 'index.html').read_text(encoding='utf-8') == (STATIC / 'notes.html').read_text(encoding='utf-8')
    # The World's page sets its base address to static/ beside it, so every file it names must be there.
    page = (out / 'index.html').read_text(encoding='utf-8')
    named = re.findall(r'(?:src|href)="([^":?#]+\.(?:json|js|css|png|svg))(?=["?])', page)
    assert len(named) > 10
    missing = [n for n in named if not (out / 'static' / n).exists()]
    assert not missing, missing
    for must in ('assimilis-notes.js', 'assimilis-notes.css', 'brand/assimilis-tokens.css', 'manifest.json',
                 'vendor/open-higgsfield/open-higgsfield.js'):
        assert (out / 'static' / must).exists(), must
    assert not (out / 'static' / 'style.css').exists()                # the retired classic shell isn't carried
    made = json.loads((out / 'assimilis-phone.json').read_text(encoding='utf-8'))
    assert made['world_from'] == 'server/static' and made['files'] > 100


def test_the_shell_is_a_capacitor_project_that_keeps_built_files_out_of_git():
    cfg = json.loads((PHONE / 'capacitor.config.json').read_text(encoding='utf-8'))
    assert cfg['appId'] == 'com.assimilis.phone' and cfg['appName'] == 'Assimilis' and cfg['webDir'] == 'www'
    assert cfg['server']['androidScheme'] == 'https' and 'url' not in cfg['server']      # it carries the World; it isn't a wrapper round a site
    pkg = json.loads((PHONE / 'package.json').read_text(encoding='utf-8'))
    assert {'@capacitor/core', '@capacitor/android'} <= set(pkg['dependencies'])
    assert set((PHONE / '.gitignore').read_text(encoding='utf-8').split()) >= {'www/', 'node_modules/', 'android/'}
    readme = (PHONE / 'README.md').read_text(encoding='utf-8')
    assert 'Nothing here has been built into an app yet' in readme                        # the README says what did not run
