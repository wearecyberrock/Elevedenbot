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
  - The person's notes (the assimilis-memory/ vault their Obsidian, Notes and Syncthing edit): passages
    matching the message are recalled with it (controlplane/notes_recall.py). Recalled, never kept as facts.
  - The note language (controlplane/note_language.py) in the person's message: remember(...) is kept at once,
    due(...) goes onto the HES calendar, plan/reason/quiz become instructions for the reply, private(...)
    parts never reach memory, and compact(when, how) tells Hermes's summariser what to keep.

Activate with controlplane/install_owner_memory.sh (memory.provider: assimilis).
"""
from __future__ import annotations

import json
import logging
import os
import re
import socket
import sys
from pathlib import Path

from agent.memory_provider import MemoryProvider, RecallStatus, spawn_context_thread

SOCKET = '/run/assimilis-wahgwan-link/memory.sock'
LABEL = 'Assimilis memory'
GLYPH = '◈'
log = logging.getLogger(__name__)
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))  # controlplane/, for notes_recall
try:
    import notes_recall
except Exception as error:  # notes are optional; facts still work
    notes_recall = None
    log.warning('Assimilis notes recall unavailable: %s', type(error).__name__)
try:
    import note_language
    import notes_directives
except Exception as error:  # the note language is optional; facts still work
    note_language = notes_directives = None
    log.warning('Assimilis note language unavailable: %s', type(error).__name__)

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
    'Never put keys, tokens or passwords in either memory.\n'
    'Passages from the creator\'s own notes (school notes and the rest of their vault) that match the message arrive '
    'under "From your notes"; use them and say which note when it helps. They are notes, not confirmed facts.\n'
    'The creator may write note-language calls such as remember(...), private(...), plan(...), reason(...), quiz(...), '
    'due(date, what) or compact(when, how) in a message; what each one asks of you arrives with the message.'
)


def _via_assimilis_server(message, timeout=8.0):
    """Without the accounts service (a PC, a fresh server), the Assimilis server holds the same memory
    (server/api/memory_hub.py): in-process when Hermes runs inside it, else over its loopback door."""
    try:
        from api import memory_hub  # Hermes running inside the Assimilis server
        return memory_hub.owner_memory(message)
    except ImportError:
        pass
    import urllib.request
    url = os.environ.get('ASSIMILIS_HUB_URL') or 'http://127.0.0.1:%s/api/public/agents/hub' % (
        os.environ.get('HERMES_WEBUI_PORT') or os.environ.get('PORT') or '8787')
    key = os.environ.get('ASSIMILIS_PROVIDER_KEY', '')
    req = urllib.request.Request(url, data=json.dumps(dict(op='owner_memory', message=message)).encode(), method='POST',
                                 headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key,
                                          'X-Assimilis-Hub-Agent': 'hermes'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        answer = json.loads(r.read().decode() or '{}')
    return answer if isinstance(answer, dict) else {}


def ask(message, path=SOCKET, timeout=5.0):
    """One request to the accounts service; returns its answer (a dict with ok)."""
    if not os.path.exists(path):
        return _via_assimilis_server(message, timeout=timeout)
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
    def __init__(self, path=SOCKET, notes=None):
        self.path = path
        self.writes = True
        self.count = 0
        self.notes_count = 0
        self.notes = notes if notes is not None else (notes_recall.NotesRecall() if notes_recall else None)
        self.private = []       # what the person marked private() in the message being answered
        self.send_hes = notes_directives.send_hes if notes_directives else None

    @property
    def name(self):
        return 'assimilis'

    def is_available(self):
        # The accounts service's socket (VPS), or the Assimilis server's own memory (server/api/memory_hub.py).
        if os.path.exists(self.path):
            return True
        try:
            from api import memory_hub  # noqa: F401  (Hermes inside the Assimilis server)
            return True
        except ImportError:
            return bool(os.environ.get('ASSIMILIS_HUB_URL') or os.environ.get('HERMES_WEBUI_PORT'))

    def unavailable_reason(self):
        return 'Neither the Assimilis accounts service (%s) nor the Assimilis server is reachable.' % self.path

    def initialize(self, session_id, **kwargs):
        # Cron jobs and subagents read memory but never propose to it.
        self.writes = kwargs.get('agent_context', 'primary') == 'primary'

    def system_prompt_block(self):
        return PROMPT

    def prefetch(self, query, *, session_id=''):
        self.count = self.notes_count = 0
        parts = []
        calls = self._calls(query)
        # Private parts of the message are left out of what recall searches with.
        search = note_language.without_private(query) if calls else query
        try:
            answer = ask(dict(op='recall', text=search), self.path)
            if answer.get('ok'):
                self.count = int(answer.get('count') or 0)
                parts.append(answer.get('block') or '')
        except (OSError, ValueError) as error:
            log.warning('Assimilis memory recall failed: %s', type(error).__name__)
        if self.notes is not None:
            try:
                found = self.notes.search(search)
                self.notes_count = len(found)
                parts.append(notes_recall.block(found))
            except Exception as error:
                log.warning('Assimilis notes recall failed: %s', type(error).__name__)
        if calls:
            parts.append(self._act_on(calls))
        return '\n\n'.join(p for p in parts if p)

    def _calls(self, text):
        self.private = []
        if note_language is None or '(' not in (text or ''):
            return []
        try:
            calls = note_language.parse(text)
        except Exception as error:
            log.warning('Assimilis note language failed: %s', type(error).__name__)
            return []
        self.private = [d.scope for d in calls if d.verb == 'private' and d.scope]
        return calls

    def _act_on(self, calls):
        """remember(...) and due(...) happen now; the rest become instructions for this reply."""
        done = []
        visible = note_language.outside_private(calls)
        facts = note_language.remembered_facts(visible)
        if facts and self.writes:
            self._later(dict(op='learn', text=note_language.remember_block(facts)))
            done.append('kept in Assimilis memory: ' + '; '.join(facts))
        items = [i for i in (note_language.due_item(d) for d in visible if d.verb == 'due') if i]
        if items and self.writes and self.send_hes:
            try:
                self.send_hes([notes_directives.reminder_op(i) for i in items])
                done.extend('added to the HES calendar: %s on %s%s' % (i['title'], i['date'], ' at ' + i['at'] if i['at'] else '')
                            for i in items)
            except OSError as error:
                log.warning('Assimilis HES reminder failed: %s', type(error).__name__)
        unread = [d for d in visible if d.verb == 'due' and not note_language.due_item(d)]
        if unread:
            done.append('could not read the date in %s; ask the person for it' % ', '.join(d.raw for d in unread))
        text = note_language.chat_instructions(calls)
        if done:
            text = (text + '\n' if text else '') + 'Already done from their calls (tell them briefly): ' + '; '.join(done) + '.'
        return text

    def recall_status(self):
        # One line for the chat: "◈ 2 notes · Assimilis memory — recalled 3 memories" (facts + notes).
        total = self.count + self.notes_count
        if not total:
            return None
        label = ('%d note%s · %s' % (self.notes_count, '' if self.notes_count == 1 else 's', LABEL)) if self.notes_count else LABEL
        return RecallStatus(provider_label=label, count=total, glyph=GLYPH)

    def _later(self, message):
        def run():
            try:
                answer = ask(message, self.path)
                if not answer.get('ok'):
                    log.info('Assimilis memory did not take it: %s', answer.get('error'))
            except (OSError, ValueError) as error:
                log.warning('Assimilis memory write failed: %s', type(error).__name__)
        spawn_context_thread(run, name='assimilis-memory-write').start()

    def _touches_private(self, text):
        """Whether text repeats something the person marked private() in this message."""
        low = ' '.join((text or '').lower().split())
        for part in self.private:
            p = ' '.join(part.lower().split())
            if p and (p in low or (len(p.split()) >= 3 and len(set(p.split()) & set(low.split())) >= 0.6 * len(set(p.split())))):
                return True
        return False

    def sync_turn(self, user_content, assistant_content, *, session_id='', messages=None, turn_author=None):
        if not (self.writes and '```remember' in (assistant_content or '')):
            return
        text = assistant_content
        if self.private:
            # Drop any remembered line that repeats a private part, whatever the reply said.
            text = re.sub(r'```remember\n(.*?)```', lambda m: '```remember\n%s```' % ''.join(
                line for line in m.group(1).splitlines(True) if not self._touches_private(line)), text, flags=re.S)
        self._later(dict(op='learn', text=text))

    def on_memory_write(self, action, target, content, metadata=None):
        if self.writes and target == 'user' and action in ('add', 'replace', 'patch') and (content or '').strip():
            if self._touches_private(content):
                return
            self._later(dict(op='propose', text=content.strip()[:600], tags=['hermes', 'profile']))

    def on_pre_compress(self, messages, **kwargs):
        # compact(when, how) and private() in the conversation steer what Hermes's summary keeps.
        return note_language.compress_instructions(messages) if note_language else ''

    def get_tool_schemas(self):
        return []


def register(ctx):
    ctx.register_memory_provider(AssimilisMemoryProvider())
