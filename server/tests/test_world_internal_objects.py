"""DAOP phase 5: internal objects are blocks of code in the canvas.

Object types that ship with Assimilis (webui/static/assimilis-internal-objects.json) are on every device, not only
in this browser's library. They run like any custom object, in a sandboxed frame. Every code object gets a health
check: it must start and report no error, and not starting within 5 seconds counts as not running. A member may add a
built-in object only if their role allows "custom", "internal/*" or "internal/<id>". Edit makes your own copy.

The built-in objects' own code runs in node against a small fake page; the World's section runs with stubs."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

STATIC = Path(__file__).resolve().parent.parent / "static"
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((STATIC / "assimilis-internal-objects.json").read_text(encoding="utf-8"))
SECTION = JS[JS.index("  // ---- Internal objects (DAOP phase 5)"):JS.index("  // ---- Plugin objects (DAOP phase 5)")]


def cut(start, end):
    return JS[JS.index(start):JS.index(end, JS.index(start))]


HELPERS = (cut("  function uid(prefix) {", "\n  }\n") + "\n  }\n"
           + cut("  function typeSlug(v) {", "\n") + "\n"
           + cut("  function portSlug(name) {", "\n") + "\n"
           + cut("  function cleanObjectDef(raw) {", "  function defineObjectType(raw) {")
           + cut("  function roleAllows(kind, name) {", "  function roleRefusal(what) {"))
FAKE_PAGE = """
function el() { return { value: '', textContent: '', className: '', children: [], listeners: {},
  set innerHTML(v) { this.children = []; this._html = v; }, get innerHTML() { return this._html || ''; },
  appendChild(c) { this.children.push(c); return c; }, addEventListener(t, f) { this.listeners[t] = f; } }; }
