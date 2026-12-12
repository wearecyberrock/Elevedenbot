"""Milestone 1 tests: Hermes Agent v0.23.3 upgrade + thomasbek3/hermes-bot-kit native plugins & clickable Bot Kit object."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

SERVER = Path(__file__).resolve().parent.parent
REPO = SERVER.parent
HERMES = REPO / "hermes-agent"
PLUGINS_DIR = SERVER / "hermes-plugins"


def test_hermes_upgraded_to_v0233_with_all_assimilis_patches_preserved():
    vendored = (HERMES / "VENDORED.md").read_text(encoding="utf-8")
    assert "v0.23.3" in vendored and "caafe5389ae585ef77387a962aee05b1bcf17029" in vendored

    # 6 Assimilis-only files preserved
    for rel in (
        "VENDORED.md",
        "tools/assimilis_world_tool.py",
        "ui-tui/src/__tests__/usageSummary.test.ts",
        "ui-tui/src/app/catalogStore.ts",
        "ui-tui/src/lib/usageSummary.ts",
        "ui-tui/src/unnameFx.json",
    ):
        assert (HERMES / rel).is_file(), f"Missing Assimilis file: {rel}"

    # 8 forward-ported custom patches preserved
    assert "def provider_key_setup_config(" in (HERMES / "hermes_cli" / "auth.py").read_text(encoding="utf-8")
    assert "complete_while_typing=False" in (HERMES / "hermes_cli" / "cli_tui_mixin.py").read_text(encoding="utf-8")
    assert "provider_key_setup_config" in (HERMES / "hermes_cli" / "inventory.py").read_text(encoding="utf-8")
    assert "provider_key_setup_config" in (HERMES / "tui_gateway" / "methods_complete.py").read_text(encoding="utf-8")
    assert 'cost_status = "included"' in (HERMES / "tui_gateway" / "server.py").read_text(encoding="utf-8")
    assert "'estimated' | 'exact' | 'included'" in (HERMES / "apps" / "shared" / "src" / "gateway-types.ts").read_text(encoding="utf-8")
    assert "$slashCatalog.set(catalog)" in (HERMES / "ui-tui" / "src" / "app" / "useMainApp.ts").read_text(encoding="utf-8")
    layout = (HERMES / "ui-tui" / "src" / "components" / "appLayout.tsx").read_text(encoding="utf-8")
    assert "SystemDetailsPane" in layout and "QuickMenusPane" in layout and "UsageSummaryPane" in layout

    # Lean V2 exclusions preserved
    for excluded in ("website", ".github", "contributors", "evals", "tests", "tests-js"):
        assert not (HERMES / excluded).exists(), f"Excluded upstream dir crept in: {excluded}"
    assert not (HERMES / "apps" / "desktop").exists()


def test_hermes_v0233_plugin_manager_loads_all_5_bundled_plugins(tmp_path):
    """Run Hermes v0.23.3's real PluginManager in an isolated HERMES_HOME and verify all 5 plugins load cleanly."""
    home = tmp_path / ".hermes"
    pdir = home / "plugins"
    pdir.mkdir(parents=True)
    for name in ("hud_display", "texting-style", "email-drafts", "remote-cua", "slack-http"):
        src = PLUGINS_DIR / name
        assert (src / "plugin.yaml").is_file(), name
        shutil.copytree(src, pdir / name)
        if name != "hud_display":
            assert (src / "LICENSE").is_file(), f"Missing MIT LICENSE in {name}"

    (home / "config.yaml").write_text(
        "plugins:\n"
        "  enabled:\n"
        "    - hud_display\n"
        "    - texting-style\n"
        "    - email-drafts\n"
        "    - remote-cua\n"
        "    - slack-platform\n",
        encoding="utf-8",
    )

    code = (
        "import json, sys; "
        f"sys.path.insert(0, {str(HERMES)!r}); "
        "from hermes_cli import plugins as hp; "
        "pm = hp.get_plugin_manager(); "
        "pm.discover_and_load(); "
        "print(json.dumps(pm.list_plugins()))"
    )
    env = os.environ.copy()
    env["HERMES_HOME"] = str(home)
    proc = subprocess.run([sys.executable, "-c", code], env=env, capture_output=True, text=True, check=True)
    loaded = json.loads(proc.stdout)
    by_key = {p["key"]: p for p in loaded}
    for key in ("hud_display", "texting-style", "email-drafts", "remote-cua", "slack-platform"):
        assert key in by_key, f"{key} missing from PluginManager"
        assert by_key[key]["enabled"] is True, by_key[key]
        assert by_key[key]["error"] is None, by_key[key]
    assert by_key["email-drafts"]["tools"] == 3
    assert by_key["hud_display"]["tools"] >= 2
    assert by_key["texting-style"]["hooks"] == 1
    assert by_key["remote-cua"]["hooks"] == 1


def test_deploy_and_start_scripts_pass_bash_syntax_check():
    for script in (REPO / "start.sh", REPO / "deploy" / "vps" / "switch-to-v2.sh", REPO / "deploy" / "vps" / "deploy.sh"):
        res = subprocess.run(["bash", "-n", str(script)], capture_output=True, text=True)
        assert res.returncode == 0, f"bash -n failed for {script}: {res.stderr}"
