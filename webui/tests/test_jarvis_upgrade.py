"""Backend tests for the Assimilis JARVIS, Core telemetry, Account HUD, and VoiceStudio Fish/Edge upgrade."""
import importlib
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

WEBUI = Path(__file__).resolve().parent.parent


class TestJarvisUpgradeBackend(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self._orig_voice_dir = os.environ.get("ASSIMILIS_VOICE_DIR")
        self._orig_no_worker = os.environ.get("ASSIMILIS_VOICE_NO_WORKER")
        os.environ["ASSIMILIS_VOICE_DIR"] = self._tmp.name
        os.environ["ASSIMILIS_VOICE_NO_WORKER"] = "1"
        import sys
        if str(WEBUI) not in sys.path:
            sys.path.insert(0, str(WEBUI))
        from api import world_voice
        world_voice._hooks.clear()
        self.wv = importlib.reload(world_voice)

    def tearDown(self):
        if self._orig_voice_dir is None:
            os.environ.pop("ASSIMILIS_VOICE_DIR", None)
        else:
            os.environ["ASSIMILIS_VOICE_DIR"] = self._orig_voice_dir
        if self._orig_no_worker is None:
            os.environ.pop("ASSIMILIS_VOICE_NO_WORKER", None)
        else:
            os.environ["ASSIMILIS_VOICE_NO_WORKER"] = self._orig_no_worker
        self._tmp.cleanup()

    def test_world_manager_machine_has_uptime_and_hostname(self):
        from api import world_manager
        info = world_manager.machine()
        self.assertIn("hostname", info)
        self.assertIn("uptime_s", info)
        self.assertIn("used_pct", info["memory"])
        self.assertIn("disk", info)
        self.assertGreater(info["cpus"], 0)

    def test_main_object_snapshot_has_account_and_preserves_devices_schema(self):
        from api import main_object
        snap = main_object.snapshot()
        self.assertIn("health", snap)
        self.assertIn("account", snap)
        h = snap["health"]
        if not h.get("unavailable"):
            self.assertIn("memory_total_gb", h)
            self.assertIn("disk_total_gb", h)
            self.assertIn("service_list", h)
            self.assertIn("devices_detail", h)
            for d in h.get("devices", []):
                self.assertEqual(set(d.keys()), {"name", "platform", "online"})
        acct = snap["account"]
        self.assertIn("model", acct)
        self.assertIn("memory_total", acct)
        self.assertIn("voice", acct)

    def test_voice_jarvis_preset_and_fish_config(self):
        self.assertEqual(self.wv.JARVIS_PRESET["voice"], "en-GB-RyanNeural")
        self.assertEqual(self.wv.JARVIS_PRESET["id"], "vp-jarvis")

        out, code = self.wv.handle({"op": "jarvis_preset"})
        self.assertEqual(code, 200, out)
        self.assertEqual(out["profile"]["id"], "vp-jarvis")
        self.assertEqual(out["profile"]["voice"], "en-GB-RyanNeural")
        self.assertIn("presets", out["state"])

        out, code = self.wv.handle({"op": "fish_config", "api_key": "test-fish-secret", "voice": "e13fa398a7f445a685316a3de6089ce7"})
        self.assertEqual(code, 200, out)
        self.assertTrue(out["state"]["fish"]["configured"])
        self.assertNotIn("test-fish-secret", str(out["state"]))

        fake_speak_calls = []

        def fake_speak(text, voice, rate, pitch):
            fake_speak_calls.append((text, voice, rate, pitch))
            return b"ID3-fake-mp3"

        out, code = self.wv.handle({"op": "speak", "text": "[calmly] Telemetry online.", "engine": "edge"}, speak=fake_speak)
        self.assertEqual(code, 200, out)
        self.assertTrue(out["ok"])
        self.assertTrue(len(out["audio_b64"]) > 0)
        self.assertEqual(fake_speak_calls[0][0], "Telemetry online.")
        self.assertEqual(fake_speak_calls[0][1], "en-GB-RyanNeural")

        with mock.patch.object(self.wv, "fish_speak", return_value=b"ID3-fish-mp3") as mfish:
            out, code = self.wv.handle({"op": "speak", "text": "System check", "engine": "fish"}, speak=fake_speak)
            self.assertEqual(code, 200, out)
            mfish.assert_called_once()
            self.assertEqual(out["engine"], "fish")

        out, code = self.wv.handle({"op": "fish_config", "clear": True})
        self.assertEqual(code, 200, out)
        self.assertFalse(out["state"]["fish"]["configured"])

    def test_routes_tts_supports_fish_and_uk_voices(self):
        routes_py = (WEBUI / "api" / "routes.py").read_text(encoding="utf-8")
        self.assertIn('"en-GB-RyanNeural"', routes_py)
        self.assertIn('if engine == "fish":', routes_py)


if __name__ == "__main__":
    unittest.main()
