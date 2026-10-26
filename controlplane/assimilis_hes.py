"""assimilis-hes: the owner's agents read or update the owner's HES life stats.

  assimilis-hes status
  assimilis-hes ops '{"ops":[{"op":"log_event","module":"pushups","quantity":20}]}'

Root only (the request goes through the owner agent bridge's private spool).
Waits for the result and prints it as JSON; exit 0 only when HES took it.
"""
import argparse
import json
import os
from pathlib import Path
import sys
import time
import uuid

SPOOL = Path('/var/lib/assimilis-owner-agent/outbox')


def main(argv=None, spool=SPOOL, wait=60):
    parser = argparse.ArgumentParser(prog='assimilis-hes', description=__doc__.splitlines()[0])
    parser.add_argument('action', choices=('status', 'ops'))
    parser.add_argument('payload', nargs='?', help='for ops: JSON {"ops":[...]} (see organelle/hes/README.md)')
    args = parser.parse_args(argv)
    request = dict(kind='hes', action=args.action)
    if args.action == 'ops':
        try:
            payload = json.loads(args.payload or '')
        except ValueError:
            parser.error('ops needs a JSON object like {"ops":[...]}')
        if not isinstance(payload, dict) or not isinstance(payload.get('ops'), list) or not payload['ops']:
            parser.error('ops needs a JSON object like {"ops":[...]}')
        request['ops'] = payload['ops'][:10]
    name = uuid.uuid4().hex
    spool.mkdir(mode=0o700, parents=True, exist_ok=True)
    temp = spool / (name + '.tmp')
    temp.write_text(json.dumps(request))
    os.chmod(temp, 0o600)
    temp.rename(spool / (name + '.json'))
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline:
        result = spool / (name + '.result')
        if result.exists():
            print(result.read_text())
            return 0 if json.loads(result.read_text()).get('ok') else 1
        time.sleep(0.5)
    print(json.dumps(dict(ok=False, error='no answer from the owner agent bridge; is assimilis-owner-agent running?')))
    return 2


if __name__ == '__main__':
    sys.exit(main())
