"""DAOP deliverable 2 (2026-11-16): when git updates the server, an open World says a new version is ready.
The service worker takes the new files at once (skipWaiting + clients.claim), but the open page keeps the old script
until it reloads. The World looks for a new version every 30 minutes and when the tab comes back, and offers
Reload or Later. It never reloads by itself."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
START = JS.index("  // ---------- A new version of the World (DAOP deliverable 2) ----------")
SECTION = JS[START:JS.index("  function boot() {", START)]

HARNESS = """
const listeners = {}, docListeners = {}, timers = [], calls = { update: 0, reload: 0, save: 0 };
const appended = [];
function makeEl() {
  const el = { className: '', attrs: {}, innerHTML: '', handlers: {}, removed: false,
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.handlers[t] = f; }, remove() { this.removed = true; } };
  return el;
}
const document = { hidden: false, body: { appendChild(el) { appended.push(el); } }, createElement: makeEl,
  addEventListener(t, f) { docListeners[t] = f; } };
const reg = { update() { calls.update++; return Promise.resolve(); } };
const navigator = { serviceWorker: { controller: CONTROLLER, getRegistration: () => Promise.resolve(reg),
  addEventListener(t, f) { listeners[t] = f; } } };
const location = { reload() { calls.reload++; } };
function setInterval(f, ms) { timers.push({ f, ms }); return timers.length; }
function setTimeout(f) { f(); return 0; }
function saveWorld() { calls.save++; }
const click = (el, act) => el.handlers.click({ target: { closest: () => ({ dataset: { act } }) } });
const flush = () => new Promise((r) => setImmediate(r));
"""


def _node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_a_new_version_is_offered_once_with_reload_or_later():
    out = _node(HARNESS.replace("CONTROLLER", "{}") + SECTION + """
    (async () => {
      watchWorldUpdates();
      listeners.controllerchange();                       // a new service worker took over
      listeners.controllerchange();                       // a second event doesn't stack a second notice
      const first = appended.length, el = appended[0];
      click(el, 'later');
      const afterLater = { removed: el.removed };
      listeners.controllerchange();                       // the next version is offered again
      click(appended[1], 'reload');
      console.log(JSON.stringify({ first, html: el.innerHTML, role: el.attrs.role, cls: el.className, afterLater,
        total: appended.length, reload: calls.reload, save: calls.save, every: timers[0].ms }));
    })();
    """)
    assert out["first"] == 1 and out["total"] == 2
    assert out["cls"] == "aw-update" and out["role"] == "status"
    assert "A new version of Assimilis is ready." in out["html"]
    assert 'data-act="reload"' in out["html"] and 'data-act="later"' in out["html"]
    assert out["afterLater"]["removed"] is True
    assert out["reload"] == 1 and out["save"] == 1                         # saved before it reloads
    assert out["every"] == 30 * 60 * 1000


def test_first_install_is_not_an_update_and_it_never_reloads_by_itself():
    out = _node(HARNESS.replace("CONTROLLER", "null") + SECTION + """
    (async () => {
      watchWorldUpdates();
      listeners.controllerchange();                       // the very first service worker: not an update
      const firstInstall = appended.length;
      listeners.controllerchange();                       // a later one is
      console.log(JSON.stringify({ firstInstall, after: appended.length, reload: calls.reload }));
    })();
    """)
    assert out == {"firstInstall": 0, "after": 1, "reload": 0}


def test_it_checks_when_the_tab_comes_back_but_not_too_often():
    out = _node(HARNESS.replace("CONTROLLER", "{}") + SECTION + """
    (async () => {
      watchWorldUpdates();
      docListeners.visibilitychange(); await flush();     // back to the tab: check
      docListeners.visibilitychange(); await flush();     // again within 5 minutes: no second fetch
      const onShow = calls.update;
      timers[0].f(); await flush();                        // the 30-minute timer always checks
      document.hidden = true; timers[0].f(); await flush();// ...but not while hidden
      console.log(JSON.stringify({ onShow, total: calls.update }));
    })();
    """)
    assert out == {"onShow": 1, "total": 2}


def test_wired_into_boot_and_styled_with_tokens():
    boot = JS[JS.index("  function boot() {"):JS.index("  function boot() {") + 200]
    assert "watchWorldUpdates();" in boot
    rule = CSS[CSS.index(".aw-update {"):CSS.index("}", CSS.index(".aw-update {"))]
    assert "var(--panel)" in rule and "#" not in rule
    assert "@media (prefers-reduced-motion: reduce) { .aw-update { animation: none; } }" in CSS
    assert "location.reload()" in SECTION and SECTION.count("location.reload()") == 1   # only from the Reload button
