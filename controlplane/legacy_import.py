"""Copy a legacy ElevEden bot (chats, contacts, playbooks, lessons, business bots) into Wha Gwan client workspaces.

Operator steps, so the reading user and the hub owner stay separate:
  archive        (root)              legacy_import.py archive --source <old bot dir> --out <archive.tar.gz> [--include-sessions]
  extract        (root)              legacy_import.py extract --source <old bot dir> --out <bundle.json>
  apply          (assimilis-account) legacy_import.py apply --bundle <bundle.json> --tenant burmonte --label BURMONTE [--apply]
  apply-instance (assimilis-account) legacy_import.py apply-instance --bundle <bundle.json> --instance <id> --tenant <t> --label <L> [--apply]
archive keeps every data file of the old bot (checksummed, mode 600) so nothing is lost even where Assimilis has no
place for it yet. Extract only reads. Apply is a dry run unless --apply is given, and a rerun stores nothing twice.
Extra knowledge (examples, hunt-mode playbook, system prompt) and pending lessons arrive as a playbook draft to review,
never as the live playbook. WhatsApp sessions and the legacy files themselves are never changed.
"""
import argparse
import hashlib
import io
import json
import os
import tarfile
import time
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


# What the old bot keeps on disk. Sessions (WhatsApp logins) are excluded unless asked for.
ARCHIVE_ITEMS = ('chat_memory.json', 'contacts.json', 'data', 'knowledge', 'prompts', 'hermes', 'media_store',
                 'scores.sqlite', 'usage.json', 'evolution.json', 'error_log.json', 'ignored_chats.json',
                 'variant_assignments.json', 'devices.json', 'angel/board.json', 'config')
SESSION_ITEMS = ('sessions', 'sessions_backup', '.wwebjs_auth')
REVIEW_FILES = (('knowledge', 'examples.md', 'Examples from the old bot'),
                ('knowledge', 'hunt_mode_playbook.md', 'Hunt-mode playbook from the old bot'),
                ('prompts', 'system_prompt.txt', 'System prompt from the old bot'))


def _chat_entries(history, *, instance):
    out = []
    for m in history:
        if not isinstance(m, dict):
            continue
        if instance:
            text, at = str(m.get('text') or '').strip(), m.get('at')
            role = 'staff' if m.get('sender') == 'staff' else ('bot' if m.get('role') == 'assistant' else 'customer')
        else:
            text, at, role = _text(m), m.get('time'), _role(m)
        if text and isinstance(at, (int, float)):
            out.append(dict(role=role, text=text, at=_seconds(at)))
    return out


def _conversations(chats, names, *, instance=False):
    conversations, skipped = [], 0
    for chat_id, history in chats.items():
        local, _, kind = str(chat_id).partition('@')
        if kind not in ('lid', 'c.us') or not re.fullmatch(r'[0-9]{5,20}', local) or not isinstance(history, list):
            skipped += 1
            continue
        name, number = names(chat_id, local)
        digits = re.sub(r'\D', '', str(number or (local if kind == 'c.us' else '')))
        phone = bool(re.fullmatch(r'[1-9][0-9]{7,14}', digits))
        entries = _chat_entries(history, instance=instance)
        if entries:
            conversations.append(dict(conversation_id='wa:+' + digits if phone else 'wa-lid:' + local,
                                      address='+' + digits if phone else 'lid:' + local,
                                      name=str(name or '').strip()[:120] or None, entries=entries))
    return conversations, skipped


def _instances(source):
    root, found = Path(source) / 'data' / 'instances', []
    if not root.is_dir():
        return found
    for folder in sorted(root.iterdir()):
        config_file = folder / 'config.json'
        if not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,47}', folder.name) or not config_file.is_file():
            continue
        config = json.loads(config_file.read_text(encoding='utf-8'))
        state_file = folder / 'state.json'
        state = json.loads(state_file.read_text(encoding='utf-8')) if state_file.is_file() else {}
        profiles = state.get('profiles') or {}
        names = lambda chat_id, local: ((profiles.get(chat_id) or {}).get('name'), None)
        conversations, skipped = _conversations(state.get('chats') or {}, names, instance=True)
        found.append(dict(id=folder.name, label=str(config.get('label') or folder.name)[:80],
                          playbook=str(config.get('playbook') or '')[:65536],
                          conversations=conversations, skipped_groups=skipped))
    return found


def archive(source, out, *, include_sessions=False):
    """Pack every data file of the old bot into one private archive with a checksum manifest. Reads only."""
    source = Path(source)
    items = ARCHIVE_ITEMS + (SESSION_ITEMS if include_sessions else ())
    manifest, files = [], []
    for item in items:
        path = source / item
        if path.is_file():
            files.append(path)
        elif path.is_dir():
            files.extend(p for p in sorted(path.rglob('*')) if p.is_file() and not p.is_symlink())
    fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'wb') as raw, tarfile.open(fileobj=raw, mode='w:gz') as tar:
        for path in files:
            rel = path.relative_to(source).as_posix()
            data = path.read_bytes()
            manifest.append(dict(path=rel, bytes=len(data), sha256=hashlib.sha256(data).hexdigest()))
            info = tarfile.TarInfo('legacy-bot/' + rel); info.size = len(data); info.mode = 0o600; info.mtime = int(path.stat().st_mtime)
            tar.addfile(info, io.BytesIO(data))
        body = json.dumps(dict(format='eleveden-legacy-archive-v1', created_at=int(time.time()),
                               sessions_included=include_sessions, files=manifest), indent=1).encode()
        info = tarfile.TarInfo('legacy-bot/MANIFEST.json'); info.size = len(body); info.mode = 0o600; info.mtime = int(time.time())
        tar.addfile(info, io.BytesIO(body))
    return dict(files=len(manifest), bytes=sum(f['bytes'] for f in manifest), sessions_included=include_sessions)


