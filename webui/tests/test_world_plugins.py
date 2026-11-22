"""DAOP phase 5, slice 1: plugin objects in the World.

A plugin object is named "<software> · assimilated". It shows its health, where it runs, its licence and who may use
it. Full view opens the plugin's own GUI, and a plugin that speaks the Assimilis plugin protocol runs from the canvas.
The owner (or a World with no business) may use every plugin; a member only what the business service lists for
them, and the World refuses the rest.

The plugin section runs in node with stubs; the rest checks the wiring."""
import re
import json
import shutil
import subprocess
from pathlib import Path

import pytest

STATIC = Path(__file__).resolve().parent.parent / "static"
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((STATIC / "assimilis-plugins.json").read_text(encoding="utf-8"))
SECTION = JS[JS.index("  // ---- Plugin objects (DAOP phase 5)"):JS.index("  // ---- Business agents (DAOP phase 4)")]
STUBS = f"""
const escHtml = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsStr = (x) => escHtml(x);   // quoted handler values; the real one: test_world_handler_strings.py
const svgIcon = () => '', refreshObjectBody = () => {{}}, saveWorld = () => {{}};
const STATE_COLORS = {{ ok: 'g', down: 'r', off: 'x', unknown: 'x' }};
const calls = {{ api: [], biz: [], toast: [] }};
let businessCtx = null, maximizedObjId = null, nextId = 1, portInput = 'remind me at 5', runFails = false;
const toast = (m) => calls.toast.push(m), flyToObject = () => Promise.resolve();
const state = {{ objects: [] }};
const getObject = (id) => state.objects.find((o) => o.id === id);
const getPortInputData = () => portInput;
const whenBusinessKnown = () => Promise.resolve(businessCtx);
const bizFetch = async (path, body) => {{
  calls.biz.push([path, body || null]);
  if (path === 'plugins') return businessCtx.owner ? {{ mine: [], allow: {{ calcom: ['admin'], strix: [] }} }} : {{ mine: ['calcom'] }};
  return {{ id: path.split('/')[1], allow: body.allow }};
}};
const assimilisApi = async (path, body) => {{
  // A read with no body (the World asks which real apps are up: GET /api/world/real-apps) is kept as its own entry.
  if (body === undefined) {{ calls.api.push({{ op: 'get ' + path }}); return path === '/api/world/real-apps' ? {{ apps: {{}} }} : {{}}; }}
  calls.api.push(body);
  if (body.op === 'list') return {{ plugins: [{{ id: 'calcom', url: 'http://cal.local', set_by_owner: true }}] }};
  if (body.op === 'health') return {{ state: 'ok', code: 200, ms: 12, at: Date.now() / 1000, why: 'Answering' }};
  if (body.op === 'set') return {{ id: body.id, url: body.url, set_by_owner: true }};
  if (body.op === 'run') {{ if (runFails) throw new Error('Nothing is running at 127.0.0.1:47811'); return {{ output: 'ROAMIES SAYS ' + body.input }}; }}
  return {{}};
}};
globalThis.fetch = async () => ({{ ok: true, json: async () => ({json.dumps(CATALOG)}) }});
const AssimilisWorld = {{ spawnObject: (type, x, y, extra) => {{ const o = Object.assign({{ id: 'p' + (nextId++), type }}, extra); state.objects.push(o); return o; }},
  toggleMaximize: () => {{}} }};
const settle = () => new Promise((r) => setTimeout(r, 20));
"""


