"""DAOP phase 1, slice 2: roles in the World.

The owner edits each position's role in the People object (tier, AI models and budget, data scopes, objects,
templates, approval and canvas type). A member's World offers only the objects and templates the role allows, and
the agent's bigger changes run, ask the member first, or wait for the owner. Every agent action is reported to the
business audit log, which owners and admins read in the People object.

The role code is run in node with stubs (no browser); the rest checks that each part is wired in."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
STATIC = REPO / "static"
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")

GATES = JS[JS.index("// ---- DAOP phase 1: a member's role in their own World"):
           JS.index("setTimeout(() => { try { whenBusinessKnown(); } catch (_) {} }, 0);")]
PEOPLE = JS[JS.index("const APPROVAL_WORDS = "):JS.index("async function peopleRefresh(obj)")]
NODE = shutil.which("node")


def run_node(script: str):
    out = subprocess.run([NODE, "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


@pytest.mark.skipif(not NODE, reason="node is not installed")
def test_role_gates_narrow_only_members_with_a_role():
    script = """
    let businessCtx = null; const sent = [];
    const TYPE_META = { records: { label: 'Records' }, note: { label: 'Note' } };
    const bizFetch = (path, body) => { sent.push([path, body]); return Promise.resolve({}); };
    """ + GATES + """
    const out = {};
    out.local = [roleAllows('objects', 'records'), roleApproval('build')];
    businessCtx = { business: 'shop-a', owner: true, role: null };
    out.owner = [roleAllows('objects', 'records'), roleApproval('build')];
    businessCtx = { business: 'shop-a', owner: false, tier: 'staff', role: { tier: 'staff', objects: ['note', 'ext/*'],
      templates: ['retail'], approval: 'ask' } };
    out.staff = [roleAllows('objects', 'note'), roleAllows('objects', 'records'), roleAllows('objects', 'ext/chart'),
      roleAllows('templates', 'retail'), roleAllows('templates', 'restaurant'), roleApproval('build'), roleApproval('edit_note')];
    try { roleCheckObjects(['note', 'main', 'records']); out.refused = ''; } catch (e) { out.refused = e.message; }
    try { roleCheckBlueprint({ recipe: 'restaurant' }, { objects: [] }); out.recipe = ''; } catch (e) { out.recipe = e.message; }
    businessCtx.role = { tier: 'guest', objects: [], templates: [], approval: 'owner' };
    out.guest = [roleAllows('objects', 'note'), roleApproval('set_up_business'), roleApproval('focus')];
    bizAudit('build', 'Stock tracker'); bizAudit('refused.Set Up!', 'x'); bizAudit('', '');
    out.sent = sent;
    console.log(JSON.stringify(out));
    """
    out = run_node(script)
    assert out["local"] == [True, "auto"] and out["owner"] == [True, "auto"]          # no role: nothing narrowed
    assert out["staff"] == [True, False, True, True, False, "ask", "auto"]
    assert out["refused"] == "Your role (staff) does not allow adding Records objects. Ask the owner of shop-a."
    assert "restaurant template" in out["recipe"]
    assert out["guest"] == [False, "owner", "auto"]
    assert [b["event"] for _, b in out["sent"]] == ["agent.build", "agent.refused.set_up_", "agent.action"]
    assert all(path == "audit" for path, _ in out["sent"])


@pytest.mark.skipif(not NODE, reason="node is not installed")
def test_role_editor_fields_round_trip():
    script = """
    const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const jsStr = (x) => escHtml(x);   // quoted handler values; the real one: test_world_handler_strings.py
    """ + PEOPLE + """
    const tpl = { tier: 'manager', models: ['*'], budget: { daily_usd: 3, monthly_usd: 60, daily_requests: 60 },
      scopes: { memory: ['*'], files: ['*'], connections: ['own'] }, objects: ['*'], templates: ['retail', 'restaurant'],
      approval: 'ask', canvas: 'sales' };
    const html = roleFormHtml({ id: 'o1', pplRoles: { tiers: ['admin', 'manager'], templates: { staff: tpl },
      canvases: ['general', 'sales'] } }, { access: {}, role: tpl });
    const names = [...html.matchAll(/name="([a-z_]+)"/g)].map((m) => m[1]);
    const form = {}; names.forEach((n) => { form[n] = { value: '' }; });
    setRoleFields(form, tpl);
    form.r_daily_usd.value = '2.5'; form.r_daily_requests.value = '-4'; form.r_models.value = ' openai/* , model-a ,';
    console.log(JSON.stringify({ names, role: readRoleFields(form), summary: roleSummary(tpl),
      words: [eventWords('business.records.sell'), eventWords('agent.edit_note'), eventWords('agent.refused.build')],
      disabled: /fieldset class="biz-role" disabled/.test(roleFormHtml({ id: 'o', pplRoles: { tiers: [], templates: { staff: tpl } } }, { access: {} })) }));
    """
    out = run_node(script)
    assert set(out["names"]) == {"tier", "r_models", "r_daily_usd", "r_monthly_usd", "r_daily_requests", "r_memory",
                                 "r_files", "r_connections", "r_objects", "r_templates", "r_approval", "r_canvas"}
    assert out["role"] == {"models": ["openai/*", "model-a"], "budget": {"daily_usd": 2.5, "monthly_usd": 60, "daily_requests": 0},
                           "scopes": {"memory": ["*"], "files": ["*"], "connections": ["own"]}, "objects": ["*"],
                           "templates": ["retail", "restaurant"], "approval": "ask", "canvas": "sales"}
    assert out["summary"] == "manager role · AI $3 a day, $60 a month · bigger agent changes: asks the member first · can add any object"
    assert out["words"] == ["recorded a sale in", "agent: edit note", "agent was stopped (needs the owner): build"]
    assert out["disabled"]                                                               # no role yet: fields are off


def test_every_way_onto_the_canvas_checks_the_role():
    spawn = JS[JS.index("    spawnObject(type, customX, customY, extra) {"):][:300]
    assert "roleCheckObjects([type])" in spawn
    kit = JS[JS.index("async function spawnKit(kitId, opts)"):][:600]
    assert "roleAllows('templates', kitId)" in kit and "roleCheckObjects(['frame', 'records'" in kit
    build = JS[JS.index("      case 'build':\n      case 'blueprint': {"):][:300]
    assert "roleCheckBlueprint(rawMut, bp)" in build
    plan = JS[JS.index("    buildPlan(key) {"):][:1600]
    assert "roleApproval('build') === 'owner'" in plan and "roleCheckBlueprint(mut, bp)" in plan and "bizAudit('build'" in plan


def test_agent_changes_follow_the_approval_and_are_audited():
    loop = JS[JS.index("function processAiStreamMutations(aiObj, assistantMsg)"):JS.index("function noteObjectsChanged(")]
    assert "const approval = roleApproval(act);" in loop
    assert "if (approval === 'owner') {" in loop and "bizAudit('refused.' + act, what)" in loop
    assert "(approval === 'ask' || !autoBuildPreferred())" in loop                    # a role that asks gets the card
    assert "approval === 'ask' && !window.confirm(" in loop
    assert "if (act !== 'focus' && act !== 'preview') bizAudit(act || 'change', desc);" in loop
    assert loop.index("approval === 'owner'") < loop.index("applyCanvasMutation(mut, aiObj)")


def test_people_object_edits_roles_and_shows_activity():
    body = JS[JS.index("function buildPeopleBodyHtml(obj)"):JS.index("function updatePeopleDom(obj)")]
    assert "${roleFormHtml(obj, editing)}" in body and "editing && !ro ?" in body
    assert "obj.pplAudit" in body and "eventWords(e.event)" in body
    refresh = JS[JS.index("async function peopleRefresh(obj)"):JS.index("function buildPeopleBodyHtml(obj)")]
    assert "businessCtx.tier === 'admin'" in refresh and "bizFetch('audit?limit=40')" in refresh and "bizFetch('roles')" in refresh
    save = JS[JS.index("    async peopleSavePos(id, form) {"):][:1200]
    assert "body.role = readRoleFields(form)" in save and "brain:" in save          # keeps the brain, sends the role
    assert "    peopleTier(id, form) {" in JS


def test_role_classes_are_styled_and_the_cache_version_moved_together():
    for cls in ("biz-role", "biz-activity", "biz-when"):
        assert "." + cls in CSS, cls
    versions = {f: set(re.findall(r"assimilis-notes(?:\.js|\.css|-v)\??v?=?([0-9]+\.[0-9]+\.[0-9]+)", (STATIC / f).read_text()))
                for f in ("notes.html", "service_worker.js", "sw.js")}
    assert len(set().union(*versions.values())) == 1, versions
