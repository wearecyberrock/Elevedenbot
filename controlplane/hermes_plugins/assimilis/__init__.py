"""Assimilis memory for the owner's own Hermes (the /assimilis/ main chat, self chat, gateway).

Hermes keeps its built-in notepad (MEMORY.md and USER.md). This provider adds the creator's
Assimilis workspace memory, the same memory their Wha Gwan agent uses, by asking the accounts
service on its root-only socket. It never opens the memory files itself: the accounts service
holds them and is the only writer.

Which memory gets what:
  - Assimilis memory: facts about the creator, their business, people, decisions and standing
    instructions. Recalled every turn (only what matches, plus #always facts); the agent proposes
    new facts in a ```remember block and the creator keeps them on the Wha Gwan Memory page.
  - Hermes notepad (memory tool, target "memory"): how this server and the agent's tools work.
    Stays in Hermes only.
  - Hermes profile (memory tool, target "user"): about the person, so it is also proposed to
    Assimilis memory.

Activate with controlplane/install_owner_memory.sh (memory.provider: assimilis).
"""
from __future__ import annotations

import json
import logging
import os
import socket

from agent.memory_provider import MemoryProvider, RecallStatus, spawn_context_thread

SOCKET = '/run/assimilis-wahgwan-link/memory.sock'
LABEL = 'Assimilis memory'
GLYPH = '◈'
log = logging.getLogger(__name__)

PROMPT = (
    'Assimilis memory: the creator\'s long-term workspace memory, shared with their Wha Gwan agent and WhatsApp line. '
    'Facts the creator confirmed that match their message arrive with it under "What you remember about this '
    'workspace", with their reasons; treat them as true. Headlines of every other kept fact follow under "Also in '
    'memory": the message may not name the fact that matters, so use any that apply.\n'
    'Two memories, one rule. Facts about the creator, their business, people, decisions and standing instructions '
    'go to Assimilis memory: end your reply with\n'
    '```remember\none short fact per line #optional-tag\nwhy: the reason, when it matters\n```\n'
    '(#always for a standing instruction that applies to every reply; if a fact changed, write the new version and it '
    'replaces the old one; facts are kept at once and the creator can forget or undo each one on the '
    'Wha Gwan Memory page). Your built-in memory tool is your own notepad for how this server and your tools work; '
    'what you save there about the person (target "user") is also proposed to Assimilis memory. '
    'Never put keys, tokens or passwords in either memory.'
)


def ask(message, path=SOCKET, timeout=5.0):
    """One request to the accounts service; returns its answer (a dict with ok)."""
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        sock.connect(path)
        sock.sendall(json.dumps(message).encode() + b'\n')
        buffer = b''
        while b'\n' not in buffer:
            chunk = sock.recv(65536)
            if not chunk:
                break
            buffer += chunk
    answer = json.loads(buffer.split(b'\n', 1)[0] or b'{}')
    return answer if isinstance(answer, dict) else {}


class AssimilisMemoryProvider(MemoryProvider):
    def __init__(self, path=SOCKET):
        self.path = path
        self.writes = True
        self.count = 0

    @property
    def name(self):
        return 'assimilis'

    def is_available(self):
        return os.path.exists(self.path)

    def unavailable_reason(self):
        return 'The Assimilis accounts service is not running (no %s).' % self.path

    def initialize(self, session_id, **kwargs):
        # Cron jobs and subagents read memory but never propose to it.
        self.writes = kwargs.get('agent_context', 'primary') == 'primary'

    def system_prompt_block(self):
        return PROMPT

    def prefetch(self, query, *, session_id=''):
        self.count = 0
        try:
            answer = ask(dict(op='recall', text=query), self.path)
        except (OSError, ValueError) as error:
            log.warning('Assimilis memory recall failed: %s', type(error).__name__)
            return ''
        if not answer.get('ok'):
            return ''
        self.count = int(answer.get('count') or 0)
        return answer.get('block') or ''

    def recall_status(self):
        return RecallStatus(provider_label=LABEL, count=self.count, glyph=GLYPH) if self.count else None

    def _later(self, message):
        def run():
            try:
                answer = ask(message, self.path)
                if not answer.get('ok'):
                    log.info('Assimilis memory did not take it: %s', answer.get('error'))
            except (OSError, ValueError) as error:
                log.warning('Assimilis memory write failed: %s', type(error).__name__)
        spawn_context_thread(run, name='assimilis-memory-write').start()

    def sync_turn(self, user_content, assistant_content, *, session_id='', messages=None, turn_author=None):
        if self.writes and '```remember' in (assistant_content or ''):
            self._later(dict(op='learn', text=assistant_content))

    def on_memory_write(self, action, target, content, metadata=None):
        if self.writes and target == 'user' and action in ('add', 'replace', 'patch') and (content or '').strip():
            self._later(dict(op='propose', text=content.strip()[:600], tags=['hermes', 'profile']))

    def get_tool_schemas(self):
        return []


def register(ctx):
    ctx.register_memory_provider(AssimilisMemoryProvider())
