"""B6 on the canvas: business records, the till, kits for each business or job,
and role brains. The totals each record shows are computed in the page, so they
are checked here with node against every kit's example data."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
KITS = json.loads((REPO / "static" / "assimilis-business-kits.json").read_text(encoding="utf-8"))


def block(start, end="\n  }\n"):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def _extract(name):
    i = JS.index("  function " + name + "(")
    depth = 0
    for k in range(JS.index("{", i), len(JS)):
        if JS[k] == "{":
            depth += 1
        elif JS[k] == "}":
            depth -= 1
            if depth == 0:
                return JS[i:k + 1]
    raise AssertionError(name)


def test_every_kit_template_exists_and_kits_have_a_role_brain():
    for kit_id, kit in KITS["kits"].items():
        for o in kit["objects"]:
            assert o["template"] in KITS["templates"], (kit_id, o)
        assert kit["brain"]["title"] and len(kit["brain"]["role"]) > 40
    for kit_id, samples in KITS["samples"].items():
        assert set(samples) <= {o["template"] for o in KITS["kits"][kit_id]["objects"]}


def test_kits_wire_records_into_a_role_brain():
    kit = block("async function spawnKit(kitId, opts)")
    assert "rolePrompt: kit.brain.role" in kit and "connectObjects(o.id, brain.id" in kit
    assert "if (aiObj.rolePrompt) contextSummaries.unshift(" in JS


def test_prompt_bar_and_agent_can_set_up_any_business():
    local = block("function runLocalCommand(text)", "\n  async function submitCommand")
    assert "kitForWords(kitM[1])" in local and "with examples" in local
    for action in ('"action":"set_up_business"', '"action":"add_record"', '"action":"create_records"'):
        assert action in JS
    case = block("case 'add_record':", "case 'set_up_business':")
    assert "obj.type !== 'records'" in case                       # only records objects take records


def test_till_sells_through_the_server_and_never_wipes_typing():
    sell = block("    async recordsSell(id) {", "\n    },")
    assert "op: 'sell'" in sell and "salesTargetFor(o)" in sell
    assert "never wipe what the user is typing" in block("function updateRecordsDom(obj)")


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_totals_for_every_kit_example():
    code = "const fmtMoney = (n) => (Number(n) || 0).toFixed(2);\n" + _extract("recordsSummary")
    script = code + "\nconst K = " + json.dumps(KITS) + r""";
const out = {};
for (const [kit, samples] of Object.entries(K.samples)) for (const [t, rows] of Object.entries(samples))
  out[kit + '/' + t] = Object.fromEntries(recordsSummary(K.templates[t], rows).map((s) => [s.label, [s.value, s.bad]]));
console.log(JSON.stringify(out));
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0, res.stderr
    out = json.loads(res.stdout)
    assert out["retail/inventory"]["stock value"] == [138.4, False]            # 40*3.10 + 6*2.40
    assert out["retail/inventory"]["low stock"] == [1, True]                    # oil: 6 <= 8
    assert out["marketing/campaigns"]["return per $1"][0] == 4.5               # 900 / 200
    assert out["marketing/campaigns"]["cost per lead"][0] == 5                  # 200 / 40
    assert out["tradesman/jobs"]["margin"][0] == 270                            # 650 - 380
    assert out["accountant/ledger"]["difference"] == [0, False]                 # the books balance
    assert out["accountant/invoices"]["overdue"] == [1, True]
    assert out["lawyer/time_entries"]["billable"][0] == 375                     # only billable hours
    assert out["customer_service/tickets"]["urgent"] == [1, True]


def test_signed_in_businesses_keep_records_in_the_accounts_service():
    api = block("async function recordsApi(body)")
    assert "businessCtx ? bizFetch('records', body) : assimilisApi('/api/world/records', body)" in api
    assert "'/assimilis-api/v1/business/' + path" in JS and "credentials: 'same-origin'" in block("async function bizFetch(path, body, method)")
    # kits use stable ids, so the whole team opens the same records
    assert "collection: `${kitId}-${o.template}`" in JS


def test_people_object_uses_the_owner_only_api_and_invites_by_fragment():
    assert "bizFetch('people')" in block("async function peopleRefresh(obj)")
    invite = block("    async peopleInvite(id) {", "\n    },")
    assert "'/assimilis-login#invite='" in invite        # the key stays in the fragment, never in server logs


def test_missing_items_suggest_other_businesses():
    sell = block("    async recordsSell(id) {", "\n    },")
    assert "directorySearch(what)" in sell and "directoryHtml(res, what)" in sell
    local = block("function runLocalCommand(text)", "\n  async function submitCommand")
    assert "who (?:has|sells|got)" in local and "directorySearch(who[1])" in local


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_education_totals():
    code = "const fmtMoney = (n) => (Number(n) || 0).toFixed(2);\n" + _extract("recordsSummary")
    script = code + "\nconst K = " + json.dumps(KITS) + r""";
const out = {};
for (const kit of ['student', 'teacher']) for (const [t, rows] of Object.entries(K.samples[kit]))
  out[kit + '/' + t] = Object.fromEntries(recordsSummary(K.templates[t], rows).map((s) => [s.label, s.text]));
console.log(JSON.stringify(out));
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0, res.stderr
    out = json.loads(res.stdout)
    assert out["student/courses"] == {"courses": "2", "average": "74.5%", "below target": "1"}
    assert out["student/study_log"]["hours studied"] == "2.25" and out["student/study_log"]["shaky topics"] == "1"
    assert out["student/assignments"]["average score"] == "85%"
    assert out["teacher/attendance"] == {"attendance": "75%", "absences": "1"}
    assert out["teacher/marks"] == {"class average": "63%", "below 50%": "1"}


def test_quiz_object_is_checked_and_made_by_the_agent():
    clean = block("function cleanQuiz(raw)")
    assert "slice(0, 30)" in clean and "q.answer >= 0 && q.answer < q.choices.length" in clean
    assert '"action":"make_quiz"' in JS and "case 'make_quiz':" in JS
    local = block("function runLocalCommand(text)", "\n  async function submitCommand")
    assert "quiz me" in local
    assert "escHtml(q.q)" in JS and "escHtml(c)" in JS          # questions from the AI are text, never HTML
