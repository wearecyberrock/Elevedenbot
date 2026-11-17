"""The voice studio (VoiceStudio · assimilated): scripts, profiles, stories with resume, transcripts, dubs and exports
(2026-11-17). The speech engine, speech to text and the model are stand-ins; ffmpeg is real when the machine has it.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((ROOT / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
ROUTES = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))
needs_ffmpeg = pytest.mark.skipif(not FFMPEG, reason="ffmpeg is not on this machine")
VOICES = [{"ShortName": "en-GB-SoniaNeural", "Gender": "Female", "Locale": "en-GB",
           "FriendlyName": "Microsoft Sonia Online (Natural) - English (United Kingdom)",
           "VoiceTag": {"ContentCategories": ["General"], "VoicePersonalities": ["Friendly", "Positive"]}},
          {"ShortName": "en-US-GuyNeural", "Gender": "Male", "Locale": "en-US",
           "FriendlyName": "Microsoft Guy Online (Natural) - English (United States)", "VoiceTag": {}},
          {"ShortName": "fr-FR-DeniseNeural", "Gender": "Female", "Locale": "fr-FR",
           "FriendlyName": "Microsoft Denise Online (Natural) - French (France)", "VoiceTag": {}},
          {"ShortName": "not a voice; rm -rf", "Gender": "Male"}]
_TONES = {}


def tone(seconds=0.4):
    if seconds not in _TONES:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", f"sine=f=440:d={seconds}",
                            "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "48k", "-f", "mp3", "-"], capture_output=True)
        _TONES[seconds] = r.stdout
    return _TONES[seconds]


class Engine:
    def __init__(self):
        self.calls = []

    def speak(self, text, voice, rate, pitch):
        self.calls.append((text, voice, rate, pitch))
        return tone(0.3) if FFMPEG else b"ID3fake-mp3-" + text.encode()


@pytest.fixture()
def wv(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_VOICE_DIR", str(tmp_path))
    monkeypatch.setenv("ASSIMILIS_VOICE_NO_WORKER", "1")
    from api import world_voice
    world_voice._hooks.clear()
    return world_voice


def call(wv, op, engine=None, **body):
    e = engine or Engine()
    out, code = wv.handle({"op": op, **body}, speak=e.speak, voices=lambda: VOICES,
                          stt=lambda path: {"success": True, "transcript": f"words of {Path(path).name}"},
                          llm=lambda system, user: "\n".join(re.sub(r"^(\d+)\. ", r"\1. FR ", x) for x in user.splitlines()))
    assert code == 200, out
    return out


def refused(wv, op, **body):
    out, code = wv.handle({"op": op, **body}, speak=Engine().speak, voices=lambda: VOICES)
    assert code == 400, out
    return out["error"]


def setup_voices(wv):
    assert [v["name"] for v in call(wv, "voices")["voices"]] == ["en-GB-SoniaNeural", "en-US-GuyNeural", "fr-FR-DeniseNeural"]
    ann = call(wv, "profile_save", profile={"name": "Ann", "voice": "en-GB-SoniaNeural", "rate": 5})["profile"]
    ben = call(wv, "profile_save", profile={"name": "Ben", "voice": "en-US-GuyNeural", "pitch": -4})["profile"]
    return ann, ben


def test_scripts_have_chapters_speakers_moods_and_pauses(wv):
    s = wv.parse_script("# One\nAnn: (excited) We won! [pause 2s] Really.\n\nThe room went quiet. [laugh]\n# Two\nBen: Fine.\n# Empty\n")
    assert [c["title"] for c in s["chapters"]] == ["One", "Two"]
    one = s["chapters"][0]["lines"]
    assert one[0] == {"speaker": "Ann", "mood": "excited", "text": "We won!", "after": 2.25}
    assert one[1]["text"] == "Really." and one[1]["after"] == 0.6                      # the blank line is a pause
    assert one[2] == {"speaker": "", "mood": "", "text": "The room went quiet.", "after": 0.25}
    assert s["speakers"] == ["Ann", "Ben"] and s["unsupported"] == ["laugh"]
    long = wv.parse_script("word. " * 600)["chapters"][0]["lines"]
    assert len(long) == 3 and all(len(x["text"]) <= wv.PIECE_CHARS for x in long)
    assert wv.parse_script("[pause 99s] Hi")["chapters"][0]["lines"][0]["after"] == 10.0   # pauses are capped


def test_profiles_check_the_voice_and_favourites(wv):
    ann, _ = setup_voices(wv)
    assert ann["rate"] == 5 and ann["pitch"] == 0
    assert "gallery" in refused(wv, "profile_save", profile={"name": "X", "voice": "en-GB-MadeUpNeural"})
    assert "gallery" in refused(wv, "profile_save", profile={"name": "X", "voice": "en-GB-Sonia; rm"})
    assert "Speed" in refused(wv, "profile_save", profile={"name": "X", "voice": "en-GB-SoniaNeural", "rate": 300})
    assert call(wv, "favourite", voice="fr-FR-DeniseNeural", on=True)["state"]["favourites"] == ["fr-FR-DeniseNeural"]
    assert call(wv, "favourite", voice="fr-FR-DeniseNeural", on=False)["state"]["favourites"] == []
    v = call(wv, "voices")["voices"][0]
    assert (v["language"], v["gender"], v["label"], v["personalities"]) == ("English (United Kingdom)", "Female", "Sonia", ["Friendly", "Positive"])


@needs_ffmpeg
def test_a_story_renders_by_chapter_and_resumes(wv):
    ann, ben = setup_voices(wv)
    script = "# Morning\nAnn: (happy) Good morning. [pause 1s]\nBen: Morning.\n# Night\nThe end."
    p = call(wv, "project_save", project={"script": script, "profile": ann["id"], "cast": {"Ben": ben["id"]}})["project"]
    assert p["speakers"] == ["Ann", "Ben"] and p["title"] == "Morning"
    e = Engine()
    call(wv, "render", e, id=p["id"])
    assert wv.work_once() is True and wv.work_once() is False
    done = call(wv, "project", id=p["id"])["project"]
    assert done["status"] == "done", done.get("error")
    assert [o["file"] for o in done["outputs"]] == ["full.mp3", "chapter-01.mp3", "chapter-02.mp3"]
    voices = [(c[1], c[2], c[3]) for c in e.calls]
    assert voices == [("en-GB-SoniaNeural", "+11%", "+4Hz"), ("en-US-GuyNeural", "+0%", "-4Hz"), ("en-GB-SoniaNeural", "+5%", "+0Hz")]
    full = Path(wv._dir(p["id"])) / "full.mp3"
    tags = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:format_tags=comment", "-of", "json", str(full)],
                          capture_output=True, text=True).stdout
    info = json.loads(tags)["format"]
    assert info["tags"]["comment"] == wv.AI_TAG
    assert float(info["duration"]) > 0.9 + 1.0                       # three pieces of 0.3 s, a 1 s pause and the gaps
    e2 = Engine()                                                     # change one line: only that line is spoken again
    call(wv, "project_save", project={"id": p["id"], "script": script.replace("The end.", "The very end.")})
    call(wv, "render", e2, id=p["id"])
    wv.work_once()
    assert [c[0] for c in e2.calls] == ["The very end."]
    assert len(list(wv._dir(p["id"]).glob("piece-*.mp3"))) == 3      # the old piece is gone


def test_a_render_without_a_voice_says_so(wv):
    p = call(wv, "project_save", project={"script": "Hello there."})["project"]
    call(wv, "render", id=p["id"])
    wv.work_once()
    got = call(wv, "project", id=p["id"])["project"]
    assert got["status"] == "error" and "narrator" in got["error"]
    assert "say" in refused(wv, "render", id=call(wv, "project_save", project={"script": "  "})["project"]["id"])


def test_without_a_speech_engine_it_says_so(wv):
    out, code = wv.handle({"op": "state"})                       # routes.py passes no engine without edge-tts
    assert code == 200 and out["speech"] is False
    out, code = wv.handle({"op": "preview", "voice": "en-GB-SoniaNeural"})
    assert code == 400 and "No speech engine" in out["error"]
    assert wv.handle({"op": "voices"}) == ({"voices": []}, 200)  # nothing cached yet, and nothing to ask


@needs_ffmpeg
def test_transcribe_upload_in_pieces_then_dub_a_video(wv, tmp_path):
    ann, _ = setup_voices(wv)
    video = tmp_path / "clip.mp4"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=s=64x48:d=20", "-f", "lavfi",
                    "-i", "sine=f=300:d=20", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(video)], check=True)
    data = video.read_bytes()
    up = call(wv, "upload_start", name="clip.mp4", size=len(data))["project"]
    half = len(data) // 2
    with pytest.raises(wv.VoiceError, match="piece 0"):
        wv.put_chunk(up["id"], "1", data[:half])
    wv.put_chunk(up["id"], "0", data[:half])
    wv.put_chunk(up["id"], "1", data[half:])
    call(wv, "upload_done", id=up["id"])
    wv.work_once()
    t = call(wv, "project", id=up["id"])["project"]
    assert t["status"] == "done", t.get("error")
    assert [(s["start"], s["text"]) for s in t["segments"]] == [(0.0, "words of part0000.wav"), (15.0, "words of part0001.wav")]
    assert t["video"] is True and 19 < t["duration"] < 21
    assert "00:00:15,000 --> 00:00:20" in (wv._dir(up["id"]) / "transcript.srt").read_text()
    call(wv, "segments_save", id=up["id"], segments=[{"text": "Hello"}, {"text": "Goodbye"}])
    assert "Goodbye" in (wv._dir(up["id"]) / "transcript.txt").read_text()
    assert "changed" in refused(wv, "segments_save", id=up["id"], segments=[{"text": "x"}])
    dub = call(wv, "dub", id=up["id"], language="French", profile=ann["id"])["project"]
    e = Engine()
    call(wv, "state", e)
    wv._hooks["speak"] = e.speak
    wv.work_once()
    d = call(wv, "project", id=dub["id"])["project"]
    assert d["status"] == "done", d.get("error")
    assert [s["text"] for s in d["segments"]] == ["FR Hello", "FR Goodbye"] and d["segments"][0]["source_text"] == "Hello"
    assert [o["file"] for o in d["outputs"]] == ["dub.mp3", "dub.mp4", "dub.srt"]
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                str(wv._dir(dub["id"]) / "dub.mp3")], capture_output=True, text=True).stdout)
    assert 15.2 < dur < 16.5                                          # the second line waits for 0:15
    out = call(wv, "export", id=dub["id"], format="wav24", master=True)
    codec = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0",
                            str(wv._dir(dub["id"]) / out["file"])], capture_output=True, text=True).stdout.strip()
    assert out["file"] == "export-wav24-master.wav" and codec == "pcm_s24le"


def test_translation_that_does_not_line_up_is_refused(wv):
    with pytest.raises(wv.VoiceError, match="line up"):
        wv.translate([{"start": 0, "end": 1, "text": "a"}, {"start": 1, "end": 2, "text": "b"}], "French", lambda s, u: "just one line")


def test_uploads_and_files_are_checked(wv):
    assert "audio or video" in refused(wv, "upload_start", name="notes.exe", size=10)
    assert "size" in refused(wv, "upload_start", name="a.mp3", size=10 ** 12)
    with pytest.raises(wv.VoiceError):
        wv.put_chunk("../../etc", "0", b"x")
    up = call(wv, "upload_start", name="a.mp3", size=3)["project"]
    wv.put_chunk(up["id"], "0", b"abc")
    assert wv.file_of(up["id"], "source.mp3")[1] == "audio/mpeg"
    for bad in ("../assimilis-voice.json", "source.mp3/..", ".hidden.mp3", "x" * 90 + ".mp3"):
        assert wv.file_of(up["id"], bad) is None
    assert wv.file_of("../etc", "passwd.txt") is None
    assert refused(wv, "nope") == "Unknown op"


def test_the_world_wires_it_in():
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "voicestudio")
    assert spec["native"] == "voice"
    assert "PLUG_NATIVE.voice = {" in JS and "'/api/world/voice'" in JS
    assert 'find_spec("edge_tts")' in ROUTES
    assert '"/api/world/voice"' in ROUTES and '"/api/world/voice/upload"' in ROUTES and '"/api/world/voice/file"' in ROUTES
    block = CSS[CSS.index("/* The voice studio"):CSS.index("/* end of the voice studio */")]
    assert "#" not in block and "animation" not in block and "transition" not in block
