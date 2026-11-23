"""ComfyUI as a local image and video provider (plan section 4 item 1; webui/api/comfyui).

The ComfyUI here is a small stand-in on localhost. It records what it was asked and answers in the real API's
shapes: /prompt (with ComfyUI's own validation errors), /queue, /history, /interrupt, /upload/image, /view,
/system_stats and /object_info. Its node table (NODES) was copied by hand from ComfyUI's source
(Comfy-Org/ComfyUI at 4bff0417), so a workflow that names an input a node does not have, or links the wrong kind of
output, is refused here as the real one would.

It is not ComfyUI: no model was loaded, no GPU was used and no picture or video was made. The bytes it hands back
stand for a file.
"""
import base64
import json
import sys
import threading
import time
import types
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64 + b"picture"
MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64 + b"video"
SAMPLERS, SCHEDULERS = ["euler", "uni_pc", "dpmpp_2m"], ["simple", "normal", "karras"]

# class -> (required inputs, optional inputs, output types, is an output node). An input's kind is a link type
# ("MODEL"), a plain value ("INT", "FLOAT", "STRING", "BOOLEAN"), a fixed list, or "files:<folder>".
NODES = {
    "CheckpointLoaderSimple": ({"ckpt_name": "files:checkpoints"}, {}, ["MODEL", "CLIP", "VAE"], False),
    "UNETLoader": ({"unet_name": "files:diffusion_models", "weight_dtype": ["default", "fp8_e4m3fn", "fp8_e4m3fn_fast", "fp8_e5m2"]}, {}, ["MODEL"], False),
    "CLIPLoader": ({"clip_name": "files:text_encoders", "type": ["stable_diffusion", "sd3", "ltxv", "wan", "flux2"]}, {"device": ["default", "cpu"]}, ["CLIP"], False),
    "DualCLIPLoader": ({"clip_name1": "files:text_encoders", "clip_name2": "files:text_encoders", "type": ["sdxl", "sd3", "flux", "hunyuan_video"]}, {"device": ["default", "cpu"]}, ["CLIP"], False),
    "VAELoader": ({"vae_name": "files:vae"}, {}, ["VAE"], False),
    "CLIPVisionLoader": ({"clip_name": "files:clip_vision"}, {}, ["CLIP_VISION"], False),
    "CLIPVisionEncode": ({"clip_vision": "CLIP_VISION", "image": "IMAGE", "crop": ["center", "none"]}, {}, ["CLIP_VISION_OUTPUT"], False),
    "CLIPTextEncode": ({"text": "STRING", "clip": "CLIP"}, {}, ["CONDITIONING"], False),
    "ConditioningZeroOut": ({"conditioning": "CONDITIONING"}, {}, ["CONDITIONING"], False),
    "EmptySD3LatentImage": ({"width": "INT", "height": "INT", "batch_size": "INT"}, {}, ["LATENT"], False),
    "EmptyHunyuanLatentVideo": ({"width": "INT", "height": "INT", "length": "INT", "batch_size": "INT"}, {}, ["LATENT"], False),
    "EmptyLTXVLatentVideo": ({"width": "INT", "height": "INT", "length": "INT", "batch_size": "INT"}, {}, ["LATENT"], False),
    "ModelSamplingSD3": ({"model": "MODEL", "shift": "FLOAT"}, {}, ["MODEL"], False),
    "KSampler": ({"model": "MODEL", "seed": "INT", "steps": "INT", "cfg": "FLOAT", "sampler_name": SAMPLERS, "scheduler": SCHEDULERS,
                  "positive": "CONDITIONING", "negative": "CONDITIONING", "latent_image": "LATENT", "denoise": "FLOAT"}, {}, ["LATENT"], False),
    "KSamplerSelect": ({"sampler_name": SAMPLERS}, {}, ["SAMPLER"], False),
    "SamplerCustom": ({"model": "MODEL", "add_noise": "BOOLEAN", "noise_seed": "INT", "cfg": "FLOAT", "positive": "CONDITIONING",
                       "negative": "CONDITIONING", "sampler": "SAMPLER", "sigmas": "SIGMAS", "latent_image": "LATENT"}, {}, ["LATENT", "LATENT"], False),
    "VAEDecode": ({"samples": "LATENT", "vae": "VAE"}, {}, ["IMAGE"], False),
    "SaveImage": ({"images": "IMAGE", "filename_prefix": "STRING"}, {}, ["IMAGE"], True),
    "LoadImage": ({"image": "files:input"}, {}, ["IMAGE", "MASK"], False),
    "WanImageToVideo": ({"positive": "CONDITIONING", "negative": "CONDITIONING", "vae": "VAE", "width": "INT", "height": "INT", "length": "INT", "batch_size": "INT"},
                        {"clip_vision_output": "CLIP_VISION_OUTPUT", "start_image": "IMAGE", "ref_pad_image": "IMAGE"}, ["CONDITIONING", "CONDITIONING", "LATENT"], False),
    "Wan22ImageToVideoLatent": ({"vae": "VAE", "width": "INT", "height": "INT", "length": "INT", "batch_size": "INT"}, {"start_image": "IMAGE"}, ["LATENT"], False),
    "WanCameraEmbedding": ({"camera_pose": ["Static", "Pan Up", "Pan Down", "Pan Left", "Pan Right", "Zoom In", "Zoom Out", "Anti Clockwise (ACW)", "ClockWise (CW)"],
                            "width": "INT", "height": "INT", "length": "INT"},
                           {"speed": "FLOAT", "fx": "FLOAT", "fy": "FLOAT", "cx": "FLOAT", "cy": "FLOAT"}, ["WAN_CAMERA_EMBEDDING", "INT", "INT", "INT"], False),
    "WanCameraImageToVideo": ({"positive": "CONDITIONING", "negative": "CONDITIONING", "vae": "VAE", "width": "INT", "height": "INT", "length": "INT", "batch_size": "INT"},
                              {"clip_vision_output": "CLIP_VISION_OUTPUT", "start_image": "IMAGE", "camera_conditions": "WAN_CAMERA_EMBEDDING"},
                              ["CONDITIONING", "CONDITIONING", "LATENT"], False),
    "LTXVImgToVideo": ({"positive": "CONDITIONING", "negative": "CONDITIONING", "vae": "VAE", "image": "IMAGE", "width": "INT", "height": "INT",
                        "length": "INT", "batch_size": "INT", "strength": "FLOAT"}, {}, ["CONDITIONING", "CONDITIONING", "LATENT"], False),
    "LTXVConditioning": ({"positive": "CONDITIONING", "negative": "CONDITIONING", "frame_rate": "FLOAT"}, {}, ["CONDITIONING", "CONDITIONING"], False),
    "LTXVScheduler": ({"steps": "INT", "max_shift": "FLOAT", "base_shift": "FLOAT", "stretch": "BOOLEAN", "terminal": "FLOAT"}, {"latent": "LATENT"}, ["SIGMAS"], False),
    "CreateVideo": ({"images": "IMAGE", "fps": "FLOAT"}, {"audio": "AUDIO"}, ["VIDEO"], False),
    "SaveVideo": ({"video": "VIDEO", "filename_prefix": "STRING", "format": ["auto", "mp4", "mkv", "webm", "mov"]}, {"codec": ["auto", "h264", "av1", "prores"]}, ["VIDEO"], True),
}
PLAIN = {"INT": int, "FLOAT": (int, float), "STRING": str, "BOOLEAN": bool}
ALL_FILES = {
    "checkpoints": ["flux1-schnell-fp8.safetensors", "ltx-video-2b-v0.9.safetensors", "ltx-video-2b-v0.9.5.safetensors"],
    "diffusion_models": ["flux1-dev.safetensors", "wan2.1_t2v_1.3B_fp16.safetensors", "wan2.1_i2v_480p_14B_fp16.safetensors",
                         "wan2.1_fun_camera_v1.1_1.3B_bf16.safetensors", "wan2.2_ti2v_5B_fp16.safetensors"],
    "text_encoders": ["clip_l.safetensors", "t5xxl_fp16.safetensors", "umt5_xxl_fp8_e4m3fn_scaled.safetensors"],
    "vae": ["ae.safetensors", "wan_2.1_vae.safetensors", "wan2.2_vae.safetensors"],
    "clip_vision": ["clip_vision_h.safetensors"],
}


