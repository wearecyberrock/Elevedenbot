"""Assimilis Sekki command line (JSON in, JSON out). Run with the Sekki venv as root:

  python -m assimilis_sekki ingest < report.json      record a server check (used by assimilis-sekki-check)
  python -m assimilis_sekki cases                      every Sekki case as JSON (used by the Chappa page)
  python -m assimilis_sekki apply ACTION_ID            carry out one approved fix
  python -m assimilis_sekki dismiss CASE_ID [REASON]   close a case without fixing it
  python -m assimilis_sekki mode [limited|full]        show or set the triage tools switch
  python -m assimilis_sekki triage                     triage open cases now
"""
from __future__ import annotations

import json
import sys

from . import core, store, triage


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv:
        print(__doc__)
        return 2
    command, rest = argv[0], argv[1:]
    if command == 'cases':  # read-only: no lock, so the page never waits behind a running check
        engine = store.open_db()
        print(json.dumps(dict(cases=core.cases(engine), tools_mode=store.get_setting(engine, 'tools_mode', 'limited')), default=str))
        return 0
    if command == 'ingest':
        raw = sys.stdin.read()
        report = json.loads(raw) if raw.strip() else {}
        with core.locked():
            engine = store.open_db()
            result = core.ingest(report if isinstance(report, dict) else {}, engine, run_triage=False)
        # Triage takes minutes; it runs outside the lock so approvals on the page are never blocked.
        result['triaged'] = core.triage_open(engine)
        core.write_notes(engine)
        print(json.dumps(result, default=str))
        return 0
    with core.locked():
        engine = store.open_db()
        if command == 'apply' and len(rest) == 1 and rest[0].isdigit():
            result = core.apply(int(rest[0]), engine)
        elif command == 'dismiss' and rest:
            result = core.dismiss(rest[0], ' '.join(rest[1:]), engine)
        elif command == 'mode':
            if rest:
                if rest[0] not in triage.MODES:
                    print(json.dumps(dict(ok=False, error='mode must be limited or full')))
                    return 2
                store.set_setting(engine, 'tools_mode', rest[0])
            result = dict(ok=True, tools_mode=store.get_setting(engine, 'tools_mode', 'limited'))
        elif command == 'triage':
            result = None
        else:
            print(__doc__)
            return 2
    if result is None:  # triage, outside the lock
        result = dict(ok=True, triaged=core.triage_open(engine))
        core.write_notes(engine)
    print(json.dumps(result, default=str))
    return 0 if result.get('ok', True) else 1


if __name__ == '__main__':
    raise SystemExit(main())
