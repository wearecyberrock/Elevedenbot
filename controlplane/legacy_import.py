"""Copy a legacy ElevEden bot (chats, contacts, playbook, pending lessons) into a Wha Gwan client workspace.

Two operator steps, so the reading user and the hub owner stay separate:
  extract  (root)               legacy_import.py extract --source <old bot dir> --out <bundle.json>
  apply    (assimilis-account)  legacy_import.py apply --bundle <bundle.json> --tenant burmonte --label BURMONTE [--apply]
Extract only reads. Apply is a dry run unless --apply is given, and a rerun stores nothing twice.
WhatsApp sessions and the legacy files themselves are never touched.
"""
import argparse
import json
import os
from pathlib import Path
import re
import sys

STATE = Path('/var/lib/assimilis-controlplane')
IMPORTER = 'legacy-import'


def _text(message):
    return '\n'.join(str(part.get('text') or '') for part in message.get('parts') or [] if isinstance(part, dict)).strip()


def _role(message):
    if message.get('role') == 'model':
        return 'bot'
    # Messages typed on the business phone itself were people, not the customer.
    return 'staff' if message.get('sender') in ('staff', 'business_unknown') else 'customer'


def _seconds(value):
    value = float(value)
    return value / 1000 if value > 10**11 else value


def extract(source):
    source = Path(source)
    read = lambda name: json.loads((source / name).read_text(encoding='utf-8'))
    knowledge = lambda name: (source / 'knowledge' / name).read_text(encoding='utf-8').strip() if (source / 'knowledge' / name).is_file() else ''
    chats, contacts = read('chat_memory.json'), read('contacts.json')
    playbook = knowledge('playbook.md')
    if knowledge('business.md'):
        playbook += '\n\n# Business facts\n\n' + knowledge('business.md')
    conversations, skipped = [], 0
    for chat_id, history in chats.items():
        local, _, kind = str(chat_id).partition('@')
        if kind not in ('lid', 'c.us') or not re.fullmatch(r'[0-9]{5,20}', local) or not isinstance(history, list):
            skipped += 1
            continue
        contact = contacts.get(local) or {}
        digits = re.sub(r'\D', '', str(contact.get('number') or (local if kind == 'c.us' else '')))
        phone = bool(re.fullmatch(r'[1-9][0-9]{7,14}', digits))
        entries = [dict(role=_role(m), text=_text(m), at=_seconds(m['time'])) for m in history
                   if isinstance(m, dict) and _text(m) and isinstance(m.get('time'), (int, float))]
        if entries:
            conversations.append(dict(conversation_id='wa:+' + digits if phone else 'wa-lid:' + local,
                                      address='+' + digits if phone else 'lid:' + local,
                                      name=str(contact.get('name') or '').strip()[:120] or None, entries=entries))
    return dict(format='wahgwan-legacy-bundle-v1', playbook=playbook[:65536], pending_lessons=knowledge('pending_lessons.md'),
                conversations=conversations, skipped_groups=skipped)


def apply(bundle, hub_root, *, tenant, label):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'organelle/channels/wahgwan'))
    from hub import HubStore
    if bundle.get('format') != 'wahgwan-legacy-bundle-v1':
        raise ValueError('Unknown bundle format')
    actor = {'id': IMPORTER}
    # The importer acts inside exactly one business scope and nowhere else.
    hub = HubStore(Path(hub_root), {IMPORTER: dict(id=IMPORTER, role='client', tenant_id=tenant, enabled=True)}.get)
    account_label = label + ' WhatsApp (old bot line)'
    account = next((a for a in hub.accounts(actor) if a['label'] == account_label), None) or \
        hub.create_account(actor, dict(label=account_label, channel='whatsapp', connection_mode='qr'))
    bot = next((b for b in hub.bots(actor) if b['label'] == label and b['account_id'] == account['id']), None) or \
        hub.create_bot(actor, dict(label=label, account_id=account['id'], playbook=bundle['playbook']))
    config = hub.bot_config(actor, bot['id'])
    draft = bool(bundle.get('pending_lessons')) and config['playbook_version'] == config['approved_version'] == 1
    if draft:
        hub.propose_playbook(actor, bot['id'], dict(revision=config['revision'], playbook=(
            bundle['playbook'] + '\n\n# Lessons from the old bot (review before approving)\n\n' + bundle['pending_lessons'])[:65536]))
    result = dict(account_id=account['id'], bot_id=bot['id'], draft_created=draft, messages_stored=0, messages_duplicate=0,
                  conversations=len(bundle['conversations']), skipped_groups=bundle.get('skipped_groups', 0))
    for chat in bundle['conversations']:
        counts = hub.import_history(actor, account_id=account['id'], bot_id=bot['id'], conversation_id=chat['conversation_id'],
                                    address=chat['address'], name=chat['name'], entries=chat['entries'])
        result['messages_stored'] += counts['stored']
        result['messages_duplicate'] += counts['duplicates']
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest='command', required=True)
    take = commands.add_parser('extract'); take.add_argument('--source', required=True); take.add_argument('--out', required=True)
    put = commands.add_parser('apply'); put.add_argument('--bundle', required=True); put.add_argument('--tenant', required=True)
    put.add_argument('--label', required=True); put.add_argument('--apply', action='store_true')
    args = parser.parse_args(argv)
    if args.command == 'extract':
        bundle = extract(args.source)
        fd = os.open(args.out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as out:
            json.dump(bundle, out)
        print(json.dumps(dict(conversations=len(bundle['conversations']), messages=sum(len(c['entries']) for c in bundle['conversations']),
                              skipped_groups=bundle['skipped_groups'], playbook_chars=len(bundle['playbook']),
                              pending_lessons=bool(bundle['pending_lessons']))))
        return 0
    bundle = json.loads(Path(args.bundle).read_text(encoding='utf-8'))
    if not re.fullmatch(r'[a-z0-9-]{2,40}', args.tenant):
        raise SystemExit('Tenant must be a short lowercase id')
    if not args.apply:
        print(json.dumps(dict(dry_run=True, tenant=args.tenant, conversations=len(bundle['conversations']),
                              messages=sum(len(c['entries']) for c in bundle['conversations']))))
        return 0
    print(json.dumps(apply(bundle, STATE / 'wahgwan', tenant=args.tenant, label=args.label)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
