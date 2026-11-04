"""Assimilis Sekki command line (JSON out; `ask` prints Sekki's answer as text). Run as root, e.g. via
/usr/local/sbin/assimilis-sekki:

  assimilis-sekki ask "check who signed in over SSH today"   ask Sekki (waits; used by texts to Assimilis)
  assimilis-sekki check                                       run the server check now
  assimilis-sekki cases                                       cases, mode, model, schedule and recent requests
  assimilis-sekki apply ACTION_ID | dismiss CASE_ID [REASON]  owner decisions on fixes and cases
  assimilis-sekki mode [limited|full|control HOURS]           show or set what Sekki may do (HOURS: 1, 24, 0=until off)
  assimilis-sekki schedule [HH:MM ...]                        show or set check times (UTC)
  assimilis-sekki ingest < report.json                        record a server check (used by the check timer)
  assimilis-sekki triage | ask-bg TEXT | run-request ID       background work for the Chappa page
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from . import control, core, store


def out(result) -> int:
    print(json.dumps(result, default=str))
    return 0 if not isinstance(result, dict) or result.get('ok', True) else 1


def overview(engine) -> dict:
    from . import abilities, playbooks
    mode = control.get_mode(engine)
    return dict(cases=core.cases(engine), tools_mode=mode['mode'], control_until=mode['until'], model=control.model(),
                schedule=control.get_schedule(engine), requests=control.recent(engine),
                abilities=abilities.catalog(engine), playbooks=playbooks.list_playbooks(),
                last_watch=store.get_setting(engine, 'last_watch', None),
                last_check=store.get_setting(engine, 'last_check', None))


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv:
        print(__doc__)
        return 2
    command, rest = argv[0], argv[1:]
    engine = store.open_db()
    if command == 'cases':  # read-only: no lock, so the page never waits behind a running check
        return out(overview(engine))
    if command == 'ingest':
        raw = sys.stdin.read()
        report = json.loads(raw) if raw.strip() else {}
        with core.locked():
            result = core.ingest(report if isinstance(report, dict) else {}, engine, run_triage=False)
        # Triage takes minutes; it runs outside the lock so approvals on the page are never blocked.
        result['triaged'] = core.triage_open(engine)
        core.write_notes(engine)
        return out(result)
    if command == 'check':
        result = control.run_check(engine)
        result['triaged'] = core.triage_open(engine)
        core.write_notes(engine)
        return out(result)
    if command == 'triage':
        result = dict(ok=True, triaged=core.triage_open(engine))
        core.write_notes(engine)
        return out(result)
    if command == 'watch':
        from . import abilities
        if rest not in ([], ['--no-triage']):
            return 2
        return out(abilities.run_watch(engine, run_triage=rest != ['--no-triage']))
    if command == 'ability' and len(rest) == 2 and rest[1] in ('on', 'off'):
        from . import abilities
        return out(abilities.set_ability(engine, rest[0], rest[1] == 'on'))
    if command == 'playbook' and len(rest) == 2:
        from . import playbooks
        return out(playbooks.run_playbook(engine, rest[0], rest[1]))
    if command == 'import':
        from . import importer
        return out(importer.import_text(engine, sys.stdin.read()))
    if command == 'ask' and rest:
        source = 'cli'
        if rest[0] == '--source' and len(rest) > 2:
            source, rest = rest[1], rest[2:]
        queued = control.queue(engine, ' '.join(rest), source)
        if not queued['ok']:
            return out(queued)
        result = control.run_request(engine, queued['id'])
        print(result['answer'])
        return 0 if result['ok'] else 1
    if command == 'ask-bg' and rest:
        queued = control.queue(engine, ' '.join(rest), 'page')
        if queued['ok']:  # detached, so the page returns at once and polls the request log
            subprocess.Popen([sys.executable, '-m', 'assimilis_sekki', 'run-request', str(queued['id'])],
                             cwd=str(Path(__file__).resolve().parents[1]), stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True, env=os.environ.copy())
        return out(queued)
    if command == 'run-request' and len(rest) == 1 and rest[0].isdigit():
        return out(control.run_request(engine, int(rest[0])))
    if command == 'mode':
        if not rest:
            return out(dict(ok=True, **control.get_mode(engine)))
        hours = int(rest[1]) if len(rest) > 1 and rest[1].isdigit() else None
        return out(control.set_mode(engine, rest[0], hours))
    if command == 'schedule':
        return out(control.set_schedule(engine, rest) if rest else dict(ok=True, schedule=control.get_schedule(engine)))
    with core.locked():
        if command == 'apply' and len(rest) == 1 and rest[0].isdigit():
            return out(core.apply(int(rest[0]), engine))
        if command == 'dismiss' and rest:
            return out(core.dismiss(rest[0], ' '.join(rest[1:]), engine))
    print(__doc__)
    return 2


if __name__ == '__main__':
    raise SystemExit(main())
