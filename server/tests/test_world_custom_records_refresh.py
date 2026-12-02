"""Regression: class/custom record tables must not depend on retired business kits,
and world_canvas must handle legacy ISO-8601 string saved_at values cleanly."""
import json
from pathlib import Path
import shutil
import subprocess

import pytest

from api import world_canvas

REPO = Path(__file__).resolve().parents[1]
JS = REPO / "static" / "assimilis-notes.js"


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_custom_records_refresh_loads_rows_without_business_kits():
    source = JS.read_text(encoding="utf-8")
    start = source.index("  async function recordsRefresh(obj) {")
    end = source.index("\n  function recordsInput(", start)
    refresh = source[start:end]
    script = f"""
const assert = require('assert');
const refresh = new Function(
  'loadBizKits', 'recordsTemplate', 'recordsApi', 'updateRecordsDom', 'saveWorld', 'propagateDownstreamFrom',
  {refresh!r} + '\\nreturn recordsRefresh;'
)(
  async () => ({{ kits: {{}}, templates: {{}}, samples: {{}} }}),
  obj => obj.customSchema ? {{ fields: obj.customSchema }} : null,
  async body => ({{ schema: [{{key:'course_code', type:'text'}}], rows:[{{id:'r1', course_code:'COMP2130'}}], log:[] }}),
  () => {{}}, () => {{}}, () => {{}}
);
(async () => {{
  const obj = {{id:'courses', type:'records', title:'My Courses', collection:'class-courses', customSchema:[{{key:'course_code', type:'text'}}]}};
  await refresh(obj);
  assert.equal(obj.recStatus, 'ok', `expected ok, got ${{obj.recStatus}}: ${{obj.recError}}`);
  assert.equal(obj.rows.length, 1);
  assert.equal(obj.rows[0].course_code, 'COMP2130');

  // Legacy records object without customSchema recovers schema and rows from server
  const legacy = {{id:'legacy', type:'records', title:'My Courses', template:'courses', collection:'class-courses'}};
  await refresh(legacy);
  assert.equal(legacy.recStatus, 'ok', `expected ok for legacy, got ${{legacy.recStatus}}: ${{legacy.recError}}`);
  assert.equal(legacy.rows.length, 1);
  assert.equal(legacy.customSchema.length, 1);
}})().catch(e => {{ console.error(e); process.exit(1); }});
"""
    result = subprocess.run(["node", "-e", script], text=True, capture_output=True, timeout=30)
    assert result.returncode == 0, result.stderr


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_load_biz_kits_resolves_cleanly():
    source = JS.read_text(encoding="utf-8")
    start = source.index("  let bizKits = null;")
    end = source.index("\n  function recordsTemplate(", start)
    block = source[start:end]
    script = f"""
const assert = require('assert');
const loadBizKits = new Function({block!r} + '\\nreturn loadBizKits;')();
(async () => {{
  const kits = await loadBizKits();
  assert.ok(kits && typeof kits === 'object');
  assert.deepEqual(kits.kits, {{}});
  assert.deepEqual(kits.templates, {{}});
}})().catch(e => {{ console.error(e); process.exit(1); }});
"""
    result = subprocess.run(["node", "-e", script], text=True, capture_output=True, timeout=30)
    assert result.returncode == 0, result.stderr


def test_world_canvas_handles_iso_string_saved_at(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_CANVAS_DIR", str(tmp_path))
    legacy_file = tmp_path / "canvas_legacy.json"
    legacy_file.write_text(json.dumps({
        "id": "canvas_legacy",
        "name": "Legacy",
        "saved_at": "2026-11-26T15:48:39Z",
        "objects": 1,
        "data": json.dumps({"objects": [{"id": "o1", "type": "note"}]}),
    }), encoding="utf-8")

    # list & get normalize saved_at to positive int ms
    listed, st = world_canvas.handle({"op": "list"})
    assert st == 200
    assert isinstance(listed["canvases"][0]["saved_at"], int) and listed["canvases"][0]["saved_at"] > 0

    got, st = world_canvas.handle({"op": "get", "id": "canvas_legacy"})
    assert st == 200
    assert isinstance(got["saved_at"], int) and got["saved_at"] > 0

    # put with newer saved_at succeeds instead of raising TypeError
    newer = got["saved_at"] + 60_000
    res, st = world_canvas.handle({
        "op": "put",
        "id": "canvas_legacy",
        "name": "Legacy",
        "saved_at": newer,
        "base_saved_at": got["saved_at"],
        "data": json.dumps({"objects": [{"id": "o1", "type": "note"}, {"id": "o2", "type": "note"}]}),
    })
    assert st == 200 and res["stored"] is True and res["saved_at"] == newer