class Box:
    """What the stand-in has and how its next runs go. One per test."""

    def __init__(self):
        self.asked = []                      # every request: {"method", "path", "auth", "body"}
        self.files = {k: list(v) for k, v in ALL_FILES.items()}
        self.files["input"] = []
        self.nodes = dict(NODES)
        self.polls = 2                       # how many times a run is asked about before it is done
        self.ahead = 0                       # that many polls of those, it waits in the queue first
        self.outcome = "ok"                  # ok | error | oom | never | vanish | nothing
        self.old = False                     # an older ComfyUI: its "node does not exist" refusal
        self.html = False                    # not a ComfyUI at all
        self.runs, self.history, self.saved, self.stopped = {}, {}, {}, []
        self.lock = threading.Lock()

    def said(self, method, path):
        return [a for a in self.asked if a["method"] == method and a["path"].split("?")[0] == path]

    def choices(self, kind):
        return self.files[kind[6:]] if isinstance(kind, str) and kind.startswith("files:") else kind

    def validate(self, graph):
        """ComfyUI's validate_prompt, for the parts a workflow can get wrong: (error, node_errors) or (None, {})."""
        for nid, node in graph.items():
            cls = node.get("class_type")
            if cls not in self.nodes:
                if self.old:
                    return {"type": "invalid_prompt", "message": f"Cannot execute because node {cls} does not exist.",
                            "details": f"Node ID '#{nid}'", "extra_info": {}}, []
                return {"type": "missing_node_type", "message": f"Node '{cls}' not found. The custom node may not be installed.",
                        "details": f"Node ID '#{nid}'", "extra_info": {"node_id": nid, "class_type": cls, "node_title": cls}}, {}
        if not any(self.nodes[n["class_type"]][3] for n in graph.values()):
            return {"type": "prompt_no_outputs", "message": "Prompt has no outputs", "details": "", "extra_info": {}}, {}
        node_errors = {}
        for nid, node in graph.items():
            required, optional, _, _ = self.nodes[node["class_type"]]
            errors = []
            for name, kind in {**required, **optional}.items():
                if name not in node["inputs"]:
                    if name in required:
                        errors.append({"type": "required_input_missing", "message": "Required input is missing", "details": name,
                                       "extra_info": {"input_name": name}})
                    continue
                v = node["inputs"][name]
                options = self.choices(kind)
                if isinstance(v, list) and len(v) == 2 and isinstance(v[0], str):      # a link
                    outs = self.nodes[graph[v[0]]["class_type"]][2]
                    want = kind if isinstance(kind, str) and not kind.startswith("files:") else None
                    if v[1] >= len(outs) or (want and outs[v[1]] != want):
                        got = outs[v[1]] if v[1] < len(outs) else "nothing"
                        errors.append({"type": "return_type_mismatch", "message": "Return type mismatch between linked nodes",
                                       "details": f"{name}, received_type({got}) mismatch input_type({want})",
                                       "extra_info": {"input_name": name, "received_type": got}})
                elif isinstance(options, list):
                    if v not in options:
                        errors.append({"type": "value_not_in_list", "message": "Value not in list",
                                       "details": f"{name}: {v!r} not in {options if len(options) <= 20 else f'(list of length {len(options)})'}",
                                       "extra_info": {"input_name": name, "input_config": None, "received_value": v}})
                elif kind in PLAIN:
                    if not isinstance(v, PLAIN[kind]) or (kind != "BOOLEAN" and isinstance(v, bool)):
                        errors.append({"type": "invalid_input_type", "message": f"Failed to convert an input value to a {kind} value",
                                       "details": f"{name}, {v!r}", "extra_info": {"input_name": name, "received_value": v}})
                else:                                                                   # a link was needed
                    errors.append({"type": "bad_linked_input", "message": "Bad linked input, must be a length-2 list of [node_id, slot_index]",
                                   "details": name, "extra_info": {"input_name": name, "received_value": v}})
            if errors:
                node_errors[nid] = {"errors": errors, "dependent_outputs": ["9"], "class_type": node["class_type"]}
        if node_errors:
            lines = "\n".join(f"{e['message']}: {e['details']}" for n in node_errors.values() for e in n["errors"])
            return {"type": "prompt_outputs_failed_validation", "message": "Prompt outputs failed validation", "details": lines,
                    "extra_info": {}}, node_errors
        return None, {}

    def finish(self, pid):
        run = self.runs.pop(pid)
        graph, outputs = run["graph"], {}
        if self.outcome == "vanish":
            return
        if self.outcome in ("error", "oom") or run.get("interrupted"):
            node = next(n for n in graph if graph[n]["class_type"] in ("KSampler", "SamplerCustom"))
            if run.get("interrupted"):
                messages = [["execution_interrupted", {"prompt_id": pid, "node_id": node, "node_type": graph[node]["class_type"], "executed": []}]]
            else:
                text = ("Allocation on device \nThis error means you ran out of memory on your GPU.\n\nTIPS: ..." if self.outcome == "oom"
                        else "mat1 and mat2 shapes cannot be multiplied (77x2048 and 4096x3072)\nmore lines")
                messages = [["execution_start", {"prompt_id": pid}],
                            ["execution_error", {"prompt_id": pid, "node_id": node, "node_type": graph[node]["class_type"], "executed": [],
                                                 "exception_message": text, "traceback": ["..."], "current_inputs": {}, "current_outputs": [],
                                                 "exception_type": "torch.OutOfMemoryError" if self.outcome == "oom" else "RuntimeError"}]]
            self.history[pid] = {"prompt": [], "outputs": {}, "status": {"status_str": "error", "completed": False, "messages": messages}}
            return
        for nid, node in graph.items():
            if self.outcome == "nothing" or node["class_type"] not in ("SaveImage", "SaveVideo"):
                continue
            prefix = node["inputs"]["filename_prefix"]
            sub, _, stem = prefix.rpartition("/")
            video = node["class_type"] == "SaveVideo"
            name = f"{stem}_00001_." + ("mp4" if video else "png")
            self.saved[(name, sub, "output")] = MP4 if video else PNG
            outputs[nid] = {"images": [{"filename": name, "subfolder": sub, "type": "output"}], **({"animated": [True]} if video else {})}
        self.history[pid] = {"prompt": [], "outputs": outputs, "meta": {},
                             "status": {"status_str": "success", "completed": True, "messages": [["execution_success", {"prompt_id": pid}]]}}


