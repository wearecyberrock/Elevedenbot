#!/usr/bin/env python3
"""Assimilis speech as an MCP server, so any agent that speaks MCP can make speech with the voice studio's voices.

Our own code (VoiceStudio · assimilated). It runs on the machine of the agent that starts it, talks MCP over stdin and
stdout (one JSON-RPC message a line), and calls the server's speech API with a speech key. Nothing else is needed:
only the Python standard library.

Set two things in the agent's MCP settings (never in git):
  ASSIMILIS_SPEECH_URL  https://<server>/assimilis-speech/v1   (http only for localhost)
  ASSIMILIS_SPEECH_KEY  aspk_…   (made on the voice studio card: Voices, "Other tools")
Optional: ASSIMILIS_SPEECH_OUT, the folder sound files are saved in (default ~/Assimilis/speech), and
ASSIMILIS_SPEECH_VOICE, the voice used when none is named.

Tools: speak {text, voice?, speed?, format?} saves the sound and returns its path (and the sound itself when it is
under 2 MB); list_voices returns the voices the key may use.
"""

from __future__ import annotations

import base64
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

PROTOCOL = "2025-06-18"
INLINE_MAX = 2 * 1024 * 1024
TOOLS = [
    {"name": "speak",
     "description": "Say words aloud with an Assimilis voice. Saves an MP3 (or WAV) and returns where it is.",
     "inputSchema": {"type": "object", "required": ["text"], "additionalProperties": False, "properties": {
         "text": {"type": "string", "description": "The words to say, up to 4,096 characters."},
         "voice": {"type": "string", "description": "A voice profile's name, an Edge voice such as en-GB-RyanNeural, or alloy, echo, fable, nova, onyx, shimmer…"},
         "speed": {"type": "number", "minimum": 0.25, "maximum": 4.0, "description": "1 is normal speed."},
         "format": {"type": "string", "enum": ["mp3", "wav"]}}}},
    {"name": "list_voices",
     "description": "The voices this key may use: the owner's saved voice profiles, favourites, and the OpenAI names.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
]


class ToolError(Exception):
    pass


def _base() -> str:
    url = (os.environ.get("ASSIMILIS_SPEECH_URL") or "").rstrip("/")
    u = urllib.parse.urlparse(url)
    if not url or u.scheme not in ("https", "http") or not u.hostname:
        raise ToolError("Set ASSIMILIS_SPEECH_URL to https://<your server>/assimilis-speech/v1")
    if u.scheme == "http" and u.hostname not in ("localhost", "127.0.0.1", "::1"):
        raise ToolError("The speech key is only sent over https (http is for localhost)")
    return url


def _key() -> str:
    key = os.environ.get("ASSIMILIS_SPEECH_KEY") or ""
    if not key.startswith("aspk_"):
        raise ToolError("Set ASSIMILIS_SPEECH_KEY to a speech key from the voice studio (it starts with aspk_)")
    return key


def _call(path: str, body: dict | None = None) -> tuple[bytes, str]:
    req = urllib.request.Request(_base() + path, data=json.dumps(body).encode() if body is not None else None,
                                 method="POST" if body is not None else "GET",
                                 headers={"Authorization": "Bearer " + _key(), "Content-Type": "application/json",
                                          "User-Agent": "assimilis-speech-mcp/1"})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return r.read(), r.headers.get("Content-Type") or ""
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read() or b"{}").get("error", {}).get("message")
        except ValueError:
            msg = None
        raise ToolError(msg or f"The server said {e.code}")
    except urllib.error.URLError as e:
        raise ToolError(f"Can't reach the server: {e.reason}")


def speak(args: dict) -> list:
    text = str(args.get("text") or "").strip()
    if not text:
        raise ToolError("Give the words to say")
    fmt = args.get("format") or "mp3"
    if fmt not in ("mp3", "wav"):
        raise ToolError("format is mp3 or wav")
    body = {"model": "assimilis", "input": text, "voice": args.get("voice") or os.environ.get("ASSIMILIS_SPEECH_VOICE") or "alloy",
            "response_format": fmt}
    if args.get("speed") is not None:
        body["speed"] = args["speed"]
    data, ctype = _call("/audio/speech", body)
    if not data:
        raise ToolError("The server sent no sound")
    out = Path(os.environ.get("ASSIMILIS_SPEECH_OUT") or Path.home() / "Assimilis" / "speech").expanduser()
    out.mkdir(parents=True, exist_ok=True)
    f = out / f"speech-{time.strftime('%Y%m%d-%H%M%S')}-{os.urandom(3).hex()}.{fmt}"
    f.write_bytes(data)
    content = [{"type": "text", "text": f"Saved {f} ({len(data) // 1024} KB, AI-generated speech)."}]
    if len(data) <= INLINE_MAX:
        content.append({"type": "audio", "data": base64.b64encode(data).decode(), "mimeType": ctype.split(";")[0] or "audio/mpeg"})
    return content


def list_voices(_args: dict) -> list:
    data, _ = _call("/audio/voices")
    return [{"type": "text", "text": json.dumps(json.loads(data or b"{}"), indent=1)}]


def handle(msg: dict) -> dict | None:
    mid, method = msg.get("id"), msg.get("method")
    if mid is None:                                   # a notification: nothing to answer
        return None
    if method == "initialize":
        asked = (msg.get("params") or {}).get("protocolVersion")
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "protocolVersion": asked if isinstance(asked, str) and asked else PROTOCOL,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": "assimilis-speech", "version": "1.0.0"},
            "instructions": "Use speak to say words aloud with an Assimilis voice; list_voices shows the voices."}}
    if method == "ping":
        return {"jsonrpc": "2.0", "id": mid, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": mid, "result": {"tools": TOOLS}}
    if method == "tools/call":
        params = msg.get("params") or {}
        fn = {"speak": speak, "list_voices": list_voices}.get(params.get("name"))
        if not fn:
            return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32602, "message": f"No tool called {params.get('name')!r}"}}
        try:
            return {"jsonrpc": "2.0", "id": mid, "result": {"content": fn(params.get("arguments") or {}), "isError": False}}
        except ToolError as e:
            return {"jsonrpc": "2.0", "id": mid, "result": {"content": [{"type": "text", "text": str(e)}], "isError": True}}
    return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"Unknown method {method!r}"}}


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            reply = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Not JSON"}}
        else:
            reply = handle(msg) if isinstance(msg, dict) else {"jsonrpc": "2.0", "id": None,
                                                                "error": {"code": -32600, "message": "Send one message at a time"}}
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
