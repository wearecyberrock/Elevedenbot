"""assimilis-hes-gmail: bring the owner's bank alerts and receipts from Gmail into HES money.

Root, from assimilis-hes-gmail.timer. Reads the creator's own Google Bridge keys read-only from
the accounts vault (the keys their agent runs already get; the accounts service has no network),
reads Gmail through their Bridge (gmail.messages, or gmail.search + gmail.get on an older script;
it never sends or changes mail), and hands money ops to assimilis-hes, so the link service applies
them as the owner's. Gmail message ids are refs: HES never imports a message twice, even after
the entry is deleted. Bank alerts apply at once; receipts and unclear alerts wait for a confirm.
"""
from datetime import datetime, timedelta, timezone
from contextlib import redirect_stdout
import io
import json
import logging
import os
from pathlib import Path
import sqlite3
import sys
import time
import urllib.request

# python3 -I leaves the script's folder off sys.path
sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1] / 'organelle')]
from hes.money import parse_alert  # noqa: E402

import assimilis_hes  # noqa: E402

log = logging.getLogger('hes-gmail')
STATE = Path('/var/lib/assimilis-controlplane')
MARK = Path('/var/lib/assimilis-hes-gmail/last.json')
QUERY = ('(from:(jncb.com OR ncb.com OR lynk) OR subject:(receipt OR "order confirmation" OR "your order" OR invoice '
         'OR "payment confirmation")) -in:spam -in:trash')
FIRST_DAYS = 30
OVERLAP = 2 * 86400