class Handler(BaseHTTPRequestHandler):
    box: Box = None

    def log_message(self, *a):
        pass

    def answer(self, status, payload=None, raw=None, ctype="application/json"):
        data = raw if raw is not None else json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def note(self, method, body=None):
        self.box.asked.append({"method": method, "path": self.path, "auth": self.headers.get("Authorization"), "body": body})

    def do_GET(self):
        box, u = self.box, urlsplit(self.path)
        self.note("GET")
        if box.html:
            return self.answer(200, raw=b"<html>router login</html>", ctype="text/html")
        if u.path == "/system_stats":
            return self.answer(200, {"system": {"os": "posix", "comfyui_version": "0.9.9-standin", "argv": ["main.py", "--secret"]},
                                     "devices": [{"name": "cuda:0 Stand-in GPU", "type": "cuda", "index": 0,
                                                  "vram_total": 24 * 1024 ** 3, "vram_free": 20 * 1024 ** 3}]})
        if u.path == "/object_info":
            out = {}
            for cls, (required, optional, outs, _) in box.nodes.items():
                def spec(kind):
                    options = box.choices(kind)
                    return [options, {}] if isinstance(options, list) else [kind, {}]
                out[cls] = {"input": {"required": {k: spec(v) for k, v in required.items()},
                                      "optional": {k: spec(v) for k, v in optional.items()}}, "output": outs, "name": cls}
            return self.answer(200, out)
        if u.path == "/queue":
            with box.lock:
                running = [[1, pid, {}, {}, []] for pid, r in box.runs.items() if r["asked"] >= box.ahead]
                pending = [[2, pid, {}, {}, []] for pid, r in box.runs.items() if r["asked"] < box.ahead]
            return self.answer(200, {"queue_running": running, "queue_pending": pending})
        if u.path.startswith("/history/"):
            pid = u.path[len("/history/"):]
            with box.lock:
                run = box.runs.get(pid)
                if run and box.outcome != "never":
                    run["asked"] += 1
                    if run["asked"] > box.polls:
                        box.finish(pid)
                entry = box.history.get(pid)
            return self.answer(200, {pid: entry} if entry else {})
        if u.path == "/view":
            q = parse_qs(u.query, keep_blank_values=True)
            data = box.saved.get((q.get("filename", [""])[0], q.get("subfolder", [""])[0], q.get("type", ["output"])[0]))
            if data is None:
                return self.answer(404, raw=b"", ctype="text/plain")
            return self.answer(200, raw=data, ctype="video/mp4" if data is MP4 else "image/png")
        return self.answer(404, raw=b"404: Not Found", ctype="text/plain")

    def do_POST(self):
        box = self.box
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if self.path == "/upload/image":
            edge = self.headers["Content-Type"].split("boundary=")[1].encode()
            fields = {}
            for part in raw.split(b"--" + edge)[1:-1]:
                head, _, data = part.strip(b"\r\n").partition(b"\r\n\r\n")
                head = head.decode()
                name = head.split('name="')[1].split('"')[0]
                fields[name] = {"filename": head.split('filename="')[1].split('"')[0], "data": data} if "filename=" in head else data.decode()
            self.note("POST", {k: (v if isinstance(v, str) else {"filename": v["filename"], "bytes": len(v["data"]), "png": v["data"] == PNG})
                               for k, v in fields.items()})
            box.files["input"].append(fields["image"]["filename"])
            return self.answer(200, {"name": fields["image"]["filename"], "subfolder": "", "type": fields.get("type", "input")})
        body = json.loads(raw or b"{}")
        self.note("POST", body)
        if box.html:
            return self.answer(200, raw=b"<html>router login</html>", ctype="text/html")
        if self.path == "/prompt":
            error, node_errors = box.validate(body["prompt"])
            if error:
                return self.answer(400, {"error": error, "node_errors": node_errors})
            pid = str(uuid.uuid4())
            with box.lock:
                box.runs[pid] = {"graph": body["prompt"], "asked": 0}
            return self.answer(200, {"prompt_id": pid, "number": 1, "node_errors": {}})
        if self.path == "/queue":
            with box.lock:
                for pid in body.get("delete") or []:
                    if pid in box.runs and box.runs[pid]["asked"] < box.ahead:
                        box.runs.pop(pid)
                        box.stopped.append(("deleted", pid))
            return self.answer(200, raw=b"", ctype="text/plain")
        if self.path == "/interrupt":
            with box.lock:
                pid = body.get("prompt_id")
                if pid in box.runs:
                    box.runs[pid]["interrupted"] = True
                    box.stopped.append(("interrupted", pid))
                    box.finish(pid)
            return self.answer(200, raw=b"", ctype="text/plain")
        return self.answer(404, raw=b"", ctype="text/plain")


@pytest.fixture()
def box(monkeypatch, tmp_path):
    b = Box()
    handler = type("H", (Handler,), {"box": b})
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    b.port = srv.server_address[1]
    b.srv = srv
    b.url = f"http://127.0.0.1:{b.port}"
    monkeypatch.setenv("COMFYUI_BASE_URL", b.url)
    monkeypatch.setenv("COMFYUI_OUTPUT_DIR", str(tmp_path / "comfy-out"))
    for k in ("COMFYUI_API_KEY", "COMFYUI_TIMEOUT", "COMFYUI_WORKFLOWS_DIR", "COMFYUI_FILES"):
        monkeypatch.delenv(k, raising=False)
    from api import comfyui
    monkeypatch.setattr(comfyui, "POLL_S", 0.01)
    comfyui._up.update(at=0.0, data=None)
    yield b
    srv.shutdown()
    srv.server_close()


@pytest.fixture()
def comfy():
    from api import comfyui
    return comfyui


def prompt_of(box):
    return box.said("POST", "/prompt")[-1]["body"]["prompt"]


# --- with no ComfyUI set, nothing changes ----------------------------------------------------------------------

def test_with_no_comfyui_set_nothing_is_listed_and_nothing_is_asked(monkeypatch, comfy):
    monkeypatch.delenv("COMFYUI_BASE_URL", raising=False)
    assert comfy.configured() is False and comfy.models() == []
    assert comfy.status() == {"configured": False, "why": "No ComfyUI is set (COMFYUI_BASE_URL)"}
    with pytest.raises(comfy.ComfyError, match="No ComfyUI is set"):
        comfy.submit({})
    from api import model_catalog, world_studio
    cat = model_catalog.build()
    assert "comfyui" not in cat["sources"] and not [m for m in cat["models"] if m["key"].startswith("comfyui:")]
    assert world_studio._comfy_status() == {}
    with pytest.raises(world_studio.StudioError, match="No ComfyUI is set on this server"):
        world_studio.make_image({"prompt": "a fox", "model": "comfyui:flux-schnell"})


@pytest.mark.parametrize("raw", ["", "gpu-box:8188", "ftp://gpu-box", "http://", "http://gpu:notaport"])
def test_an_address_that_is_not_http_is_no_address(monkeypatch, comfy, raw):
    monkeypatch.setenv("COMFYUI_BASE_URL", raw)
    assert comfy.configured() is False


# --- the workflows, as data ------------------------------------------------------------------------------------

BUILTIN = ["flux-dev", "flux-schnell", "ltx-video-i2v", "ltx-video-t2v", "wan-2.1-camera", "wan-2.1-i2v", "wan-2.1-t2v",
           "wan-2.2-i2v", "wan-2.2-t2v"]


def test_the_plans_models_are_there_and_each_says_it_was_not_run_on_a_real_comfyui(box, comfy):
    found, left_out = comfy.workflows()
    assert sorted(found) == BUILTIN and left_out == []
    for t in found.values():
        assert t["tested"] is False and "Not run on a real ComfyUI" in t["tested_note"]
        assert t["source"]["repo"] == "Comfy-Org/workflow_templates" and len(t["source"]["commit"]) == 40
    assert {m["id"]: m["type"] for m in comfy.models()} == {
        "comfyui:flux-dev": "image", "comfyui:flux-schnell": "image", "comfyui:ltx-video-i2v": "video",
        "comfyui:ltx-video-t2v": "video", "comfyui:wan-2.1-camera": "video", "comfyui:wan-2.1-i2v": "video",
        "comfyui:wan-2.1-t2v": "video", "comfyui:wan-2.2-i2v": "video", "comfyui:wan-2.2-t2v": "video"}
    assert [m["id"] for m in comfy.models() if m["needs_image"]] == [
        "comfyui:ltx-video-i2v", "comfyui:wan-2.1-camera", "comfyui:wan-2.1-i2v", "comfyui:wan-2.2-i2v"]


