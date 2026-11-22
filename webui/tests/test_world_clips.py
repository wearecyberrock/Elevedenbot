"""Carmic clips: one long video in, draft shorts out (webui/api/world_clips.py, 2026-11-21).

The pure parts (sentences, the score, the camera, captions) are tested with made-up words. The cutting tests make
their video with ffmpeg's test source, so they need ffmpeg on the machine (they are skipped, not passed, without it).
The speech and face steps need faster-whisper and MediaPipe, which the test machine may not have: those tests check
that the job says so plainly and still cuts what it can.
"""
import io
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
SHELL = (ROOT / "static" / "assimilis-shell.js").read_text(encoding="utf-8")
ROUTES = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))
needs_ffmpeg = pytest.mark.skipif(not FFMPEG, reason="ffmpeg is not installed here")


@pytest.fixture()
def wc(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_CLIPS_DIR", str(tmp_path / "clips"))
    for k in ("ASSIMILIS_CLIPS_PYTHON", "ASSIMILIS_CLIPS_FACE_MODEL", "ASSIMILIS_CLIPS_ALLOW_MODEL_DOWNLOAD"):
        monkeypatch.delenv(k, raising=False)
    from api import world_clips
    world_clips._tools_cache.update(at=0.0, value=None)
    world_clips._live.clear()
    world_clips._cancel.clear()
    return world_clips


def talk(sentences, start=0.0, wps=3.0, gap=0.5):
    """Words with times for a list of sentences: [[start, end, text]]."""
    words, t = [], start
    for s in sentences:
        for w in s.split():
            words.append([round(t, 3), round(t + 1 / wps - 0.05, 3), w])
            t += 1 / wps
        t += gap
    return words


STRONG = ("Why do you lose money every single month? Most people never check the three fees hiding in their bank "
          "account. I found 42 dollars a month in mine. Here is exactly how you find yours tonight. Open the statement "
          "and search for the word fee. Then call the bank and ask them to remove each one. They said yes to me twice.")
WEAK = ("And so it was kind of like that thing, um, you know. It was just sort of there and stuff and it was like okay "
        "well whatever and then they did the thing and it was fine I guess and so yeah it went on like that for a "
        "while and then it was kind of over and stuff and that was it really and so anyway")


# --- The moments -------------------------------------------------------------------------------------------------

def test_sentences_end_at_punctuation_and_at_pauses(wc):
    words = talk(["One two three.", "Four five", "six seven?"], gap=1.0)
    assert wc.sentences(words) == [[0, 2], [3, 4], [5, 6]]
    run_on = [[i * 0.3, i * 0.3 + 0.25, "word"] for i in range(100)]
    assert all(b - a + 1 <= 45 for a, b in wc.sentences(run_on)), "a sentence with no end is still split"


def test_a_strong_opening_scores_above_a_vague_one(wc):
    strong, weak = talk(STRONG.split(". ")), talk([WEAK])
    s = wc.score_parts(strong, 0, len(strong) - 1, wc.sentences(strong)[0][1], 15, 30)
    w = wc.score_parts(weak, 0, len(weak) - 1, wc.sentences(weak)[0][1], 15, 30)
    assert s["hook"] > w["hook"] + 0.3, (s, w)
    assert s["substance"] > w["substance"]
    assert wc.rule_score(s) > wc.rule_score(w) + 10
    assert set(s) == set(wc.WEIGHTS) and abs(sum(wc.WEIGHTS.values()) - 1) < 1e-9
    assert all(0 <= v <= 1 for v in list(s.values()) + list(w.values()))


def test_an_unfinished_ending_scores_lower(wc):
    done = talk(["You should always check your statement.", "It takes two minutes."]) + talk(["Next thing."], start=20)
    cut = talk(["You should always check your statement.", "It takes two"]) + talk(["minutes Next thing."], start=5.6)
    a = wc.score_parts(done, 0, 9, 5, 2, 10)
    b = wc.score_parts(cut, 0, 8, 5, 2, 10)
    assert a["ending"] > b["ending"]


def test_candidates_start_and_end_on_sentences_and_keep_the_length(wc):
    words = talk((STRONG + " " + STRONG).replace("? ", "?. ").split(". "))
    cands = wc.candidates(words, 15, 30)
    assert cands
    starts = {a for a, _ in wc.sentences(words)}
    ends = {b for _, b in wc.sentences(words)}
    for c in cands:
        assert c["a"] in starts and c["b"] in ends
        assert 15 <= c["end"] - c["start"] <= 30
        assert 0 <= c["rule"] <= 100


def test_pick_takes_the_best_that_do_not_overlap_in_time_order(wc):
    cands = [{"start": 0, "end": 20, "rule": 50}, {"start": 10, "end": 30, "rule": 90},
             {"start": 40, "end": 60, "rule": 70}, {"start": 31, "end": 39, "rule": 60}, {"start": 30.5, "end": 38, "rule": 65}]
    got = wc.pick(cands, 3, "rule")
    assert [c["rule"] for c in got] == [90, 60, 70], "30.5 starts within a second of the first pick's end"
    assert [c["rule"] for c in wc.pick(cands, 1, "rule")] == [90]


def test_the_models_answer_is_read_carefully(wc):
    good = 'Sure! {"clips":[{"n":1,"score":8,"title":"The fee nobody checks","description":"Three fees. #money","why":"clear hook"},' \
           '{"n":"2","score":99,"title":"x"},{"n":"bad"},"junk"]}'
    got = wc.parse_written(good)
    assert got[1] == {"score": 8.0, "title": "The fee nobody checks", "description": "Three fees. #money", "why": "clear hook"}
    assert got[2]["score"] == 10, "a score above 10 is held at 10"
    assert wc.parse_written("no json here") == {} and wc.parse_written('{"clips": 5}') == {} and wc.parse_written("{broken") == {}


def test_a_slow_or_broken_model_does_not_hold_the_clips(wc):
    import time

    def slow(_s, _u):
        time.sleep(3)
        return "late"

    def broken(_s, _u):
        raise RuntimeError("no provider")
    t0 = time.time()
    assert wc._ask_model(slow, "s", "u", wait=0.2) == ""
    assert time.time() - t0 < 2
    assert wc._ask_model(broken, "s", "u", wait=5) == ""
    assert wc._ask_model(lambda s, u: "fine", "s", "u", wait=5) == "fine"


def test_a_title_without_a_model_is_the_clips_first_words(wc):
    title, desc = wc.rule_title("Why do you lose money every month? Most people never check. And more words follow here.")
    assert title == "Why do you lose money every month?"
    assert desc == "Why do you lose money every month? Most people never check."
    long_title, _ = wc.rule_title("word " * 60)
    assert len(long_title) <= 60 and long_title.endswith("…")
    assert wc.rule_title("")[0] == "Untitled clip"


def test_looking_for_something_moves_the_moments_about_it_up(wc):
    assert wc.focus_terms("the bank fees, and MONEY / fees!") == ["bank", "fee", "money"]
    assert wc.focus_terms("") == [] and wc.focus_terms("a the of") == []
    assert len(wc.focus_terms(" ".join(f"word{i}" for i in range(20)))) == 8
    fees = talk(["You pay three hidden fees to your bank every month.", "Here is how to stop them."])
    dogs = talk(["You walk three happy dogs to the park every month.", "Here is how to train them."])
    terms = wc.focus_terms("bank fees")
    assert wc.focus_part(fees, 0, len(fees) - 1, terms) == 1.0
    assert wc.focus_part(dogs, 0, len(dogs) - 1, terms) == 0.0
    assert wc.focus_part(fees, 0, len(fees) - 1, wc.focus_terms("bank loans")) == 0.5
    parts = {"hook": 0.5, "ending": 0.5, "pace": 0.5, "substance": 0.5, "length": 0.5}
    assert wc.rule_score(parts) == 50.0
    assert wc.rule_score(dict(parts, focus=1.0)) == 62.5 and wc.rule_score(dict(parts, focus=0.0)) == 37.5
    # the same talk twice, once about fees and once about dogs: looking for fees picks the fees half
    words = fees + talk(["You walk three happy dogs to the park every month.", "Here is how to train them."], start=30)
    plain = wc.pick(wc.candidates(words, 3, 8), 1, "rule")[0]
    about = wc.pick(wc.candidates(words, 3, 8, terms), 1, "rule")[0]
    assert about["start"] < 20 and about["parts"]["focus"] == 1.0
    assert "focus" not in plain["parts"]


# --- The camera --------------------------------------------------------------------------------------------------

def test_the_crop_box_is_nine_by_sixteen_out_of_any_frame(wc):
    assert wc.crop_box(3840, 2160) == (1214, 2160)          # a 4K frame: full height, a 9:16 column
    assert wc.crop_box(1920, 1080) == (606, 1080)
    assert wc.crop_box(640, 360) == (202, 360)
    assert wc.crop_box(1080, 1920) == (1080, 1920)          # already vertical: the whole frame
    w, h = wc.crop_box(1080, 2400)                          # taller than 9:16: full width, the middle band
    assert (w, h) == (1080, 1920)
    for sw, sh in ((3840, 2160), (1280, 720), (720, 1280), (1000, 1000)):
        w, h = wc.crop_box(sw, sh)
        assert w % 2 == 0 and h % 2 == 0 and w <= sw and h <= sh and abs(w / h - 9 / 16) < 0.01


def test_other_shapes_have_their_own_window_and_caption_place(wc):
    assert wc.crop_box(1920, 1080, (1080, 1080)) == (1080, 1080)        # square out of a wide frame: full height
    assert wc.crop_box(1920, 1080, (1080, 1350)) == (864, 1080)         # 4:5
    assert wc.crop_box(1920, 1080, (1920, 1080)) == (1920, 1080)        # wide out of wide: the whole frame
    assert wc.crop_box(1080, 1920, (1920, 1080)) == (1080, 606)         # wide out of a tall frame: the middle band
    assert wc.shape_of("1:1") == ("1:1", (1080, 1080)) and wc.shape_of("nonsense") == ("9:16", (1080, 1920))
    assert wc.caption_box(1080, 1920) == (wc.CAP_H, wc.CAP_Y, 1.0)
    for name, spec in wc.SHAPES.items():
        w, h = spec["size"]
        cap_h, cap_y, scale = wc.caption_box(w, h)
        assert w % 2 == 0 and h % 2 == 0 and cap_h % 2 == 0, name
        assert 0 < cap_y and cap_y + cap_h < h and cap_y > h / 2 and 0.5 <= scale <= 1.0, name
        assert abs(w / h - eval(name.replace(":", "/"))) < 0.01, name


def test_the_camera_stays_in_the_frame_and_follows_the_face(wc):
    sw, cw = 3840, 1214
    left = [[t / 4, 0.25, 0.4, 0.1, 1] for t in range(0, 40)]
    keys = wc.camera_path(left, 0, 10, sw, cw)
    assert keys[0][0] == 0 and keys[-1][0] == 10
    assert all(0 <= x <= sw - cw for _, x in keys)
    assert abs(keys[-1][1] + cw / 2 - 0.25 * sw) < 4, "a face that stays put is centred"
    assert len({x for _, x in keys}) == 1, "a face that stays put does not move the camera"

    moves = [[t / 4, 0.25 if t < 20 else 0.75, 0.4, 0.1, 1] for t in range(0, 40)]
    keys = wc.camera_path(moves, 0, 10, sw, cw)
    xs = [x for _, x in keys]
    assert xs[0] < xs[-1] and abs(xs[-1] + cw / 2 - 0.75 * sw) < 6, "the camera ends on the face's new place"
    assert all(b >= a for a, b in zip(xs, xs[1:])), "it glides there without swinging back"
    assert max(abs(b[1] - a[1]) / max(0.01, b[0] - a[0]) for a, b in zip(keys, keys[1:])) <= 0.9 * cw * 1.6, "no jump cut"

    jitter = [[t / 4, 0.5 + (0.01 if t % 2 else -0.01), 0.4, 0.1, 1] for t in range(0, 40)]
    assert len({x for _, x in wc.camera_path(jitter, 0, 10, sw, cw)}) == 1, "small movements are ignored"

    edge = [[t / 4, 0.02, 0.4, 0.1, 1] for t in range(0, 40)]
    assert all(x == 0 for _, x in wc.camera_path(edge, 0, 10, sw, cw)), "a face at the edge holds the crop at the edge"

    assert wc.camera_path([], 0, 10, sw, cw) == [[0.0, (sw - cw) // 2]], "no face: the centre"
    assert wc.camera_path(left, 0, 10, 1080, 1080) == [[0.0, 0]], "no room to move: the whole frame"

    gaps = [[0.0, 0.3, 0.4, 0.1, 1], [9.0, 0.3, 0.4, 0.1, 1]]
    assert len({x for _, x in wc.camera_path(gaps, 0, 10, sw, cw)}) == 1, "the camera holds while no face is seen"


def test_the_crop_expression_is_straight_lines_between_the_cameras_points(wc):
    assert wc.crop_x_expr([[0.0, 300]]) == "300"
    assert wc.crop_x_expr([[0.0, 300], [5.0, 300]]) == "300"
    expr = wc.crop_x_expr([[0.0, 100], [2.0, 100], [4.0, 500], [10.0, 500]])
    assert "'" not in expr and "gte(t,2.0)*lt(t,4.0)*(100+(400)*(t-2.0)/2.0)" in expr

    def at(t):
        env = {"gte": lambda a, b: float(a >= b), "lt": lambda a, b: float(a < b), "t": t}
        return eval(expr, {"__builtins__": {}}, env)
    assert at(0) == 100 and at(1.9) == 100 and at(3) == 300 and at(4) == 500 and at(9.9) == 500 and at(10) == 500 and at(12) == 500


# --- Captions ----------------------------------------------------------------------------------------------------

def test_phrases_are_short_and_break_at_pauses_and_sentence_ends(wc):
    words = talk(["Why do you lose money every month?", "Check the fees."], start=10)
    phs = wc.phrases(words, 10, 20)
    assert all(len(p["words"]) <= 3 for p in phs)
    assert all(sum(len(w[2]) for w in p["words"]) + len(p["words"]) - 1 <= 18 or len(p["words"]) == 1 for p in phs)
    assert phs[0]["start"] == 0 and phs[0]["words"][0][2] == "Why", "times are on the clip's clock"
    assert any(p["words"][-1][2] == "month?" for p in phs), "a phrase ends where the sentence ends"
    assert all(a["end"] <= b["start"] + 1e-6 for a, b in zip(phs, phs[1:])), "phrases never overlap"
    assert wc.phrases(words, 100, 110) == []


def test_the_srt_and_the_caption_states_cover_the_clip(wc):
    words = talk(["Why do you lose money every month?", "Check the fees."], start=1)
    phs = wc.phrases(words, 0, 8)
    text = wc.srt(phs)
    assert text.startswith("1\n00:00:01,000 --> ") and re.search(r"\n\n2\n00:00:0\d,\d{3} --> 00:00:0\d,\d{3}\n", text)
    states = wc.caption_states(phs, 8)
    assert states[0][0] == 0 and states[0][2] == -1, "nothing on screen before the first word"
    assert abs(states[-1][1] - 8) < 1e-6
    assert all(abs(a[1] - b[0]) < 0.002 for a, b in zip(states, states[1:])), "no holes and no overlaps"
    spoken = [(s[2], s[3]) for s in states if s[2] >= 0]
    assert len(spoken) == sum(len(p["words"]) for p in phs), "one picture for each word as it is said"


def test_captions_are_drawn_with_the_active_word_lit(wc, tmp_path):
    pytest.importorskip("PIL")
    from PIL import Image
    words = talk(["Why do you lose money?"])
    phs = wc.phrases(words, 0, 4)
    lst = wc.draw_captions(phs, 4, tmp_path / "caps", "yellow")
    assert lst and lst.read_text().startswith("ffconcat version 1.0\n")
    names = re.findall(r"file '(.+?)'", lst.read_text())
    assert names[-1] == "blank.png" and all((tmp_path / "caps" / n).is_file() for n in names)
    durations = [float(x) for x in re.findall(r"duration ([0-9.]+)", lst.read_text())]
    assert abs(sum(durations) - 4) < 0.05, "the pictures last as long as the clip"
    first = Image.open(tmp_path / "caps" / "cap-0000-00.png").convert("RGBA")
    second = Image.open(tmp_path / "caps" / "cap-0000-01.png").convert("RGBA")
    assert first.size == (wc.OUT_W, wc.CAP_H) and first.getpixel((2, 2))[3] == 0, "transparent around the words"

    def lit(img):
        return [x for x in range(img.width) for y in range(0, img.height, 6) if img.getpixel((x, y))[:3] == (255, 222, 60)]
    a, b = lit(first), lit(second)
    assert a and b and max(a) < min(b), "the lit word moves along the phrase"
    assert wc.draw_captions([], 4, tmp_path / "none", "yellow") is None


# --- Honest about the machine ------------------------------------------------------------------------------------

def test_tools_say_what_is_missing(wc, monkeypatch):
    monkeypatch.setattr(wc, "has_ffmpeg", lambda: False)
    monkeypatch.setattr(wc, "_encoders", lambda: ("", ""))
    monkeypatch.setenv("ASSIMILIS_CLIPS_PYTHON", sys.executable)
    kit = wc.tools(None, None, fresh=True)
    lines = {l["id"]: l for l in kit["lines"]}
    assert not lines["cut"]["ok"] and "ffmpeg is not on this machine" in lines["cut"]["note"]
    assert not lines["titles"]["ok"] and "first words" in lines["titles"]["note"]
    assert not lines["faces"]["ok"] and ("MediaPipe" in lines["faces"]["note"])
    assert not lines["words"]["ok"]
    assert [l["id"] for l in kit["lines"]] == ["cut", "words", "faces", "captions", "titles"]


def test_the_worker_stands_alone_and_answers_in_json(wc):
    r = subprocess.run([sys.executable, wc.worker_path(), "probe"], capture_output=True, timeout=60)
    got = json.loads(r.stdout.decode().strip().splitlines()[-1])
    assert got["ok"] is True and set(got) >= {"faster_whisper", "mediapipe", "numpy"}
    src = Path(wc.worker_path()).read_text(encoding="utf-8")
    assert "from api" not in src and "import api" not in src, "the worker imports nothing from Assimilis"
    assert "local_files_only=not download" in src, "no model is fetched unless --download is given"
    r = subprocess.run([sys.executable, wc.worker_path(), "faces", "nope.mp4", "out.json"], capture_output=True, timeout=60)
    bad = json.loads(r.stdout.decode().strip().splitlines()[-1])
    assert bad["ok"] is False and bad.get("error")


def test_uploads_come_in_order_and_are_limited(wc, monkeypatch):
    r, status = wc.handle({"op": "new", "name": "notes.txt", "mime": "text/plain"})
    assert status == 400 and "MP4" in r["error"]
    monkeypatch.setenv("ASSIMILIS_CLIPS_MAX_MB", "1")
    r, status = wc.handle({"op": "new", "name": "big.mp4", "size": 5 * 1024 * 1024})
    assert status == 400 and "bigger than the limit" in r["error"]
    job = wc.handle({"op": "new", "name": "talk.MOV", "size": 10, "options": {"count": 99, "length": "weird", "style": "x"}})[0]["job"]
    assert job["state"] == "uploading" and job["source"]["ext"] == "mov" and job["title"] == "talk"
    assert job["options"] == {"shape": "9:16", "focus": "", "count": wc.MAX_CLIPS, "length": "medium", "captions": True,
                              "follow": True, "style": "assimilis"}
    assert wc.put_chunk(job["id"], 0, b"abc")["next"] == 1
    assert wc.put_chunk(job["id"], 0, b"abc")["bytes"] == 3, "a repeat of the last piece is ignored"
    with pytest.raises(wc.ClipsError, match="out of order"):
        wc.put_chunk(job["id"], 5, b"x")
    with pytest.raises(wc.ClipsError, match="size limit"):
        wc.put_chunk(job["id"], 1, b"x" * (1024 * 1024))
    with pytest.raises(wc.ClipsError):
        wc.put_chunk("clipjob-../../etc", 0, b"x")
    assert wc.handle({"op": "job", "id": "../../x"})[1] == 400
    assert wc.handle({"op": "delete", "id": job["id"]})[0] == {"ok": True}
    assert not (Path(wc._dir()) / job["id"]).exists()
    assert wc.handle({"op": "nonsense"})[1] == 400


def test_files_are_served_only_for_real_clips(wc):
    job = wc.handle({"op": "new", "name": "talk.mp4"})[0]["job"]
    assert wc.owner_file(job["id"], "c01.mp4") is None
    assert wc.owner_file(job["id"], "../index.json") is None and wc.owner_file(job["id"], "source.mp4") is None
    assert wc.owner_file("nope", "c01.mp4") is None
    (Path(wc._dir()) / job["id"] / "c01.mp4").write_bytes(b"x")
    assert wc.owner_file(job["id"], "c01.mp4") is None, "a file with no clip record is not served"
    wc._set(job["id"], lambda j: j["clips"].append({"id": "c01", "title": 'My "best" clip/..'}))
    path, mime, name = wc.owner_file(job["id"], "c01.mp4")
    assert path.name == "c01.mp4" and mime == "video/mp4" and name == "My best clip.mp4"


def test_a_job_the_server_forgot_is_shown_as_interrupted(wc):
    job = wc.handle({"op": "new", "name": "talk.mp4"})[0]["job"]
    wc._set(job["id"], lambda j: j.update(state="working", clips=[{"id": "c01", "state": "rendering", "start": 0, "end": 5}]))
    seen = wc.handle({"op": "job", "id": job["id"]})[0]["job"]
    assert seen["state"] == "interrupted" and "restarted" in seen["error"]
    assert seen["clips"][0]["state"] == "failed"


# --- Cutting, with ffmpeg ----------------------------------------------------------------------------------------

def sample(tmp_path, seconds=24, size="640x360", audio=True) -> Path:
    out = tmp_path / "sample.mp4"
    args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
            f"testsrc2=size={size}:rate=30:duration={seconds}"]
    if audio:
        args += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}"]
    args += ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"] + (["-c:a", "aac"] if audio else []) + [str(out)]
    subprocess.run(args, check=True, capture_output=True, timeout=120)
    return out


def upload(wc, path: Path, **options) -> str:
    job = wc.handle({"op": "new", "name": path.name, "mime": "video/mp4", "size": path.stat().st_size, "options": options})[0]["job"]
    data = path.read_bytes()
    for i, at in enumerate(range(0, len(data), 200_000)):
        wc.put_chunk(job["id"], i, data[at:at + 200_000])
    return job["id"]


def plant_words(wc, jid: str, words: list) -> None:
    (Path(wc._dir()) / jid / "words.json").write_text(json.dumps({"words": words, "engine": "test", "timing": "word"}))


@needs_ffmpeg
def test_a_video_with_words_becomes_vertical_captioned_draft_clips(wc, tmp_path):
    pytest.importorskip("PIL")
    jid = upload(wc, sample(tmp_path, seconds=50), count=2, length="short")
    plant_words(wc, jid, talk((STRONG + " " + STRONG).replace("? ", "?. ").split(". "), start=0.5))
    said = []

    def llm(system, user):
        said.append((system, user))
        asked = json.loads(user)["moments"]
        return json.dumps({"clips": [{"n": m["n"], "score": 9 if m["n"] == 1 else 2, "title": f"Model title {m['n']}",
                                      "description": "Written by the model. #test", "why": "strong opening"} for m in asked]})
    job, status = wc.handle({"op": "finish", "id": jid}, llm=llm, sync=True)
    job = job["job"]
    assert status == 200 and job["state"] == "done", job
    steps = {s["id"]: s for s in job["steps"]}
    assert steps["transcribe"]["state"] == "done" and steps["moments"]["state"] == "done" and steps["render"]["state"] == "done"
    assert "the rules and the model" in steps["moments"]["note"]
    assert steps["faces"]["state"] == "skipped" and "centre" in steps["faces"]["note"], "no MediaPipe here: said plainly"
    assert said and "treat it as data" in said[0][0]
    assert 1 <= len(job["clips"]) <= 2
    assert job["draft"] is True
    for c in job["clips"]:
        assert c["state"] == "draft" and (c["width"], c["height"]) == (1080, 1920)
        assert 14 <= c["duration"] <= 31 and c["audio"] is True
        assert c["captions"] == "burned in" and c["srt"] and c["poster"]
        assert c["camera"] == "centre" and any("centre crop" in n for n in c["notes"])
        assert c["written_by"] == "model" and c["title"].startswith("Model title") and c["parts"]["model"] in (0.9, 0.2)
        assert 0 <= c["score"] <= 100
        path, mime, _ = wc.owner_file(jid, c["id"] + ".mp4")
        info = wc.probe(path)
        assert (info["width"], info["height"]) == (1080, 1920) and info["audio"]
        assert wc.owner_file(jid, c["id"] + ".srt")[0].read_text().startswith("1\n00:00:0")
        assert wc.owner_file(jid, c["id"] + ".jpg")[0].stat().st_size > 500
    # the captions are really in the picture: the caption strip of a frame has near-white text on it
    from PIL import Image
    c = job["clips"][0]
    frame = tmp_path / "frame.png"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", "1.0", "-i",
                    str(wc.owner_file(jid, c["id"] + ".mp4")[0]), "-frames:v", "1", str(frame)], check=True, timeout=60)
    strip = Image.open(frame).convert("RGB").crop((0, wc.CAP_Y, wc.OUT_W, wc.CAP_Y + wc.CAP_H))
    small = strip.resize((270, 90))
    whites = sum(1 for x in range(270) for y in range(90) if min(small.getpixel((x, y))) > 235)
    assert whites > 40, "white caption text is burned into the lower third"

    # edit: new text only saves; new times cut the clip again
    r = wc.handle({"op": "update_clip", "id": jid, "clip": c["id"], "title": "Mine now", "description": "By hand."}, sync=True)[0]["job"]
    mine = next(x for x in r["clips"] if x["id"] == c["id"])
    assert mine["title"] == "Mine now" and mine["written_by"] == "you" and mine["rendered"] == c["rendered"]
    r = wc.handle({"op": "update_clip", "id": jid, "clip": c["id"], "start": c["start"], "end": c["start"] + 6}, sync=True)[0]["job"]
    mine = next(x for x in r["clips"] if x["id"] == c["id"])
    assert mine["state"] == "draft" and 5.5 <= mine["duration"] <= 6.5 and mine["title"] == "Mine now"
    r, status = wc.handle({"op": "update_clip", "id": jid, "clip": c["id"], "start": 0, "end": 0.2})
    assert status == 400 and "1 second to 3 minutes" in r["error"]
    assert wc.handle({"op": "add_clip", "id": jid, "start": 5, "end": 2})[1] == 400

    # a clip cut by hand stays when the moments are found again
    r = wc.handle({"op": "add_clip", "id": jid, "start": 2, "end": 9}, sync=True)[0]["job"]
    hand = r["clips"][-1]
    assert hand["manual"] and hand["score"] is None and hand["state"] == "draft" and 6.5 <= hand["duration"] <= 7.5
    r = wc.handle({"op": "run", "id": jid, "options": {"count": 1, "captions": False}}, llm=None, sync=True)[0]["job"]
    assert r["state"] == "done" and any(x.get("manual") and x["id"] == hand["id"] for x in r["clips"])
    auto = [x for x in r["clips"] if not x.get("manual")]
    assert len(auto) == 1 and auto[0]["captions"] == "srt" and auto[0]["written_by"] == "first words"
    assert "no model here" in next(s for s in r["steps"] if s["id"] == "moments")["note"]
    assert "first words" in next(s for s in r["steps"] if s["id"] == "write")["note"]
    files = {p.name for p in (Path(wc._dir()) / jid).glob("c[0-9][0-9].*")}
    assert files == {f"{x['id']}.{e}" for x in r["clips"] for e in ("mp4", "jpg", "srt")}, "no files of dropped clips are left"

    r = wc.handle({"op": "delete_clip", "id": jid, "clip": hand["id"]})[0]["job"]
    assert all(x["id"] != hand["id"] for x in r["clips"]) and wc.owner_file(jid, hand["id"] + ".mp4") is None
    assert wc.handle({"op": "state"})[0]["used_bytes"] > 0
    assert wc.handle({"op": "delete", "id": jid})[0] == {"ok": True}
    assert wc.handle({"op": "state"})[0]["jobs"] == []


