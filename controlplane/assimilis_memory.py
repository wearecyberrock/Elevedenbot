"""Assimilis Agent OS Prime, Stage 7: the memory stack wired into live workspace agents.

Each workspace (tenant) has its own memory: facts it keeps, candidates the agent proposed, and a
trace of every lifecycle step (retrieval, compacting, merging, verification, assimilating) so the
person can see the memory working. Hermes stays the runtime; this module only chooses what the
agent remembers and records how.

Trust model (Vigil): facts the person adds or keeps are trusted (0.9). Facts the agent learns in a
```remember block are kept at once (only the person's own chats teach memory, never their customers'),
and the person can forget or undo any of them. With review switched on for the workspace, they start
as candidates (0.5) instead and never reach a prompt until the person keeps them.

Recall matches by words and, when the meaning model is installed, by meaning. Matching facts go to the
agent in full with their reason (why:); every other kept fact goes as a one-line headline (the index),
so a fact the message never names is still in reach. A learned fact that changes a kept one replaces
it (undo brings the old one back); under review it is offered as the replacement instead.
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
from difflib import SequenceMatcher
from pathlib import Path

import memory_meaning
from memory_compact import MemoryCompactor
from memory_core import MemoryRegistry
from memory_policy import MemoryPolicyEngine
from memory_trace import MemoryTrace
from graphify_memory_adapter import GraphifyMemoryAdapter

TRUSTED = 0.9
CANDIDATE = 0.5
# Vigil: below this a memory is never put in front of the model.
KEEP = 0.7
MAX_FACTS = 200
MAX_CHARS = 600
RECALL = 6
TRACE_KEEP = 300
MAX_WHY = 300
# Meaning (cosine, 0..1): a match worth giving in full (and near the best match), and a proposal close enough to
# replace a kept fact. SHAPE: the same sentence with a value changed ("office is in Portmore" -> "in Kingston").
MATCH = 0.35
MATCH_SHARE = 0.85
REPLACES = 0.75
SHAPE = 0.7
INDEX_LINES = 30
INDEX_CHARS = 1500
HEADLINE = 90
MEANING_RETRY = 60
STOP = frozenset('about after again also because been before being both could does doing from have having here into just like '
                 'make more most much need only other over really same should some such than that their them then there these '
                 'they this those through very want what when where which while will with would your yours please thanks '
                 'the and for are was were you our can has had not but its his her him she who how why all any did get got '
                 'may let one too out now off yes'.split())
SECRET = re.compile(r'(?i)\b(?:sk-|sk_|ghp_|xox[abp]-|AIza)[A-Za-z0-9_-]{6,}|\b[A-Za-z0-9_+/=-]{40,}\b|\bpassword\s*[:=]')
TAG = re.compile(r'\s#([a-z0-9-]{1,24})\s*$')
REMEMBER = re.compile(r'```remember[ \t]*\n(.*?)```', re.S)
WHY = re.compile(r'(?i)why\s*:\s*(.*)')


def stem(word):
    """Plural and possessive forms match the singular: invoices, invoice's -> invoice."""
    word = word.removesuffix("'s")
    return word[:-1] if len(word) > 4 and word.endswith('s') and not word.endswith('ss') else word


def words(text):
    return {stem(w) for w in re.findall(r"[a-z0-9][a-z0-9'-]{2,}", (text or '').lower()) if w not in STOP}


def normal(text):
    return ' '.join((text or '').lower().split())


def shape(a, b):
    """How much two sentences read the same, word by word in order (0..1)."""
    return SequenceMatcher(None, re.findall(r"[a-z0-9']+", a.lower()), re.findall(r"[a-z0-9']+", b.lower())).ratio()