@pytest.mark.parametrize("mid", BUILTIN)
def test_each_workflow_is_one_comfyuis_own_validation_takes(box, comfy, mid):
    """Every node exists, every required input is given, every list value is one the node offers and every link
    joins an output to an input of the same kind, in every shape the model is offered in."""
    t = comfy.get_model(mid)
    box.files["input"].append("start.png")
    for aspect in t["sizes"]:
        _, w, h = comfy.size_for(t, aspect)
        graph = comfy.fill(t, prompt="a red fox", negative="blurry", seed=7, width=w, height=h,
                           length=comfy.frames_for(t, 3) if t["kind"] == "video" else None,
                           image="start.png" if comfy.needs_image(t) else None, options=comfy.clean_options(t, None), prefix="Assimilis/x")
        assert box.validate(graph) == (None, {}), (mid, aspect)
        step = 32 if mid.startswith(("ltx", "wan-2.2")) else 16
        assert w % step == 0 and h % step == 0
    assert comfy.submit(graph)


def test_the_length_of_a_video_is_on_the_grid_its_model_takes(comfy):
    wan, ltx, wan22 = comfy.get_model("wan-2.1-t2v"), comfy.get_model("ltx-video-t2v"), comfy.get_model("wan-2.2-t2v")
    assert [comfy.frames_for(wan, d) for d in (None, 1, 2, 3, 5, 30)] == [33, 17, 33, 49, 81, 81]       # 16 fps, 4n+1, 5 s at most
    assert [comfy.frames_for(ltx, d) for d in (None, 1, 4, 5, 60)] == [97, 25, 97, 121, 257]             # 24 fps, 8n+1
    assert [comfy.frames_for(wan22, d) for d in (None, 5, 0.01)] == [121, 121, 5]


def test_a_shape_the_model_is_not_set_up_for_is_refused_with_the_ones_it_has(comfy):
    with pytest.raises(comfy.ComfyError, match=r"Wan 2.1 text to video \(1.3B\) is set up for 16:9, 9:16, 1:1"):
        comfy.size_for(comfy.get_model("wan-2.1-t2v"), "4:5")
    with pytest.raises(comfy.ComfyError, match="no ComfyUI workflow called nope"):
        comfy.get_model("comfyui:nope")


# --- one run, from the prompt to a file on this server ----------------------------------------------------------

def test_an_image_run_sends_the_workflow_follows_it_and_brings_the_file_here(box, comfy, tmp_path):
    box.ahead, box.polls = 2, 4                      # it waits in the queue, then runs, then is done
    out = comfy.generate("comfyui:flux-schnell", "a red fox in snow", aspect="16:9", seed=123)
    sent = box.said("POST", "/prompt")[-1]["body"]
    g = sent["prompt"]
    assert sent["client_id"].startswith("assimilis-") and "prompt_id" not in sent
    assert g["6"]["inputs"]["text"] == "a red fox in snow" and g["33"]["inputs"]["text"] == ""
    assert g["31"]["inputs"]["seed"] == 123 and (g["27"]["inputs"]["width"], g["27"]["inputs"]["height"]) == (1344, 768)
    assert g["30"]["inputs"]["ckpt_name"] == "flux1-schnell-fp8.safetensors"
    assert g["9"]["inputs"]["filename_prefix"].startswith("Assimilis/flux-schnell-")
    assert len(box.said("GET", "/history/" + out["prompt_id"])) == 5 and box.said("GET", "/queue")
    view = box.said("GET", "/view")[-1]["path"]
    assert "subfolder=Assimilis" in view and "type=output" in view and "filename=flux-schnell-" in view
    path = Path(out["image"])
    assert path.read_bytes() == PNG and path.suffix == ".png" and tmp_path / "comfy-out" in path.parents
    assert not list(path.parent.glob("*.part"))
    assert out == {"success": True, "image": str(path), "model": "Flux.1 schnell · ComfyUI", "seed": 123, "aspect": "16:9",
                   "width": 1344, "height": 768, "prompt_id": out["prompt_id"]}


def test_two_runs_never_share_a_seed_or_a_file_name(box, comfy):
    a = comfy.generate("flux-dev", "a fox")
    first = prompt_of(box)
    b = comfy.generate("flux-dev", "a fox")
    second = prompt_of(box)
    assert first["52"]["inputs"]["seed"] != second["52"]["inputs"]["seed"] and a["seed"] != b["seed"]
    assert first["9"]["inputs"]["filename_prefix"] != second["9"]["inputs"]["filename_prefix"] and a["image"] != b["image"]
    assert first["51"]["inputs"]["text"] == "a fox" and (first["50"]["inputs"]["width"], first["50"]["inputs"]["height"]) == (1024, 1024)


def test_a_video_from_a_picture_uploads_it_and_sets_the_length(box, comfy):
    out = comfy.generate("comfyui:wan-2.1-i2v", "the fox runs", aspect="9:16", duration=3, image=PNG, negative="blurry")
    up = box.said("POST", "/upload/image")[-1]["body"]
    assert up["image"]["png"] is True and up["image"]["filename"].startswith("assimilis-") and up["image"]["filename"].endswith(".png")
    assert up["type"] == "input" and up["overwrite"] == "true"
    g = prompt_of(box)
    assert g["52"]["inputs"]["image"] == up["image"]["filename"]
    assert (g["50"]["inputs"]["width"], g["50"]["inputs"]["height"], g["50"]["inputs"]["length"]) == (480, 832, 49)
    assert g["6"]["inputs"]["text"] == "the fox runs" and g["7"]["inputs"]["text"] == "blurry"
    assert g["58"]["inputs"]["filename_prefix"].startswith("video/Assimilis/wan-2.1-i2v-")
    assert Path(out["video"]).read_bytes() == MP4 and out["video"].endswith(".mp4")
    assert (out["frames"], out["fps"], out["seconds"]) == (49, 16, 3.0)


def test_a_picture_model_without_a_picture_and_a_file_that_is_not_a_picture_are_refused_before_anything_is_sent(box, comfy):
    with pytest.raises(comfy.ComfyError, match=r"Wan 2.1 image to video \(14B, 480p\) starts from a picture"):
        comfy.generate("wan-2.1-i2v", "the fox runs")
    with pytest.raises(comfy.ComfyError, match="must be a PNG, JPEG or WebP"):
        comfy.generate("wan-2.1-i2v", "the fox runs", image=b"GIF89a....")
    assert box.asked == []


def test_camera_control_is_the_workflows_own_setting(box, comfy):
    out = comfy.generate("wan-2.1-camera", "a slow reveal", image=PNG, options={"camera": "Pan Left", "camera_speed": 2.5})
    g = prompt_of(box)
    assert g["56"]["inputs"]["camera_pose"] == "Pan Left" and g["56"]["inputs"]["speed"] == 2.5
    assert g["50"]["inputs"]["width"] == ["56", 1] and g["50"]["inputs"]["camera_conditions"] == ["56", 0]
    assert out["options"] == {"camera": "Pan Left", "camera_speed": 2.5}
    comfy.generate("wan-2.1-camera", "a slow reveal", image=PNG)
    assert prompt_of(box)["56"]["inputs"]["camera_pose"] == "Zoom In"            # the default move
    with pytest.raises(comfy.ComfyError, match="camera is one of Static, Pan Up"):
        comfy.generate("wan-2.1-camera", "x", image=PNG, options={"camera": "Dolly"})
    with pytest.raises(comfy.ComfyError, match="camera_speed is a number from 0 to 10"):
        comfy.generate("wan-2.1-camera", "x", image=PNG, options={"camera_speed": 99})


