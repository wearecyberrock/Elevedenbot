"""The Memory vault reads the owner's kept facts from the root-only memory socket; elsewhere it is unavailable."""
import json
import os
import socket
import tempfile
import threading

import api.routes as routes


def serve_once(path, reply):
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(path)
    server.listen(1)

    def run():
        conn, _ = server.accept()
        with conn:
            conn.recv(4096)
            conn.sendall(json.dumps(reply).encode() + b"\n")
        server.close()

    threading.Thread(target=run, daemon=True).start()


def call(monkeypatch, socket_path):
    captured = {}
    monkeypatch.setenv("ASSIMILIS_MEMORY_SOCKET", socket_path)
    monkeypatch.setattr(routes, "j", lambda handler, payload, status=200: captured.update(payload=payload, status=status))
    routes._handle_assimilis_memory_facts(object())
    return captured["payload"]


def test_facts_come_from_the_memory_socket(monkeypatch, allow_outbound_network):  # a local Unix socket, not network
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "memory.sock")
        serve_once(path, {"ok": True, "facts": [{"id": "mem-1", "content": "Invoices go out in JMD", "why": "clients pay locally",
                                                 "tags": ["billing"], "learned": False, "source": "person", "updated_at": "2026-11-02",
                                                 "secret_field": "never passed on"}, {"content": 7}]})
        out = call(monkeypatch, path)
    assert out["available"] is True, out
    assert out["facts"] == [{"id": "mem-1", "content": "Invoices go out in JMD", "why": "clients pay locally", "tags": ["billing"],
                             "learned": False, "source": "person", "updated_at": "2026-11-02"}]


def test_without_the_socket_the_vault_simply_has_no_facts(monkeypatch):
    out = call(monkeypatch, "/nonexistent/memory.sock")
    assert out == {"available": False, "facts": []}


def test_a_bad_answer_is_reported_not_raised(monkeypatch, allow_outbound_network):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "memory.sock")
        serve_once(path, {"ok": False, "error": "nope"})
        out = call(monkeypatch, path)
    assert out["available"] is False and out["facts"] == []
