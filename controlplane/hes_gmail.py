"""assimilis-hes-gmail: bring the owner's bank alerts and receipts from Gmail into HES money.

Root, from assimilis-hes-gmail.timer. Reads the creator's own Google Bridge keys read-only from
the accounts vault (the keys their agent runs already get; the accounts service has no network),
reads Gmail through their Bridge (gmail.messages, or gmail.search + gmail.get on an older script;
it never sends or changes mail), and hands money ops to assimilis-hes, so the link service applies
them as the owner's. Gmail message ids are refs: HES never imports a message twice, even after
the entry is deleted. Bank alerts apply at once; receipts and unclear alerts wait for a confirm.
"""
from datetime import datetime, timedelta, timezone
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


def messages(call, since):
    """Mail since `since` (epoch). Prefers gmail.messages; an older Bridge script only shows each thread's newest."""
    query = QUERY + ' after:' + datetime.fromtimestamp(since - 86400, timezone.utc).strftime('%Y/%m/%d')
    after = datetime.fromtimestamp(since, timezone.utc).isoformat()
    reply = call('gmail.messages', dict(query=query, max=50, after=after))
    if reply.get('ok'):
        return reply['result'], True
    if reply.get('error') != 'unknown action':
        raise RuntimeError('Bridge: %s' % str(reply.get('error'))[:200])
    reply = call('gmail.search', dict(query=query, max=50))
    if not reply.get('ok'):
        raise RuntimeError('Bridge: %s' % str(reply.get('error'))[:200])
    out = []
    for m in reply['result']:
        if _epoch(m['date']) < since:
            continue
        full = call('gmail.get', dict(id=m['id']))
        if full.get('ok'):
            out.append(dict(m, body=full['result'].get('body', '')))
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


def run(keys=bridge_keys, call=bridge, send=assimilis_hes.main, mark=MARK, now=time.time):
    """One scan. Returns a summary dict; the mark only moves forward when HES took every batch."""
    found = keys()
    if not found:
        return dict(ok=True, skipped='no Google Bridge saved for the owner')
    url, token = found
    started = now()
    try:
        since = json.loads(mark.read_text())['at'] - OVERLAP
    except (OSError, ValueError, KeyError, TypeError):
        since = started - FIRST_DAYS * 86400
    mail, full = messages(lambda action, args: call(url, token, action, args), since)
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