def bridge_keys(state=STATE):
    """(url, token) the creator saved in Connect -> Google Bridge, or None. Opens the vault read only."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    db = sqlite3.connect('file:%s?mode=ro' % (state / 'accounts.sqlite'), uri=True)
    try:
        row = db.execute('SELECT user_id FROM creator_binding WHERE singleton=1').fetchone()
        if not row:
            return None
        uid, keys = row[0], {}
        aes = AESGCM((state / 'vault.key').read_bytes())
        for provider, cipher in db.execute("SELECT provider, cipher FROM credentials WHERE user_id=? AND provider IN "
                                           "('tool:GOOGLE_BRIDGE_URL', 'tool:GOOGLE_BRIDGE_TOKEN')", (uid,)):
            keys[provider[5:]] = aes.decrypt(cipher[:12], cipher[12:], ('%s:%s' % (uid, provider)).encode()).decode()
    finally:
        db.close()
    url, token = keys.get('GOOGLE_BRIDGE_URL', ''), keys.get('GOOGLE_BRIDGE_TOKEN', '')
    return (url, token) if url.startswith('https://script.google.com/') and token else None


def bridge(url, token, action, args, timeout=90):
    body = json.dumps(dict(token=token, action=action, args=args)).encode()
    request = urllib.request.Request(url, data=body, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        reply = json.loads(response.read().decode())
    if not isinstance(reply, dict):
        raise RuntimeError('Bridge answered something that is not JSON')
    return reply


def _epoch(iso):
    return datetime.fromisoformat(iso.replace('Z', '+00:00')).timestamp()


class IncompleteScan(RuntimeError):
    """The bounded Bridge response cannot safely move the checkpoint."""


def _reply(call, action, args):
    reply = call(action, args)
    if not isinstance(reply, dict) or type(reply.get('ok')) is not bool:
        raise IncompleteScan('Invalid %s response envelope; checkpoint retained' % action)
    if reply['ok'] and 'result' not in reply:
        raise IncompleteScan('Invalid %s response: missing result; checkpoint retained' % action)
    return reply


def _mail_result(result, action, text_field):
    """Reject malformed rows instead of letting ops_for silently discard them."""
    if not isinstance(result, list):
        raise IncompleteScan('Invalid %s result: expected list; checkpoint retained' % action)
    seen = set()
    for m in result:
        valid = isinstance(m, dict)
        if valid:
            valid = all(isinstance(m.get(k), str) for k in ('id', 'thread', 'date', 'from', 'subject', text_field))
        if valid:
            valid = bool(m['id'] and m['thread']) and m['id'] not in seen
        if valid:
            try:
                date = datetime.fromisoformat(m['date'].replace('Z', '+00:00'))
                valid = date.utcoffset() is not None
                date.timestamp()
            except (ValueError, OverflowError, OSError):
                valid = False
        if not valid:
            raise IncompleteScan('Invalid %s message row; checkpoint retained' % action)
        seen.add(m['id'])
    return result


def messages(call, since):
    """Mail since `since` (epoch), rejecting possibly saturated bounded scans.

    This is not pagination or a snapshot guarantee. Legacy scripts still expose
    only each thread's newest message; preserve that compatibility with a note.
    """
    query = QUERY + ' after:' + datetime.fromtimestamp(since - 86400, timezone.utc).strftime('%Y/%m/%d')
    after = datetime.fromtimestamp(since, timezone.utc).isoformat()
    reply = _reply(call, 'gmail.messages', dict(query=query, max=50, after=after))
    modern = reply.get('ok')
    mail = []
    if modern:
        mail = _mail_result(reply['result'], 'gmail.messages', 'body')
        if len(mail) >= 200:
            raise IncompleteScan('gmail.messages reached the 200-message cap; checkpoint retained (no pagination)')
        if len({m['thread'] for m in mail}) >= 50:
            raise IncompleteScan('gmail.messages reached the 50-thread cap; checkpoint retained (no pagination)')
    elif reply.get('error') != 'unknown action':
        raise RuntimeError('Bridge: %s' % str(reply.get('error'))[:200])
    # messages filters by date, hiding scanned threads with no recent messages.
    # Probe the same unfiltered thread search even for a modern Bridge.
    reply = _reply(call, 'gmail.search', dict(query=query, max=50))
    if not reply.get('ok'):
        raise RuntimeError('Bridge: %s' % str(reply.get('error'))[:200])
    threads = _mail_result(reply['result'], 'gmail.search', 'snippet')
    if len(threads) >= 50:
        raise IncompleteScan('gmail.search reached the 50-thread cap; checkpoint retained (no pagination)')
    if modern:
        return mail, True
    out = []
    for m in threads:
        if _epoch(m['date']) < since:
            continue
        full = _reply(call, 'gmail.get', dict(id=m['id']))
        if not full['ok']:
            raise IncompleteScan('gmail.get failed; checkpoint retained')
        if not isinstance(full['result'], dict) or not isinstance(full['result'].get('body'), str):
            raise IncompleteScan('Invalid gmail.get result: expected body string; checkpoint retained')
        out.append(dict(m, body=full['result']['body']))
    return out, False


def ops_for(mail):
    """Money ops with Gmail refs. A store receipt for a card charge the bank already alerted on
    (same amount and currency within a day) is dropped, so one purchase is not logged twice."""
    out = []
    for m in mail:
        try:
            op = parse_alert(m.get('from'), m.get('subject'), m.get('body') or m.get('snippet'), _epoch(m['date']))
        except (KeyError, TypeError, ValueError):
            continue
        if op:
            out.append(dict(op, ref='gmail:' + str(m['id'])))
    bank = [op for op in out if op['confidence'] >= 0.95 and op['direction'] == 'out']
    return [op for op in out if op['method'] != 'online' or not any(
        b['amount'] == op['amount'] and b['currency'] == op['currency'] and abs(b['at'] - op['at']) <= 86400 for b in bank)]


def owner_status():
    """Read readiness through the existing private owner bridge, without importing mail."""
    output = io.StringIO()
    with redirect_stdout(output):
        assimilis_hes.main(['status'], wait=90)
    reply = json.loads(output.getvalue())
    if not isinstance(reply, dict):
        raise RuntimeError('Invalid HES readiness response')
    return reply


def run(keys=bridge_keys, call=bridge, send=assimilis_hes.main, mark=MARK, now=time.time):
    """One scan; move the mark only after validation, saturation checks and every HES batch."""
    found = keys()
    if not found:
        return dict(ok=True, skipped='no Google Bridge saved for the owner')
    ready = owner_status()
    if not ready.get('ok'):
        if ready.get('error') == 'HES is not set up for the owner yet':
            return dict(ok=True, blocked='hes_onboarding_required')
        raise RuntimeError('HES readiness: %s' % str(ready.get('error', 'unknown failure'))[:200])
    url, token = found
    started = now()
    try:
        since = json.loads(mark.read_text())['at'] - OVERLAP
    except (OSError, ValueError, KeyError, TypeError):
        since = started - FIRST_DAYS * 86400
    try:
        mail, full = messages(lambda action, args: call(url, token, action, args), since)
    except IncompleteScan as error:
        return dict(ok=False, blocked='gmail_scan_incomplete', error=str(error))
    ops = ops_for(mail)
    for i in range(0, len(ops), 10):
        if send(['ops', json.dumps(dict(ops=ops[i:i + 10]))]) != 0:
            return dict(ok=False, error='HES did not take the money ops', mail=len(mail), ops=len(ops))
    mark.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    temp = mark.with_suffix('.tmp')
    temp.write_text(json.dumps(dict(at=started)))
    os.chmod(temp, 0o600)
    temp.replace(mark)
    result = dict(ok=True, mail=len(mail), ops=len(ops))
    if not full:
        result['note'] = 'Older Bridge script: only the newest message per thread. Paste the new script to get every alert.'
    return result


def main():
    logging.basicConfig(level=logging.INFO, format='%(name)s %(levelname)s %(message)s')
    try:
        result = run(send=lambda argv: assimilis_hes.main(argv, wait=90))
    except Exception as error:  # a scan failing must not hide why
        log.error('scan failed: %s', str(error)[:300])
        return 1
    log.info('%s', json.dumps(result))
    return 0 if result.get('ok') else 1


if __name__ == '__main__':
    sys.exit(main())