def run_node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-"], input=STUBS + SECTION + script, capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_the_owner_sees_health_address_licence_and_who_may_use_it():
    # Every app in today's catalogue except Roamies, Strix and PrivateAgent is built in ("native"), and a built-in
    # app draws its own card. The plain plugin card (an address, a licence line, who may use it) is still what a newly
    # listed plugin gets, so this test lists Cal.com the way it was first listed: not built in yet.
    out = run_node("""
    (async () => {
      businessCtx = { owner: true, business: 'shop-a' };
      const listed = await (await fetch()).json();
      const plain = listed.plugins.find((p) => p.id === 'calcom');
      delete plain.native;
      plain.connect = { protocol: 'page', url: '', health: '/', gui: '/', hint: 'Its own address on this server' };
      plain.licence_note = 'calcom/cal.com and calcom/cal.diy are the same repo. Ask Shakir before using any folder with its own licence.';
      globalThis.fetch = async () => ({ ok: true, json: async () => listed });
      await loadPlugins();
      const r = spawnPlugin('roamies'), s = spawnPlugin('strix'), c = spawnPlugin('calcom');
      [r, s, c].forEach(pluginMount); await settle();
      console.log(JSON.stringify({ r: buildPluginBodyHtml(r), s: buildPluginBodyHtml(s), c: buildPluginBodyHtml(c), title: r.title,
        again: spawnPlugin('roamies').id === r.id, menu: pluginMenuHtml(), report: pluginReport(r), ops: calls.api.map((b) => b.op) }));
    })();
    """)
    roamies = out["r"]
    assert out["title"] == "Roamies · assimilated" and out["again"]                       # one per canvas
    assert "AGPL-3.0: runs as its own program, reached over a connection; its code stays in its own repo." in roamies
    assert 'value="http://127.0.0.1:47811"' in roamies and "Running" in roamies and "12 ms" in roamies
    assert "AssimilisWorld.toggleMaximize(" in roamies and "Full view" in roamies and "Check now" in roamies
    assert "Who may use it" not in roamies                                               # no allow list sent for it here
    assert "Who may use it: only you, and only against systems you run." in out["s"]
    assert "Where it runs" not in out["s"] and "A command-line tool" in out["s"]          # nothing to check for Strix
    cal = out["c"]
    assert 'value="http://cal.local"' in cal and "MIT: may be coded in" in cal and "Ask Shakir" in cal
    assert "AssimilisWorld.pluginAllow('p3','admin',this.checked)\">admin" in cal.replace('checked onchange', 'onchange')
    assert out["menu"].index("Roamies · assimilated") < out["menu"].index("AppFlowy · assimilated")
    assert out["report"].startswith("Roamies · assimilated (") and "Running. Answering" in out["report"]
    assert out["ops"].count("list") == 1 and out["ops"].count("health") == 3


def test_a_member_gets_only_the_plugins_the_server_lists():
    out = run_node("""
    (async () => {
      businessCtx = { owner: false, business: 'shop-a' };
      await loadPlugins(); await loadPluginAccess();
      const no = spawnPlugin('appflowy'), yes = spawnPlugin('calcom');
      const fake = { id: 'x1', type: 'plugin', pluginId: 'appflowy' };
      console.log(JSON.stringify({ no, yes: yes && yes.pluginId, toast: calls.toast, menu: pluginMenuHtml(),
        refused: buildPluginBodyHtml(fake), card: buildPluginBodyHtml(yes) }));
    })();
    """)
    assert out["no"] is None and "Your role does not allow AppFlowy · assimilated" in out["toast"][0]
    assert out["yes"] == "calcom"
    assert "Cal.com · assimilated" in out["menu"] and "AppFlowy" not in out["menu"]
    assert "Your role does not allow AppFlowy · assimilated" in out["refused"]
    assert "Where it runs" not in out["card"] and "Who may use it" not in out["card"]     # members change nothing


def test_full_view_opens_the_plugins_own_gui_only_when_it_has_one():
    out = run_node("""
    (async () => {
      await loadPlugins();
      const r = spawnPlugin('roamies'), a = spawnPlugin('appflowy');
      maximizedObjId = r.id; const full = buildPluginBodyHtml(r);
      maximizedObjId = a.id; const none = buildPluginBodyHtml(a);
      console.log(JSON.stringify({ full, none }));
    })();
    """)
    assert 'src="http://127.0.0.1:47811/assimilis/panel"' in out["full"]
    assert 'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals"' in out["full"]
    assert "Own window" in out["full"]
    assert "<iframe" not in out["none"] and "Full view" not in out["none"]               # not set up: nothing to open


