"""Assimilis Agent OS Prime, Stage 7: the memory stack wired into live workspace agents.

Each workspace (tenant) has its own memory: facts it keeps, candidates the agent proposed, and a
trace of every lifecycle step (retrieval, compacting, merging, verification, assimilating) so the
person can see the memory working. Hermes stays the runtime; this module only chooses what the
agent remembers and records how.

Trust model (Vigil): facts the person adds or keeps are trusted (0.9). Facts the agent proposes in a
```remember block start as candidates (0.5) and never reach a prompt until the person keeps them.
"""
from __future__ import annotations

import json
import os
import re
import threading
from pathlib import Path

from memory_compact import MemoryCompactor
from memory_core import MemoryRegistry
from memory_policy import MemoryPolicyEngine
from memory_trace import MemoryTrace

TRUSTED = 0.9
CANDIDATE = 0.5
# Vigil: below this a memory is never put in front of the model.
KEEP = 0.7
MAX_FACTS = 200
MAX_CHARS = 600
RECALL = 6
TRACE_KEEP = 300
STOP = frozenset('about after again also because been before being both could does doing from have having here into just like '
                 'make more most much need only other over really same should some such than that their them then there these '
                 'they this those through very want what when where which while will with would your yours please thanks'.split())
SECRET = re.compile(r'(?i)\b(?:sk-|sk_|ghp_|xox[abp]-|AIza)[A-Za-z0-9_-]{6,}|\b[A-Za-z0-9_+/=-]{40,}\b|\bpassword\s*[:=]')
TAG = re.compile(r'\s#([a-z0-9-]{1,24})\s*$')
REMEMBER = re.compile(r'```remember[ \t]*\n(.*?)```', re.S)


def stem(word):
    """Plural and possessive forms match the singular: invoices, invoice's -> invoice."""
    word = word.removesuffix("'s")
    return word[:-1] if len(word) > 4 and word.endswith('s') and not word.endswith('ss') else word


def words(text):
    return {stem(w) for w in re.findall(r"[a-z0-9][a-z0-9'-]{2,}", (text or '').lower()) if w not in STOP}


def normal(text):
    return ' '.join((text or '').lower().split())


