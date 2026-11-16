"""DAOP phase 4, slice 2: third-party skills for the business agents, each with its licence checked.

static/third_party/skills.json lists what went in (the upstream files unchanged, at a pinned commit, with the upstream
LICENSE) and what was checked and left out, with why. MIT, Apache-2.0 and BSD are fine; AGPL is not. The writing
agents get No AI Slop once per session; I Have ADHD goes to every business agent only while the owner has
action-first answers on, and turning it off tells each agent to stop.

The files are checked in Python; the sending runs in node with stubs."""
import hashlib
import json
from pathlib import Path

from tests.test_world_business_agents import AGENTS, CSS, JS, run_node

STATIC = Path(__file__).resolve().parent.parent / "static"
TP = STATIC / "third_party"
MANIFEST = json.loads((TP / "skills.json").read_text(encoding="utf-8"))
OK_LICENCES = {"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause"}
NAMED = {"No AI Slop", "I Have ADHD", "Book to Skill", "Open SEO", "OpenSEO", "AI Job Search"}   # the owner's list


def test_every_skill_that_went_in_has_its_licence_source_and_unchanged_files():
    assert {s["id"] for s in MANIFEST["included"]} == {"no-ai-slop", "i-have-adhd"}
    for s in MANIFEST["included"]:
        folder = TP / "skills" / s["id"]
        assert s["licence"] in OK_LICENCES and s["repo"].startswith("https://github.com/"), s["id"]
        assert len(s["commit"]) == 40 and s["checked"] == "2026-11-16", s["id"]
        assert set(s["send"]) <= set(s["files"]) and "LICENSE" in s["files"], s["id"]
        assert sorted(p.name for p in folder.iterdir()) == sorted(s["files"]), s["id"]     # nothing else in the folder
        for name, digest in s["files"].items():
            assert hashlib.sha256((folder / name).read_bytes()).hexdigest() == digest, (s["id"], name)
        lic = (folder / "LICENSE").read_text(encoding="utf-8")
        assert lic.startswith("MIT License") and s["copyright"] in lic
        assert "Permission is hereby granted, free of charge" in lic and "THE SOFTWARE IS PROVIDED \"AS IS\"" in lic
        assert s["use"].strip(), s["id"]
    slop = (TP / "skills" / "no-ai-slop" / "SKILL.md").read_text(encoding="utf-8")
    assert "Local rules" not in slop and "Darnell" not in slop          # the upstream file, not the local copy


def test_the_owners_list_was_checked_and_nothing_is_agpl():
    seen = {s["name"] for s in MANIFEST["included"]} | {s["name"] for s in MANIFEST["checked_not_included"]}
    assert NAMED <= seen
    for s in MANIFEST["checked_not_included"]:
        assert s["licence"] in OK_LICENCES and s["why"].strip() and s["repo"].startswith("https://github.com/"), s["name"]
    for path in (TP / "skills").rglob("*"):                               # the vendored files themselves
        if path.is_file():
            text = path.read_text(encoding="utf-8", errors="ignore")
            assert "GNU AFFERO" not in text.upper() and "AGPL" not in text, path


def test_the_writing_agents_use_no_ai_slop_and_only_known_skills():
    by = {a["id"]: a for a in AGENTS["agents"]}
    ids = {s["id"] for s in MANIFEST["included"]}
    for a in AGENTS["agents"]:
        assert set(a.get("third_party_skills", [])) <= ids, a["id"]
        assert "i-have-adhd" not in a.get("third_party_skills", []), a["id"]          # only with the owner's opt-in
    assert {a for a in by if "no-ai-slop" in by[a].get("third_party_skills", [])} == {"sales", "marketing", "hr", "support"}
    assert AGENTS["third_party"] == "third_party/skills.json"


SKILLS_STUB = f"""
const store = {{}};
Object.defineProperty(globalThis, 'localStorage', {{ configurable: true, writable: true,
  value: {{ getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => {{ store[k] = String(v); }} }} }});
const fetched = [];
globalThis.fetch = async (url) => {{
  fetched.push(url);
  if (url.startsWith('third_party/skills.json')) return {{ ok: true, json: async () => ({json.dumps(MANIFEST)}) }};
  if (url.includes('/broken/')) return {{ ok: false, status: 404 }};
  return {{ ok: true, text: async () => 'TEXT OF ' + url.split('?')[0] }};
}};
"""


