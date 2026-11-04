"""Import alerts from another tool (CSV or JSON) into Sekki findings, using Vigil's own finding mapper.

Vigil's ingestion.to_internal_finding understands the common alert shapes (title, severity, timestamp, source,
MITRE technique, entity). We parse the file, map each row with Vigil, and hand the rows to core.ingest as an
'imported' case so they join the same findings, triage, notes and approval flow as everything else.
"""
from __future__ import annotations

import csv
import io
import json

from . import ENGINE  # noqa: F401

SEV = {'critical', 'high', 'medium', 'low'}


def _rows(text: str) -> list[dict]:
    text = text.strip()
    if not text:
        return []
    if text[0] in '[{':
        data = json.loads(text)
        items = data if isinstance(data, list) else data.get('findings') or data.get('alerts') or [data]
        return [r for r in items if isinstance(r, dict)]
    return list(csv.DictReader(io.StringIO(text)))


def _detection(row: dict, i: int) -> dict:
    try:
        from core.ingestion.ingestion_service import to_internal_finding
        mapped = to_internal_finding(row)
    except Exception:
        mapped = row
    title = str(mapped.get('title') or row.get('title') or row.get('name') or row.get('alert') or 'Imported alert')[:200]
    sev = str(mapped.get('severity') or row.get('severity') or 'medium').lower()
    sev = sev if sev in SEV else 'medium'
    desc = str(mapped.get('description') or row.get('description') or row.get('message') or '')[:800]
    tech = mapped.get('mitre_technique') or row.get('technique') or row.get('mitre')
    import hashlib
    source = row.get('source') or 'import'
    external = row.get('external_id') or row.get('id') or row.get('finding_id')
    identity = {'source': source, 'id': external} if external is not None else {'source': source, 'row': row}
    key = hashlib.sha256(json.dumps(identity, sort_keys=True, default=str).encode()).hexdigest()[:32]
    techs = [(str(tech), 0.5)] if tech and str(tech).startswith('T') else []
    return dict(case='imported', finding_key='import-' + ''.join(c if c.isalnum() else '-' for c in key)[:40],
                title=title, description=desc + (' (imported)' if desc else 'Imported from another tool.'),
                severity=sev, techniques=techs, evidence={'source': row.get('source') or 'import', 'raw': {k: str(v)[:120] for k, v in list(row.items())[:12]}},
                actions=[])


def import_text(engine, text: str, run_triage=True) -> dict:
    from . import core, abilities
    if not abilities.is_on(engine, 'ingestion'):
        return {'ok': False, 'error': 'Alert import is disabled.'}
    try:
        rows = _rows(text)
    except (ValueError, csv.Error) as error:
        return {'ok': False, 'error': 'Could not read the file: %s' % type(error).__name__}
    if not rows:
        return {'ok': False, 'error': 'No alerts found in the file.'}
    detections = [_detection(r, i) for i, r in enumerate(rows[:500])]
    with core.locked():
        result = core.ingest({}, engine, run_triage=False, extra=detections, resolve_scope=set())  # import never resolves
    triaged = core.triage_open(engine) if run_triage else 0
    core.write_notes(engine)
    return {'ok': True, 'imported': len(detections), 'open': result['open'], 'triaged': triaged}