class WorkspaceMemory:
    def __init__(self, root):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        os.chmod(self.root, 0o700)
        self.compactor = MemoryCompactor(max_chars=220)
        self.policy = MemoryPolicyEngine(min_trust=KEEP, min_confidence=0.5)
        self.lock = threading.Lock()
        self.registries = {}

    # Storage.

    def _dir(self, tenant):
        if not isinstance(tenant, str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,62}', tenant):
            raise ValueError('Invalid workspace')
        return self.root / tenant

    def _registry(self, tenant):
        if tenant not in self.registries:
            self.registries[tenant] = MemoryRegistry(self._dir(tenant))
        return self.registries[tenant]

    def _log(self, tenant, trace):
        if not trace.events:
            return
        path = self._dir(tenant) / 'trace.jsonl'
        with open(path, 'a', encoding='utf-8') as f:
            for event in trace.export():
                f.write(json.dumps(event, sort_keys=True) + '\n')
        os.chmod(path, 0o600)
        lines = path.read_text(encoding='utf-8').splitlines()
        if len(lines) > 2 * TRACE_KEEP:
            from memory_core import _write_atomic
            _write_atomic(path, '\n'.join(lines[-TRACE_KEEP:]) + '\n')

    @staticmethod
    def _public(item):
        return dict(id=item.id, content=item.content, summary=item.summary, tags=item.tags, source=item.source,
                    version=item.version, trust=item.trust, kept=item.trust >= KEEP, created_at=item.created_at,
                    updated_at=item.updated_at)

    # Lifecycle.

    def recall(self, tenant, text, *, limit=RECALL):
        """Trusted facts that share words with this turn, compacted for the prompt. Returns '' when none match."""
        return self.recall_steps(tenant, text, limit=limit)[0]

    def recall_steps(self, tenant, text, *, limit=RECALL):
        """(prompt block, steps): the steps are what the chat shows while the agent thinks."""
        with self.lock:
            registry, trace = self._registry(tenant), MemoryTrace(tenant)
            terms = words(text)
            active = [i for i in registry.list() if i.is_active()]
            trusted = [i for i in active if self.policy.should_promote(i)]
            trace.retrieving(message='Looked for memories that match this message', terms=len(terms), candidates=len(trusted))
            if len(trusted) < len(active):
                trace.verifying(message='Held back memories nobody has confirmed yet', held=len(active) - len(trusted))
            scored = []
            for item in trusted:
                overlap = len(terms & (words(item.content) | {t.lower() for t in item.tags}))
                if overlap or 'always' in item.tags:
                    scored.append((overlap + (1 if 'always' in item.tags else 0), item.trust, item.updated_at, item))
            chosen = [entry[-1] for entry in sorted(scored, key=lambda e: e[:3], reverse=True)[:limit]]
            if not chosen:
                self._log(tenant, trace)
                return '', self._steps(trace)
            compact = self.compactor.compact_items(chosen)
            before = sum(len(i.content) for i in chosen)
            lines = [self.compactor.compact_text(c['content']) for c in compact]
            trace.compacting(message='Shortened the chosen memories to fit the prompt', items=len(lines),
                             chars_before=before, chars_after=sum(len(l) for l in lines))
            trace.assimilating(message='Used %d remembered fact%s in this answer' % (len(lines), '' if len(lines) == 1 else 's'), items=len(lines))
            self._log(tenant, trace)
            return ('What you remember about this workspace (confirmed by the person):\n' + '\n'.join('- ' + l for l in lines),
                    self._steps(trace))

    def add(self, tenant, content, *, source, trusted, tags=()):
        """Add a memory, merging with an identical one. Trusted memories are assimilated; others wait as candidates."""
        if not isinstance(content, str) or not 3 <= len(content.strip()) <= MAX_CHARS:
            raise ValueError('A memory is 3 to %d characters' % MAX_CHARS)
        if SECRET.search(content):
            raise ValueError('Memory never holds keys, tokens or passwords')
        tags = [t for t in tags if isinstance(t, str) and re.fullmatch(r'[a-z0-9-]{1,24}', t)][:6]
        content = content.strip()
        with self.lock:
            registry, trace = self._registry(tenant), MemoryTrace(tenant)
            active = [i for i in registry.list() if i.is_active()]
            same = next((i for i in active if normal(i.content) == normal(content)), None)
            if same:
                trust = max(same.trust, TRUSTED if trusted else CANDIDATE)
                item = registry.version(item_id=same.id, content=content, trust=trust, confidence=max(same.confidence, 0.8),
                                        tags=sorted(set(same.tags) | set(tags)), provenance={'merged_from': source})
                trace.merging(message='Merged with a memory it already had', id=item.id, version=item.version)
            else:
                if len(active) >= MAX_FACTS:
                    raise ValueError('Memory is full (%d). Forget something first.' % MAX_FACTS)
                item = registry.create(kind='fact', source=source, content=content, tags=tags,
                                       trust=TRUSTED if trusted else CANDIDATE, confidence=0.8,
                                       provenance={'added_by': source})
            decision = self.policy.evaluate(item)
            trace.verifying(message='Checked trust before keeping it', id=item.id, trust=item.trust,
                            decision='keep' if item.trust >= KEEP else 'wait for the person')
            if item.trust >= KEEP:
                trace.assimilating(message='Kept as a long-term memory', id=item.id)
            else:
                trace.thinking(message='The agent proposed this; it waits until the person keeps it', id=item.id)
            if self.policy.should_compact(item):
                trace.compacting(message='Long memory: the prompt gets its summary', id=item.id, action=decision.action)
            self._log(tenant, trace)
            return self._public(item)

    def keep(self, tenant, item_id):
        with self.lock:
            registry, trace = self._registry(tenant), MemoryTrace(tenant)
            item = self._find(registry, item_id)
            item = registry.version(item_id=item.id, content=item.content, trust=TRUSTED, provenance={'kept': True})
            trace.verifying(message='The person confirmed it', id=item.id, trust=item.trust)
            trace.assimilating(message='Kept as a long-term memory', id=item.id)
            self._log(tenant, trace)
            return self._public(item)

    def forget(self, tenant, item_id):
        with self.lock:
            registry, trace = self._registry(tenant), MemoryTrace(tenant)
            item = registry.delete(self._find(registry, item_id).id)
            trace.record(stage='forgetting', action='archive', message='Forgotten (archived, never used again)', id=item.id)
            self._log(tenant, trace)
            return dict(id=item.id, forgotten=True)

    @staticmethod
    def _find(registry, item_id):
        try:
            item = registry.get(item_id)
        except KeyError:
            raise LookupError('Memory not found') from None
        if not item.is_active():
            raise LookupError('Memory not found')
        return item

    def learn(self, tenant, reply):
        """Strip ```remember blocks from an agent reply and store each line as a candidate."""
        return self.learn_steps(tenant, reply)[0]

    def learn_steps(self, tenant, reply):
        """(reply without remember blocks, steps shown with the reply)."""
        found = REMEMBER.findall(reply or '')
        if not found:
            return reply, []
        steps = []
        for block in found:
            for line in block.splitlines():
                line = line.strip().lstrip('-* ').strip()
                # Trailing #tags (Assimilis Memory Language); #always pins the fact to every turn.
                tags = []
                while True:
                    m = TAG.search(line)
                    if not m:
                        break
                    tags.insert(0, m.group(1)); line = line[:m.start()].rstrip()
                if 3 <= len(line) <= MAX_CHARS:
                    try:
                        item = self.add(tenant, line, source='agent', trusted=False, tags=tags)
                    except ValueError:
                        steps.append(dict(stage='verification', message='Refused a memory that looked like a secret or was too long'))
                        continue
                    steps.append(dict(stage='assimilating' if item['kept'] else 'thinking',
                                      message=('Kept: ' if item['kept'] else 'Proposed to remember (waiting for you): ') + item['content'][:120]))
        return REMEMBER.sub('', reply).strip(), steps[:12]

    @staticmethod
    def _steps(trace):
        return [dict(stage=e.stage, message=e.message) for e in trace.events]

    # Views.

    def items(self, tenant):
        with self.lock:
            active = [i for i in self._registry(tenant).list() if i.is_active()]
        active.sort(key=lambda i: i.updated_at, reverse=True)
        return dict(facts=[self._public(i) for i in active if i.trust >= KEEP],
                    candidates=[self._public(i) for i in active if i.trust < KEEP], limit=MAX_FACTS)

    def trace(self, tenant, limit=60):
        path = self._dir(tenant) / 'trace.jsonl'
        if not path.exists():
            return dict(events=[], stages={})
        events = []
        for line in path.read_text(encoding='utf-8').splitlines()[-limit:]:
            try:
                events.append(json.loads(line))
            except ValueError:
                continue
        stages = {}
        for event in events:
            stages[event['stage']] = stages.get(event['stage'], 0) + 1
        return dict(events=events[::-1], stages=stages)


PROMPT = ('You have a long-term memory for this workspace (Assimilis Memory Language; the "memory" skill has the full guide). '
          'When the person tells you something worth keeping (a preference, a fact about their business, a standing '
          'instruction), add it at the end of your reply as:\n'
          '```remember\none short fact per line #optional-tag\n```\n'
          'Add #always to a standing instruction that applies to every reply. The person confirms each memory before '
          'you rely on it. Never put secrets, keys or passwords in memory.')
