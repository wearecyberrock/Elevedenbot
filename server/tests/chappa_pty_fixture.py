"""Disposable browser fixture: the production PTY, never a provider or real state."""
import json
import pathlib
import queue
import sys
import threading

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from api.terminal import (  # noqa: E402
    attach_terminal, close_all_terminals, resize_terminal, start_terminal, write_terminal,
)

lock = threading.Lock()


def emit(value):
    with lock:
        print(json.dumps(value), flush=True)


def watch(sid, term, output):
    try:
        while not term.closed.is_set() or not output.empty():
            try:
                seq, event, data = output.get(timeout=0.2)
            except queue.Empty:
                continue
            emit({"session": sid, "event": event, "data": data, "seq": seq})
    finally:
        term.unsubscribe(output)


try:
    for line in sys.stdin:
        request = json.loads(line)
        try:
            body = request["body"]
            sid = body["session_id"]
            action = request["action"]
            if action == "start":
                term = start_terminal(sid, pathlib.Path(sys.argv[1]), body.get("rows", 24), body.get("cols", 80))
                if not getattr(term, "browser_fixture_watched", False):
                    term.browser_fixture_watched = True
                    attached = attach_terminal(sid)
                    threading.Thread(target=watch, args=(sid, *attached), daemon=True).start()
            elif action == "input":
                write_terminal(sid, body["data"])
            elif action == "resize":
                resize_terminal(sid, body["rows"], body["cols"])
            emit({"request": request["id"], "ok": True})
        except Exception as error:
            emit({"request": request["id"], "error": str(error)})
finally:
    close_all_terminals()
