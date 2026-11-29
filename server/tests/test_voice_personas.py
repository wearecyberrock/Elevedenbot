"""Voice choices: the assistant is always Assimilis; JARVIS, Ultron and Roamie are only voices.

The Fish Audio voice Assimilis used so far as "JARVIS" (06cfdb36...) is Ultron's. JARVIS has its own (e13fa398...,
the one Roamies' JARVIS look uses). No voice ever borrows another's Fish id. Saved settings from before Ultron had its
own entry keep the voice the owner hears, now named Ultron.
"""
import json
import os
import subprocess
import shutil
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / "server" / "static"
ULTRON = "06cfdb3653a4496983d6ad77f98cc184"
JARVIS = "e13fa398a7f445a685316a3de6089ce7"


class PersonaTableTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        os.environ["ASSIMILIS_VOICE_DIR"] = self.tmp
        from api import world_voice as wv
        self.wv = wv

    def tearDown(self):
        os.environ.pop("ASSIMILIS_VOICE_DIR", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_three_voices_and_their_fish_ids(self):
        wv = self.wv
        self.assertEqual(list(wv.PERSONAS), ["jarvis", "ultron", "roamie"])
        self.assertEqual(wv.PERSONAS["ultron"]["fish_voice"], ULTRON)
        self.assertEqual(wv.PERSONAS["ultron"]["id"], "vp-ultron")
        self.assertEqual(wv.PERSONAS["jarvis"]["fish_voice"], JARVIS)
        self.assertEqual(wv.PERSONAS["jarvis"]["voice"], "en-GB-RyanNeural")
        self.assertEqual(wv.persona_for_fish_voice(ULTRON), "ultron")
        self.assertEqual(wv.persona_for_fish_voice(wv.ROAMIE_VOICE_ID), "roamie")
        self.assertEqual(wv.persona_key("ULTRON"), "ultron")
        self.assertEqual(wv.persona_key("nobody"), "jarvis")

    def test_profile_id_picks_the_persona(self):
        p, d = self.wv._resolve_persona({"profile": "vp-ultron"}, {})
        self.assertEqual((p, d["fish_voice"]), ("ultron", ULTRON))
        p, _ = self.wv._resolve_persona({}, {"persona": "roamie"})
        self.assertEqual(p, "roamie")

    def test_old_saved_jarvis_with_ultrons_fish_voice_becomes_ultron(self):
        wv = self.wv
        Path(wv._db_file()).parent.mkdir(parents=True, exist_ok=True)
        Path(wv._db_file()).write_text(json.dumps({
            "fish": {"persona": "jarvis", "voice": ULTRON, "model": "s2.1-pro-free"},
            "profiles": [{"id": "vp-jarvis", "name": "JARVIS (Assimilis)", "voice": "en-GB-RyanNeural",
                          "rate": -6, "pitch": -3, "fish_voice": ULTRON}],
        }), encoding="utf-8")
        db = wv._load()
        self.assertEqual(db["fish"]["persona"], "ultron")
        self.assertEqual(db["fish"]["voice"], ULTRON)
        self.assertEqual(next(p for p in db["profiles"] if p["id"] == "vp-jarvis")["fish_voice"], JARVIS)

    def test_beats_come_only_from_the_voices_own_pack(self):
        r = self.wv.get_beat_pcm("On it.", persona="jarvis")
        self.assertEqual(r.get("engine"), "beat-pack")  # JARVIS has clips in Roamies' pack
        # Ultron has no clips: it falls to Edge (or, with no Edge here, to an error), never JARVIS's clips.
        try:
            u = self.wv.get_beat_pcm("On it.", persona="ultron")
        except self.wv.VoiceError:
            u = {}
        self.assertNotEqual(u.get("engine"), "beat-pack")


@unittest.skipUnless(shutil.which("node"), "node is needed")
class BrowserVoiceEngineTest(unittest.TestCase):
    def test_engine_never_gives_jarvis_another_voices_fish_id(self):
        script = r"""
const J = require(process.argv[1]);
const out = {
  keys: Object.keys(J.PERSONAS),
  ultronFish: J.PERSONAS.ultron.fishVoice,
  jarvisFish: J.PERSONAS.jarvis.fishVoice,
  exported: !!J.ULTRON_DEFAULTS,
};
console.log(JSON.stringify(out));
"""
        r = subprocess.run(["node", "-e", script, str(STATIC / "assimilis-jarvis.js")], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout.strip().splitlines()[-1])
        self.assertEqual(out["keys"], ["jarvis", "ultron", "roamie"])
        self.assertEqual(out["ultronFish"], ULTRON)
        self.assertEqual(out["jarvisFish"], JARVIS)
        self.assertTrue(out["exported"])

    def test_world_ui_offers_ultron_and_names_the_assistant_assimilis(self):
        js = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
        self.assertIn("const VOICE_PERSONAS = ['jarvis', 'ultron', 'roamie'];", js)
        self.assertIn("AssimilisWorld.vsJarvisPersona('${jsStr(obj.id)}','ultron')\">Ultron</button>", js)
        self.assertIn("Coordinate Comms // ASSIMILIS", js)
        self.assertIn("const persona = 'ASSIMILIS';", js)  # the tag on the assistant's messages
        self.assertIn("return 'Assimilis Companion';", js)
        self.assertNotIn("'Persona: JARVIS'", js)
        # The server's saved Fish voice only applies to the persona it was saved for.
        self.assertIn("srvFishVoice && srvPersona === persona", js)
        self.assertIn("preferFish: !!fishVoice &&", js)


if __name__ == "__main__":
    unittest.main()
