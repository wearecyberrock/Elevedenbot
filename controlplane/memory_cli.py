#!/usr/bin/env python3
"""Assimilis Memory CLI.

Direct command-line interface to Assimilis Workspace Memory over /run/assimilis-wahgwan-link/memory.sock.
Never bypasses the cognitive trace or the Vigil trust model.
"""
import argparse
import json
import socket
import sys

SOCKET_PATH = '/run/assimilis-wahgwan-link/memory.sock'


def ask_sock(msg, timeout=10.0):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.settimeout(timeout)
        s.connect(SOCKET_PATH)
        s.sendall(json.dumps(msg).encode() + b'\n')
        buf = b''
        while b'\n' not in buf:
            chunk = s.recv(65536)
            if not chunk:
                break
            buf += chunk
        line = buf.split(b'\n', 1)[0]
        return json.loads(line.decode('utf-8')) if line else {'ok': False, 'error': 'empty response'}


def cmd_facts(args):
    res = ask_sock({'op': 'facts'})
    if not res.get('ok'):
        print(f"Error: {res.get('error', 'unknown error')}", file=sys.stderr)
        return 1
    facts = res.get('facts', [])
    print(f"Assimilis Memory ({len(facts)} active facts):")
    for f in facts:
        tags = ' '.join(f'#{t}' for t in (f.get('tags') or []))
        why = f" (why: {f['why']})" if f.get('why') else ''
        print(f"[{f['id']}] {f['content']}{why} {tags}".strip())
    return 0


def cmd_recall(args):
    text = ' '.join(args.query)
    res = ask_sock({'op': 'recall', 'text': text})
    if not res.get('ok'):
        print(f"Error: {res.get('error', 'unknown error')}", file=sys.stderr)
        return 1
    steps = res.get('steps', [])
    if steps:
        print("Cognitive Trace:")
        for s in steps:
            print(f"  [{s.get('stage', 'step')}] {s.get('message')}")
        print()
    block = res.get('block', '')
    if block:
        print(block)
    else:
        print("No matching memories recalled.")
    return 0


def cmd_learn(args):
    text = args.text
    if args.file:
        with open(args.file, 'r', encoding='utf-8') as fh:
            text = fh.read()
    if not text:
        print("Error: provide text or --file containing ```remember blocks", file=sys.stderr)
        return 1
    res = ask_sock({'op': 'learn', 'text': text})
    if not res.get('ok'):
        print(f"Error: {res.get('error', 'unknown error')}", file=sys.stderr)
        return 1
    steps = res.get('steps', [])
    for s in steps:
        print(f"[{s.get('stage', 'step')}] {s.get('message')}")
    return 0


def cmd_propose(args):
    fact = args.fact
    tags = [t.lstrip('#') for t in args.tag] if args.tag else []
    if args.always and 'always' not in tags:
        tags.append('always')
    block = f"```remember\n- {fact}"
    if tags:
        block += " " + " ".join(f"#{t}" for t in tags)
    block += "\n"
    if args.why:
        block += f"why: {args.why}\n"
    block += "```"
    res = ask_sock({'op': 'learn', 'text': block})
    if not res.get('ok'):
        print(f"Error: {res.get('error', 'unknown error')}", file=sys.stderr)
        return 1
    steps = res.get('steps', [])
    for s in steps:
        print(f"[{s.get('stage', 'step')}] {s.get('message')}")
    return 0


def main():
    parser = argparse.ArgumentParser(description="Assimilis Memory CLI")
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_facts = sub.add_parser('facts', help='List all kept facts in Assimilis memory')
    p_facts.set_defaults(func=cmd_facts)

    p_recall = sub.add_parser('recall', help='Recall facts matching a query and show cognitive steps')
    p_recall.add_argument('query', nargs='+', help='Query text')
    p_recall.set_defaults(func=cmd_recall)

    p_learn = sub.add_parser('learn', help='Learn facts from text containing ```remember blocks')
    p_learn.add_argument('text', nargs='?', default='', help='Text containing ```remember blocks')
    p_learn.add_argument('-f', '--file', help='Read from file')
    p_learn.set_defaults(func=cmd_learn)

    p_add = sub.add_parser('add', help='Add a new fact through the assimilation pipeline')
    p_add.add_argument('fact', help='Fact content')
    p_add.add_argument('--why', default='', help='Reason for the fact')
    p_add.add_argument('--tag', action='append', help='Tag (can repeat)')
    p_add.add_argument('--always', action='store_true', help='Pin with #always')
    p_add.set_defaults(func=cmd_propose)

    args = parser.parse_args()
    return args.func(args)


if __name__ == '__main__':
    sys.exit(main() or 0)
