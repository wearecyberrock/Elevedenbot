"""Tests for Rule 13: zero-rebuild prebuilt manifest, pack extraction, and portable export."""
from __future__ import annotations

import os
import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import build_components as bc  # noqa: E402
import export_portable as ep  # noqa: E402


class ZeroRebuildExportTests(unittest.TestCase):
    def _make_mock_repo(self, tmp: Path) -> tuple[Path, Path, Path]:
        src_file = tmp / "components" / "botkit" / "src" / "app.tsx"
        src_file.parent.mkdir(parents=True, exist_ok=True)
        src_file.write_text("export const x = 1;\n", encoding="utf-8")

        out1 = tmp / "server" / "static" / "botkit-real" / "index.html"
        out2 = tmp / "server" / "static" / "botkit-real" / "botkit-app.js"
        out1.parent.mkdir(parents=True, exist_ok=True)
        out1.write_text("<html>ok</html>", encoding="utf-8")
        out2.write_text("console.log(1);", encoding="utf-8")
        return src_file, out1, out2

    def test_manifest_prevents_rebuild_when_timestamps_shift(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            src_file, out1, out2 = self._make_mock_repo(tmp)
            manifest = bc.write_prebuilt_manifest(tmp, ["botkit"])
            self.assertIn("botkit", manifest["components"])

            # Simulate ZIP/USB extraction making source files appear newer than built outputs
            now = time.time()
            os.utime(out1, (now - 3600, now - 3600))
            os.utime(out2, (now - 3600, now - 3600))
            os.utime(src_file, (now + 3600, now + 3600))

            self.assertFalse(bc._outputs_up_to_date([out1, out2], [src_file]))
            self.assertTrue(bc.is_component_ready(tmp, "botkit"))

            # Modifying a source file must invalidate the hash and require rebuild
            src_file.write_text("export const x = 2;\n", encoding="utf-8")
            self.assertFalse(bc.is_component_ready(tmp, "botkit"))

    def test_prebuilt_pack_auto_install_and_zip_slip_guard(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            _, out1, out2 = self._make_mock_repo(tmp)
            bc.write_prebuilt_manifest(tmp, ["botkit"])

            pack = tmp / f"assimilis-prebuilt-{bc.current_platform_tag()}.zip"
            with zipfile.ZipFile(pack, "w") as zf:
                zf.write(out1, "server/static/botkit-real/index.html")
                zf.write(out2, "server/static/botkit-real/botkit-app.js")
                zf.write(tmp / bc.PREBUILT_MANIFEST_NAME, bc.PREBUILT_MANIFEST_NAME)
                zf.writestr("../zip_slip_evil.txt", "blocked")

            out1.unlink()
            out2.unlink()
            (tmp / bc.PREBUILT_MANIFEST_NAME).unlink()
            self.assertFalse(bc.is_component_ready(tmp, "botkit"))

            old_env = os.environ.get("ASSIMILIS_NO_PREBUILT_DOWNLOAD")
            os.environ["ASSIMILIS_NO_PREBUILT_DOWNLOAD"] = "1"
            try:
                installed = bc.try_install_prebuilt_pack(tmp, ["botkit"], quiet=True)
            finally:
                if old_env is None:
                    os.environ.pop("ASSIMILIS_NO_PREBUILT_DOWNLOAD", None)
                else:
                    os.environ["ASSIMILIS_NO_PREBUILT_DOWNLOAD"] = old_env

            self.assertEqual(installed, ["botkit"])
            self.assertTrue(bc.is_component_ready(tmp, "botkit"))
            self.assertFalse((tmp.parent / "zip_slip_evil.txt").exists())

    def test_portable_export_excludes_secrets_and_maps_keeps_prebuilt(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            self._make_mock_repo(tmp)
            bc.write_prebuilt_manifest(tmp, ["botkit"])

            (tmp / ".env").write_text("API_KEY=secret", encoding="utf-8")
            (tmp / ".env.example").write_text("API_KEY=", encoding="utf-8")
            (tmp / "data" / "accounts").mkdir(parents=True, exist_ok=True)
            (tmp / "data" / "accounts" / "accounts.sqlite").write_text("db", encoding="utf-8")
            (tmp / "server" / "static" / "botkit-real" / "botkit-app.js.map").write_text("map", encoding="utf-8")

            files = ep.collect_export_files(tmp, mode="portable", include_opendesign_deps=False)
            rels = {r for _, r in files}

            self.assertNotIn(".env", rels)
            self.assertIn(".env.example", rels)
            self.assertFalse(any(r.startswith("data/") for r in rels))
            self.assertFalse(any(r.endswith(".map") for r in rels))
            self.assertIn("server/static/botkit-real/botkit-app.js", rels)
            self.assertIn(bc.PREBUILT_MANIFEST_NAME, rels)


if __name__ == "__main__":
    unittest.main()
