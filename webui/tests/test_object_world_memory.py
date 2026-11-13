"""B5: one memory. Prompt-bar conversations recall from the stores marked "Use in
chats", the agent and the user can remember and undo, stores are named and listed
on the server, and the System view shows stores that are not on the canvas."""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


def block(start, end="\n  }\n"):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def test_conversations_recall_memories_and_show_them():
    send = block("async function sendAiBrainMessage(objId, rawText, opts)", "\n  function ")
    assert "op: 'recall', query: userText" in send and "aiObj.isConversation" in send
    assert "assistantMsg.memories" in send
    # The reply shows how many memories it used: the World's recalled ones plus the agent's own.
    assert "const local = Array.isArray(m.memories) ? m.memories : [];" in JS
    assert "Used ${n} memor" in JS and "${chatMemoriesHtml(m)}" in JS


def test_remember_action_and_local_commands():
    case = block("case 'remember': {", "break;")
    assert "MAIN_MEMORY_STORE" in case and "/^[A-Za-z0-9_-]{1,80}$/" in case   # store id is checked
    assert "MPU_KINDS.some(([k]) => k === rawMut.kind)" in case
    assert '"action":"remember"' in JS                                       # documented for the agent
    local = block("function runLocalCommand(text)", "\n  async function submitCommand")
    assert "forget that" in local and "op: 'forget'" in local and "op: 'add', store: MAIN_MEMORY_STORE" in local


def test_plain_kind_names_and_use_in_chats_toggle():
    assert "['working', 'Short-term'], ['project', 'Facts'], ['procedural', 'How-to'], ['episodic', 'History']" in JS
    assert "mpuSetRecall(" in block("function buildMpuBodyHtml(obj)")
    assert "op: 'describe', name: obj.title" in block("async function mpuRefresh(obj)")


def test_system_view_lists_every_store():
    assert "op: 'list'" in block("async function sysmapRefresh(obj, force)")
    graph = block("function sysmapBuildGraph(obj)", "\n  function sysmapStep")
    assert "memStoresCache.filter((m) => !onCanvas.has(m.store))" in graph
    assert "spawnObject('mpu', undefined, undefined, { storeId: n.storeId" in JS