def test_a_model_file_under_another_name_is_named_in_the_settings(box, comfy, monkeypatch):
    box.files["diffusion_models"] = ["flux1-dev-fp8.safetensors"]
    monkeypatch.setenv("COMFYUI_FILES", json.dumps({"flux-dev": {"model": "flux1-dev-fp8.safetensors", "nope": "x"}}))
    comfy.generate("flux-dev", "a fox")
    assert prompt_of(box)["48"]["inputs"]["unet_name"] == "flux1-dev-fp8.safetensors"
    row = next(m for m in comfy.status(deep=True)["models"] if m["id"] == "comfyui:flux-dev")
    assert row["ready"] is True and row["settings"] == ['COMFYUI_FILES names "nope" for flux-dev, which has model, clip_l, t5, vae']


# --- honest status: down, a node or a file missing, a run that fails --------------------------------------------

def test_comfyui_down_is_said_with_its_host_and_never_a_password(monkeypatch, comfy, box):
    monkeypatch.setenv("COMFYUI_BASE_URL", "http://shakir:hunter2@127.0.0.1:9/comfy?token=abc")
    comfy._up.update(at=0.0, data=None)
    assert comfy.base_url() == "http://127.0.0.1:9/comfy" and comfy.where() == "127.0.0.1:9"
    with pytest.raises(comfy.ComfyDown) as e:
        comfy.generate("flux-schnell", "a fox")
    st = comfy.status()
    for text in (str(e.value), json.dumps(st)):
        assert "127.0.0.1:9" in text and "hunter2" not in text and "shakir" not in text and "token" not in text
    assert str(e.value).startswith("ComfyUI at 127.0.0.1:9 did not answer (")
    assert st["ok"] is False and st["why"].startswith("ComfyUI at 127.0.0.1:9 did not answer") and len(st["models"]) == 9


def test_a_name_and_password_in_the_address_or_a_key_are_sent_as_a_header(monkeypatch, comfy, box):
    monkeypatch.setenv("COMFYUI_BASE_URL", f"http://shakir:hunter2@127.0.0.1:{box.port}/")
    comfy.generate("flux-schnell", "a fox")
    assert {a["auth"] for a in box.asked} == {"Basic " + base64.b64encode(b"shakir:hunter2").decode()}
    assert all("hunter2" not in a["path"] for a in box.asked)
    box.asked.clear()
    monkeypatch.setenv("COMFYUI_API_KEY", "proxy-key")
    comfy.generate("flux-schnell", "a fox")
    assert {a["auth"] for a in box.asked} == {"Bearer proxy-key"}


def test_an_address_that_is_not_a_comfyui_is_said(box, comfy):
    box.html = True
    assert comfy.reachable(force=True)["why"] == f"ComfyUI at 127.0.0.1:{box.port} answered something that is not JSON. Is that address a ComfyUI?"
    with pytest.raises(comfy.ComfyError, match="answered something that is not JSON"):
        comfy.generate("flux-schnell", "a fox")


def test_a_missing_model_file_is_named(box, comfy):
    box.files["checkpoints"].remove("flux1-schnell-fp8.safetensors")
    with pytest.raises(comfy.ComfyError) as e:
        comfy.generate("flux-schnell", "a fox")
    assert str(e.value) == (f"ComfyUI at 127.0.0.1:{box.port} does not have the model file flux1-schnell-fp8.safetensors "
                            "(CheckpointLoaderSimple, ckpt_name)")
    box.files["text_encoders"].clear()
    box.files["vae"].clear()
    with pytest.raises(comfy.ComfyError) as e:
        comfy.generate("wan-2.1-t2v", "a fox")
    assert "the model file umt5_xxl_fp8_e4m3fn_scaled.safetensors (CLIPLoader, clip_name)" in str(e.value)
    assert "the model file wan_2.1_vae.safetensors (VAELoader, vae_name)" in str(e.value)


@pytest.mark.parametrize("old", [False, True])
def test_a_missing_node_is_named_on_a_new_comfyui_and_an_old_one(box, comfy, old):
    box.old = old
    del box.nodes["CreateVideo"]
    with pytest.raises(comfy.ComfyError) as e:
        comfy.generate("wan-2.1-t2v", "a fox")
    assert str(e.value).startswith(f"ComfyUI at 127.0.0.1:{box.port} does not have the node CreateVideo. A custom node pack is not installed")


def test_a_node_whose_inputs_differ_on_that_comfyui_is_said(box, comfy):
    required, optional, outs, is_out = box.nodes["KSampler"]
    box.nodes["KSampler"] = ({**required, "sigma_shift": "FLOAT"}, optional, outs, is_out)
    with pytest.raises(comfy.ComfyError, match=r"asks for an input this workflow does not give \(KSampler, sigma_shift\)"):
        comfy.generate("flux-schnell", "a fox")


def test_a_run_that_fails_on_comfyui_says_the_node_and_the_first_line(box, comfy):
    box.outcome = "error"
    with pytest.raises(comfy.ComfyError) as e:
        comfy.generate("flux-schnell", "a fox")
    assert str(e.value) == (f"ComfyUI at 127.0.0.1:{box.port} failed in KSampler: mat1 and mat2 shapes cannot be multiplied "
                            "(77x2048 and 4096x3072)")
    box.outcome = "oom"
    with pytest.raises(comfy.ComfyError, match=rf"The GPU on 127.0.0.1:{box.port} ran out of memory in KSampler. Use a smaller size"):
        comfy.generate("flux-schnell", "a fox")


def test_a_run_comfyui_no_longer_has_and_one_that_saved_nothing_are_said(box, comfy):
    box.outcome = "vanish"
    with pytest.raises(comfy.ComfyError, match="no longer has this run: it is in neither its queue nor its history"):
        comfy.generate("flux-schnell", "a fox")
    box.outcome = "nothing"
    with pytest.raises(comfy.ComfyError, match="finished the run but saved no image"):
        comfy.generate("flux-schnell", "a fox")


def test_a_run_that_takes_too_long_is_stopped_on_comfyui(box, comfy, monkeypatch):
    box.outcome = "never"
    monkeypatch.setattr(comfy, "timeout_s", lambda: 0.05)
    with pytest.raises(comfy.ComfyError, match=r"It took over 1 minutes on ComfyUI at 127.0.0.1:\d+, so the run was stopped there \(COMFYUI_TIMEOUT\)"):
        comfy.generate("flux-schnell", "a fox")
    assert [s[0] for s in box.stopped] == ["interrupted"]
    assert box.said("POST", "/interrupt")[-1]["body"] == {"prompt_id": box.stopped[0][1]}


def test_the_wait_is_bounded_by_the_setting(monkeypatch, comfy):
    for raw, want in (("", 1800), ("90", 90), ("5", 30), ("999999", 7200), ("soon", 1800)):
        monkeypatch.setenv("COMFYUI_TIMEOUT", raw)
        assert comfy.timeout_s() == want