def test_the_hosted_world_opens_loopback_plugins_through_the_gate():
    out = run_node("""
    (async () => {
      await loadPlugins(); await loadPluginListing();
      const r = spawnPlugin('roamies'), c = spawnPlugin('calcom');
      const local = plugGuiUrl(plugSpec('roamies'));
      globalThis.location = { hostname: 'elevedenbot.tech' };
      maximizedObjId = r.id; const gated = buildPluginBodyHtml(r);
      const direct = plugGuiUrl(Object.assign({}, plugSpec('calcom'), { connect: { gui: '/' } }));
      console.log(JSON.stringify({ local, gated, direct, r: plugGuiUrl(plugSpec('roamies')) }));
    })();
    """)
    assert out["local"] == "http://127.0.0.1:47811/assimilis/panel"          # the desktop World: straight there
    assert out["r"] == "/assimilis-plugins/roamies/assimilis/panel"           # hosted: through the gate
    assert 'src="/assimilis-plugins/roamies/assimilis/panel"' in out["gated"]
    assert 'sandbox="allow-scripts allow-forms allow-popups allow-downloads allow-modals"' in out["gated"]
    assert out["direct"] == "http://cal.local/"                              # not on loopback: its own address


def test_protocol_plugins_run_with_the_in_ports_text_and_others_get_checked():
    out = run_node("""
    (async () => {
      await loadPlugins();
      // A page plugin that isn't showing a card of its own. Every page plugin has a card now, so this is one whose
      // own copy has an address: the card then steps aside for the original.
      plugListing = Object.assign(plugListing || {}, { calcom: { id: 'calcom', url: 'http://cal.local' } });
      const bare = plugCat.plugins.find((p) => p.connect && p.connect.protocol === 'page' && !plugNative(p) && p.id !== 'roamies');
      const r = spawnPlugin('roamies'), a = spawnPlugin(bare.id);
      await pluginRun(r); const ran = pluginReport(r);
      runFails = true; await pluginRun(r);
      const failed = { err: r.plugError, out: r.plugOutput, html: buildPluginBodyHtml(r) };
      await pluginRun(a);
      console.log(JSON.stringify({ ran, failed, ops: calls.api, aState: a.plugHealth.state, bare: bare.id }));
    })();
    """)
    assert out["ran"] == "ROAMIES SAYS remind me at 5"
    assert out["failed"]["err"] == "Nothing is running at 127.0.0.1:47811" and out["failed"]["out"] == ""
    assert "plug-err" in out["failed"]["html"]
    runs = [b for b in out["ops"] if b["op"] == "run"]
    assert runs[0] == {"op": "run", "id": "roamies", "port": "in", "input": "remind me at 5"}
    assert out["ops"][-1] == {"op": "health", "id": out["bare"], "force": True} and out["aState"] == "ok"


def test_the_owner_sets_the_address_and_who_may_use_it():
    out = run_node("""
    (async () => {
      businessCtx = { owner: true, business: 'shop-a' };
      await loadPlugins(); await loadPluginAccess();
      const c = spawnPlugin('calcom');
      await pluginAllow(c.id, 'staff', true);
      await pluginSetUrl(c.id, 'http://localhost:3000');
      console.log(JSON.stringify({ biz: calls.biz, api: calls.api, allow: plugAccess.allow.calcom, addr: plugAddress('calcom'), toast: calls.toast,
        words: ['appflowy', 'cal.com', 'open notebook', 'cap · assimilated', 'Open Higgsfield', 'notes'].map((w) => (plugMatch(w) || {}).id || null) }));
    })();
    """)
    assert out["biz"][-1] == ["plugins/calcom", {"allow": ["admin", "staff"]}] and out["allow"] == ["admin", "staff"]
    assert {"op": "set", "id": "calcom", "url": "http://localhost:3000"} in out["api"] and out["addr"] == "http://localhost:3000"
    assert "Cal.com · assimilated: open to admin, staff" in out["toast"]
    assert out["words"] == ["appflowy", "calcom", "open-notebook", "cap", "open-higgsfield", None]


