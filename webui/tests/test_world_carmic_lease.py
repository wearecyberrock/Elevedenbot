"""Carmic's editor lease on a browser's first load of the tab (webui/static/assimilis-notes.js).

A solo tab's first load makes a Carmic object, then takes the server's copy of the canvas and drops its own. The
object's start-up (`carmicInit`) waits for a workspace session before it takes the editor's lease. When the server's
copy arrived during that wait, the kept object's editor started, and then the dropped object's start-up woke up and
took the lease with it: the editor showed "Editor lease revoked" until the page was loaded again (found 2026-11-21).

This runs the page's own functions (cut out of the script, nothing rewritten) in Node, with the calls to the server
held so the order is the one that broke it.
"""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "static" / "assimilis-notes.js"
FUNCTIONS = ["ensureAiBrainSession", "makeAiBrainSession", "currentWorldSessionId", "carmicFence", "carmicClaimEditor",
             "carmicRt", "carmicForget", "carmicInit"]

HARNESS = r"""
let carmicLease = null, carmicSerial = 0, maximizedObjId = null;
const carmicRuntime = new Map(), aiBrainSessionMaking = new WeakMap();
const objects = new Map(), conv = { id: 'conv', title: 'Conversation 1', isConversation: true };
const getObject = (id) => objects.get(id) || null;
const activeConversation = () => conv, conversationObjects = () => [conv];
const getPreferredModel = () => ({}), saveWorld = () => {}, carmicLoadLibrary = () => {};
const carmicEditorHtml = (obj) => 'editor of ' + obj.id;
const frames = {};
const frameOf = (id) => (frames[id] ||= { contentWindow: { of: id } });
const document = { getElementById: (id) => (id.startsWith('carmic-frame-') && objects.has(id.slice(13)) ? frameOf(id.slice(13)) : null) };
// Calls to the server wait here until the test lets them through.
const held = { '/api/session/new': [], '/api/session/rename': [] };
let sessions = 0;
const assimilisApi = (path) => new Promise((resolve) => held[path].push(() => resolve(path === '/api/session/new' ? { session: { session_id: 'S' + (++sessions), model: 'm' } } : {})));
const settle = async () => { for (let i = 0; i < 100; i += 1) await Promise.resolve(); };
const through = async (path) => { held[path].splice(0).forEach((go) => go()); await settle(); };
const tryCheck = (handle) => { try { handle.check(); return 'ok'; } catch (e) { return e.message; } };
const out = {};
"""

SCENARIOS = {
    # The server's copy arrives while the first object's session is being named (it has an id already).
    "named": r"""
(async () => {
  const X = { id: 'X' }, Y = { id: 'Y' };
  objects.set('X', X); maximizedObjId = 'X';
  const first = carmicInit(X); await settle();
  await through('/api/session/new');                      // the session exists; its name is still on the way
  objects.delete('X'); objects.set('Y', Y); maximizedObjId = 'Y';   // the server's copy: X is dropped, Y is kept
  await carmicInit(Y);
  out.leaseBefore = carmicLease && carmicLease.objId;
  const handle = carmicClaimEditor(frameOf('Y').contentWindow, conv.sessionId);   // the kept object's editor starts
  await through('/api/session/rename'); await first;      // now the dropped object's start-up wakes up
  out.leaseAfter = carmicLease && carmicLease.objId; out.check = tryCheck(handle); out.aborted = handle.signal.aborted;
  out.sessions = sessions; out.sid = conv.sessionId; out.leaseSid = carmicLease && carmicLease.sid;
  out.runtimes = [...carmicRuntime.keys()];
  console.log(JSON.stringify(out));
})();
""",
    # The server's copy arrives before the session exists: both objects ask for it.
    "made": r"""
(async () => {
  const X = { id: 'X' }, Y = { id: 'Y' };
  objects.set('X', X); maximizedObjId = 'X';
  const first = carmicInit(X); await settle();
  objects.delete('X'); objects.set('Y', Y); maximizedObjId = 'Y';
  const second = carmicInit(Y); await settle();
  out.asked = held['/api/session/new'].length;
  await through('/api/session/new'); await through('/api/session/rename'); await first; await second;
  const handle = carmicClaimEditor(frameOf('Y').contentWindow, conv.sessionId);
  out.leaseAfter = carmicLease && carmicLease.objId; out.check = tryCheck(handle); out.aborted = handle.signal.aborted;
  out.sessions = sessions; out.sid = conv.sessionId; out.leaseSid = carmicLease && carmicLease.sid;
  out.runtimes = [...carmicRuntime.keys()];
  console.log(JSON.stringify(out));
})();
""",
    # An object that held the lease and is then dropped gives it up when its start-up next runs.
    "held": r"""
(async () => {
  const X = { id: 'X' };
  objects.set('X', X); maximizedObjId = 'X';
  const first = carmicInit(X); await settle();
  await through('/api/session/new'); await through('/api/session/rename'); await first;
  const handle = carmicClaimEditor(frameOf('X').contentWindow, conv.sessionId);
  out.leaseBefore = carmicLease && carmicLease.objId; out.checkBefore = tryCheck(handle);
  objects.delete('X');
  await carmicInit(X);
  out.leaseAfter = carmicLease && carmicLease.objId; out.check = tryCheck(handle); out.aborted = handle.signal.aborted;
  out.runtimes = [...carmicRuntime.keys()];
  console.log(JSON.stringify(out));
})();
""",
}


def _function(src: str, name: str) -> str:
    start = src.index(f"function {name}(")
    if src[start - 6:start] == "async ":
        start -= 6
    depth, i = 0, src.index("{", src.index(")", start))
    while True:
        depth += {"{": 1, "}": -1}.get(src[i], 0)
        i += 1
        if depth == 0:
            return src[start:i]


def _run(scenario: str) -> dict:
    node = shutil.which("node")
    if not node:
        pytest.skip("Node is not on this machine")
    src = SCRIPT.read_text(encoding="utf-8")
    js = HARNESS + "\n".join(_function(src, name) for name in FUNCTIONS) + SCENARIOS[scenario]
    out = subprocess.run([node, "-e", js], capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_a_dropped_object_does_not_take_the_lease_from_the_kept_one():
    got = _run("named")
    assert got["leaseBefore"] == "Y"
    assert got["leaseAfter"] == "Y", "the dropped object's start-up took the editor's lease"
    assert got["check"] == "ok" and got["aborted"] is False, "the kept object's editor was fenced off"
    assert got["sessions"] == 1 and got["sid"] == got["leaseSid"] == "S1"
    assert got["runtimes"] == ["Y"], "nothing is kept for the dropped object"


def test_two_objects_asking_at_once_share_one_session():
    got = _run("made")
    assert got["asked"] == 1 and got["sessions"] == 1, "each object made its own session for the same conversation"
    assert got["leaseAfter"] == "Y" and got["check"] == "ok" and got["aborted"] is False
    assert got["sid"] == got["leaseSid"] == "S1", "the lease's session is not the conversation's"
    assert got["runtimes"] == ["Y"]


def test_a_dropped_object_gives_up_a_lease_it_held():
    got = _run("held")
    assert got["leaseBefore"] == "X" and got["checkBefore"] == "ok"
    assert got["leaseAfter"] is None and got["aborted"] is True
    assert got["check"].startswith("Editor lease revoked")
    assert got["runtimes"] == []