def test_cancel_takes_a_waiting_run_out_of_the_queue_and_stops_a_running_one(box, comfy):
    box.outcome, box.ahead = "never", 5              # waiting behind others
    stop = threading.Event()
    threading.Timer(0.1, stop.set).start()
    with pytest.raises(comfy.ComfyCanceled, match="Canceled; ComfyUI at 127.0.0.1:.* was told to stop it"):
        comfy.generate("flux-schnell", "a fox", stop=stop)
    assert [s[0] for s in box.stopped] == ["deleted"] and box.said("POST", "/interrupt") == []
    box.ahead, box.stopped = 0, []                   # the one that is going
    stop = threading.Event()
    threading.Timer(0.1, stop.set).start()
    with pytest.raises(comfy.ComfyCanceled):
        comfy.generate("flux-schnell", "a fox", stop=stop)
    assert [s[0] for s in box.stopped] == ["interrupted"]


def test_a_run_stopped_at_comfyui_itself_is_said(box, comfy):
    box.outcome = "never"
    done = {}

    def run():
        try:
            comfy.generate("flux-schnell", "a fox")
        except comfy.ComfyError as e:
            done["why"] = str(e)

    t = threading.Thread(target=run)
    t.start()
    for _ in range(200):
        if box.runs:
            break
        time.sleep(0.01)
    pid = next(iter(box.runs))
    with box.lock:
        box.runs[pid]["interrupted"] = True
        box.finish(pid)
    t.join(5)
    assert done["why"] == f"The run was stopped on ComfyUI at 127.0.0.1:{box.port}"


def test_a_box_that_stops_answering_mid_run_is_said_and_the_wait_ends(box, comfy):
    box.outcome = "never"
    done = {}

    def run():
        try:
            comfy.generate("flux-schnell", "a fox")
        except comfy.ComfyError as e:
            done["why"] = str(e)

    t = threading.Thread(target=run)
    t.start()
    for _ in range(200):
        if box.runs:
            break
        time.sleep(0.01)
    box.srv.shutdown()
    box.srv.server_close()                           # the GPU box is switched off
    t.join(10)
    assert done["why"] == f"ComfyUI at 127.0.0.1:{box.port} stopped answering while the run was going. It may still finish there."


def test_the_deep_check_says_which_nodes_and_files_each_model_lacks(box, comfy):
    box.files["checkpoints"].remove("ltx-video-2b-v0.9.safetensors")
    del box.nodes["WanCameraEmbedding"]
    st = comfy.status(deep=True)
    assert st["ok"] is True and st["where"] == f"127.0.0.1:{box.port}" and st["version"] == "0.9.9-standin"
    assert st["devices"] == [{"name": "cuda:0 Stand-in GPU", "type": "cuda", "vram_total_gb": 24.0, "vram_free_gb": 20.0}]
    assert st["queue"] == {"running": 0, "waiting": 0} and "--secret" not in json.dumps(st)
    rows = {m["id"][8:]: m for m in st["models"]}
    assert rows["flux-dev"]["ready"] is True and rows["flux-dev"]["missing_files"] == [] and rows["flux-dev"]["tested"] is False
    assert rows["ltx-video-t2v"]["ready"] is False and rows["ltx-video-t2v"]["missing_files"] == ["ltx-video-2b-v0.9.safetensors"]
    assert rows["wan-2.1-camera"]["ready"] is False and rows["wan-2.1-camera"]["missing_nodes"] == ["WanCameraEmbedding"]
    assert "ready" not in comfy.status()["models"][0]                 # the plain status asks ComfyUI one thing only


# --- the owner's own workflows ----------------------------------------------------------------------------------

