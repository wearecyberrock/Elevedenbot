#!/usr/bin/env python3
"""Carmic clips: the two heavy steps, run as their own short-lived process (webui/api/world_clips.py starts it).

It stands alone on purpose: it imports nothing from Assimilis, so it can run in any Python that has the packages
(ASSIMILIS_CLIPS_PYTHON), and a crash or a big model never takes the web server down with it.

    world_clips_worker.py probe
    world_clips_worker.py transcribe <audio.wav> <out.json> [--model small.en] [--language en] [--download]
    world_clips_worker.py faces <video> <out.json> --model <file.task> [--start S] [--end S] [--fps 4]

Every line it prints is one JSON object: {"progress": 0..1} while working, then {"ok": true, ...} or
{"ok": false, "error": "..."}. Nothing is downloaded unless --download is given.

Reused from Darnell's video pipeline (darnelldallas/agent-os, pipeline/scripts), with his say-so:
* transcribe: broll_marker.py's faster-whisper call (ffmpeg decodes to 16 kHz mono first, because faster-whisper's
  own decode breaks on some files; word_timestamps and the VAD filter on);
* faces: thumbnail_frame_picker.py's rule that the biggest face is the speaker, and detect_reactions.py's
  MediaPipe Tasks set-up.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import subprocess
import sys


def say(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def has(mod: str) -> bool:
    try:
        return importlib.util.find_spec(mod) is not None
    except (ImportError, ValueError):
        return False


def probe() -> dict:
    return {"ok": True, "python": sys.executable, "faster_whisper": has("faster_whisper"),
            "mediapipe": has("mediapipe"), "numpy": has("numpy")}


# --- Words with their times --------------------------------------------------------------------------------------

def transcribe(wav: str, out: str, model: str, language: str, download: bool) -> dict:
    if not has("faster_whisper"):
        return {"ok": False, "error": "faster-whisper is not installed in this Python", "missing": "faster_whisper"}
    import numpy as np
    from faster_whisper import WhisperModel
    try:
        m = WhisperModel(model, device="cpu", compute_type="int8", local_files_only=not download)
    except Exception as e:  # the model is not on this machine (and we may not fetch it), or it is broken
        return {"ok": False, "missing": "model",
                "error": f"The Whisper model '{model}' is not on this machine ({type(e).__name__}: {str(e)[:160]})"}
    # 16 kHz mono 16-bit PCM, made by ffmpeg in the parent; read the samples without PyAV.
    raw = open(wav, "rb").read()
    head = raw.find(b"data")
    audio = np.frombuffer(raw[head + 8:] if head >= 0 else raw, dtype=np.int16).astype(np.float32) / 32768.0
    total = max(0.001, len(audio) / 16000.0)
    words = []
    if len(audio) > 16000:
        # Whisper sometimes stops punctuating and never starts again; sentence ends are what the moments are cut
        # on. A punctuated starting hint, and not feeding each piece's text into the next, keeps the full stops.
        kw = {"word_timestamps": True, "vad_filter": True, "condition_on_previous_text": False,
              "initial_prompt": "Okay. So, here's the thing: this is a clear, punctuated transcript. Right?"}
        if language and not model.endswith(".en"):
            kw["language"] = language
        segs, info = m.transcribe(audio, **kw)
        for s in segs:
            for w in (s.words or []):
                text = w.word.strip()
                if text:
                    words.append([round(float(w.start), 3), round(float(w.end), 3), text])
            say({"progress": round(min(1.0, float(s.end) / total), 3)})
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"words": words, "duration": round(total, 3), "engine": "faster-whisper", "model": model,
                   "timing": "word"}, f)
    return {"ok": True, "words": len(words)}


# --- Where the speaker's face is ---------------------------------------------------------------------------------

def faces(video: str, out: str, model: str, start: float, end: float, fps: float) -> dict:
    if not (has("mediapipe") and has("numpy")):
        return {"ok": False, "error": "MediaPipe is not installed in this Python", "missing": "mediapipe"}
    if not model or not os.path.isfile(model):
        return {"ok": False, "missing": "model", "error": "The MediaPipe face model file is not on this machine"}
    import numpy as np
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    landmarker = "landmarker" in os.path.basename(model).lower()
    try:
        if landmarker:
            det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
                base_options=BaseOptions(model_asset_path=model), num_faces=4))
        else:
            det = vision.FaceDetector.create_from_options(vision.FaceDetectorOptions(
                base_options=BaseOptions(model_asset_path=model)))
    except Exception as e:
        return {"ok": False, "error": f"MediaPipe could not load the face model ({str(e)[:160]})"}
    # ffmpeg decodes and shrinks the frames (no OpenCV needed); 480 px wide is plenty to find a face.
    w = 480
    probe_cmd = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_tags=rotate",
                 "-of", "json", video]
    try:
        st = (json.loads(subprocess.run(probe_cmd, capture_output=True, timeout=60).stdout or b"{}").get("streams") or [{}])[0]
        sw, sh = int(st.get("width") or 0), int(st.get("height") or 0)
    except Exception:
        sw = sh = 0
    if sw <= 0 or sh <= 0:
        return {"ok": False, "error": "This file has no picture to look for a face in"}
    h = max(2, int(round(sh * w / sw / 2)) * 2)
    span = max(0.1, end - start)
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", f"{start:.3f}", "-t", f"{span:.3f}", "-i", video,
           "-an", "-vf", f"fps={fps},scale={w}:{h}", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
    size, rows, i = w * h * 3, [], 0
    try:
        while True:
            buf = p.stdout.read(size)
            if len(buf) < size:
                break
            t = start + i / fps
            i += 1
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.frombuffer(buf, dtype=np.uint8).reshape(h, w, 3).copy())
            r = det.detect(img)
            boxes = []
            if landmarker:
                for lm in (r.face_landmarks or []):
                    xs, ys = [q.x for q in lm], [q.y for q in lm]
                    boxes.append((min(xs), min(ys), max(xs), max(ys)))
            else:
                for d in (r.detections or []):
                    b = d.bounding_box
                    boxes.append((b.origin_x / w, b.origin_y / h, (b.origin_x + b.width) / w, (b.origin_y + b.height) / h))
            if boxes:
                # the biggest face is the speaker (closest to the camera)
                x0, y0, x1, y1 = max(boxes, key=lambda b: (b[2] - b[0]) * (b[3] - b[1]))
                rows.append([round(t, 3), round((x0 + x1) / 2, 4), round((y0 + y1) / 2, 4), round(x1 - x0, 4), len(boxes)])
            if i % 8 == 0:
                say({"progress": round(min(1.0, (i / fps) / span), 3)})
    finally:
        p.stdout.close()
        p.wait()
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"faces": rows, "frames": i, "fps": fps, "engine": "mediapipe",
                   "model": os.path.basename(model)}, f)
    return {"ok": True, "frames": i, "found": len(rows)}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("probe")
    t = sub.add_parser("transcribe")
    t.add_argument("wav"); t.add_argument("out")
    t.add_argument("--model", default="small.en"); t.add_argument("--language", default="")
    t.add_argument("--download", action="store_true")
    f = sub.add_parser("faces")
    f.add_argument("video"); f.add_argument("out")
    f.add_argument("--model", default=""); f.add_argument("--start", type=float, default=0.0)
    f.add_argument("--end", type=float, default=0.0); f.add_argument("--fps", type=float, default=4.0)
    a = ap.parse_args(argv)
    try:
        if a.cmd == "probe":
            res = probe()
        elif a.cmd == "transcribe":
            res = transcribe(a.wav, a.out, a.model, a.language, a.download)
        else:
            res = faces(a.video, a.out, a.model, a.start, a.end, max(0.5, min(15.0, a.fps)))
    except Exception as e:  # one honest line for the parent to show
        res = {"ok": False, "error": f"{type(e).__name__}: {str(e)[:300]}"}
    say(res)
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
