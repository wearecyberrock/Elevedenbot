"""DAOP2 step 5 (owner, 2026-11-20): communication tools and Auto mode.

"Do anything and send messages automatically if on Auto mode for a specific chat or all." Auto mode is off by default.
Browser check (with the Wha Gwan hub faked): tests/browser_comms_auto_e2e.mjs.
"""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")


def block(start, end):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def test_an_agent_can_do_anything_with_a_wired_inbox():
    assert "const COMM_OPS = ['list', 'search', 'open', 'hunt', 'take_over', 'hand_back', 'draft', 'send'];" in JS
    reg = block("    comms:     { what:", "    tpu:")
    for op in ("list", "search", "open", "send", "draft", "take_over", "hunt"):
        assert '"op":"%s"' % op in reg or "op: '%s'" % op in reg, op
    assert "} else if (tObj.type === 'comms') {" in JS and "commAgentOp(tObj, rawMut, sourceAiObj)" in JS
    assert "if (o.type === 'comms' && commLastResults.has(o.id)) return commLastResults.get(o.id);" in JS   # results return
    # The agent sees each chat's id and Auto state.
    assert "conversation_id ${c.conversation_id}" in JS and "Auto ${commAutoOn(obj, c.account_id || commAcct(obj), c.conversation_id) ? 'on' : 'off'}" in JS


def test_auto_mode_is_off_by_default_and_decides_every_send():
    assert "return Boolean(a.all || (a.chats && a.chats[commChatKey(acct, conv)]));" in JS         # missing = off
    op = block("  async function commAgentOp(obj, mut, agent) {", "  // ==========================================================================\n  // Education")
    # Off: a draft for the owner, and the agent is told it was not sent.
    assert "if (op === 'draft' || !commAutoOn(obj, commAcct(obj), conv)) {" in op
    assert "It was NOT sent." in op
    # On: take the chat over (the hub's own rule), then send through the hub, tracked to delivery.
    assert op.index("await commTakeOver(obj, chat, true);") < op.index("acctFetch('wahgwan/handoff-replies'")
    # A chat a teammate has is never taken from them.
    assert op.index("if (held && held.assignee_id) {") < op.index("await commTakeOver(obj, chat, true);")
    # Every Auto send is logged on the inbox; the sent text is never left to be sent twice.
    assert "obj.commAutoLog = [{ at: Date.now(), conv, account: commAcct(obj)" in op
    assert "{ obj.commDraft = ''; if (box) box.value = ''; }" in op
    # An agent's draft never overwrites what the owner is typing.
    assert "if (ta && document.activeElement === ta && ta.value.trim()) return false;" in JS
    # Customer messages in a result are never saved into the canvas.
    assert "const commLastResults = new Map();          // objId -> the last agent action's result (never saved: it holds messages)" in JS


def test_auto_mode_is_per_chat_or_all_visible_and_asks_before_all():
    setter = block("    commAutoSet(id, scope, on) {", "    async commHunt(id, on) {")
    assert "if (on && !window.confirm(" in setter and "a.all = Boolean(on);" in setter
    assert "if (on) a.chats[key] = true; else delete a.chats[key];" in setter
    assert "${commAutoAllButton(obj)}" in JS and "${commAutoChatButton(obj, chat)}" in JS and "${commAutoLogHtml(obj)}" in JS
    assert "Sent in Auto mode (${log.length})" in JS
    assert ".comm-auto.on {" in CSS
    # A copied inbox starts with Auto off and no log.
    assert "'commAuto', 'commAutoLog'" in block("  const INSTANCE_STATE_KEYS = [", "];")
