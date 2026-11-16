"""B1: the canvas is the chat. Plain commands act without a model call;
everything else goes to a conversation (an AI Brain object) that sees a
compact index of the canvas."""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")


def block(start, end="\n  }\n"):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def test_prompt_bar_is_on_the_page():
    for el in ('id="worldCommand"', 'id="cmdInput"', 'id="cmdPanel"', 'id="cmdLog"', 'id="cmdSend"'):
        assert el in HTML
    assert "AssimilisWorld.commandSendOrStop()" in HTML


def test_local_commands_run_before_any_model_call():
    submit = block("async function submitCommand(raw")
    assert submit.index("runLocalCommand(text)") < submit.index("sendAiBrainMessage(")
    local = block("function runLocalCommand(text)")
    for verb in ("open", "go to", "new", "show everything"):
        assert verb in local
    assert "replace(/^\\/+\\s*/, '')" in local      # "/open x" works too
    assert "return null;   // let the agent work it out" in local


def test_conversations_reuse_the_ai_brain_pipeline_and_see_the_canvas():
    assert "sendAiBrainMessage(conv.id, text, { attachments" in JS          # plus doItForMe from the Main Object
    send = block("async function sendAiBrainMessage(objId, rawText, opts)", "const fullOutgoingPrompt")
    assert "if (aiObj.isConversation)" in send and "Canvas objects (id | type | title)" in send
    assert '"action":"spawn"' in JS and '"action":"focus"' in JS


def test_one_message_renderer_for_objects_and_the_panel():
    assert "function aiLogHtml(aiObj, compact)" in JS
    assert JS.count("aiLogHtml(") >= 3   # definition, AI Brain object, prompt panel


def test_send_button_stops_a_running_answer():
    send_or_stop = block("    commandSendOrStop() {", "\n    },")
    assert "stopAiBrainStream(conv.id)" in send_or_stop


def test_typing_during_an_answer_steers_and_empty_send_stops():
    send_or_stop = block("    commandSendOrStop() {", "\n    },")
    assert "conv.busy && !text.trim()" in send_or_stop and "stopAiBrainStream(conv.id)" in send_or_stop
    submit = block("async function submitCommand(raw")
    assert "steerConversation(conv0, text)" in submit
    assert "'/api/chat/steer'" in block("async function steerConversation(conv, text)")


def test_attachments_upload_then_ride_on_the_message():
    up = block("async function uploadStagedFiles(sessionId)")
    assert "'api/upload'" in up and "X-Hermes-CSRF-Token" in up
    assert "startBody.attachments = attachments" in JS


def test_conversations_stay_off_the_canvas_unless_pinned():
    assert "(obj.isConversation && !obj.pinned ? ' conv-unpinned' : '')" in JS
    css = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
    assert ".obj.conv-unpinned:not(.maximized) { display: none !important; }" in css


def test_fresh_start_hides_and_indexes_but_deletes_nothing():
    fresh = block("async function confirmFreshStart()")
    assert "archived: true" in fresh and "createCanvas('Assimilis')" in fresh
    assert "store: 'history-chats'" in fresh and "assimilis-history-cutoff" in fresh
    for word in ("deleteCanvas", "removeItem", "op: 'forget'", "/api/session/delete"):
        assert word not in fresh
    # The past-chats list (showPastChats draws it, loadPastChats fills it) still offers the hidden chats.
    past = block("async function showPastChats(includeArchived)") + block("async function loadPastChats(query)")
    assert "include_archived" in past and "from before the fresh start" in past
