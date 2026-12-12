"""Deleting canvases (including archived ones), the agent's thinking in chats,
and opening an object beside the canvas."""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


def block(start, end="\n    },\n"):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def test_any_canvas_can_be_deleted_and_never_comes_back():
    menu = block("    openCanvasMenu(ev) {", "\n    async loadUwiAcademicCanvas")
    assert menu.count("AssimilisWorld.deleteCanvasConfirm('${jsStr(c.id)}')") == 2      # live and archived rows
    assert "${allCanvases.length > 1 ? `" in menu                                 # not hidden after a fresh start
    delete = block("    deleteCanvas(targetId) {")
    assert "clearTimeout(saveTimer)" in delete                                    # a pending save cannot re-add it
    assert "remaining.find((c) => !c.archived)" in delete


def test_chats_show_the_agents_thinking():
    i = JS.index("source.addEventListener('reasoning'")
    assert "assistantMsg.reasoning = (assistantMsg.reasoning || '') + d.text;" in JS[i:i + 600]
    assert '<details class="ai-reason${m.streaming && !m.content ? \' is-live\' : \'\'}"' in JS and "escHtml(m.reasoning)" in JS


def test_objects_open_beside_the_canvas():
    assert "maxHost.classList.toggle('side', !!maximizedObjId && maximizedSide)" in JS
    assert "!!maximizedObjId && !maximizedSide" in JS                              # the canvas stays usable
    assert "openBeside(objId) {" in JS and '"action":"preview"' in JS
