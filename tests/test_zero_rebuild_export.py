"""Tests for Rule 13: zero-rebuild prebuilt manifest, pack extraction, and portable export."""
from __future__ import annotations

import os
import sys
import tempfile
import time
import unittest
import unittest.mock
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import build_components as bc  # noqa: E402
import export_portable as ep  # noqa: E402


class ZeroRebuildExportTests(unittest.TestCase):
    def _make_mock_repo(self, tmp: Path) -> tuple[Path, Path]:
        src_file = tmp / "hermes-agent" / "web" / "src" / "app.tsx"
        src_file.parent.mkdir(parents=True, exist_ok=True)
        src_file.write_text("export const x = 1;\n", encoding="utf-8")

        out1 = tmp / "hermes-agent" / "hermes_cli" / "web_dist" / "index.html"
        out1.parent.mkdir(parents=True, exist_ok=True)
        out1.write_text("<html>ok</html>", encoding="utf-8")
        return src_file, out1

    def test_manifest_prevents_rebuild_when_timestamps_shift(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            src_file, out1 = self._make_mock_repo(tmp)
            manifest = bc.write_prebuilt_manifest(tmp, ["hermes-web"])
            self.assertIn("hermes-web", manifest["components"])

            # Simulate ZIP/USB extraction making source files appear newer than built outputs
            now = time.time()
            os.utime(out1, (now - 3600, now - 3600))
            os.utime(src_file, (now + 3600, now + 3600))

            self.assertFalse(bc._outputs_up_to_date([out1], [src_file]))
            self.assertTrue(bc.is_component_ready(tmp, "hermes-web"))

            # Modifying a source file must invalidate the hash and require rebuild
            src_file.write_text("export const x = 2;\n", encoding="utf-8")
            self.assertFalse(bc.is_component_ready(tmp, "hermes-web"))

    def test_prebuilt_pack_auto_install_and_zip_slip_guard(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            _, out1 = self._make_mock_repo(tmp)
            bc.write_prebuilt_manifest(tmp, ["hermes-web"])

            pack = tmp / f"assimilis-prebuilt-{bc.current_platform_tag()}.zip"
            with zipfile.ZipFile(pack, "w") as zf:
                zf.write(out1, "hermes-agent/hermes_cli/web_dist/index.html")
                zf.write(tmp / bc.PREBUILT_MANIFEST_NAME, bc.PREBUILT_MANIFEST_NAME)
                zf.writestr("../zip_slip_evil.txt", "blocked")

            out1.unlink()
            (tmp / bc.PREBUILT_MANIFEST_NAME).unlink()
            self.assertFalse(bc.is_component_ready(tmp, "hermes-web"))

            old_env = os.environ.get("ASSIMILIS_NO_PREBUILT_DOWNLOAD")
            os.environ["ASSIMILIS_NO_PREBUILT_DOWNLOAD"] = "1"
            try:
                installed = bc.try_install_prebuilt_pack(tmp, ["hermes-web"], quiet=True)
            finally:
                if old_env is None:
                    os.environ.pop("ASSIMILIS_NO_PREBUILT_DOWNLOAD", None)
                else:
                    os.environ["ASSIMILIS_NO_PREBUILT_DOWNLOAD"] = old_env

            self.assertEqual(installed, ["hermes-web"])
            self.assertTrue(bc.is_component_ready(tmp, "hermes-web"))
            self.assertFalse((tmp.parent / "zip_slip_evil.txt").exists())

    def test_portable_export_excludes_secrets_and_maps_keeps_prebuilt(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            self._make_mock_repo(tmp)
            bc.write_prebuilt_manifest(tmp, ["hermes-web"])

            (tmp / ".env").write_text("API_KEY=secret", encoding="utf-8")
            (tmp / ".env.example").write_text("API_KEY=", encoding="utf-8")
            (tmp / "data" / "accounts").mkdir(parents=True, exist_ok=True)
            (tmp / "data" / "accounts" / "accounts.sqlite").write_text("db", encoding="utf-8")
            (tmp / "hermes-agent" / "hermes_cli" / "web_dist" / "app.js.map").write_text("map", encoding="utf-8")

            files = ep.collect_export_files(tmp, mode="portable")
            rels = {r for _, r in files}

            self.assertNotIn(".env", rels)
            self.assertIn(".env.example", rels)
            self.assertFalse(any(r.startswith("data/") for r in rels))
            self.assertFalse(any(r.endswith(".map") for r in rels))
            self.assertIn("hermes-agent/hermes_cli/web_dist/index.html", rels)
            self.assertIn(bc.PREBUILT_MANIFEST_NAME, rels)



class PinnedPnpmTests(unittest.TestCase):
    """Hermes's preinstall accepts only the pnpm pinned in pm/lock.json, so a different global pnpm must not be used."""

    def _cmd_with_global(self, global_version: str) -> list[str]:
        from unittest import mock

        def find(name: str) -> str | None:
            return {"pnpm": "/bin/pnpm", "npx": "/bin/npx"}.get(name)

        done = mock.Mock(stdout=global_version + "\n")
        with mock.patch.object(bc, "_find_cmd", side_effect=find), mock.patch.object(bc.subprocess, "run", return_value=done):
            return bc._pnpm_cmd("12.15.0")

    def test_global_pnpm_used_only_when_it_is_the_pinned_version(self) -> None:
        self.assertEqual(self._cmd_with_global("12.15.0"), ["/bin/pnpm"])

    def test_other_global_pnpm_falls_back_to_the_pinned_one_through_npx(self) -> None:
        self.assertEqual(self._cmd_with_global("12.29.0"), ["/bin/npx", "--yes", "pnpm@12.15.0"])


class HermesTuiComponentTests(unittest.TestCase):
    """The Hermes WebUI Chat tab runs ui-tui/dist/entry.js. Assimilis runs Hermes with lazy installs off, so Hermes
    cannot fetch pnpm to build it at chat time: build_components builds it, with Hermes's own Node, whose version
    Hermes's freshness receipt must name or every chat tries (and fails) to rebuild it."""

    def test_hermes_tui_is_a_component_after_the_web_ui(self):
        self.assertEqual(bc.COMPONENT_ORDER, ("hermes-web", "hermes-tui"))
        self.assertIn("hermes-tui", bc._BUILDERS)
        out = bc.component_outputs(Path("/r"), "hermes-tui")
        self.assertEqual(out, [Path("/r") / "hermes-agent" / "ui-tui" / "dist" / "entry.js"])

    def test_the_tui_is_built_with_hermes_pm_node(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / "home"
            exe = "node.exe" if bc._is_windows() else "bin/node"
            for name in ("node-24.1.0-x", "node-26.12.1-x"):
                (home / "tools" / name / exe).parent.mkdir(parents=True, exist_ok=True)
                (home / "tools" / name / exe).write_text("")
                time.sleep(0.02)
            with unittest.mock.patch.dict(os.environ, {"HERMES_HOME": str(home)}):
                found = bc._hermes_pm_node_dir(Path(tmp))
            expected = home / "tools" / "node-26.12.1-x"
            self.assertEqual(found, expected if bc._is_windows() else expected / "bin")

            with unittest.mock.patch.dict(os.environ, {"HERMES_HOME": str(Path(tmp) / "nowhere")}):
                self.assertIsNone(bc._hermes_pm_node_dir(Path(tmp)))


if __name__ == "__main__":
    unittest.main()
