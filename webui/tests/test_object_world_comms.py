"""The Communication object: one inbox on the Wha Gwan hub's own API, so the hub's
rules hold (reply only after taking over, verified recipient, tracked delivery),
and customer messages are never written into the saved canvas."""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


def block(start, end="\n  }\n"):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def test_inbox_uses_the_hub_api_and_keeps_messages_off_the_canvas():
    refresh = block("async function commRefresh(obj)")
    for path in ("wahgwan/accounts", "wahgwan/channels", "wahgwan/desk", "wahgwan/chats?account_id="):
        assert path in refresh
    assert "const commRt = new Map();" in JS          # live data held in memory, not in the saved world
    assert "'/assimilis-api/v1/' + path" in block("async function acctFetch(path, body, method)")


def test_replies_follow_the_hub_rules():
    reply = block("    async commReply(id) {", "\n    },")
    assert "wahgwan/handoff-replies" in reply and "request_id: o.commRequest" in reply
    assert "o.commRequestText !== text" in reply      # an edited reply is a new request, never a replay
    html = block("function buildCommBodyHtml(obj)")
    assert "const canReply = h && h.ai_paused && !h.assignee_id;" in html
    hand = block("    async commHandoffAct(id, action) {", "\n    },")
    assert "wahgwan/handoffs" in hand and "version: (h && h.version) || 0" in hand


def test_ai_drafts_from_the_conversation_and_customer_memory():
    draft = block("    async commAiDraft(id) {", "\n    },")
    assert "prof.memory" in draft and "conv.busy" in draft
    assert "Take over to send it yourself" in draft    # a draft never sends itself
