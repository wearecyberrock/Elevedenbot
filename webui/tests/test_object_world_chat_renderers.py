"""World chat renderers, ported from the main web UI: code, diagrams, maths, tables, media and files
render inline with "On canvas"; the tool timeline, clarify questions, approvals, memories and the
objects a reply read or changed are shown. The renderer itself is executed in node with real inputs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")

START = "  const chatOutputs = new Map();"
END = "  // ---- end World chat renderers ----"


def section():
    return JS[JS.index(START):JS.index(END)]


HARNESS = r"""
const window = { location: { origin: 'https://box.example', pathname: '/assimilis/static/notes.html' } };
const document = undefined;
function apiRoot() { return 'https://box.example/assimilis/'; }
function svgIcon(n) { return '<i data-ic="' + n + '"></i>'; }
function eyeIcon(k) { return '<img data-eye="' + k + '">'; }
function escHtml(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
const jsStr = (x) => escHtml(x);   // quoted handler values; the real one: test_world_handler_strings.py
function getObject(id) { return id === 'obj-a' ? { id: 'obj-a', title: 'Stock' } : null; }
%SECTION%
const cases = JSON.parse(process.argv[1]);
const out = {};
Object.entries(cases).forEach(([name, md], i) => { out[name] = renderChatMarkdown(md, { objId: 'conv1', msgIdx: i, sessionId: 'sess9', n: 0 }); });
out.__outputs = Array.from(chatOutputs.entries());
out.__steps = chatStepsHtml({ streaming: true, tools: [
  { name: 'web_search', arg: 'gold price', done: true, ms: 1200 },
  { name: 'terminal', arg: 'ls <b>', done: false } ] });
out.__objs = chatObjectsHtml({ objectsRead: [{ id: 'obj-a', title: 'Stock' }], objectsChanged: [{ id: 'obj-gone', title: 'Old' }] });
out.__clarify = chatClarifyHtml({ id: 'conv1', pendingClarify: { question: 'Which <one>?', choices_offered: ['A', 'B'] } });
const said = 'Let me check the price.\n\nIt is J$400 a bag.\n\n```py\nprint(1)\nprint(2)\n```\nDone.';
out.__between = chatBodyWithSteps({ content: said, streaming: false, tools: [
  { name: 'web_search', arg: 'rice price', done: true, ms: 900, at: said.indexOf('It is') },
  { name: 'terminal', arg: 'python3 x.py', done: true, ms: 100, at: said.indexOf('print(2)') } ] }, { objId: 'c', msgIdx: 9, sessionId: '', n: 0 });
out.__oldsteps = chatBodyWithSteps({ content: 'Hi', tools: [{ name: 'memory', done: true }] }, { objId: 'c', msgIdx: 10, sessionId: '', n: 0 });
out.__approval = chatApprovalHtml({ id: 'conv1', pendingApproval: { command: 'rm -rf /tmp/x', description: 'delete files', pending_count: 2 } });
console.log(JSON.stringify(out));
"""


@pytest.fixture(scope="module")
def rendered():
    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    cases = {
        "xss": 'Hi <img src=x onerror=alert(1)> **bold** [x](javascript:alert(1))',
        "table": "| Item | Qty |\n|---|---:|\n| Rice `5kg` | 3 |\n| Oil | 1 |",
        "code": "Run this:\n\n```py\nprint('<hi>')\n```\n",
        "streaming": "Writing:\n```js\nconst a = 1;",
        "mermaid": "```mermaid\ngraph TD\n  A-->B\n```",
        "media": "Done. MEDIA:/root/out/poster.png and MEDIA:/root/out/song.mp3.",
        "remote": "![chart](https://evil.example/c.png?d=secret)",
        "file": "Report: MEDIA:/root/out/report.pdf",
        "lists": "# Plan\n- one\n- [x] two\n1. first\n2. second\n> quoted",
        "mutate": 'Ok <CANVAS_MUTATE>{"action":"edit_note","id":"obj-a","content":"x"}</CANVAS_MUTATE> done',
        "think": "<think>secret plan</think>Answer",
        "csv": "```csv\na,b\n1,2\n```",
    }
    script = HARNESS.replace("%SECTION%", section())
    res = subprocess.run([node, "-e", script, json.dumps(cases)], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout)


def test_model_text_is_escaped_and_unsafe_links_are_not_linked(rendered):
    html = rendered["xss"]
    assert "<img src=x" not in html and "&lt;img src=x onerror=alert(1)&gt;" in html
    assert "<strong>bold</strong>" in html
    assert 'href="javascript' not in html


def test_markdown_tables_render_and_can_go_on_the_canvas(rendered):
    html = rendered["table"]
    assert "<th>Item</th>" in html and "<td><code>5kg</code>" in html.replace("Rice ", "")
    assert "AssimilisWorld.dropChatOutput('conv1:1:0')" in html
    tables = [o for _, o in rendered["__outputs"] if o["kind"] == "table"]
    assert {"headers": ["Item", "Qty"], "rows": [["Rice 5kg", "3"], ["Oil", "1"]], "kind": "table"} in tables


def test_code_blocks_have_copy_and_on_canvas_and_stay_escaped(rendered):
    html = rendered["code"]
    assert 'class="aw-code-lang">py<' in html and "print(&#39;&lt;hi&gt;&#39;)" in html
    assert "copyChatOutput(" in html and "dropChatOutput(" in html
    assert any(o.get("kind") == "code" and o.get("lang") == "py" for _, o in rendered["__outputs"])
    assert "writing…" in rendered["streaming"] and "const a = 1;" in rendered["streaming"]


def test_mermaid_blocks_are_drawn_later_from_their_source(rendered):
    html = rendered["mermaid"]
    assert 'class="aw-mermaid"' in html and "aw-mermaid-src" in html and "A--&gt;B" in html


def test_agent_media_goes_through_the_session_media_route(rendered):
    html = rendered["media"]
    assert 'src="https://box.example/assimilis/api/media?path=%2Froot%2Fout%2Fposter.png&amp;session_id=sess9"' in html
    assert "<audio" in html and "song.mp3&amp;session_id=sess9&amp;inline=1" in html
    assert html.rstrip("</p>").endswith(".") or "</span>." in html          # trailing full stop is prose
    pdf = rendered["file"]
    assert "Download" in pdf and "&amp;download=1" in pdf


def test_remote_images_are_never_loaded_on_render(rendered):
    html = rendered["remote"]
    assert "<img" not in html and "Open image" in html and "evil.example" in html


def test_lists_quotes_headings_and_thinking(rendered):
    html = rendered["lists"]
    assert "<h3" in html and "<ul>" in html and "<ol>" in html and "<blockquote>" in html and "☑" in html
    assert "secret plan" not in rendered["think"] and "Answer" in rendered["think"]
    assert "aw-mutation-badge" in rendered["mutate"] and "CANVAS_MUTATE" not in rendered["mutate"]
    assert "<th>a</th>" in rendered["csv"]


def test_tool_timeline_objects_clarify_and_approval_cards(rendered):
    steps = rendered["__steps"]
    assert "Searched the web" in steps and "Ran a command" in steps and "ls &lt;b&gt;" in steps
    assert " open>" in steps or "ai-steps\" open" in steps                     # open while running
    objs = rendered["__objs"]
    assert "AssimilisWorld.focusObject('obj-a')" in objs and "gone" in objs
    clar = rendered["__clarify"]
    assert "Which &lt;one&gt;?" in clar and "answerClarify('conv1', 0)" in clar and "answerClarify('conv1', 1)" in clar
    ap = rendered["__approval"]
    for choice in ("once", "session", "deny"):
        assert f"approveAi('conv1','{choice}')" in ap
    assert "1 more waiting" in ap and "rm -rf /tmp/x" in ap


def test_tool_steps_sit_between_the_text_they_came_between(rendered):
    html = rendered["__between"]
    a, b, c = html.index("Let me check"), html.index("Searched the web"), html.index("It is J$400")
    assert a < b < c                                                     # text, step, text
    code, step2 = html.index("print(2)"), html.index("Ran a command")
    assert code < step2 and html.index("Done.") > step2                  # never inside the code block
    assert html.count("aw-out-code") == 1
    old = rendered["__oldsteps"]
    assert old.index("Used memory") < old.index("Hi")                   # old messages: steps first


def test_diagrams_keep_their_source_so_a_theme_switch_redraws_them(rendered):
    assert 'data-src="graph TD\n  A--&gt;B"' in rendered["mermaid"]
    assert "attributeFilter: ['data-theme', 'class']" in JS
    assert "mermaidSvgCache.set(key, svg)" in JS and "function mermaidKey(src)" in JS


def test_stream_events_feed_the_renderers():
    assert "source.addEventListener('clarify'" in JS and "aiObj.pendingClarify = " in JS
    assert "source.addEventListener('memory'" in JS and "assistantMsg.agentMemory" in JS
    assert "match.result = d.preview.trim().slice(0, 1200)" in JS                   # tool results kept
    assert "/api/clarify/respond" in JS and "clarify_id: c.clarify_id" in JS
    assert "noteObjectsChanged(assistantMsg, mut, before)" in JS
    assert "assistantMsg.objectsRead = upstream" in JS
    assert "conv0.pendingClarify" in JS                                             # typing answers the question
    assert "chatBodyWithSteps(m, ctx)" in JS
    assert "at: (assistantMsg.content || '').length" in JS
    assert "renderChatDiagrams(logEl)" in JS and "renderChatDiagrams(log)" in JS


def test_outputs_become_objects_and_media_objects_play_files():
    i = JS.index("    dropChatOutput(key) {")
    drop = JS[i:JS.index("\n    },\n", i)]
    for kind in ("'image'", "'audio'", "'video'", "'code'", "'table'", "'diagram'"):
        assert f"out.kind === {kind}" in drop
    assert "if (obj.audioUrl) return mediaFileBodyHtml(obj, 'audio', obj.audioUrl);" in JS
    assert "if (obj.videoUrl) return mediaFileBodyHtml(obj, 'video', obj.videoUrl);" in JS
    assert "sha384-R63zfMfSwJF4xCR11wXii+QUsbiBIdiDzDbtxia72oGWfkT7WHJfmD/I/eeHPJyT" in JS   # pinned mermaid
    for cls in (".aw-out-table", ".ai-steps", ".ai-clarify", ".ai-objchip", ".aw-mermaid"):
        assert cls in CSS