def test_the_owners_own_workflow_is_listed_one_with_a_builtins_id_replaces_it_and_a_wrong_file_is_left_out(box, comfy, monkeypatch, tmp_path):
    mine = tmp_path / "mine"
    mine.mkdir()
    t = json.loads((comfy.BUILTIN / "flux-schnell.json").read_text(encoding="utf-8"))
    own = {"id": "my-flux-gguf", "label": "Flux dev (GGUF, TeaCache)", "kind": "image", "inputs": t["inputs"], "sizes": {"1:1": [768, 768]},
           "workflow": {**t["workflow"], "30": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": "flux1-dev-Q5.gguf"}}}}
    (mine / "my-flux-gguf.json").write_text(json.dumps(own), encoding="utf-8")
    (mine / "flux-schnell.json").write_text(json.dumps({**t, "label": "My schnell"}), encoding="utf-8")
    (mine / "saved-not-exported.json").write_text(json.dumps({"id": "x", "kind": "image", "workflow": {"nodes": [], "links": []}}), encoding="utf-8")
    (mine / "dangling.json").write_text(json.dumps({**own, "id": "dangling", "inputs": {"prompt": [["999", "text"]]}}), encoding="utf-8")
    (mine / "broken.json").write_text("{", encoding="utf-8")
    monkeypatch.setenv("COMFYUI_WORKFLOWS_DIR", str(mine))
    found, left_out = comfy.workflows()
    assert sorted(found) == sorted(BUILTIN + ["my-flux-gguf"]) and found["flux-schnell"]["label"] == "My schnell"
    assert found["my-flux-gguf"]["tested"] is False and found["my-flux-gguf"]["own"] is True
    why = {b["file"]: b["why"] for b in left_out}
    assert sorted(why) == ["broken.json", "dangling.json", "saved-not-exported.json"]
    assert "needs a class_type and inputs (is this the API export, not the saved workflow?)" in why["saved-not-exported.json"]
    assert "points at ['999', 'text'], which is not a node of the workflow" in why["dangling.json"]
    assert comfy.status()["left_out"] == left_out
    with pytest.raises(comfy.ComfyError, match="does not have the node UnetLoaderGGUF"):      # the stand-in has no GGUF pack
        comfy.generate("my-flux-gguf", "a fox")
    assert prompt_of(box)["27"]["inputs"]["width"] == 768


# --- in Assimilis: the studio, the shared model list and the provider --------------------------------------------

@pytest.fixture()
def studio(tmp_path, monkeypatch, box):
    ig = types.ModuleType("tools.image_generation_tool")
    ig.check_image_generation_requirements = lambda: False
    ig._build_no_backend_setup_message = lambda: "No image model is set up"
    pkg = types.ModuleType("tools")
    pkg.image_generation_tool = ig
    monkeypatch.setitem(sys.modules, "tools", pkg)
    monkeypatch.setitem(sys.modules, "tools.image_generation_tool", ig)
    monkeypatch.setitem(sys.modules, "tools.video_generation_tool", None)
    monkeypatch.setenv("ASSIMILIS_STUDIO_DIR", str(tmp_path / "studio"))
    from api import world_studio
    monkeypatch.setattr(world_studio, "_own_app", lambda: {})
    return world_studio


def wait_jobs(ws, ids, until=("done", "failed", "canceled")):
    for _ in range(400):
        jobs = ws.handle({"op": "jobs", "ids": ids})[0]["jobs"]
        if all(j["status"] in until for j in jobs):
            return jobs
        time.sleep(0.02)
    raise AssertionError(f"jobs never settled: {jobs}")


def test_the_studio_runs_a_comfyui_model_with_no_paid_backend_at_all(studio, box):
    st, code = studio.handle({"op": "status"})
    assert code == 200 and st["image"] is False                       # the agent has no image backend on this server
    assert st["comfyui"]["ok"] is True and len(st["comfyui"]["models"]) == 9
    out, code = studio.handle({"op": "image", "prompt": "a red fox", "model": "comfyui:flux-schnell", "aspect": "9:16", "seed": 5})
    assert code == 200, out
    run = out["run"]
    assert run["url"].startswith("api/media?path=") and run["url"].endswith(".png")
    assert (run["kind"], run["label"], run["comfyui"], run["aspect"], run["seed"]) == ("image", "Flux.1 schnell · ComfyUI", "flux-schnell", "9:16", 5)
    assert run["model"] == "Flux.1 schnell · ComfyUI" and studio.gallery()["runs"][0]["id"] == run["id"]
    g = prompt_of(box)
    assert (g["27"]["inputs"]["width"], g["27"]["inputs"]["height"], g["31"]["inputs"]["seed"]) == (768, 1344, 5)


def test_the_studio_starts_a_video_from_a_picture_in_the_gallery_or_one_sent_with_it(studio, box):
    first = studio.handle({"op": "image", "prompt": "a red fox", "model": "comfyui:flux-dev"})[0]["run"]
    out, code = studio.handle({"op": "start", "prompt": "the fox runs", "model": "comfyui:wan-2.2-i2v", "image_run": first["id"],
                               "duration": 2, "aspect": "9:16", "count": 1})
    assert code == 200, out
    assert out["jobs"][0]["kind"] == "video" and out["jobs"][0]["duration"] == 2.0 and out["jobs"][0]["label"] == "Wan 2.2 image to video (5B) · ComfyUI"
    job = wait_jobs(studio, [out["jobs"][0]["id"]])[0]
    assert job["status"] == "done" and job["run"]["url"].endswith(".mp4") and job["run"]["kind"] == "video"
    assert box.said("POST", "/upload/image")[-1]["body"]["image"]["png"] is True
    g = prompt_of(box)
    assert (g["55"]["inputs"]["width"], g["55"]["inputs"]["height"], g["55"]["inputs"]["length"]) == (704, 1280, 49)
    sent = "data:image/png;base64," + base64.b64encode(PNG).decode()
    out, code = studio.handle({"op": "video", "prompt": "pan across", "model": "comfyui:wan-2.1-camera", "image": sent, "settings": {"camera": "Pan Right"}})
    assert code == 200 and out["run"]["settings"] == {"camera": "Pan Right", "camera_speed": 1}
    assert prompt_of(box)["56"]["inputs"]["camera_pose"] == "Pan Right"


def test_what_the_studio_refuses_for_a_comfyui_model(studio, box):
    def refused(body):
        out, code = studio.handle(body)
        assert code == 400, out
        return out["error"]

    assert refused({"op": "video", "prompt": "x", "model": "comfyui:flux-dev"}) == "Flux.1 dev makes images"
    assert refused({"op": "image", "prompt": "x", "model": "comfyui:flux-dev", "aspect": "7:1"}).startswith("Flux.1 dev is set up for 1:1, 16:9")
    assert refused({"op": "start", "prompt": "x", "model": "comfyui:nope"}) == "There is no ComfyUI workflow called nope"
    assert refused({"op": "video", "prompt": "x", "model": "comfyui:wan-2.1-i2v"}) == "Wan 2.1 image to video (14B, 480p) starts from a picture. Send one with the prompt."
    assert refused({"op": "video", "prompt": "x", "model": "comfyui:wan-2.1-i2v", "image": "https://example.com/a.png"}) == "Send the start picture as a PNG, JPEG or WebP data: URL"
    assert refused({"op": "video", "prompt": "x", "model": "comfyui:wan-2.1-i2v", "image_run": "run-none"}) == "That picture isn't in the gallery"
    assert refused({"op": "video", "prompt": "x", "model": "comfyui:wan-2.1-camera", "image": "data:image/png;base64," + base64.b64encode(PNG).decode(),
                    "settings": {"camera": "Dolly"}}).startswith("Wan 2.1 camera control (Fun Camera 1.3B): camera is one of")
    assert box.said("POST", "/prompt") == []


def test_a_failed_comfyui_run_is_a_tile_with_the_reason_and_cancel_stops_it_on_the_gpu_box(studio, box):
    box.files["checkpoints"].remove("flux1-schnell-fp8.safetensors")
    out, _ = studio.handle({"op": "start", "prompt": "a fox", "model": "comfyui:flux-schnell"})
    job = wait_jobs(studio, [out["jobs"][0]["id"]])[0]
    assert job["status"] == "failed" and "does not have the model file flux1-schnell-fp8.safetensors" in job["error"]
    tile = studio.gallery()["runs"][0]
    assert tile["status"] == "failed" and tile["comfyui"] == "flux-schnell" and tile["error"] == job["error"]
    box.outcome = "never"
    out, _ = studio.handle({"op": "start", "prompt": "a fox", "model": "comfyui:flux-dev"})
    jid = out["jobs"][0]["id"]
    for _ in range(300):
        if box.runs:
            break
        time.sleep(0.01)
    assert studio.handle({"op": "cancel", "id": jid})[0]["job"]["status"] == "canceled"
    for _ in range(300):
        if box.stopped:
            break
        time.sleep(0.01)
    assert [s[0] for s in box.stopped] == ["interrupted"] and box.runs == {}
    assert studio.gallery()["runs"][0]["status"] == "canceled" and studio.gallery()["runs"][0]["comfyui"] == "flux-dev"


def test_the_studio_check_op_and_what_it_says_when_none_is_set(studio, box, monkeypatch):
    out, code = studio.handle({"op": "comfyui"})
    assert code == 200 and out["ok"] is True and all(m["ready"] is True for m in out["models"])
    monkeypatch.delenv("COMFYUI_BASE_URL")
    assert studio.handle({"op": "comfyui"}) == ({"configured": False, "why": "No ComfyUI is set (COMFYUI_BASE_URL)"}, 200)
    assert "comfyui" not in studio.handle({"op": "status"})[0]


def test_the_shared_model_list_has_them_and_says_when_the_box_is_down(box, comfy, monkeypatch):
    from api import assimilis_provider, model_catalog
    monkeypatch.setattr(model_catalog, "_assimilis_models", lambda: ([], set()))
    monkeypatch.setattr(model_catalog, "_opencode_models", lambda: [])
    cat = model_catalog.build()
    assert cat["sources"]["comfyui"] == {"ok": True, "count": 9}
    row = next(m for m in cat["models"] if m["key"] == "comfyui:wan-2.1-t2v")
    assert row == {"key": "comfyui:wan-2.1-t2v", "label": "Wan 2.1 text to video (1.3B)", "type": "video", "provider": "ComfyUI",
                   "sources": ["ComfyUI"], "here": True, "local": True, "needs_image": False,
                   "runs": {"studio": "comfyui:wan-2.1-t2v", "assimilis": "comfyui:wan-2.1-t2v", "opencode": "assimilis-video/comfyui:wan-2.1-t2v"}}
    assert assimilis_provider.canonical_model_id(row) == "comfyui:wan-2.1-t2v"
    assert assimilis_provider.resolve_target("comfyui:wan-2.1-t2v") == {"kind": "studio", "studio_model": "comfyui:wan-2.1-t2v", "type": "video", "label": "comfyui:wan-2.1-t2v"}
    assert assimilis_provider.resolve_target("assimilis-image/comfyui:flux-dev")["type"] == "image"
    monkeypatch.setenv("COMFYUI_BASE_URL", "http://127.0.0.1:9")
    comfy._up.update(at=0.0, data=None)
    cat = model_catalog.build()
    assert cat["sources"]["comfyui"]["ok"] is False and cat["sources"]["comfyui"]["error"].startswith("ComfyUI at 127.0.0.1:9 did not answer")
    assert all(m["here"] is False for m in cat["models"] if m["key"].startswith("comfyui:"))


def test_any_agent_runs_one_through_the_assimilis_provider(studio, box):
    from api import assimilis_provider
    res = assimilis_provider.complete_text("comfyui:flux-schnell", [{"role": "user", "content": "a red fox"}])
    assert res["media_kind"] == "image" and res["media_url"].startswith("api/media?path=") and "Flux.1 schnell · ComfyUI" in res["text"]
    assert prompt_of(box)["6"]["inputs"]["text"] == "a red fox"
    box.outcome = "oom"
    with pytest.raises(assimilis_provider.ProviderError) as e:
        assimilis_provider.complete_text("comfyui:wan-2.1-t2v", [{"role": "user", "content": "a fox runs"}])
    assert e.value.status == 422 and "ran out of memory in KSampler" in e.value.message


# --- what the pages are told about each model (the studio card's shapes, lengths, settings and start picture) -------

def test_the_model_list_says_what_each_model_offers(box, comfy):
    by_id = {m["id"]: m for m in comfy.models()}
    flux = by_id["comfyui:flux-schnell"]
    assert flux["aspects"][0] == "1:1" and flux["sizes"]["16:9"] == comfy.get_model("flux-schnell")["sizes"]["16:9"]
    assert "seconds" not in flux and "options" not in flux                # a picture has no length and no extra settings
    wan = by_id["comfyui:wan-2.1-t2v"]
    assert wan["seconds"] == {"choices": [1, 2, 3, 4, 5], "default": 2, "max": 5.0}
    ltx = by_id["comfyui:ltx-video-t2v"]
    assert ltx["seconds"]["choices"] == list(range(1, 11)) and ltx["seconds"]["default"] == 4
    for m in by_id.values():                                               # each length offered is one the model makes
        t = comfy.get_model(m["id"])
        for s in (m.get("seconds") or {}).get("choices", []):
            assert t["frames"]["step"] + 1 <= comfy.frames_for(t, s) <= t["frames"]["max"]
        assert m["aspects"] == list(t["sizes"]) and comfy.size_for(t, m["aspects"][0])
    cam = by_id["comfyui:wan-2.1-camera"]
    assert cam["needs_image"] is True and cam["about"].startswith("A start picture")
    assert cam["options"]["camera"] == {"label": "Camera", "default": "Zoom In", "choices": comfy.get_model("wan-2.1-camera")["options"]["camera"]["choices"]}
    assert cam["options"]["camera_speed"] == {"label": "Camera speed", "min": 0, "max": 10, "default": 1}
    assert all("at" not in o for o in cam["options"].values())             # where a setting goes in the graph stays here
    from api import world_studio
    assert {m["id"]: m.get("options") for m in world_studio.status()["comfyui"]["models"]}["comfyui:wan-2.1-camera"] == cam["options"]


def test_a_long_workflow_of_the_owners_offers_twelve_lengths_not_sixty(box, comfy, monkeypatch, tmp_path):
    own = json.loads((comfy.BUILTIN / "wan-2.1-t2v.json").read_text())
    own.update({"id": "long-one", "label": "Long one", "frames": {"fps": 16, "step": 4, "default": 41, "max": 16 * 60 + 1}})
    (tmp_path / "long-one.json").write_text(json.dumps(own))
    monkeypatch.setenv("COMFYUI_WORKFLOWS_DIR", str(tmp_path))
    got = {m["id"]: m for m in comfy.models()}["comfyui:long-one"]["seconds"]
    assert got["choices"] == [2.5, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] and got["default"] == 2.5 and got["max"] == 60.0


def test_a_run_started_from_a_gallery_picture_keeps_which_one_so_a_retry_can_send_it_again(box, monkeypatch, tmp_path):
    from api import world_studio
    monkeypatch.setenv("ASSIMILIS_STUDIO_DIR", str(tmp_path / "studio"))
    pic = world_studio.make_image({"prompt": "a red fox", "model": "comfyui:flux-schnell"})
    video = world_studio.make_video({"prompt": "the fox runs", "model": "comfyui:wan-2.1-i2v", "image_run": pic["id"], "duration": 2})
    assert video["image_run"] == pic["id"] and video["comfyui"] == "wan-2.1-i2v" and video["duration"] == 2.0
    sent = "data:image/png;base64," + base64.b64encode(PNG).decode()
    again = world_studio.make_video({"prompt": "the fox runs", "model": "comfyui:wan-2.1-i2v", "image": sent, "image_run": pic["id"]})
    assert "image_run" not in again                                       # the picture itself was sent, so no gallery id is kept


def test_a_failed_runs_reason_reaches_the_tile_whole(box, monkeypatch, tmp_path):
    from api import world_studio
    monkeypatch.setenv("ASSIMILIS_STUDIO_DIR", str(tmp_path / "studio"))
    names = {slot: f"the-owners-own-{slot}-build-with-a-long-name-" + "x" * 25 + ".safetensors" for slot in ("model", "clip_l", "t5", "vae")}
    monkeypatch.setenv("COMFYUI_FILES", json.dumps({"flux-dev": names}))  # four files the box does not have
    job = world_studio.start({"model": "comfyui:flux-dev", "prompt": "a fox"})["jobs"][0]
    for _ in range(400):
        view = world_studio.jobs([job["id"]])["jobs"][0]
        if view["status"] not in ("queued", "running"):
            break
        time.sleep(0.01)
    tile = world_studio.gallery()["runs"][0]
    assert view["status"] == "failed" and tile["status"] == "failed" and tile["error"] == view["error"]
    assert tile["error"].startswith(f"ComfyUI at 127.0.0.1:{box.port} does not have the model file")
    assert all(name in tile["error"] for name in names.values())          # each file named whole: past the old 400-letter cut
    assert 400 < len(tile["error"]) <= world_studio.MAX_WHY


def test_a_run_that_finds_comfyui_down_makes_the_model_list_ask_again(box, comfy):
    from api import model_catalog
    assert comfy.reachable()["ok"] is True
    box.srv.shutdown()
    box.srv.server_close()
    assert comfy.reachable()["ok"] is True                                # the kept answer, up to 30 s old
    with pytest.raises(comfy.ComfyDown, match="did not answer"):
        comfy.submit({})
    up = comfy.reachable()                                                # asked again, because a call just failed
    assert up["ok"] is False and "did not answer" in up["why"]
    cat = model_catalog.build()
    rows = [m for m in cat["models"] if m["key"].startswith("comfyui:")]
    assert len(rows) == 9 and not any(m["here"] for m in rows)
    assert cat["sources"]["comfyui"]["error"].startswith(f"ComfyUI at 127.0.0.1:{box.port} did not answer")


def test_a_not_reachable_answer_is_kept_five_seconds_not_thirty(box, comfy, monkeypatch):
    box.html = True                                                       # the address answers, but not as a ComfyUI
    assert comfy.reachable(force=True)["ok"] is False
    box.html = False
    assert comfy.reachable()["ok"] is False                               # kept for a moment
    real = time.time
    monkeypatch.setattr(comfy.time, "time", lambda: real() + 6)
    assert comfy.reachable()["ok"] is True


def test_a_run_on_a_switched_off_box_is_a_failed_tile_not_a_refused_one(box, monkeypatch, tmp_path):
    from api import world_studio
    monkeypatch.setenv("ASSIMILIS_STUDIO_DIR", str(tmp_path / "studio"))
    box.srv.shutdown()
    box.srv.server_close()
    job = world_studio.start({"model": "comfyui:flux-schnell", "prompt": "a fox"})["jobs"][0]
    for _ in range(400):
        view = world_studio.jobs([job["id"]])["jobs"][0]
        if view["status"] not in ("queued", "running"):
            break
        time.sleep(0.01)
    tile = world_studio.gallery()["runs"][0]
    assert "refused" in tile["error"].lower() and tile["error"].startswith(f"ComfyUI at 127.0.0.1:{box.port} did not answer")
    assert tile["status"] == "failed" and tile["comfyui"] == "flux-schnell"   # "Connection refused" is not a model's refusal