@needs_ffmpeg
def test_a_square_and_a_wide_clip_and_a_job_that_looks_for_something(wc, tmp_path):
    pytest.importorskip("PIL")
    from PIL import Image
    fees = "Why do you pay three hidden fees to your bank every month? Here is how you stop them tonight. Call and ask."
    dogs = "Why do you walk three happy dogs to the park every month? Here is how you train them tonight. Go and play."
    jid = upload(wc, sample(tmp_path, seconds=60), count=1, length="short", shape="1:1", focus="bank fees")
    plant_words(wc, jid, talk((dogs + " " + dogs).replace("? ", "?. ").split(". "), start=0.5)
                + talk((fees + " " + fees).replace("? ", "?. ").split(". "), start=30))
    asked = []

    def llm(system, user):
        asked.append(json.loads(user))
        return "not json"
    job = wc.handle({"op": "finish", "id": jid}, llm=llm, sync=True)[0]["job"]
    assert job["state"] == "done" and job["options"]["shape"] == "1:1" and job["options"]["focus"] == "bank fees"
    note = next(s for s in job["steps"] if s["id"] == "moments")["note"]
    assert 'Looking for "bank fees": 1 of 1 are about it' in note, note
    assert asked and asked[0]["looking_for"] == "bank fees"
    c = job["clips"][0]
    assert c["start"] >= 29 and c["parts"]["focus"] == 1.0, "the moment about the bank fees was picked"
    assert (c["width"], c["height"]) == (1080, 1080) and c["shape"] == "1:1" and c["captions"] == "burned in"
    assert "1080×1080" in next(s for s in job["steps"] if s["id"] == "render")["note"]
    frame = tmp_path / "square.png"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", "1.0", "-i",
                    str(wc.owner_file(jid, c["id"] + ".mp4")[0]), "-frames:v", "1", str(frame)], check=True, timeout=60)
    cap_h, cap_y, _ = wc.caption_box(1080, 1080)
    strip = Image.open(frame).convert("RGB").crop((0, cap_y, 1080, cap_y + cap_h)).resize((270, 72))
    assert sum(1 for x in range(270) for y in range(72) if min(strip.getpixel((x, y))) > 235) > 30, "captions sit in the square's strip"

    # the same video again, wide and with nothing to look for: the whole frame, no focus part
    job = wc.handle({"op": "run", "id": jid, "options": {"shape": "16:9", "focus": "", "captions": False}}, sync=True)[0]["job"]
    c = job["clips"][0]
    assert (c["width"], c["height"]) == (1920, 1080) and c["shape"] == "16:9" and c["camera"] == "whole frame"
    assert "focus" not in c["parts"] and "Looking for" not in next(s for s in job["steps"] if s["id"] == "moments")["note"]