def test_the_plugin_object_is_wired_in():
    assert "    plugin:      { icon: '🧩', label: 'Plugin (assimilated software)'" in JS and "    plugin: 'plug'," in JS
    assert "case 'plugin': { return pluginReport(obj); }" in JS and "case 'plugin':      return buildPluginBodyHtml(obj);" in JS
    runners = JS[JS.index("  const RUNNERS = {"):]
    assert "    plugin: {\n      run: (o) => pluginRun(o)," in runners[:6000]
    assert "if (obj.type === 'plugin' && !mpuLoaded.has(obj.id)) { mpuLoaded.add(obj.id); pluginMount(obj); }" in JS
    assert '<div class="aw-menu-label">Plugins · assimilated</div>\n        ${pluginMenuHtml()}' in JS
    local = JS[JS.index("  function runLocalCommand(text) {"):]
    assert "const plug = app ? null : plugMatch(word0);" in local and "spawnPlugin(plug.id, { quiet: true })" in local
    for name in ("spawnPlugin(id)", "pluginCheck(objId)", "pluginSetUrl(objId, url)", "pluginAllow(objId, tier, on)"):
        assert "    " + name + " {" in JS, name
    for cls in ("plug-lic", "plug-addr", "plug-who", "plug-err", "plug-full", "plug-full-bar"):
        assert "." + cls in CSS, cls
    ver = re.search(r"assimilis-notes\.js\?v=([0-9.]+)", (STATIC / "notes.html").read_text(encoding="utf-8")).group(1)
    for name in ("notes.html", "service_worker.js", "sw.js"):
        text = (STATIC / name).read_text(encoding="utf-8")
        assert set(re.findall(r"\?v=(\d+\.\d+\.\d+)", text)) == {ver}, name


def test_native_cards_hide_url_prompts_and_open_notebook_has_full_workspace_before_first_notebook():
    out = run_node("""
    (async () => {
      businessCtx = { owner: true, business: 'shop-a' };
      await loadPlugins();
      const nb = spawnPlugin('open-notebook'), px = spawnPlugin('parallax'), st = spawnPlugin('strix');
      nbState = { notebooks: [], transformations: [], podcast_profiles: [] };
      const nbCanvas = buildPluginBodyHtml(nb);
      maximizedObjId = nb.id;
      const nbFull = buildPluginBodyHtml(nb);
      maximizedObjId = st.id;
      const stFull = buildPluginBodyHtml(st);
      maximizedObjId = null;
      const pxOut = pxHtml(px, plugSpec('parallax'), false);
      console.log(JSON.stringify({ nbCanvas, nbFull, stFull, pxOut }));
    })();
    """)
    assert "<b>Open Notebook · assimilated</b>" not in out["nbCanvas"]
    assert "AssimilisWorld.toggleMaximize(" in out["nbCanvas"] and "Full view" in out["nbCanvas"]
    for label in ("Sources", "Notes", "Chat", "Ask", "Podcast", "+ General Research"):
        assert label in out["nbCanvas"]
    assert "Where it runs" not in out["nbCanvas"] and "Run your own" not in out["nbCanvas"]
    assert 'class="nb nb-full"' in out["nbFull"] and "Sources" in out["nbFull"]
    assert "plug-card-full" in out["stFull"] and "Where it runs" not in out["stFull"]
    assert "Where it runs" not in out["pxOut"] and "Run your own" not in out["pxOut"]
    for fn in ("bookHtml", "recHtml", "projHtml", "vsHtml", "wsHtml", "nbHtml", "orHtml", "pxHtml", "nodHtml"):
        start = JS.index(f"  function {fn}(")
        end = JS.index("\n  function ", start + 20)
        body = JS[start:end]
        assert "Where it runs" not in body, fn
        assert "Run your own" not in body, fn

