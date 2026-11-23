"""DAOP phase 3, slice 1: the Easy Setup object, one questionnaire that builds the company canvas.

The answers cover the business, the people, AI models, communication and connections, storage and a permission level
(Allow all, Allow some, Block, Shut down). Generate adds the business kit and the Main Object, makes positions with
roles on a business account, saves the business profile to memory and applies the permission level. Keys are never
asked for here: models and accounts are connected where they already live (Settings, Wha Gwan).

The plan and the form run in node with stubs; the rest checks the wiring."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
SECTION = JS[JS.index("// ---- Easy Setup (DAOP phase 3)"):JS.index("// ---- People: positions, invites, staff, directory listing, export")]
STUBS = """
const escHtml = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsStr = (x) => escHtml(x);   // quoted handler values; the real one: test_world_handler_strings.py
const svgIcon = () => '', refreshObjectBody = () => {}, loadBizKits = () => Promise.resolve();
const bizKits = { kits: { retail: { name: 'Shop / retail' }, restaurant: { name: 'Restaurant / food' } } };
"""


def run_node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", STUBS + SECTION + script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_the_plan_follows_the_answers():
    out = run_node("""
    const a = { name: 'Tia Bakery', kit: 'restaurant', size: 'small', goals: 'More lunch orders', country: 'Jamaica',
      currency: 'JMD', level: 'some', people: [{ name: 'Cashier', tier: 'staff' }, { name: ' Manager ', tier: 'manager' },
      { name: 'cashier', tier: 'admin' }, { name: 'Owner', tier: 'admin' }, { name: 'Bad<name>', tier: 'staff' },
      { name: 'Door', tier: 'guest' }, { name: 'Odd', tier: 'ceo' }, { name: '' }] };
    const levels = ['all', 'some', 'block', 'off', 'nonsense'].map((level) => {
      const p = setupPlan(Object.assign({}, a, { level }));
      return [p.level, p.approval, p.autoBuild, p.fullAutoOff];
    });
    console.log(JSON.stringify({ plan: setupPlan(a, ['Manager']), levels, empty: setupPlan(setupDefaults()) }));
    """)
    plan = out["plan"]
    assert [(p["name"], p["tier"], p["exists"]) for p in plan["positions"]] == [
        ("Cashier", "staff", False), ("Manager", "manager", True), ("Door", "guest", False), ("Odd", "staff", False)]
    assert plan["positions"][0]["body"] == {"access": {"*": "add"}, "tier": "staff", "role": {"approval": "ask"}}
    assert plan["positions"][1]["body"]["access"] == {"*": "edit"}
    assert plan["positions"][2]["body"] == {"access": {"*": "read"}, "tier": "guest", "role": {"approval": "owner"}}
    assert plan["profile"] == ("Business: Tia Bakery; type: restaurant; size: 2 to 10 people; country: Jamaica; "
                               "currency: JMD. Goals: More lunch orders")
    assert out["levels"] == [["all", "auto", True, False], ["some", "ask", False, False], ["block", "owner", False, False],
                             ["off", "owner", False, True], ["some", "ask", False, False]]
    assert [p["name"] for p in out["empty"]["positions"]] == ["Manager", "Staff"] and out["empty"]["profile"] == "size: 2 to 10 people"


def test_the_form_asks_every_part_and_never_for_keys():
    out = run_node("""
    const obj = { id: 'o1', setup: { name: 'Tia <Bakery>', kit: 'retail', storage: 'drive', level: 'off' } };
    const html = buildSetupBodyHtml(obj);
    obj.setupResult = { minutes: 1, done: ['Added the Main Object'], todo: ['Connect AI models'] };
    console.log(JSON.stringify({ html, done: buildSetupBodyHtml(obj), report: setupReport(obj), started: Boolean(obj.setup.startedAt) }));
    """)
    html = out["html"]
    for part in ("1 · Your business", "2 · Your people", "3 · AI models", "4 · Communication and connections",
                 "5 · Storage", "6 · Permissions", "Allow all", "Allow some", "Block", "Shut down"):
        assert part in html, part
    assert "Tia &lt;Bakery&gt;" in html and '<option value="retail" selected>' in html
    assert "AssimilisWorld.openSettings('providers')" in html and "AssimilisWorld.spawnApp('wahgwan')" in html
    assert "Connect Google Drive in Settings" in html and 'type="password"' not in html          # no keys asked for here
    assert "Generate my canvas" in html and "Generate again" in out["done"] and "Done in 1 minute<" in out["done"]
    assert "Permissions: Shut down." in out["report"] and "Generated: Added the Main Object." in out["report"]
    assert out["started"]


def test_generate_builds_the_canvas_from_the_plan():
    gen = JS[JS.index("    async setupGenerate(id) {"):JS.index("    mainDoIt(on) {")]
    assert "setupPlan(a, existing)" in gen and "bizFetch('people')" in gen          # existing positions are kept
    assert "AssimilisWorld.spawnObject('main')" in gen and "await spawnKit(plan.kit, {})" in gen
    assert "state.objects.some((x) => x.kitId === plan.kit)" in gen                  # running it twice adds no copies
    assert "bizFetch('positions/' + encodeURIComponent(pos.name), pos.body)" in gen
    assert "Positions and roles need a business account" in gen                       # a PC without accounts says so
    assert "op: 'add', store: MAIN_MEMORY_STORE, text: plan.profile" in gen and "a.profileSaved !== plan.profile" in gen
    assert "localStorage.setItem(AUTOBUILD_KEY, plan.autoBuild ? 'on' : 'off')" in gen
    assert "assimilisApi('/api/full-auto', { enabled: false })" in gen
    assert gen.index("} finally {") > gen.index("o.setupResult = {")                    # never stuck on "Building…"


def test_easy_setup_is_an_object_you_can_add_and_type():
    assert "setup:       { icon: '✦', label: 'Easy Setup'," in JS and "setup: 'layers'," in JS
    assert "case 'setup':       return buildSetupBodyHtml(obj);" in JS and "case 'setup': { return setupReport(obj); }" in JS
    assert "AssimilisWorld.spawnObject('setup')" in JS
    assert "[/^(easy setup|setup|set me up|questionnaire|onboarding|setup wizard)$/, 'setup']" in JS
    for sec in ("set-local", "set-providers", "set-connections"):                         # the form's Settings links land
        assert f'<section id="{sec}">' in JS, sec
    for cls in ("setup-form", "setup-goals", "setup-links", "setup-choices", "setup-result"):
        assert "." + cls in CSS, cls
