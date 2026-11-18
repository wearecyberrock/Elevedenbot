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
        self.assertIn("fish_configured", acct["voice"])
        self.assertIn("fish_model", acct["voice"])
        self.assertIn("persona", acct["voice"])

    def test_voice_jarvis_preset_and_fish_config(self):
        self.assertEqual(self.wv.JARVIS_PRESET["voice"], "en-GB-RyanNeural")
        self.assertEqual(self.wv.JARVIS_PRESET["id"], "vp-jarvis")
        self.assertEqual(self.wv.ROAMIE_PRESET["voice"], "en-US-AndrewMultilingualNeural")
        self.assertEqual(self.wv.ROAMIE_PRESET["id"], "vp-roamie")

        out, code = self.wv.handle({"op": "jarvis_preset"})
        self.assertEqual(code, 200, out)
        self.assertEqual(out["profile"]["id"], "vp-jarvis")
        self.assertEqual(out["profile"]["voice"], "en-GB-RyanNeural")
        self.assertIn("presets", out["state"])

        out, code = self.wv.handle({"op": "fish_config", "api_key": "test-fish-secret", "voice": "e13fa398a7f445a685316a3de6089ce7", "persona": "jarvis"})
        self.assertEqual(code, 200, out)
        self.assertTrue(out["state"]["fish"]["configured"])
        self.assertEqual(out["state"]["fish"]["persona"], "jarvis")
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

        with mock.patch.object(self.wv, "fish_speak", return_value=b"\x01\x00\x02\x00") as mpcm:
            out, code = self.wv.handle({"op": "speak_pcm", "text": "[warm] Live PCM.", "engine": "fish", "persona": "roamie"}, speak=fake_speak)
            self.assertEqual(code, 200, out)
            mpcm.assert_called_once()
            self.assertEqual(out["mime"], "audio/pcm")
            self.assertEqual(out["rate"], 44100)
            self.assertIn("pcm_b64", out)

        out, code = self.wv.handle({"op": "fish_config", "clear": True})
        self.assertEqual(code, 200, out)
        self.assertFalse(out["state"]["fish"]["configured"])

    def test_fish_models_fallback_on_402_and_pcm(self):
        import io
        import json
        import urllib.error

        seen_models = []

        def fake_urlopen(req, timeout=25):
            mdl = req.headers.get("Model") or req.headers.get("model")
            seen_models.append((mdl, json.loads(req.data.decode("utf-8"))))
            if mdl == "drama-3":
                raise urllib.error.HTTPError(req.full_url, 402, "Payment Required", {}, io.BytesIO(b""))

            class _Resp:
                def __enter__(self):
                    return self
                def __exit__(self, *a):
                    return False
                def read(self, n):
                    return b"\x01\x00\x02\x00\xff"
            return _Resp()

        with mock.patch.object(self.wv.urllib.request, "urlopen", side_effect=fake_urlopen):
            pcm = self.wv.fish_speak("Hello sir", model="drama-3", api_key="k", output_format="pcm", sample_rate=44100)

        self.assertEqual([m for m, _ in seen_models], ["drama-3", "s2.1-pro"])
        self.assertEqual(seen_models[1][1]["format"], "pcm")
        self.assertEqual(seen_models[1][1]["sample_rate"], 44100)
        self.assertEqual(len(pcm) % 2, 0)
        self.assertEqual(pcm, b"\x01\x00\x02\x00")

    def test_beat_pack_returns_24000hz_pcm(self):
        out, code = self.wv.handle({"op": "beat", "phrase": "One sec.", "persona": "jarvis"})
        self.assertEqual(code, 200, out)
        self.assertEqual(out["engine"], "beat-pack")
        self.assertEqual(out["rate"], 24000)
        self.assertGreater(len(out["pcm_b64"]), 100)

        out2, code2 = self.wv.handle({"op": "beat", "phrase": "On it.", "persona": "roamie"})
        self.assertEqual(code2, 200, out2)
        self.assertEqual(out2["engine"], "beat-pack")
        self.assertEqual(out2["rate"], 24000)

    def test_routes_tts_supports_fish_and_uk_voices(self):
        routes_py = (WEBUI / "api" / "routes.py").read_text(encoding="utf-8")
        self.assertIn('"en-GB-RyanNeural"', routes_py)
        self.assertIn('if engine == "fish":', routes_py)
        self.assertIn("_fish_model_chain", routes_py)


if __name__ == "__main__":
    unittest.main()