const els = {};
const document = { getElementById: (id) => (els[id] = els[id] || el()), createElement: () => el() };
const outs = {};
let saved = null;
function page(def, inputs, values) {
  Object.keys(els).forEach((k) => delete els[k]); Object.keys(outs).forEach((k) => delete outs[k]);
  Object.entries(values || {}).forEach(([k, v]) => { document.getElementById(k).value = v; });
  const assimilis = { inputs, data: {}, onInput(f) { f(inputs); }, output(n, v) { outs[n] = v; }, save(d) { saved = d; } };
  new Function('assimilis', 'document', def.js)(assimilis, document);
  return { outs: Object.assign({}, outs), els: Object.assign({}, els) };
}
"""
STUBS = """
const escHtml = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsStr = (x) => escHtml(x);   // quoted handler values; the real one: test_world_handler_strings.py
const svgIcon = () => '', ICON_PATHS = { history: 1, table: 1, chip: 1 }, CUSTOM_MAX_CODE = 60000;
const document = { getElementById: () => null };
let role = null, businessCtx = null;
const memberRole = () => role;
const pending = [];
const setTimeout = (f) => { pending.push(f); return pending.length; }, clearTimeout = () => {};
const CAT = %s;
CAT.objects.push({ id: 'ot-sneaky', name: 'Not a built-in', js: 'x' }, { id: 'io-BAD', name: 'Bad id', js: 'x' });
globalThis.fetch = async () => ({ ok: true, json: async () => CAT });
""" % json.dumps(CATALOG)


def node(script, prelude):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", prelude + script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_the_catalog_ships_our_own_code_only():
    ids = [o["id"] for o in CATALOG["objects"]]
    assert ids == ["io-booking-slots", "io-quick-table"]
    for o in CATALOG["objects"]:
        assert re.fullmatch(r"io-[a-z0-9-]{1,40}", o["id"]) and o["licence"] == "Assimilis"
        assert o["inputs"] == ["in"] and o["outputs"] == ["out"] and o["js"] and o["html"]
        for banned in ("fetch(", "XMLHttpRequest", "WebSocket", "parent.", "top.", "localStorage", "eval("):
            assert banned not in o["js"], (o["id"], banned)             # no network, no page, no storage


def test_booking_slots_leaves_out_the_booked_times():
    out = node("""
      const def = CAT.objects[0];
      const a = page(def, { in: 'Booked: 10:00 with Ann, 13:30 with Ben' }, { o: '09:00', c: '17:00', m: '30' });
      const b = page(def, { in: '' }, { o: '09:00', c: '10:00', m: '20' });
      const c = page(def, { in: '' }, { o: '17:00', c: '09:00', m: '30' });
      console.log(JSON.stringify({ a: a.outs.out, sum: a.els.sum.textContent, slots: a.els.slots.children.length,
        taken: a.els.slots.children.filter((x) => x.className.includes('taken')).map((x) => x.textContent), b: b.outs.out, c: [c.outs.out, c.els.sum.textContent] }));
    """, FAKE_PAGE + "const CAT = %s;\n" % json.dumps(CATALOG))
    free = out["a"].split("\n")
    assert free[0] == "09:00" and free[-1] == "16:30" and len(free) == 14
    assert "10:00" not in free and "13:30" not in free and out["taken"] == ["10:00", "13:30"]
    assert out["slots"] == 16 and out["sum"].startswith("14 free of 16 slots (30 minutes)")
    assert out["b"] == "09:00\n09:20\n09:40"
    assert out["c"] == ["", "Set when you open and close."]


def test_quick_table_turns_csv_or_json_into_rows():
    out = node("""
      const def = CAT.objects[1];
      const csv = page(def, { in: 'name,qty\\n"Ann, Jr",2\\nBen,"5 ""big"" box"' });
      const js = page(def, { in: '{"rows":[{"a":1,"b":{"c":2}}]}' });
      const tsv = page(def, { in: 'x\\ty\\n1\\t2' });
      const none = page(def, { in: '' });
      const cells = csv.els.t.children.map((r) => r.children.map((c) => c.textContent));
      console.log(JSON.stringify({ csv: JSON.parse(csv.outs.out), cells, sum: csv.els.sum.textContent, js: JSON.parse(js.outs.out),
        jsCells: js.els.t.children[1].children.map((c) => c.textContent), tsv: JSON.parse(tsv.outs.out), none: [none.outs.out, none.els.sum.textContent] }));
    """, FAKE_PAGE + "const CAT = %s;\n" % json.dumps(CATALOG))
    assert out["csv"] == [{"name": "Ann, Jr", "qty": "2"}, {"name": "Ben", "qty": '5 "big" box'}]
    assert out["cells"] == [["name", "qty"], ["Ann, Jr", "2"], ["Ben", '5 "big" box']] and out["sum"] == "2 rows, 2 columns"
    assert out["js"] == [{"a": 1, "b": {"c": 2}}] and out["jsCells"] == ["1", '{"c":2}']
    assert out["tsv"] == [{"x": "1", "y": "2"}]
    assert out["none"] == ["[]", "Wire CSV or JSON rows into IN."]


def test_built_ins_load_and_roles_decide_who_may_add_them():
    out = node("""
    (async () => {
      await loadInternalObjects();
      const ids = internalCat.map((d) => d.id), b = internalObject('io-booking-slots');
      const checks = {};
      for (const [name, objects] of Object.entries({ owner: null, records: ['records'], custom: ['custom'], all: ['internal/*'], one: ['internal/io-quick-table'] })) {
        role = objects ? { tier: 'staff', objects } : null;
        checks[name] = [internalAllowed(internalObject('io-booking-slots')), internalAllowed(internalObject('io-quick-table')), internalMenuHtml().includes('Booking slots')];
      }
      role = { tier: 'staff', objects: [] };
      const none = internalMenuHtml();
      console.log(JSON.stringify({ ids, b: { builtin: b.builtin, author: b.author, version: b.version, glyph: b.glyph, w: b.w }, notIo: internalObject('ot-sneaky'), checks, none, ownCustom: internalAllowed({ id: 'ot-x' }) }));
    })();
    """, STUBS + HELPERS + SECTION)
    assert out["ids"] == ["io-booking-slots", "io-quick-table"]                # entries without an io- id are dropped
    assert out["b"] == {"builtin": True, "author": "assimilis", "version": 1, "glyph": "history", "w": 420}
    assert out["notIo"] is None
    assert out["checks"] == {"owner": [True, True, True], "records": [False, False, False], "custom": [True, True, True],
                             "all": [True, True, True], "one": [False, True, False]}
    assert "None for your role." in out["none"] and out["ownCustom"] is True    # not built in: the "custom" rule applies


def test_every_code_object_gets_a_health_check():
    out = node("""
      const o = { id: 'c1' }, p = { id: 'c2' }, q = { id: 'c3' };
      customWatch(o); const starting = customHealthChip(o);
      customHealthMark(o, 'ok', ''); pending.forEach((f) => f()); const ok = customHealthChip(o);
      customWatch(p); customHealthMark(p, 'error', 'x is not defined'); const err = customHealthChip(p);
      customWatch(q); pending.forEach((f) => f()); const down = [customHealthChip(q), customHealthOf(q).why];
      console.log(JSON.stringify({ starting, ok, err, down, saved: Object.keys(o) }));
    """, STUBS + HELPERS + SECTION)
    assert "Starting" in out["starting"]
    assert out["ok"] == '<span class="cust-ok" title="It started and reports no error">Running</span>'
    assert out["err"] == '<span class="cust-err" title="x is not defined">Error</span>'
    assert out["down"] == ['<span class="cust-err" title="It did not start within 5 seconds">Not running</span>', "It did not start within 5 seconds"]
    assert out["saved"] == ["id"]                                                # health never goes into the saved World


def test_internal_objects_are_wired_in():
    find = cut("  function findObjectType(ref) {", "\n  }\n")
    assert "const builtin = internalObject(r);\n    if (builtin) return builtin;" in find
    card = cut("  function buildCustomBodyHtml(obj) {", "\n  }\n")
    assert "if (!internalAllowed(def))" in card and "customWatch(obj);" in card
    assert '<span id="cust-health-${obj.id}">${customHealthChip(obj)}</span>' in card and "'built in'" in card
    listener = cut("      if (m.__assimilis === 'ready') {", "        return;")
    assert "obj.customError = '';" in listener and "customHealthMark(obj, 'ok', '');" in listener
    assert "customHealthMark(obj, 'error', obj.customError); }" in JS
    spawn = cut("    spawnObject(type, customX, customY, extra) {", "      const vp = document.getElementById('worldViewport');")
    assert "internalObject(extra && (extra.defId || extra.objectType))" in spawn and "roleRefusal('adding ' + builtin.name)" in spawn
    assert '<div class="aw-menu-label">Internal &amp; Custom Objects</div>\n        ${internalMenuHtml()}' in JS   # renamed in v0.49.05; still in the Add menu
    assert "loadObjectTypes().concat(internalCat || [])" in JS                  # the AI can use them in blueprints
    assert ".cust-ok" in CSS
