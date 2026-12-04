"""assimilis-send: the owner's agents send a WhatsApp text or picture from the owner's linked line.

  assimilis-send --to +18765550000 --text "Good morning!" [--image photo.jpg]
  assimilis-send --to "group:Corrville" --text "Monthly report" --image report.pdf

Root only (the request goes through the owner agent bridge's private spool).
Waits for the result and prints it as JSON; exit 0 only when WhatsApp took it.
"""
import argparse
import base64
import json
import mimetypes
import os
from pathlib import Path
import sys
import time
import uuid

SPOOL = Path('/var/lib/assimilis-owner-agent/outbox')


def main(argv=None, spool=SPOOL, wait=120):
    parser = argparse.ArgumentParser(prog='assimilis-send', description=__doc__.splitlines()[0])
    parser.add_argument('--to', required=True, help='+country code and number, me, or "group:<group name>"')
    parser.add_argument('--from', '--from-line', '--line', dest='from_line', help='sender phone number or account ID')
    parser.add_argument('--text', default='')
    parser.add_argument('--image', help='picture, video, audio or document to attach (up to 16 MB)')
    args = parser.parse_args(argv)
    request = dict(to=args.to, text=args.text, image=None)
    if args.from_line:
        request['from'] = args.from_line
    if args.image:
        path = Path(args.image)
        if path.stat().st_size > 16 * 1024 * 1024:
            parser.error('attachment over 16 MB')
        request['image'] = dict(mimetype=mimetypes.guess_type(path.name)[0] or 'application/octet-stream',
                                data=base64.b64encode(path.read_bytes()).decode(), filename=path.name)
    if not request['text'] and not request['image']:
        parser.error('give --text, --image or both')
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