def extract(source):
    source = Path(source)
    read = lambda name: json.loads((source / name).read_text(encoding='utf-8'))
    knowledge = lambda name: (source / 'knowledge' / name).read_text(encoding='utf-8').strip() if (source / 'knowledge' / name).is_file() else ''
    chats, contacts = read('chat_memory.json'), read('contacts.json')
    playbook = knowledge('playbook.md')
    if knowledge('business.md'):
        playbook += '\n\n# Business facts\n\n' + knowledge('business.md')
    review = []
    for folder, name, title in REVIEW_FILES:
        path = source / folder / name
        if path.is_file() and path.read_text(encoding='utf-8').strip():
            review.append('# ' + title + '\n\n' + path.read_text(encoding='utf-8').strip())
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
                review_notes='\n\n'.join(review)[:65536], conversations=conversations, skipped_groups=skipped,
                instances=_instances(source))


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
    review = ''
    if bundle.get('pending_lessons'):
        review += '\n\n# Lessons from the old bot (review before approving)\n\n' + bundle['pending_lessons']
    if bundle.get('review_notes'):
        review += '\n\n' + bundle['review_notes']
    draft = bool(review) and config['playbook_version'] == config['approved_version'] == 1
    if draft:
        hub.propose_playbook(actor, bot['id'], dict(revision=config['revision'], playbook=(bundle['playbook'] + review)[:65536]))
    result = dict(account_id=account['id'], bot_id=bot['id'], draft_created=draft, messages_stored=0, messages_duplicate=0,
                  conversations=len(bundle['conversations']), skipped_groups=bundle.get('skipped_groups', 0))
    for chat in bundle['conversations']:
        counts = hub.import_history(actor, account_id=account['id'], bot_id=bot['id'], conversation_id=chat['conversation_id'],
                                    address=chat['address'], name=chat['name'], entries=chat['entries'])
        result['messages_stored'] += counts['stored']
        result['messages_duplicate'] += counts['duplicates']
    return result


def apply_instance(bundle, hub_root, *, instance, tenant, label):
    """Import one of the old bot's business bots (its playbook and chats) into its own client workspace."""
    found = next((i for i in bundle.get('instances') or [] if i['id'] == instance), None)
    if found is None:
        raise ValueError('No business bot with that id in the bundle')
    sub_bundle = dict(format='wahgwan-legacy-bundle-v1', playbook=found['playbook'], pending_lessons='', review_notes='',
                      conversations=found['conversations'], skipped_groups=found.get('skipped_groups', 0))
    return apply(sub_bundle, hub_root, tenant=tenant, label=label)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest='command', required=True)
    take = commands.add_parser('extract'); take.add_argument('--source', required=True); take.add_argument('--out', required=True)
    put = commands.add_parser('apply'); put.add_argument('--bundle', required=True); put.add_argument('--tenant', required=True)
    put.add_argument('--label', required=True); put.add_argument('--apply', action='store_true')
    pack = commands.add_parser('archive'); pack.add_argument('--source', required=True); pack.add_argument('--out', required=True)
    pack.add_argument('--include-sessions', action='store_true')
    one = commands.add_parser('apply-instance'); one.add_argument('--bundle', required=True); one.add_argument('--instance', required=True)
    one.add_argument('--tenant', required=True); one.add_argument('--label', required=True); one.add_argument('--apply', action='store_true')
    args = parser.parse_args(argv)
    if args.command == 'archive':
        print(json.dumps(archive(args.source, args.out, include_sessions=args.include_sessions)))
        return 0
    if args.command == 'extract':
        bundle = extract(args.source)
        fd = os.open(args.out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as out:
            json.dump(bundle, out)
        print(json.dumps(dict(conversations=len(bundle['conversations']), messages=sum(len(c['entries']) for c in bundle['conversations']),
                              skipped_groups=bundle['skipped_groups'], playbook_chars=len(bundle['playbook']),
                              pending_lessons=bool(bundle['pending_lessons']), review_notes=bool(bundle.get('review_notes')),
                              business_bots=[dict(id=i['id'], label=i['label'], conversations=len(i['conversations']))
                                             for i in bundle.get('instances') or []])))
        return 0
    bundle = json.loads(Path(args.bundle).read_text(encoding='utf-8'))
    if not re.fullmatch(r'[a-z0-9-]{2,40}', args.tenant):
        raise SystemExit('Tenant must be a short lowercase id')
    if args.command == 'apply-instance':
        found = next((i for i in bundle.get('instances') or [] if i['id'] == args.instance), None)
        if found is None:
            raise SystemExit('No business bot with that id in the bundle')
        if not args.apply:
            print(json.dumps(dict(dry_run=True, instance=args.instance, tenant=args.tenant, conversations=len(found['conversations']),
                                  messages=sum(len(c['entries']) for c in found['conversations']))))
            return 0
        print(json.dumps(apply_instance(bundle, STATE / 'wahgwan', instance=args.instance, tenant=args.tenant, label=args.label)))
        return 0
    if not args.apply:
        print(json.dumps(dict(dry_run=True, tenant=args.tenant, conversations=len(bundle['conversations']),
                              messages=sum(len(c['entries']) for c in bundle['conversations']))))
        return 0
    print(json.dumps(apply(bundle, STATE / 'wahgwan', tenant=args.tenant, label=args.label)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
