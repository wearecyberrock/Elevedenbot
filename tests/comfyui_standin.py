"""The stand-in ComfyUI from webui/tests/test_comfyui.py (its Box and Handler), as a program a browser test can run.

    webui/.venv/bin/python tests/comfyui_standin.py <the webui folder>

It prints one line of JSON, {"comfy": port, "control": port}, and runs until it is stopped. The control port lets
the test look at and change the stand-in while a real Assimilis server talks to it:

    GET  /asked          what ComfyUI was asked: [{"method", "path", "body"}] (a workflow is given as its nodes' inputs)
    POST /box  {...}      set polls, ahead or outcome on the Box (how the next runs go)
    POST /off             stop the stand-in: the port then refuses connections, as a GPU box that is switched off
    POST /on              start it again on the same port

It is not ComfyUI: no model is loaded and no GPU is used. A "picture" it saves is one small real PNG (so a browser can
show it); a "video" is the test's stand-in bytes, which no browser can play.
"""
import importlib.util
import json
import struct
import sys
import threading
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def real_png(width: int = 64, height: int = 36, rgb=(61, 140, 110)) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes(rgb) * width for _ in range(height))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def main() -> None:
    webui = Path(sys.argv[1]).resolve()
    sys.path.insert(0, str(webui))
    spec = importlib.util.spec_from_file_location("comfyui_standin_tests", webui / "tests" / "test_comfyui.py")
    standin = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(standin)
    standin.PNG = real_png()                            # Box.finish() saves this as the picture of a finished run

    box = standin.Box()
    handler = type("H", (standin.Handler,), {"box": box})
    state = {"srv": ThreadingHTTPServer(("127.0.0.1", 0), handler)}
    port = state["srv"].server_address[1]
    threading.Thread(target=state["srv"].serve_forever, daemon=True).start()

    def off():
        if state["srv"]:
            state["srv"].shutdown()
            state["srv"].server_close()
            state["srv"] = None

    def on():
        if not state["srv"]:
            state["srv"] = ThreadingHTTPServer(("127.0.0.1", port), handler)
            threading.Thread(target=state["srv"].serve_forever, daemon=True).start()

    class Control(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def answer(self, payload):
            data = json.dumps(payload).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            asked = []
            for a in list(box.asked):
                body = a["body"]
                if isinstance(body, dict) and isinstance(body.get("prompt"), dict):     # a workflow: its nodes' inputs
                    body = {"nodes": {nid: {"class_type": n["class_type"], "inputs": n["inputs"]} for nid, n in body["prompt"].items()}}
                asked.append({"method": a["method"], "path": a["path"], "body": body})
            self.answer({"asked": asked, "up": state["srv"] is not None, "port": port})

        def do_POST(self):
            raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            if self.path == "/off":
                off()
            elif self.path == "/on":
                on()
            elif self.path == "/box":
                for key, value in json.loads(raw or b"{}").items():
                    if key in ("polls", "ahead", "outcome"):
                        setattr(box, key, value)
            self.answer({"ok": True, "up": state["srv"] is not None})

    control = ThreadingHTTPServer(("127.0.0.1", 0), Control)
    print(json.dumps({"comfy": port, "control": control.server_address[1]}), flush=True)
    try:
        control.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