def test_skills_are_sent_once_per_session_and_action_first_is_the_owners_choice():
    out = run_node(SKILLS_STUB + """
    (async () => {
      const b = { id: 'b1', type: 'ai', agentId: 'sales', skillDocs: ['no-ai-slop', 'Bad/../x'] };
      const first = await agentSkillDocs(b);                 // no session yet: everything goes
      b.sessionId = 's1'; skillDocsAfterSend(b, first);
      const second = await agentSkillDocs(b);                // same session: nothing again
      store['assimilis.agents.actionFirst'] = 'on';
      const adhd = await agentSkillDocs(b); skillDocsAfterSend(b, adhd);
      store['assimilis.agents.actionFirst'] = 'off';
      const off = await agentSkillDocs(b); skillDocsAfterSend(b, off);
      const afterOff = JSON.parse(JSON.stringify(b.skillDocsSent));
      b.sessionId = 's2';
      const fresh = await agentSkillDocs(b);                 // a new session gets the skills again
      const plain = await agentSkillDocs({ id: 'c', type: 'ai' });   // not a business agent: nothing
      console.log(JSON.stringify({ first, second, adhd, off, afterOff, fresh, plain, fetched }));
    })();
    """)
    first = out["first"]
    assert first["ids"] == ["no-ai-slop"] and len(first["blocks"]) == 1
    block = first["blocks"][0]
    assert block.startswith('[Skill "No AI Slop" (MIT, Copyright (c) 2026 Peter Yang, https://github.com/petergyang/no-ai-slop at 000650b).')
    assert "TEXT OF third_party/skills/no-ai-slop/SKILL.md\n\nTEXT OF third_party/skills/no-ai-slop/eval.md" in block
    assert out["second"]["ids"] == [] and out["second"]["blocks"] == []
    assert out["adhd"]["ids"] == ["i-have-adhd"] and "I Have ADHD" in out["adhd"]["blocks"][0]
    assert out["off"]["stop"] and "stop adhd mode" in out["off"]["blocks"][0]
    assert out["afterOff"] == {"sid": "s1", "ids": ["no-ai-slop"]}
    assert out["fresh"]["ids"] == ["no-ai-slop"] and out["plain"]["blocks"] == []
    skill_fetches = [u for u in out["fetched"] if "/skills/" in u]
    assert len(skill_fetches) == 3                                       # each file fetched once, then cached
    assert all("?v=" in u for u in skill_fetches) and not any(".." in u for u in out["fetched"])


def test_a_skill_that_will_not_load_is_left_out_for_that_turn():
    out = run_node(SKILLS_STUB + """
    (async () => {
      await loadThirdPartySkills();
      tpSkills.included.push({ id: 'broken', name: 'Broken', licence: 'MIT', copyright: 'x', repo: 'r', commit: 'abcdef0', send: ['SKILL.md'], use: 'u' });
      const b = { id: 'b1', type: 'ai', agentId: 'sales', skillDocs: ['broken', 'no-ai-slop'] };
      const docs = await agentSkillDocs(b);
      console.log(JSON.stringify(docs));
    })();
    """)
    assert out["ids"] == ["no-ai-slop"]


def test_hired_agents_carry_their_skills_and_the_brain_sends_them():
    out = run_node(SKILLS_STUB + """
    (async () => {
      await loadThirdPartySkills();
      const s = await hireAgent('marketing'), m = await hireAgent('money');
      state.objects.push({ id: 'crew', type: 'crew' });
      const html = buildCrewBodyHtml(getObject('crew'));
      console.log(JSON.stringify({ s: s.skillDocs, m: m.skillDocs, html }));
    })();
    """)
    assert out["s"] == ["no-ai-slop"] and out["m"] == []
    assert "Skills: plain writing, numbers first, No AI Slop (MIT)" in out["html"]
    assert "AssimilisWorld.crewActionFirst('crew',this.checked)" in out["html"] and "Action-first answers" in out["html"]
    send = JS[JS.index("  async function sendAiBrainMessage(objId, rawText, opts) {"):]
    send = send[:send.index("\n  }\n")]
    assert send.index("const skillDocs = await agentSkillDocs(aiObj);") < send.index("const fullOutgoingPrompt")
    assert send.index("if (!streamId) throw new Error") < send.index("skillDocsAfterSend(aiObj, skillDocs);")
    assert "    crewActionFirst(id, on) {" in JS and ".crew-skills" in CSS
