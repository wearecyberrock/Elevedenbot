"""Bring the older memories into Assimilis Memory, the one memory everything reads.

Sources, each kept where it does its best work (docs/ASSIMILIS_MEMORY.md):
  eden-memory     the old ElevEden bot's Eden memory (hermes/MEMORY.md): operator profile, platform facts,
                  learned procedures. Imported as facts.
  hermes-user     Hermes's profile of the person (~/.hermes/memories/USER.md). Imported as facts.
  hermes-notepad  Hermes's notepad about this server and its tools (~/.hermes/memories/MEMORY.md). It stays in
                  Hermes; imported only with --include-notepad.
  angel-memory    the agents' shared conventions on the Angel board (board.json "memory"). It stays on Angel;
                  imported only with --include-angel.

Usage (root, because the memory socket is root-only):
  memory_unify.py --eden <old bot>/hermes/MEMORY.md --hermes-home ~/.hermes [--include-notepad] [--angel-board <board.json>]
  ... add --apply to send the facts; without it, a dry run prints them.

Facts go through the accounts service's memory socket (op "import"), so the service stays the only writer.
Each fact is recorded with its source, can be forgotten or undone, and an identical fact is merged, never
duplicated, so a rerun is safe. Lines that look like keys, tokens or passwords are refused by the service.
"""
from __future__ import annotations

import argparse
import json
import re
import socket
import sys
from pathlib import Path

SOCKET = '/run/assimilis-wahgwan-link/memory.sock'
HERMES_DELIMITER = '\n§\n'
MIN_CHARS, MAX_CHARS = 12, 600


def _clean(line: str) -> str:
    line = re.sub(r'^\s*(?:[-*+]|\d+[.)])\s+', '', line)
    line = re.sub(r'\*\*|__|`', '', line)
    return ' '.join(line.split())


def _tag(heading: str) -> str:
    slug = re.sub(r'[^a-z0-9]+', '-', heading.lower()).strip('-')
    return slug[:24].strip('-')


def facts_from_markdown(text: str, source: str):
    """Bullet and numbered lines become facts, tagged with their section. Headings, tables and code are skipped."""
    facts, section, in_code = [], '', False
    for raw in text.splitlines():
        stripped = raw.strip()
        if stripped.startswith('```'):
            in_code = not in_code
            continue
        if in_code or not stripped or stripped.startswith('|'):
            continue
        if stripped.startswith('#'):
            section = _tag(stripped.lstrip('#'))
            continue
        if not re.match(r'^(?:[-*+]|\d+[.)])\s+', stripped):
            continue
        fact = _clean(stripped)
        if MIN_CHARS <= len(fact):
            facts.append(dict(source=source, text=fact[:MAX_CHARS], tags=[section] if section else []))
    return facts


def facts_from_hermes(text: str, source: str):
    """Hermes keeps one entry per block, separated by a line holding only §."""
    facts = []
    for entry in text.split(HERMES_DELIMITER):
        fact = ' '.join(entry.split())
        if MIN_CHARS <= len(fact):
            facts.append(dict(source=source, text=fact[:MAX_CHARS], tags=[]))
    return facts


def facts_from_angel(board: dict):
    facts = []
    for item in board.get('memory') or []:
        text = item.get('text') if isinstance(item, dict) else item
        if isinstance(text, str) and MIN_CHARS <= len(text.strip()):
            facts.append(dict(source='angel-memory', text=' '.join(text.split())[:MAX_CHARS], tags=['agents']))
    return facts


def gather(*, eden=None, hermes_home=None, include_notepad=False, angel_board=None):
    facts = []
    if eden and Path(eden).is_file():
        facts += facts_from_markdown(Path(eden).read_text(encoding='utf-8'), 'eden-memory')
    if hermes_home:
        memories = Path(hermes_home) / 'memories'
        if (memories / 'USER.md').is_file():
            facts += facts_from_hermes((memories / 'USER.md').read_text(encoding='utf-8'), 'hermes-user')
        if include_notepad and (memories / 'MEMORY.md').is_file():
            facts += facts_from_hermes((memories / 'MEMORY.md').read_text(encoding='utf-8'), 'hermes-notepad')
    if angel_board and Path(angel_board).is_file():
        facts += facts_from_angel(json.loads(Path(angel_board).read_text(encoding='utf-8')))
    # The same sentence from two sources is one fact.
    seen, unique = set(), []
    for fact in facts:
        key = fact['text'].lower()
        if key not in seen:
            seen.add(key)
            unique.append(fact)
    return unique


def send(fact, socket_path=SOCKET):
    request = dict(op='import', source=fact['source'], text=fact['text'], tags=fact['tags'])
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.settimeout(15)
        sock.connect(str(socket_path))
        sock.sendall(json.dumps(request).encode() + b'\n')
        buffer = b''
        while b'\n' not in buffer:
            chunk = sock.recv(65536)
            if not chunk:
                break
            buffer += chunk
    return json.loads(buffer.split(b'\n', 1)[0] or b'{}')


def apply(facts, socket_path=SOCKET):
    result = dict(sent=len(facts), kept=0, refused=[])
    for fact in facts:
        answer = send(fact, socket_path)
        if answer.get('ok'):
            result['kept'] += 1
        else:
            result['refused'].append(dict(text=fact['text'][:80], error=answer.get('error')))
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--eden', help="the old bot's hermes/MEMORY.md")
    parser.add_argument('--hermes-home', help='the Hermes home folder (holds memories/USER.md and MEMORY.md)')
    parser.add_argument('--include-notepad', action='store_true', help="also import Hermes's notepad about the server")
    parser.add_argument('--angel-board', help="the Angel board.json, to import the agents' shared conventions")
    parser.add_argument('--socket', default=SOCKET)
    parser.add_argument('--apply', action='store_true', help='send the facts; without it, a dry run')
    args = parser.parse_args(argv)
    facts = gather(eden=args.eden, hermes_home=args.hermes_home, include_notepad=args.include_notepad,
                   angel_board=args.angel_board)
    if not args.apply:
        counts = {}
        for fact in facts:
            counts[fact['source']] = counts.get(fact['source'], 0) + 1
        print(json.dumps(dict(dry_run=True, facts=len(facts), by_source=counts, sample=[f['text'][:100] for f in facts[:10]]), indent=1))
        return 0
    print(json.dumps(apply(facts, args.socket)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
