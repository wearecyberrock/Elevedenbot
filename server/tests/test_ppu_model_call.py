"""The PPU object asks the model for real: queryModelDirect streams the reply and never invents one."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

JS = Path(__file__).resolve().parents[1] / "static" / "assimilis-notes.js"


def test_no_made_up_model_output():
    src = JS.read_text(encoding="utf-8")
    assert "Synthesized output for" not in src
    assert "assimilisApiStream" not in src          # a helper that never existed


@pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
def test_query_model_direct_streams_the_reply_and_reports_failures():
    src = JS.read_text(encoding="utf-8")
    start = src.index("  async function queryModelDirect(")
    end = src.index("  // ---- 8.9 Fan-Out Demux Controller ----")
    harness = """
let script = [];
const cancelled = [];
class EventSource {
  constructor(url) { this.url = url; this.h = {}; this.readyState = 1; EventSource.last = this;
    setTimeout(() => { for (const [ev, data] of script) { if (ev === 'error') { this.readyState = 2; this.onerror && this.onerror(); }
      else (this.h[ev] || []).forEach((f) => f({ data: JSON.stringify(data) })); } }, 0); }
  addEventListener(ev, f) { (this.h[ev] = this.h[ev] || []).push(f); }
  close() { this.readyState = 2; }
}
EventSource.CLOSED = 2;
const apiRoot = () => '/';
async function assimilisApi(path, body) {
  if (path.startsWith('/api/chat/cancel')) { cancelled.push(path); return {}; }
  if (path === '/api/chat/start') return body.message === 'nostream' ? {} : { stream_id: 's1' };
  throw new Error('unexpected ' + path);
}
""" + src[start:end] + """
(async () => {
  const out = {};
  const run = async (name, events, prompt = 'hi', ms) => {
    script = events;
    try { out[name] = { ok: await queryModelDirect('sess', prompt, ms) }; } catch (e) { out[name] = { err: e.message }; }
  };
  await run('tokens', [['token', { text: 'Sales' }], ['token', { text: ' team' }], ['done', {}]]);
  await run('fromSession', [['done', { session: { messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'From session' }] } }]]);
  await run('apperror', [['apperror', { message: 'no credits' }]]);
  await run('empty', [['done', {}]]);
  await run('closed', [['error', null]]);
  await run('timeout', [], 'hi', 30);
  await run('noStream', [], 'nostream');
  out.cancelled = cancelled.length;
  console.log(JSON.stringify(out));
})();
"""
    res = subprocess.run(["node", "-e", harness], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0, res.stderr
    out = json.loads(res.stdout)
    assert out["tokens"] == {"ok": "Sales team"}
    assert out["fromSession"] == {"ok": "From session"}
    assert out["apperror"] == {"err": "no credits"}
    assert out["empty"] == {"err": "the model returned nothing"}
    assert out["closed"] == {"err": "stream closed"}
    assert "no answer after" in out["timeout"]["err"]
    assert out["noStream"] == {"err": "No stream_id from /api/chat/start"}
    assert out["cancelled"] >= 3                      # failed streams are cancelled on the server
