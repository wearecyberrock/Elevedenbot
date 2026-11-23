"""DAOP phase 5: the Communication object's one queue.

With two or more accounts, the inbox opens on "All channels · one queue" (wahgwan/queue): every conversation from
every connected channel in one list, who needs a person first, each row with its channel. Opening, hunting and
replying use that row's own account, so the same conversation id on two accounts never mixes. One account, or an
account picked by hand, works as before. The Communication section runs in node with stubs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

STATIC = Path(__file__).resolve().parent.parent / "static"
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
SECTION = JS[JS.index("  // C: the Communication object."):JS.index("  // Education: the Quiz object.")]
STUBS = """
const escHtml = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsStr = (x) => escHtml(x);   // quoted handler values; the real one: test_world_handler_strings.py
const svgIcon = () => '', propagateDownstreamFrom = () => {}, refreshSummary = () => {};
let currentLod = null, oneAccount = false;
const document = { getElementById: () => null, activeElement: null };
const urls = [];
const ACCOUNTS = [{ id: 'acc1', label: 'Website', channel: 'webchat' }, { id: 'acc2', label: 'Main phone', channel: 'whatsapp' }];
const QUEUE = { total: 2, needs_person: 1, channels: { whatsapp: 1, webchat: 1 }, accounts: 2, conversations: [
  { conversation_id: 'c1', account_id: 'acc2', channel: 'whatsapp', account_label: 'Main phone', name: 'Ann', ai_paused: true, hunt: false, last_text: 'Need help', stage: 'new' },
  { conversation_id: 'c1', account_id: 'acc1', channel: 'webchat', account_label: 'Website', name: 'Ben', ai_paused: false, hunt: false, last_text: 'Hi', stage: 'new' }] };
globalThis.fetch = async (url) => {
  urls.push(url.replace('/assimilis-api/v1/', ''));
  const path = url.replace('/assimilis-api/v1/', '');
  let data = {};
  if (path === 'wahgwan/accounts') data = { accounts: oneAccount ? ACCOUNTS.slice(0, 1) : ACCOUNTS };
  else if (path === 'wahgwan/channels') data = { channels: [{ id: 'whatsapp', name: 'WhatsApp', status: 'live' }, { id: 'webchat', name: 'Web chat', status: 'live' },
    { id: 'outlook', name: 'Outlook', status: 'coming_soon' }, { id: 'chatwoot', name: 'Chatwoot', status: 'coming_soon' }] };
  else if (path === 'wahgwan/desk') data = { desk: { handoffs: [] } };
  else if (path === 'wahgwan/queue') data = { queue: QUEUE };
  else if (path.startsWith('wahgwan/chats?')) data = { chats: [{ conversation_id: 'c9', name: 'Cy', last_text: 'Yo' }] };
  else if (path.startsWith('wahgwan/chat?')) data = { chat: { conversation_id: 'c1', messages: [{ text: 'Hi', origin: 'customer' }], profile: { name: path.includes('acc1') ? 'Ben' : 'Ann' } } };
  return { ok: true, json: async () => data };
};
const mk = (extra) => Object.assign({ id: 'cm', type: 'comms', commAccount: '', commConv: '', commConvAccount: '', commFilter: 'all', commQuery: '' }, extra);
"""


def run_node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", STUBS + SECTION + script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_two_accounts_open_on_one_queue_with_each_rows_channel():
    out = run_node("""
    (async () => {
      const o = mk();
      await commRefresh(o);
      const list = buildCommBodyHtml(o);
      await commOpen(o, 'c1', true, 'acc1');
      console.log(JSON.stringify({ acct: o.commAccount, conv: o.commConvAccount, urls, list, open: buildCommBodyHtml(o), report: commReport(o) }));
    })();
    """)
    assert out["acct"] == "*" and out["conv"] == "acc1"
    assert "wahgwan/queue" in out["urls"] and not any(u.startswith("wahgwan/chats?") for u in out["urls"])
    assert out["urls"][-1] == "wahgwan/chat?account_id=acc1&conversation_id=c1"           # the row's own account
    lst = out["list"]
    assert '<option value="*" selected>All channels · one queue</option>' in lst
    assert "2 conversations · 1 need a person · WhatsApp 1, Web chat 1" in lst
    assert lst.index("Ann") < lst.index("Ben")                                             # who needs a person first
    assert '<em class="comm-ch" title="Main phone">WhatsApp</em>' in lst and ">Web chat</em>" in lst
    assert "AssimilisWorld.commOpen('cm','c1','acc1')" in lst and "AssimilisWorld.commOpen('cm','c1','acc2')" in lst
    assert "coming: Outlook, Chatwoot" in lst
    opened = out["open"]
    assert opened.count("comm-row on") == 1 and opened.index("comm-row on") > opened.index("Ann")   # only Ben's row
    assert out["report"].startswith("Inbox (all channels, one queue): 2 conversations, 1 need a person")
    # DAOP2 step 5: each row also gives an agent its conversation and account ids and its Auto state.
    assert "- Ann [WhatsApp]: \"Need help\" (new, needs a person; conversation_id c1, account_id acc2; Auto off)" in out["report"]
    assert out["report"].endswith("Auto mode: off unless a chat says on.")


def test_one_account_or_a_picked_account_works_as_before():
    out = run_node("""
    (async () => {
      oneAccount = true; const a = mk(); await commRefresh(a); const one = { acct: a.commAccount, html: buildCommBodyHtml(a), urls: urls.slice() };
      oneAccount = false; urls.length = 0; const b = mk({ commAccount: 'acc2' }); await commRefresh(b);
      await commOpen(b, 'c9', true);
      console.log(JSON.stringify({ one, picked: b.commAccount, conv: b.commConvAccount, urls }));
    })();
    """)
    assert out["one"]["acct"] == "acc1" and "All channels" not in out["one"]["html"]
    assert "wahgwan/chats?account_id=acc1" in out["one"]["urls"] and "wahgwan/queue" not in out["one"]["urls"]
    assert out["picked"] == "acc2" and out["conv"] == ""
    assert "wahgwan/chats?account_id=acc2" in out["urls"] and out["urls"][-1] == "wahgwan/chat?account_id=acc2&conversation_id=c9"


def test_actions_use_the_rows_account_and_styles_exist():
    world = JS[JS.index("    async commOpen(id, conv, acct) {"):]
    assert "await commOpen(o, decodeURIComponent(conv), false, acct ? decodeURIComponent(acct) : '');" in world[:400]
    hunt = JS[JS.index("    async commHunt(id, on) {"):]
    assert "account_id: commAcct(o)" in hunt[:400]
    reply = JS[JS.index("    async commReply(id) {"):]
    assert "await commOpen(o, chat.conversation_id, false, o.commConvAccount);" in reply[:1400]
    assert "if (key === 'commAccount') { o.commConv = ''; o.commConvAccount = ''; commRefresh(o); }" in JS
    assert "commAccount: '', commConv: '', commConvAccount: ''," in JS
    for cls in (".comm-queue-sum", ".comm-badges .comm-ch"):
        assert cls in CSS, cls