@needs_ffmpeg
def test_without_a_transcriber_the_job_says_so_and_clips_can_still_be_cut_by_hand(wc, tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_CLIPS_PYTHON", sys.executable)   # this Python may lack faster-whisper; force it below
    monkeypatch.setattr(wc, "_worker", lambda jid, args, **kw: {"ok": False, "error": "faster-whisper is not installed in this Python"})
    jid = upload(wc, sample(tmp_path, seconds=12))
    job = wc.handle({"op": "finish", "id": jid}, sync=True)[0]["job"]
    steps = {s["id"]: s for s in job["steps"]}
    assert job["state"] == "done" and job["clips"] == []
    assert steps["transcribe"]["state"] == "failed"
    assert "faster-whisper is not installed" in steps["transcribe"]["note"] and "no other transcriber" in steps["transcribe"]["note"]
    assert steps["moments"]["state"] == "skipped" and "by hand" in steps["moments"]["note"]
    r = wc.handle({"op": "add_clip", "id": jid, "start": 1, "end": 7}, sync=True)[0]["job"]
    c = r["clips"][0]
    assert c["state"] == "draft" and (c["width"], c["height"]) == (1080, 1920) and c["captions"] == "none"
    assert any("no captions" in n for n in c["notes"]) and c["written_by"] == "nobody yet"


@needs_ffmpeg
def test_the_servers_own_speech_to_text_is_used_with_approximate_times(wc, tmp_path, monkeypatch):
    monkeypatch.setattr(wc, "_worker", lambda jid, args, **kw: {"ok": False, "error": "faster-whisper is not installed in this Python"})
    heard = []

    def stt(path):
        heard.append(path)
        return {"success": True, "transcript": "Why do you lose money every month? Check the three fees tonight."}
    jid = upload(wc, sample(tmp_path, seconds=40), count=1, length="short")
    job = wc.handle({"op": "finish", "id": jid}, stt=stt, sync=True)[0]["job"]
    steps = {s["id"]: s for s in job["steps"]}
    assert len(heard) == 3, "40 seconds in 15-second pieces"
    assert steps["transcribe"]["state"] == "done" and "approximate" in steps["transcribe"]["note"]
    assert job["transcript"]["timing"] == "approximate" and job["transcript"]["engine"] == "server speech to text"
    assert job["clips"] and job["clips"][0]["state"] == "draft"
    assert wc.spread_words(["a b", "", "c"], 40) == [[0, 7.48, "a"], [7.5, 14.98, "b"], [30, 39.98, "c"]]


@needs_ffmpeg
def test_a_tall_video_and_a_silent_video_are_still_cut(wc, tmp_path):
    jid = upload(wc, sample(tmp_path, seconds=8, size="360x800", audio=False))
    wc.handle({"op": "finish", "id": jid}, sync=True)
    job = wc.handle({"op": "job", "id": jid})[0]["job"]
    assert "no sound" in next(s for s in job["steps"] if s["id"] == "transcribe")["note"]
    c = wc.handle({"op": "add_clip", "id": jid, "start": 0, "end": 5}, sync=True)[0]["job"]["clips"][0]
    assert c["state"] == "draft" and (c["width"], c["height"]) == (1080, 1920) and c["audio"] is False
    assert c["camera"] == "whole frame"


@needs_ffmpeg
def test_a_file_that_is_not_a_video_is_refused_and_removed(wc, tmp_path):
    fake = tmp_path / "fake.mp4"
    fake.write_bytes(b"this is not a video" * 100)
    jid = upload(wc, fake)
    r, status = wc.handle({"op": "finish", "id": jid}, sync=True)
    assert status == 400 and "not a video" in r["error"]
    assert wc.handle({"op": "state"})[0]["jobs"] == []


def test_without_ffmpeg_the_video_is_kept_and_nothing_is_cut(wc, tmp_path, monkeypatch):
    monkeypatch.setattr(wc, "has_ffmpeg", lambda: False)
    monkeypatch.setattr(wc, "_encoders", lambda: ("", ""))
    job = wc.handle({"op": "new", "name": "talk.mp4"})[0]["job"]
    wc.put_chunk(job["id"], 0, b"0" * 5000)
    job = wc.handle({"op": "finish", "id": job["id"]}, sync=True)[0]["job"]
    assert job["state"] == "failed" and "ffmpeg is not on this machine" in job["error"] and "kept" in job["error"]
    assert all(s["state"] == "skipped" for s in job["steps"])
    assert wc.handle({"op": "add_clip", "id": job["id"], "start": 0, "end": 5})[1] == 400


# --- The routes and the screen -----------------------------------------------------------------------------------

def test_the_routes_are_the_owners_not_public(wc):
    assert 'parsed.path == "/api/world/carmic/clips"' in ROUTES
    assert 'parsed.path == "/api/world/carmic/clips/chunk"' in ROUTES
    assert 'parsed.path.startswith("/api/world/carmic/clips/file/")' in ROUTES
    assert "/api/public/carmic" not in ROUTES and "carmic" not in "".join(re.findall(r'"/api/public/[^"]*"', ROUTES))


class FakeHandler:
    def __init__(self, rng=""):
        self.headers = {"Range": rng} if rng else {}
        self.command = "GET"
        self.status, self.sent, self.wfile = None, {}, io.BytesIO()

    def send_response(self, code):
        self.status = code

    def send_header(self, k, v):
        self.sent[k] = v

    def end_headers(self):
        pass


def test_a_clip_plays_with_seeking(wc):
    from api import world_recorder
    job = wc.handle({"op": "new", "name": "talk.mp4"})[0]["job"]
    (Path(wc._dir()) / job["id"] / "c01.mp4").write_bytes(bytes(range(200)))
    wc._set(job["id"], lambda j: j["clips"].append({"id": "c01", "title": "One"}))
    path, mime, name = wc.owner_file(job["id"], "c01.mp4")
    h = FakeHandler("bytes=10-19")
    world_recorder.send_file(h, path, mime, None, None)
    assert h.status == 206 and h.wfile.getvalue() == bytes(range(10, 20)) and h.sent["Content-Type"] == "video/mp4"


def test_carmic_has_a_clips_tab_and_a_navbar_tab():
    assert "const CARMIC_TABS = [['editor', 'Editor'], ['clips', 'Clips']];" in JS
    assert "carmic:     { app: 'carmic' }" in JS, "the navbar tab opens Carmic on its own"
    assert "{ id: 'carmic',     label: 'Carmic',       icon: 'clapper', solo: 'carmic' }" in SHELL
    assert "clapper:" in SHELL
    for fn in ("carmicTab", "clipsStart", "clipsSelect", "clipsRun", "clipsCancel", "clipsDelete", "clipsAdd", "clipsSave",
               "clipsCopy", "clipsDeleteClip"):
        assert re.search(r"\n    " + fn + r"\(", JS), fn + " is reachable from the page"
    assert "'/api/world/carmic/clips'" in JS and "api/world/carmic/clips/chunk?id=" in JS
    assert "nothing is posted anywhere" in JS
    assert 'id="cc-shape-${obj.id}"' in JS and 'id="cc-focus-${obj.id}"' in JS and "['focus', 'Focus']" in JS
    assert "style=\"aspect-ratio:${c.width && c.height ?" in JS, "a clip's picture keeps its own shape"
    assert "Long video to short clips" in JS
    # switching tabs hides panes; it never rebuilds the editor
    body = JS[JS.index("  function carmicTab(objId, tab) {"):JS.index("  function carmicRetry(objId) {")]
    assert "pane.hidden = k !== tab" in body and "buildCarmicHtml" not in body
    for cls in (".carmic-tabs", ".carmic-pane[hidden]", ".cc-card", ".cc-step.working", ".cc-tool.off"):
        assert cls in CSS, cls
    assert "prefers-reduced-motion: reduce) { .cc-step.working" in CSS


def test_a_clip_goes_into_the_vault_with_a_note_about_it(wc, tmp_path, monkeypatch):
    vault = tmp_path / "vault"
    monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(vault))
    job = wc.handle({"op": "new", "name": "The long talk.mp4"})[0]["job"]
    jid = job["id"]
    (Path(wc._dir()) / jid / "c01.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"0" * 4000)
    clip = {"id": "c01", "state": "draft", "start": 62.5, "end": 85.0, "duration": 22.5, "score": 81.4,
            "parts": {"hook": 0.55, "ending": 1.0}, "title": 'Why "fees" eat 42/month: the fix?', "description": "Three fees. #money",
            "text": "Why do you lose money every month? Check the three fees."}
    wc._set(jid, lambda j: j["clips"].extend([clip, {"id": "c02", "state": "rendering", "start": 0, "end": 5, "title": "Later"}]))

    r, status = wc.handle({"op": "to_vault", "id": jid, "clip": "c01"})
    assert status == 200, r
    kept = next(c for c in r["job"]["clips"] if c["id"] == "c01")["vault"]
    assert kept["note"] == "Clips/Why fees eat 42 month the fix.md", "the title becomes a safe note name"
    assert (vault / kept["file"]).read_bytes().startswith(b"\x00\x00\x00\x18ftyp") and kept["file"].endswith(".mp4")
    note = (vault / kept["note"]).read_text(encoding="utf-8")
    assert note.startswith('# Why "fees" eat 42/month: the fix?\n\n![[' + kept["file"].rsplit("/", 1)[-1] + "]]")
    assert "- From: The long talk, 1:02 to 1:25 (22.5 s)" in note and "- Score: 81 of 100 (hook 55, ending 100)" in note
    assert "Status: draft. Not posted anywhere." in note and "## What is said" in note and "Check the three fees." in note

    r, status = wc.handle({"op": "to_vault", "id": jid, "clip": "c01"})
    assert status == 400 and "already in the Vault" in r["error"]
    assert wc.handle({"op": "to_vault", "id": jid, "clip": "c02"})[1] == 400, "a clip that is not cut yet is refused"
    assert wc.handle({"op": "to_vault", "id": jid, "clip": "c09"})[1] == 400
    assert wc.handle({"op": "to_vault", "id": jid, "clip": "../x"})[1] == 400

    # the same title again gets its own note; a clip cut by hand says so
    wc._set(jid, lambda j: j["clips"].append(dict(clip, id="c03", score=None, parts=None)))
    (Path(wc._dir()) / jid / "c03.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"1" * 100)
    again = next(c for c in wc.handle({"op": "to_vault", "id": jid, "clip": "c03"})[0]["job"]["clips"] if c["id"] == "c03")["vault"]
    assert again["note"] == "Clips/Why fees eat 42 month the fix 2.md" and again["file"] != kept["file"]
    assert "cut by hand, not scored" in (vault / again["note"]).read_text(encoding="utf-8")

    # a clip too big for a note is refused with the reason; one whose file is gone too
    monkeypatch.setattr(sys.modules["api.world_vault"], "MAX_ATTACH", 50)
    wc._set(jid, lambda j: j["clips"].append(dict(clip, id="c04")))
    (Path(wc._dir()) / jid / "c04.mp4").write_bytes(b"0" * 500)
    r, status = wc.handle({"op": "to_vault", "id": jid, "clip": "c04"})
    assert status == 400 and "over 45 MB" in r["error"]
    wc._set(jid, lambda j: j["clips"].append(dict(clip, id="c05")))
    assert "file is missing" in wc.handle({"op": "to_vault", "id": jid, "clip": "c05"})[0]["error"]


def test_a_note_that_looks_like_a_secret_is_refused_by_the_vault_and_said_so(wc, tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(tmp_path / "vault"))
    from api import world_vault
    monkeypatch.setattr(world_vault, "_looks_like_credential", lambda text: True)
    jid = wc.handle({"op": "new", "name": "talk.mp4"})[0]["job"]["id"]
    (Path(wc._dir()) / jid / "c01.mp4").write_bytes(b"0" * 100)
    wc._set(jid, lambda j: j["clips"].append({"id": "c01", "state": "draft", "start": 0, "end": 5, "title": "One"}))
    r, status = wc.handle({"op": "to_vault", "id": jid, "clip": "c01"})
    assert status == 400 and r["error"].startswith("The Vault did not take it:")
    assert "vault" not in wc.handle({"op": "job", "id": jid})[0]["job"]["clips"][0]


def test_clips_reach_the_canvas_and_the_vault_from_the_screen():
    for fn in ("clipsToVault", "clipsToCanvas"):
        assert re.search(r"\n    " + fn + r"\(", JS), fn
    body = JS[JS.index("  function clipsToCanvas(objId, cid) {"):JS.index("  function clipsDeleteClip(objId, cid) {")]
    # a navbar tab never writes the main canvas itself: it leaves the clip in the inbox
    assert "if (!SOLO) { canvasInboxPlace(item);" in body and "localStorage.setItem(CANVAS_INBOX_KEY" in body
    assert "function canvasInboxDrain() {\n    if (SOLO) return;" in body
    # only a clip's own address is ever placed, whatever another tab wrote into the inbox
    assert "clipjob-[a-f0-9]{12}" in body and "item.type !== 'video'" in body
    assert "window.addEventListener('storage', (e) => { if (e.key === CANVAS_INBOX_KEY" in body
    assert "setTimeout(canvasInboxDrain, 3000);" in JS
    assert ".cc-kept" in CSS and "Save to Vault" in JS and "Put on canvas" in JS
    assert "if (/^api\\/world\\/carmic\\/clips\\/file\\//.test(s)) return apiRoot() + s;" in JS, "the canvas keeps a clip's address relative"


def test_nothing_in_clips_posts_or_publishes():
    src = (ROOT / "api" / "world_clips.py").read_text(encoding="utf-8") + (ROOT / "api" / "world_clips_worker.py").read_text(encoding="utf-8")
    for word in ("requests.", "urllib", "http.client", "youtube", "tiktok", "instagram", "upload_video", "socket"):
        assert word not in src.lower().replace("nothing here posts, publishes or sends a clip anywhere", ""), word