class WorkspaceMemory:
    def __init__(self, root, *, meaning=None, model_dir=None):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        os.chmod(self.root, 0o700)
        self.compactor = MemoryCompactor(max_chars=220)
        self.headline = MemoryCompactor(max_chars=HEADLINE)
        self.policy = MemoryPolicyEngine(min_trust=KEEP, min_confidence=0.5)
        self.lock = threading.Lock()
        self.registries = {}
        # The model lives beside the memory folder (models/potion-base-8M); it is read once, on first use.
        self.model_dir = Path(model_dir or os.environ.get('ASSIMILIS_MEMORY_MODEL') or self.root.parent / 'models' / memory_meaning.MODEL)
        self._meaning, self._meaning_checked = meaning, float('-inf')
        self.meaning_lock = threading.Lock()

    def meaning(self):
        """The meaning model, or None (word matching only). A model installed later is picked up within a minute."""
        if self._meaning is not None or time.monotonic() - self._meaning_checked < MEANING_RETRY:
            return self._meaning
        with self.meaning_lock:
            if self._meaning is None and time.monotonic() - self._meaning_checked >= MEANING_RETRY:
                self._meaning_checked = time.monotonic()
                if (self.model_dir / 'model.safetensors').exists():
                    self._meaning = memory_meaning.load(self.model_dir)
        return self._meaning

    @staticmethod
    def _text(item):
        return ' '.join([item.content, item.why] + item.tags)

    # Storage.

    def _dir(self, tenant):
        if not isinstance(tenant, str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,62}', tenant):
            raise ValueError('Invalid workspace')
        return self.root / tenant

    # Settings: review (bool) holds what the agent learns until the person keeps it. Off by default.

    def settings(self, tenant):
        path = self._dir(tenant) / 'settings.json'
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            data = {}
        return dict(review=data.get('review') is True)

    def save_settings(self, tenant, changes):
        if not isinstance(changes, dict) or set(changes) != {'review'} or not isinstance(changes['review'], bool):
            raise ValueError('Settings take review: true or false')
        from memory_core import _write_atomic
        with self.lock:
            folder = self._dir(tenant)
            folder.mkdir(parents=True, exist_ok=True)
            _write_atomic(folder / 'settings.json', json.dumps(dict(review=changes['review'])))
        return self.settings(tenant)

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
    def _public(item, registry=None):
        public = dict(id=item.id, content=item.content, why=item.why, summary=item.summary, tags=item.tags, source=item.source,
                      version=item.version, trust=item.trust, kept=item.trust >= KEEP, created_at=item.created_at,
                      updated_at=item.updated_at, learned=bool(item.provenance.get('learned')))
        was = item.provenance.get('replaced')
        if registry is not None and was and item.trust >= KEEP:
            try:
                previous = registry.get(was)
            except KeyError:
                previous = None
            if previous is not None and not previous.is_active():
                public['was'] = dict(id=previous.id, content=previous.content)
        old = item.provenance.get('replaces')
        if registry is not None and old and item.trust < KEEP:
            try:
                current = registry.get(old)
            except KeyError:
                current = None
            if current is not None and current.is_active() and current.trust >= KEEP:
                public['replaces'] = dict(id=current.id, content=current.content)
        return public

    # Lifecycle.

    def recall(self, tenant, text, *, limit=RECALL):
        """The memory block for this turn's prompt. Returns '' when the workspace keeps nothing."""
        return self.recall_full(tenant, text, limit=limit)['block']

    def recall_steps(self, tenant, text, *, limit=RECALL):
        """(prompt block, steps): the steps are what the chat shows while the agent thinks."""
        found = self.recall_full(tenant, text, limit=limit)
        return found['block'], found['steps']

    def recall_full(self, tenant, text, *, limit=RECALL):
        """block: matching facts in full, then the rest as headlines; count: facts given in full."""
        meaning = self.meaning()
        with self.lock:
            registry, trace = self._registry(tenant), MemoryTrace(tenant)
            terms = words(text)
            active = [i for i in registry.list() if i.is_active()]
            trusted = [i for i in active if self.policy.should_promote(i)]
            trace.retrieving(message='Looked for memories that match this message by words' + (' and meaning' if meaning else ''),
                             terms=len(terms), candidates=len(trusted), meaning=bool(meaning))
            if len(trusted) < len(active):
                trace.verifying(message='Held back memories nobody has confirmed yet', held=len(active) - len(trusted))
            query = (text or '')[:2000]
            closeness = {item.id: meaning.similar(query, self._text(item)) if meaning else 0.0 for item in trusted}
            bar = max([MATCH] + [MATCH_SHARE * c for c in closeness.values()])
            scored = []
            for item in trusted:
                overlap = len(terms & (words(item.content) | {t.lower() for t in item.tags}))
                close = closeness[item.id]
                pinned = 'always' in item.tags
                scored.append((overlap + 3 * max(close, 0.0) + (1 if pinned else 0), item.trust, item.updated_at, item,
                               bool(overlap or close >= bar or pinned)))
            scored.sort(key=lambda e: e[:3], reverse=True)
            chosen = [e[3] for e in scored if e[4]][:limit]
            index, used = [], 0
            for entry in scored:
                if entry[3] in chosen or len(index) >= INDEX_LINES:
                    continue
                line = self.headline.compact_text(entry[3].content)
                if used + len(line) > INDEX_CHARS:
                    break
                index.append(line); used += len(line)
            parts = []
            if chosen:
                compact = self.compactor.compact_items(chosen)
                before = sum(len(i.content) for i in chosen)
                lines = []
                for item, c in zip(chosen, compact):
                    line = self.compactor.compact_text(c['content'])
                    lines.append(line + (' (why: %s)' % self.compactor.compact_text(item.why) if item.why else ''))
                trace.compacting(message='Shortened the chosen memories to fit the prompt', items=len(lines),
                                 chars_before=before, chars_after=sum(len(l) for l in lines))
                parts.append('What you remember about this workspace (confirmed by the person):\n' + '\n'.join('- ' + l for l in lines))
            if index:
                trace.retrieving(message='Listed %d other kept memor%s as headlines, so none is out of reach'
                                 % (len(index), 'y' if len(index) == 1 else 'ies'), items=len(index))
                parts.append('Also in memory (headlines; use any that apply):\n' + '\n'.join('- ' + l for l in index))
            # Graphify AST knowledge graph lookup for codebase/architectural context
            graph_adapter = GraphifyMemoryAdapter(self._dir(tenant))
            if not graph_adapter.is_indexed():
                system_adapter = GraphifyMemoryAdapter('/opt/assimilis')
                if system_adapter.is_indexed():
                    graph_adapter = system_adapter
            if graph_adapter.is_indexed():
                subgraph = graph_adapter.query_subgraph(query, max_nodes=4)
                if subgraph.get('ok') and subgraph.get('context_block'):
                    trace.retrieving(message='Queried Graphify AST knowledge graph (%d nodes matched)' % subgraph.get('matched_count', 0),
                                     nodes=subgraph.get('matched_count', 0))
                    parts.append('Codebase AST knowledge graph (Graphify verified):\n' + subgraph['context_block'])
            if chosen:
                trace.assimilating(message='Used %d remembered fact%s in this answer' % (len(chosen), '' if len(chosen) == 1 else 's'),
                                   items=len(chosen))
            self._log(tenant, trace)
            return dict(block='\n\n'.join(parts), steps=self._steps(trace), count=len(chosen), listed=len(index))

    def add(self, tenant, content, *, source, trusted, tags=(), why=''):
        """Add a memory, merging with an identical one. Trusted memories are assimilated; others wait as candidates.

        why is the reason behind the fact (optional). An agent proposal that changes a kept fact is marked as
        replacing it; keeping it retires the old one."""
        if not isinstance(content, str) or not 3 <= len(content.strip()) <= MAX_CHARS:
            raise ValueError('A memory is 3 to %d characters' % MAX_CHARS)
        if not isinstance(why, str) or len(why.strip()) > MAX_WHY:
            raise ValueError('A reason is at most %d characters' % MAX_WHY)
        if SECRET.search(content) or SECRET.search(why):
            raise ValueError('Memory never holds keys, tokens or passwords')
        tags = [t for t in tags if isinstance(t, str) and re.fullmatch(r'[a-z0-9-]{1,24}', t)][:6]
        content, why = content.strip(), ' '.join(why.split())
        meaning = None if trusted else self.meaning()
        # The agent's own learning is kept at once unless the person asked to review it first.
        learned = not trusted and not self.settings(tenant)['review']
        with self.lock:
            registry, trace = self._registry(tenant), MemoryTrace(tenant)
            active = [i for i in registry.list() if i.is_active()]
            same = next((i for i in active if normal(i.content) == normal(content)), None)
            if same:
                trust = max(same.trust, TRUSTED if trusted or learned else CANDIDATE)
                item = registry.version(item_id=same.id, content=content, trust=trust, confidence=max(same.confidence, 0.8),
                                        tags=sorted(set(same.tags) | set(tags)), provenance={'merged_from': source},
                                        why=why or same.why)
                trace.merging(message='Merged with a memory it already had', id=item.id, version=item.version)
            else:
                if len(active) >= MAX_FACTS:
                    raise ValueError('Memory is full (%d). Forget something first.' % MAX_FACTS)
                provenance = {'added_by': source}
                if not trusted:
                    # Update, don't duplicate: the closest kept fact this proposal would change, if any.
                    best, closest = None, 0.0
                    for other in active:
                        if other.trust < KEEP:
                            continue
                        same_shape = shape(content, other.content)
                        close = meaning.similar(content, other.content) if meaning else 0.0
                        if (same_shape >= SHAPE or close >= REPLACES) and max(same_shape, close) > closest:
                            best, closest = other, max(same_shape, close)
                    if best is not None and learned:
                        provenance['replaced'] = best.id
                        registry.delete(best.id)
                        trace.merging(message='Learned a change: replaced the older memory (undo brings it back)',
                                      replaced=best.id, similarity=round(closest, 2))
                    elif best is not None:
                        provenance['replaces'] = best.id
                        trace.merging(message='Looks like a change to a kept memory: you choose to replace it or keep both',
                                      replaces=best.id, similarity=round(closest, 2))
                if learned:
                    provenance['learned'] = True
                item = registry.create(kind='fact', source=source, content=content, tags=tags,
                                       trust=TRUSTED if trusted or learned else CANDIDATE, confidence=0.8,
                                       provenance=provenance, why=why)
            decision = self.policy.evaluate(item)
            trace.verifying(message='Checked trust before keeping it', id=item.id, trust=item.trust,
                            decision='keep' if item.trust >= KEEP else 'wait for the person')
            if item.trust >= KEEP:
                trace.assimilating(message='Learned and kept (you can forget or undo it)' if learned else 'Kept as a long-term memory',
                                   id=item.id)
            else:
                trace.thinking(message='The agent proposed this; it waits until the person keeps it', id=item.id)
            if self.policy.should_compact(item):
                trace.compacting(message='Long memory: the prompt gets its summary', id=item.id, action=decision.action)
            self._log(tenant, trace)
            return self._public(item, registry)

    def keep(self, tenant, item_id, *, replace=True):
        """Keep a proposal. If it changes a kept fact, the old one is retired unless replace is False (keep both)."""
        with self.lock:
            registry, trace = self._registry(tenant), MemoryTrace(tenant)
            item = self._find(registry, item_id)
            old = self._public(item, registry).get('replaces')
            item = registry.version(item_id=item.id, content=item.content, trust=TRUSTED, provenance={'kept': True})
            trace.verifying(message='The person confirmed it', id=item.id, trust=item.trust)
            if old and replace:
                registry.delete(old['id'])
                trace.merging(message='Replaced the older memory with this one', id=item.id, replaced=old['id'])
            elif old:
                trace.merging(message='Kept both: the older memory stays too', id=item.id, kept_also=old['id'])
            trace.assimilating(message='Kept as a long-term memory', id=item.id)
            self._log(tenant, trace)
            return self._public(item, registry)

    def undo(self, tenant, item_id):
        """Take back a fact the agent learned: it is forgotten, and the memory it replaced comes back."""
        with self.lock:
            registry, trace = self._registry(tenant), MemoryTrace(tenant)
            item = self._find(registry, item_id)
            if not item.provenance.get('learned'):
                raise ValueError('Only what your agent learned can be undone; use Forget')
            was = self._public(item, registry).get('was')
            registry.delete(item.id)
            restored = None
            if was:
                old = registry.get(was['id'])
                restored = registry.version(item_id=old.id, content=old.content, provenance={'restored': True})
            trace.record(stage='forgetting', action='undo', message='Undone' + (': the older memory is back' if restored else ''),
                         id=item.id, restored=was['id'] if was else None)
            self._log(tenant, trace)
            return dict(id=item.id, undone=True, restored=self._public(restored) if restored else None)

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
        steps, facts = [], []
        for block in found:
            for line in block.splitlines():
                line = line.strip().lstrip('-* ').strip()
                # A "why:" line gives the reason for the fact above it.
                reason = WHY.fullmatch(line)
                if reason:
                    if facts and not facts[-1][2]:
                        facts[-1][2] = reason.group(1).strip()[:MAX_WHY]
                    continue
                # Trailing #tags (Assimilis Memory Language); #always pins the fact to every turn.
                tags = []
                while True:
                    m = TAG.search(line)
                    if not m:
                        break
                    tags.insert(0, m.group(1)); line = line[:m.start()].rstrip()
                if 3 <= len(line) <= MAX_CHARS:
                    facts.append([line, tags, ''])
        for line, tags, why in facts:
            try:
                item = self.add(tenant, line, source='agent', trusted=False, tags=tags, why=why)
            except ValueError:
                steps.append(dict(stage='verification', message='Refused a memory that looked like a secret or was too long'))
                continue
            if item.get('was'):
                message = 'Learned a change (was: %s): ' % item['was']['content'][:60]
            elif item['kept']:
                message = 'Learned: '
            elif item.get('replaces'):
                message = 'Proposed a change to what it remembers (waiting for you): '
            else:
                message = 'Proposed to remember (waiting for you): '
            steps.append(dict(stage='assimilating' if item['kept'] else 'thinking', message=message + item['content'][:120]))
        return REMEMBER.sub('', reply).strip(), steps[:12]

    @staticmethod
    def _steps(trace):
        return [dict(stage=e.stage, message=e.message) for e in trace.events]

    # Views.

    def items(self, tenant):
        meaning = self.meaning() is not None
        with self.lock:
            registry = self._registry(tenant)
            active = [i for i in registry.list() if i.is_active()]
            active.sort(key=lambda i: i.updated_at, reverse=True)
            return dict(facts=[self._public(i, registry) for i in active if i.trust >= KEEP],
                        candidates=[self._public(i, registry) for i in active if i.trust < KEEP], limit=MAX_FACTS,
                        meaning=meaning, settings=self.settings(tenant))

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
          '```remember\none short fact per line #optional-tag\nwhy: the reason, when it matters\n```\n'
          'Add #always to a standing instruction that applies to every reply. A "why:" line under a fact keeps its reason, '
          'so you can judge edge cases later. If a fact changed, write the new version and it replaces the old one. Each turn '
          'you get the memories that match the message in full and headlines of the rest; use any that apply. The person can '
          'see, forget or undo every memory on the Memory page. Only write what the person said or confirmed. Never put '
          'secrets, keys or passwords in memory.')
