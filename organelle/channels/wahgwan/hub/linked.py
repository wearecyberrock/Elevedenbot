"""Linked-phone (QR) accounts, chat views and customer profiles for the engine.

Methods without an actor are for the trusted link service only: the account id
selects the scope, never a value from a message. Methods with an actor are the
owner's browser views and switches, scoped like every other hub call.
"""
import json
import re
import time
import uuid
from typing import Any

LINK_STATES = ('off', 'starting', 'waiting_for_scan', 'connected', 'disconnected', 'failed')
# Facts the engine may fill in. Owner corrections (name, stage, notes) always win.
AUTO_FIELDS = {
    'name': None,
    'country': None,
    'experience_level': ('beginner', 'intermediate', 'advanced'),
    'budget_tier': ('low', 'medium', 'high'),
    'communication_style': ('brief', 'analytical', 'emotional', 'skeptical', 'friendly'),
    'interest': None,
}
CHAT_PAGE = 300
QUEUE_LIMIT = 500                  # the one queue's rows; totals still count every conversation
# Assimilis agent for clients: the tools they get unless an admin changes it. Host and
# owner powers (computer use, delegation, connections) are never offered to clients.
# 'mcp' = the workspace's own MCP servers; 'connections' = Hermes' hosted app connectors (Notion, Slack,
# Shopify, Calendly, Stripe, …) through Nous, off unless an admin switches it on.
AGENT_TOOLSETS = ('web', 'browser', 'file', 'code_execution', 'terminal', 'vision', 'image_gen', 'video_gen', 'tts', 'stt',
                  'skills', 'todo', 'memory', 'session_search', 'cronjob', 'mcp', 'connections')
# Agent-only provider: the client's own ChatGPT subscription, signed in per workspace (no saved key).
AGENT_PROVIDERS = ('chatgpt',)
AGENT_DEFAULTS = dict(enabled=True, provider=None, model='', fallbacks=[], mcp_servers={}, payments=[],
                      toolsets=['web', 'browser', 'file', 'code_execution', 'terminal', 'vision', 'image_gen', 'video_gen',
                                'tts', 'stt', 'skills', 'todo', 'memory', 'session_search', 'mcp'])


# The lead went away or ended the chat: never chase (rules from the old bot's check-ups).
STOP = re.compile(r'(?i)\b(?:no\.?\s*thanks?|not interested|bye|goodbye|stop|unsubscribe|leave me alone|have a (?:good|great|nice) (?:day|night))\b')
AWAY = re.compile(r'(?i)\b(?:sleep(?:ing|y)?|bed(?:time)?|good ?night|gn|tired|busy|at work|working|driving|later|tomorrow|talk soon|'
                  r'ttyl|brb|gtg|got(?:ta)? go|in class|at church)\b|\b(?:me|mi) a go\b')
FOLLOW_WINDOW = 12 * 3600


def _origin(data):
    # inbound, human (desk), phone, hold, agent, followup, ai (engine reply) or bot (other local queue entries)
    event = data.get('event_id', '')
    return data.get('origin') or ('followup' if event.startswith('follow:') else 'ai' if event.startswith(('ai:', 'cmd:')) else 'bot')


class LinkedMethods:
    _scope: Any
    _tx: Any
    _text: Any
    _dispatch_scope: Any
    _handoff: Any
    _routed_bot: Any
    _bot_row: Any
    _config_view: Any
    _fence_lane: Any
    _team_event: Any
    conversation_address: Any

    @staticmethod
    def _linked_init(db):
        db.execute('''CREATE TABLE IF NOT EXISTS agent_settings (
            scope TEXT PRIMARY KEY, data TEXT NOT NULL)''')
        db.execute('''CREATE TABLE IF NOT EXISTS agent_schedules (
            id TEXT PRIMARY KEY, scope TEXT NOT NULL, user_id TEXT NOT NULL, data TEXT NOT NULL,
            next_run REAL, enabled INTEGER NOT NULL DEFAULT 1)''')
        db.execute('''CREATE TABLE IF NOT EXISTS agent_messages (
            seq INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL,
            files TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL, source TEXT NOT NULL, at REAL NOT NULL)''')
        # The memory steps (retrieving, compacting, assimilating, …) shown beside a message.
        if 'memory' not in {r[1] for r in db.execute('PRAGMA table_info(agent_messages)')}:
            db.execute("ALTER TABLE agent_messages ADD COLUMN memory TEXT NOT NULL DEFAULT '[]'")
        db.execute('''CREATE TABLE IF NOT EXISTS owner_requests (
            id TEXT PRIMARY KEY, scope TEXT NOT NULL, account_id TEXT NOT NULL, text TEXT NOT NULL,
            status TEXT NOT NULL, created_at REAL NOT NULL, decided_at REAL, decided_by TEXT)''')
        db.execute('''CREATE TABLE IF NOT EXISTS owner_chat_confirmations (
            scope TEXT NOT NULL, source TEXT NOT NULL, conversation TEXT NOT NULL,
            request_id TEXT NOT NULL, shown_at REAL NOT NULL,
            PRIMARY KEY(scope,source,conversation,request_id))''')
        db.execute('''CREATE TABLE IF NOT EXISTS link_state (
            account_id TEXT PRIMARY KEY, scope TEXT NOT NULL, state TEXT NOT NULL,
            number TEXT, detail TEXT, updated_at REAL NOT NULL)''')

    @staticmethod
    def _qr_account(db, account_id):
        row = db.execute('SELECT scope,data FROM accounts WHERE id=?', (account_id,)).fetchone()
        if not row:
            raise LookupError('Account unavailable')
        data = json.loads(row[1])
        if data.get('channel') != 'whatsapp' or data.get('connection_mode') != 'qr':
            raise LookupError('Account unavailable')
        return row[0], data

    # Trusted link-service calls.

    def linked_accounts(self):
        """QR accounts whose owner switched linking on."""
        with self._tx() as db:
            rows = db.execute('SELECT id,scope,data FROM accounts').fetchall()
        result = []
        for identifier, scope, raw in rows:
            data = json.loads(raw)
            if data.get('channel') == 'whatsapp' and data.get('connection_mode') == 'qr' and data.get('link_enabled'):
                result.append(dict(id=identifier, scope=scope, label=data['label']))
        return result

    def set_link_state(self, account_id, state, *, number=None, detail=None):
        if state not in LINK_STATES:
            raise ValueError('Unknown link state')
        if number is not None and not re.fullmatch(r'\+[1-9][0-9]{6,14}', str(number)):
            raise ValueError('Linked number must be +E.164')
        with self._tx() as db:
            scope, data = self._qr_account(db, account_id)
            previous = db.execute('SELECT number FROM link_state WHERE account_id=?', (account_id,)).fetchone()
            number = number or (previous[0] if previous and state == 'connected' else None)
            db.execute('INSERT OR REPLACE INTO link_state VALUES (?,?,?,?,?,?)',
                       (account_id, scope, state, number, str(detail or '')[:200] or None, time.time()))
            data['connection_status'] = 'connected' if state == 'connected' else 'not_connected'
            if number:
                data['linked_number'] = number
            db.execute('UPDATE accounts SET data=? WHERE id=?', (json.dumps(data), account_id))

    def record_phone_message(self, account_id, conversation_id, text, provider_id, at=None):
        """A reply someone typed on the linked phone itself: store it and pause AI for that chat."""
        self._text(text, 65536, empty=True)
        self._text(provider_id, 256)
        with self._tx() as db:
            scope, _ = self._qr_account(db, account_id)
            event = 'phone:' + provider_id
            if db.execute('SELECT 1 FROM messages WHERE scope=? AND account_id=? AND conversation_id=? AND event_id=?',
                          (scope, account_id, conversation_id, event)).fetchone():
                return False
            bot_id = self._routed_bot(db, scope, account_id)
            data = dict(account_id=account_id, bot_id=bot_id, conversation_id=conversation_id, event_id=event,
                        text=text, origin='phone', id=uuid.uuid4().hex, status='sent_from_phone',
                        created_at=at or time.time())
            payload = json.dumps({k: data[k] for k in ('account_id', 'bot_id', 'conversation_id', 'event_id', 'text')}, sort_keys=True)
            db.execute('INSERT INTO messages (id,scope,account_id,conversation_id,event_id,payload,data) VALUES (?,?,?,?,?,?,?)',
                       (data['id'], scope, account_id, conversation_id, event, payload, json.dumps(data)))
            if bot_id:
                handoff = self._handoff(db, scope, bot_id, conversation_id)
                if not handoff or not handoff['ai_paused']:
                    now = time.time()
                    value = dict(handoff or {}, bot_id=bot_id, account_id=account_id, conversation_id=conversation_id,
                                 version=(handoff or {}).get('version', 0) + 1, reason='Replied from the phone',
                                 updated_at=now, updated_by=None, status='responded', assignee_id=None, ai_paused=True,
                                 opened_at=now, resolved_at=None, first_reply_at=now, last_reply_at=now,
                                 customer=self.conversation_address(db, scope, account_id, conversation_id))
                    db.execute('INSERT OR REPLACE INTO handoffs VALUES (?,?,?,?,?)',
                               (scope, bot_id, account_id, conversation_id, json.dumps(value)))
                    self._fence_lane(db, scope, account_id, conversation_id)
            return True

    def engine_context(self, account_id, conversation_id):
        """Everything the pipeline decides on for one inbound turn, read in one transaction."""
        with self._tx() as db:
            scope, account = self._qr_account(db, account_id)
            bot_id = self._routed_bot(db, scope, account_id)
            bot = self._config_view(db, scope, self._bot_row(db, scope, bot_id)) if bot_id else None
            handoff = self._handoff(db, scope, bot_id, conversation_id) if bot_id else None
            recent = db.execute('''SELECT COUNT(*) FROM messages WHERE scope=? AND account_id=? AND conversation_id=?
                AND json_extract(data,'$.origin')='inbound' AND json_extract(data,'$.received_at')>?''',
                                (scope, account_id, conversation_id, time.time() - 60)).fetchone()[0]
            own = frozenset(row[0] for row in db.execute(
                'SELECT provider_id FROM outbox WHERE scope=? AND account_id=? AND provider_id IS NOT NULL', (scope, account_id)))
            row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?',
                             (scope, account_id, conversation_id)).fetchone()
        kind, owner = json.loads(scope)
        return dict(scope=scope, scope_kind=kind, tenant=owner if kind == 'business' else None,
                    owner_id=owner if kind == 'personal' else None, account=account, bot=bot,
                    handoff_active=bool(handoff and handoff['ai_paused']),
                    assigned=bool(handoff and handoff['ai_paused'] and handoff.get('assignee_id')),
                    recent_inbound=recent, own_provider_ids=own,
                    profile=self._profile_view(json.loads(row[0]) if row else {}))

    def record_agent_message(self, account_id, conversation_id, text, provider_id):
        """A proactive send by the owner's agents: shown in the chat, AI left as it was."""
        self._text(provider_id, 256)
        with self._tx() as db:
            scope, _ = self._qr_account(db, account_id)
            now, address = time.time(), conversation_id[3:]
            data = dict(account_id=account_id, bot_id=self._routed_bot(db, scope, account_id), conversation_id=conversation_id,
                        event_id='agent:' + provider_id, text=str(text)[:65536], origin='agent', id=uuid.uuid4().hex,
                        status='sent_by_agent', created_at=now)
            payload = json.dumps({k: data[k] for k in ('account_id', 'bot_id', 'conversation_id', 'event_id', 'text')}, sort_keys=True)
            db.execute('INSERT OR IGNORE INTO messages (id,scope,account_id,conversation_id,event_id,payload,data) VALUES (?,?,?,?,?,?,?)',
                       (data['id'], scope, account_id, conversation_id, data['event_id'], payload, json.dumps(data)))
            db.execute('''INSERT INTO conversation_addresses VALUES(?,?,?,?,?,?)
                ON CONFLICT(scope,account_id,conversation_id) DO NOTHING''', (scope, account_id, conversation_id, address, now, now))

    def follow_up_due(self, account_id, now=None):
        """Chats on this line where the lead went quiet after our reply and a follow-up is due."""
        now = now or time.time()
        with self._tx() as db:
            scope, _ = self._qr_account(db, account_id)
            bot_id = self._routed_bot(db, scope, account_id)
            if not bot_id:
                return []
            bot = self._bot_row(db, scope, bot_id)
            wait = bot.get('follow_up_minutes') or 0
            if not wait or not bot['enabled']:
                return []
            due = []
            for conversation, in db.execute('SELECT conversation_id FROM conversation_addresses WHERE scope=? AND account_id=? AND last_seen>?',
                                            (scope, account_id, now - FOLLOW_WINDOW)).fetchall():
                rows = [json.loads(r[0]) for r in db.execute(
                    'SELECT data FROM messages WHERE scope=? AND account_id=? AND conversation_id=? ORDER BY seq DESC LIMIT 12',
                    (scope, account_id, conversation))]
                customer = next((m for m in rows if m.get('origin') == 'inbound'), None)
                if not rows or not customer or _origin(rows[0]) not in ('ai', 'followup'):
                    continue
                handoff = self._handoff(db, scope, bot_id, conversation)
                flags = db.execute('SELECT quiet,ignored FROM chat_flags WHERE scope=? AND account_id=? AND conversation_id=?',
                                   (scope, account_id, conversation)).fetchone()
                if (handoff and handoff['ai_paused']) or (flags and (flags[0] or flags[1])):
                    continue
                text = customer.get('text') or ''
                if STOP.search(text) or AWAY.search(text):
                    continue
                since = rows[:rows.index(customer)]
                sent = [m for m in since if _origin(m) == 'followup']
                row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?',
                                 (scope, account_id, conversation)).fetchone()
                hunt = bool(row and json.loads(row[0]).get('hunt'))
                if len(sent) >= (2 if hunt else 1):
                    continue
                # Hunt mode: the first follow-up comes sooner, the second three times later.
                needed = (wait / 2 if hunt else wait) if not sent else wait * 3
                last_at = rows[0].get('created_at') or rows[0].get('received_at') or now
                if now - last_at >= needed * 60:
                    due.append(dict(conversation_id=conversation, address=self.conversation_address(db, scope, account_id, conversation),
                                    number=len(sent) + 1, last_id=customer['id']))
            return due

    def conversation_turns(self, account_id, conversation_id, limit=24):
        """Recent text for the AI prompt: customer lines are 'user', ours are 'assistant'."""
        with self._tx() as db:
            scope, _ = self._qr_account(db, account_id)
            rows = db.execute('SELECT id,data FROM messages WHERE scope=? AND account_id=? AND conversation_id=? ORDER BY seq DESC LIMIT ?',
                              (scope, account_id, conversation_id, limit * 2)).fetchall()
            sent = {row[0] for row in db.execute(
                "SELECT message_id FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status IN "
                "('provider_accepted','sent','delivered','read','confirmed_delivered')", (scope, account_id, conversation_id))}
        turns = []
        for identifier, raw in reversed(rows):
            data = json.loads(raw)
            text = (data.get('text') or '').strip()
            if not text:
                continue
            if data.get('origin') == 'inbound':
                turns.append(dict(role='user', text=text))
            elif data.get('origin') in ('phone', 'agent') or identifier in sent:
                turns.append(dict(role='assistant', text=text))
        return turns[-limit:]

    def merge_auto_profile(self, account_id, conversation_id, fields, source):
        """Fill unknown profile facts. Owner-checked values and earlier facts are kept."""
        if source not in ('phone_prefix', 'whatsapp_name', 'customer_statement'):
            raise ValueError('Unknown profile source')
        with self._tx() as db:
            scope, _ = self._qr_account(db, account_id)
            key = (scope, account_id, conversation_id)
            if not db.execute('SELECT 1 FROM conversation_addresses WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone():
                return {}
            row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone()
            profile = json.loads(row[0]) if row else {}
            auto = profile.setdefault('auto', {})
            changed = {}
            for field, value in (fields or {}).items():
                allowed = AUTO_FIELDS.get(field, False)
                if allowed is False or not isinstance(value, str):
                    continue
                value = re.sub(r'\s+', ' ', value).strip()[:80]
                if not value or value.lower() == 'unknown' or (allowed and value.lower() not in allowed):
                    continue
                value = value.lower() if allowed else value
                if field == 'name' and profile.get('name'):
                    continue
                current = auto.get(field)
                if current:
                    # A customer's own words outrank a display name or phone prefix;
                    # name and country keep their first value, the rest follow the chat.
                    weaker = current['source'] == 'customer_statement' and source != 'customer_statement'
                    fixed = field in ('name', 'country') and current['source'] == source
                    if weaker or fixed or current['value'] == value:
                        continue
                auto[field] = dict(value=value, source=source, at=time.time())
                changed[field] = value
            if changed:
                db.execute('INSERT INTO customer_profiles VALUES(?,?,?,?) ON CONFLICT(scope,account_id,conversation_id) DO UPDATE SET data=excluded.data',
                           (*key, json.dumps(profile)))
            return changed

    def set_memory(self, account_id, conversation_id, memory):
        """The running memory of one customer chat: summary, stage, next step and what they already answered."""
        clean = dict(summary=str(memory.get('summary') or '')[:700], stage=str(memory.get('stage') or '')[:60],
                     next_step=str(memory.get('next_step') or '')[:200],
                     answered=[str(a)[:80] for a in (memory.get('answered') or []) if str(a).strip()][:20], at=time.time())
        with self._tx() as db:
            scope, _ = self._qr_account(db, account_id)
            key = (scope, account_id, conversation_id)
            row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone()
            profile = json.loads(row[0]) if row else {}
            profile['memory'] = clean
            db.execute('INSERT INTO customer_profiles VALUES(?,?,?,?) ON CONFLICT(scope,account_id,conversation_id) DO UPDATE SET data=excluded.data',
                       (*key, json.dumps(profile)))
        return clean

    def chat_profile(self, account_id, conversation_id):
        with self._tx() as db:
            scope, _ = self._qr_account(db, account_id)
            row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?',
                             (scope, account_id, conversation_id)).fetchone()
        return self._profile_view(json.loads(row[0]) if row else {})

    @staticmethod
    def _profile_view(profile):
        auto = profile.get('auto', {})
        view = {field: (auto.get(field) or {}).get('value') for field in AUTO_FIELDS}
        view.update(name=profile.get('name') or view['name'], stage=profile.get('stage'), notes=profile.get('notes'),
                    hunt=bool(profile.get('hunt')), checked=sorted(k for k in ('name', 'stage', 'notes') if profile.get(k)),
                    memory=profile.get('memory') or {})
        return view

    def add_owner_request(self, account_id, text):
        """A system-changing request from the owner's self chat, held for approval in the web workspace."""
        self._text(text, 4000)
        with self._tx() as db:
            scope, _ = self._qr_account(db, account_id)
            identifier = uuid.uuid4().hex
            db.execute('INSERT INTO owner_requests VALUES (?,?,?,?,?,?,?,?)',
                       (identifier, scope, account_id, text, 'waiting', time.time(), None, None))
        return identifier

    # Assimilis agent: settings and chat per workspace.

    def _agent_settings(self, db, scope):
        row = db.execute('SELECT data FROM agent_settings WHERE scope=?', (scope,)).fetchone()
        return dict(AGENT_DEFAULTS, **(json.loads(row[0]) if row else {}))

    def agent_settings(self, actor, scope=None):
        """A workspace's agent settings; creators and admins may name another workspace."""
        scope = self._agent_scope(actor, scope)
        with self._tx() as db:
            return dict(self._agent_settings(db, scope), scope=scope)

    def _agent_scope(self, actor, scope):
        own = self._scope(actor)
        if scope is None or scope == own:
            return own
        if self._identity(actor).get('role') not in ('developer', 'admin'):
            raise PermissionError('Only admins manage another workspace')
        if not isinstance(scope, str) or len(scope) > 200:
            raise ValueError('Invalid workspace')
        return scope

    def set_agent_settings(self, actor, data, scope=None):
        """Owners choose provider, model and fallbacks; only admins change tools or switch an agent off."""
        from .config import PROVIDERS
        scope = self._agent_scope(actor, scope)
        admin = self._identity(actor).get('role') in ('developer', 'admin')
        # mcp_servers is validated by the accounts service (controlplane/assimilis_tools.py) before it reaches here.
        allowed = {'provider', 'model', 'fallbacks', 'mcp_servers', 'payments'} | ({'toolsets', 'enabled'} if admin else set())
        if not isinstance(data, dict) or set(data) - allowed:
            raise ValueError('Unknown or not permitted agent setting')
        if data.get('provider') not in (None, *PROVIDERS, *AGENT_PROVIDERS) or not isinstance(data.get('model', ''), str) or len(data.get('model', '')) > 128:
            raise ValueError('Invalid provider or model')
        fallbacks = data.get('fallbacks', [])
        if not isinstance(fallbacks, list) or len(fallbacks) > 2 or any(
                not isinstance(f, dict) or set(f) != {'provider', 'model'} or f['provider'] not in (*PROVIDERS, *AGENT_PROVIDERS)
                or not isinstance(f['model'], str) or not f['model'] for f in fallbacks):
            raise ValueError('Up to two fallbacks, each a provider and a model')
        if 'toolsets' in data and (not isinstance(data['toolsets'], list) or set(data['toolsets']) - set(AGENT_TOOLSETS)):
            raise ValueError('Unknown tool')
        if 'payments' in data and (not isinstance(data['payments'], list) or len(data['payments']) > 8):
            raise ValueError('At most 8 payment options')
        if 'mcp_servers' in data and (not isinstance(data['mcp_servers'], dict) or len(data['mcp_servers']) > 20):
            raise ValueError('At most 20 MCP servers')
        if 'enabled' in data and type(data['enabled']) is not bool:
            raise ValueError('Enabled must be Boolean')
        with self._tx() as db:
            merged = dict(self._agent_settings(db, scope), **data)
            db.execute('INSERT OR REPLACE INTO agent_settings VALUES (?,?)', (scope, json.dumps(merged)))
            self._team_event(db, scope, actor, 'agent_settings', sorted(data))
        return dict(merged, scope=scope)

    def payment_options(self, scope):
        """Trusted: the payment links a workspace gave its WhatsApp bot."""
        with self._tx() as db:
            return list(self._agent_settings(db, scope).get('payments') or [])

    def agent_scopes(self, actor):
        """Every workspace with its agent settings, for the creator's and admins' policy view."""
        if self._identity(actor).get('role') not in ('developer', 'admin'):
            raise PermissionError('Admins only')
        with self._tx() as db:
            scopes = sorted({r[0] for r in db.execute('SELECT scope FROM accounts')} | {r[0] for r in db.execute('SELECT scope FROM agent_settings')})
            return [dict(self._agent_settings(db, scope), scope=scope) for scope in scopes]

    def add_agent_message(self, scope, role, text, *, files=(), status='done', source='web', clear_confirmation=False, memory=()):
        """Trusted: the engine records the conversation with a workspace's agent."""
        if role not in ('user', 'assistant') or source not in ('web', 'whatsapp', 'schedule', 'chatgpt'):
            raise ValueError('Invalid agent message')
        with self._tx() as db:
            if clear_confirmation:
                db.execute('DELETE FROM owner_chat_confirmations WHERE scope=? AND source=? AND conversation=?',
                           (scope, source, 'agent'))
            steps = [dict(stage=str(m.get('stage'))[:24], message=str(m.get('message'))[:200]) for m in list(memory)[:12] if isinstance(m, dict)]
            cursor = db.execute('INSERT INTO agent_messages(scope,role,text,files,status,source,at,memory) VALUES (?,?,?,?,?,?,?,?)',
                                (scope, role, str(text)[:20000], json.dumps(list(files)[:20]), status, source, time.time(), json.dumps(steps)))
            return cursor.lastrowid

    def agent_started(self, scope):
        """Trusted: whether anyone in this workspace has written to its agent yet."""
        with self._tx() as db:
            return db.execute("SELECT 1 FROM agent_messages WHERE scope=? AND role='user' LIMIT 1", (scope,)).fetchone() is not None

    def agent_history(self, scope, limit=20):
        with self._tx() as db:
            rows = db.execute("SELECT role,text FROM agent_messages WHERE scope=? AND status='done' ORDER BY seq DESC LIMIT ?",
                              (scope, limit)).fetchall()
        return [dict(role=r, text=t) for r, t in reversed(rows)]

    def agent_messages(self, actor, after=0):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            rows = db.execute('SELECT seq,role,text,files,status,source,at,memory FROM agent_messages WHERE scope=? AND seq>? ORDER BY seq DESC LIMIT 200',
                              (scope, after)).fetchall()
        return [dict(seq=q, role=r, text=t, files=json.loads(f), status=st, source=so, at=a, memory=json.loads(mem or '[]'))
                for q, r, t, f, st, so, a, mem in reversed(rows)]

    # Schedules: at a set time, ask the workspace's Assimilis something, or send a WhatsApp message.

    @staticmethod
    def next_run(when, offset_minutes, after):
        """Next UTC time for a daily, weekly or one-off local time, after `after`; None when done."""
        import datetime
        zone = datetime.timezone(datetime.timedelta(minutes=offset_minutes))
        hour, minute = (int(x) for x in when['time'].split(':'))
        now = datetime.datetime.fromtimestamp(after, zone)
        if when['type'] == 'once':
            moment = datetime.datetime.strptime(when['date'] + ' ' + when['time'], '%Y-%m-%d %H:%M').replace(tzinfo=zone)
            return moment.timestamp() if moment.timestamp() > after else None
        candidate = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        for _ in range(8):
            if candidate.timestamp() > after and (when['type'] == 'daily' or candidate.weekday() == when['weekday']):
                return candidate.timestamp()
            candidate += datetime.timedelta(days=1)
        return None

    def add_schedule(self, actor, data):
        self._fields(data, ('kind', 'when'), ('prompt', 'text', 'to', 'deliver', 'offset_minutes'))
        when, kind = data['when'], data['kind']
        if not isinstance(when, dict) or when.get('type') not in ('daily', 'weekly', 'once') or not re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', str(when.get('time'))):
            raise ValueError('Choose daily, weekly or once, and a time like 09:00')
        if when['type'] == 'weekly' and when.get('weekday') not in range(7):
            raise ValueError('Choose a weekday')
        if when['type'] == 'once' and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(when.get('date'))):
            raise ValueError('Choose a date')
        offset = data.get('offset_minutes', -300)
        if type(offset) is not int or not -720 <= offset <= 840:
            raise ValueError('Invalid time zone')
        scope = self._scope(actor)
        if kind == 'agent':
            self._text(data.get('prompt'), 4000)
        elif kind == 'message':
            self._text(data.get('text'), 4096)
            if not isinstance(data.get('to'), str) or not re.fullmatch(r'\+[1-9][0-9]{6,14}', data['to']):
                raise ValueError('Send to a +country-code number')
            with self._tx() as db:
                # Only people already in this workspace's chats (or the owner's own lines): no cold messaging.
                known = db.execute('SELECT 1 FROM conversation_addresses WHERE scope=? AND address=?', (scope, data['to'])).fetchone() or \
                    db.execute('SELECT 1 FROM link_state WHERE scope=? AND number=?', (scope, data['to'])).fetchone()
            if not known:
                raise ValueError('Scheduled messages go only to people already in your chats')
        else:
            raise ValueError('Unknown schedule')
        deliver = data.get('deliver', ['chat'])
        if not isinstance(deliver, list) or not set(deliver) <= {'chat', 'whatsapp'}:
            raise ValueError('Deliver to chat and/or WhatsApp')
        value = {k: data[k] for k in ('kind', 'when', 'prompt', 'text', 'to') if k in data}
        value.update(deliver=deliver, offset_minutes=offset, created_at=time.time())
        identifier, first = uuid.uuid4().hex, self.next_run(when, offset, time.time())
        if first is None:
            raise ValueError('That time has already passed')
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            if db.execute('SELECT COUNT(*) FROM agent_schedules WHERE scope=? AND enabled=1', (scope,)).fetchone()[0] >= 50:
                raise ValueError('At most 50 active schedules')
            db.execute('INSERT INTO agent_schedules VALUES (?,?,?,?,?,1)', (identifier, scope, actor['id'], json.dumps(value), first))
        return dict(value, id=identifier, next_run=first, enabled=True)

    def schedules(self, actor):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            rows = db.execute('SELECT id,data,next_run,enabled FROM agent_schedules WHERE scope=? ORDER BY enabled DESC, next_run', (scope,)).fetchall()
        return [dict(json.loads(d), id=i, next_run=n, enabled=bool(e)) for i, d, n, e in rows]

    def delete_schedule(self, actor, identifier):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            if not db.execute('DELETE FROM agent_schedules WHERE scope=? AND id=?', (scope, identifier)).rowcount:
                raise LookupError('Schedule unavailable')
        return dict(id=identifier, deleted=True)

    def claim_due_schedules(self, now=None):
        """Trusted: due schedules, each moved to its next time before it runs (a crash never repeats one)."""
        now = now or time.time()
        with self._tx() as db:
            rows = db.execute('SELECT id,scope,user_id,data,next_run FROM agent_schedules WHERE enabled=1 AND next_run<=?', (now,)).fetchall()
            due = []
            for identifier, scope, user, raw, at in rows:
                data = json.loads(raw)
                following = self.next_run(data['when'], data['offset_minutes'], max(now, at))
                data['last_run'] = now
                db.execute('UPDATE agent_schedules SET data=?,next_run=?,enabled=? WHERE id=?',
                           (json.dumps(data), following, int(following is not None), identifier))
                due.append(dict(data, id=identifier, scope=scope, user_id=user))
        return due

    # Owner views and switches.

    def owner_requests(self, actor):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            rows = db.execute('SELECT id,account_id,text,status,created_at,decided_at FROM owner_requests WHERE scope=? ORDER BY created_at DESC LIMIT 50',
                              (scope,)).fetchall()
        return [dict(id=i, account_id=a, text=t, status=s, created_at=c, decided_at=d) for i, a, t, s, c, d in rows]

    def clear_owner_chat_requests(self, actor, source, conversation):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            db.execute('DELETE FROM owner_chat_confirmations WHERE scope=? AND source=? AND conversation=?',
                       (scope, source, conversation))

    def _owner_chat_check(self, db, actor, scope, chat):
        user = self._identity(actor)
        if user['id'] != chat['creator_id'] or user['role'] != 'developer':
            raise PermissionError('Only the canonical creator can decide Requests from chat')
        if chat['source'] not in ('web', 'whatsapp'):
            raise PermissionError('Chat source unavailable')
        if chat['source'] == 'whatsapp':
            account_scope, account = self._qr_account(db, chat['account_id'])
            link = db.execute('SELECT state,number FROM link_state WHERE account_id=? AND scope=?',
                              (chat['account_id'], scope)).fetchone()
            number = chat.get('number')
            is_creator_direct = bool(user['id'] == chat.get('creator_id') and number == '+18763293677')
            valid_number = bool(link and (link[1] == number or is_creator_direct))
            if (account_scope != scope or not account.get('link_enabled') or not number or
                    not link or link[0] != 'connected' or not valid_number or chat['conversation'] != 'wa:' + number):
                raise PermissionError('Own connected self chat required')
        return user

    def show_owner_chat_requests(self, actor, *, creator_id, source, conversation, account_id=None, number=None, request_id=None):
        """Trusted server context: show and bind current eligible Requests, never a global yes."""
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            self._owner_chat_check(db, actor, scope, dict(creator_id=creator_id, source=source,
                                   conversation=conversation, account_id=account_id, number=number))
            now = time.time()
            rows = db.execute('''SELECT id,account_id,text FROM owner_requests
                WHERE scope=? AND status='waiting' AND created_at>=? AND created_at<=?
                ORDER BY created_at DESC''', (scope, now - 86400, now)).fetchall()
            rows = [r for r in rows if (account_id is None or r[1] == account_id) and
                    (request_id is None or r[0] == request_id)]
            db.execute('DELETE FROM owner_chat_confirmations WHERE scope=? AND source=? AND conversation=?',
                       (scope, source, conversation))
            db.executemany('INSERT INTO owner_chat_confirmations VALUES (?,?,?,?,?)',
                           [(scope, source, conversation, r[0], now) for r in rows])
        return [dict(id=i, account_id=a, text=t) for i, a, t in rows]

    def decide_owner_request(self, actor, request_id, approve, *, chat=None):
        from . import ConflictError
        if type(approve) is not bool:
            raise ValueError('Approve must be Boolean')
        user = self._identity(actor)
        if user.get('role') not in ('developer', 'admin'):
            raise PermissionError('Only the creator and admins approve system requests')
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            if chat is not None:
                # Re-resolve canonical identity after the database lock, not caller role claims.
                user = self._owner_chat_check(db, actor, scope, chat)
                if request_id is None:
                    refs = db.execute('''SELECT r.id,r.text,r.status,r.created_at,c.shown_at
                        FROM owner_chat_confirmations c JOIN owner_requests r
                        ON r.id=c.request_id AND r.scope=c.scope
                        WHERE c.scope=? AND c.source=? AND c.conversation=?''',
                        (scope, chat['source'], chat['conversation'])).fetchall()
                    if not refs:
                        return None  # An ordinary yes/no is still ordinary conversation.
                    now = time.time()
                    eligible = [r for r in refs if r[2] == 'waiting' and
                                now - 86400 <= r[3] <= now and now - 300 <= r[4] <= now]
                    if len(eligible) != 1 or len(refs) != 1:
                        if eligible and len(refs) > 1:
                            raise ConflictError('Which request? Use approve <ID> or reject <ID>:\n' +
                                                '\n'.join('%s: %s' % (r[0], r[1][:120]) for r in eligible))
                        raise ConflictError('Confirmation expired or request already decided. Send requests to review pending work.')
                    request_id = eligible[0][0]
            row = db.execute('SELECT account_id,text,status,created_at FROM owner_requests WHERE id=? AND scope=?', (request_id, scope)).fetchone()
            if not row:
                raise LookupError('Request unavailable')
            if chat is not None and (not time.time() - 86400 <= row[3] <= time.time() or
                                     (chat.get('account_id') is not None and row[0] != chat['account_id'])):
                raise LookupError('Request unavailable or expired; review it in Requests')
            if row[2] != 'waiting':
                raise ConflictError('Request already decided')
            db.execute('UPDATE owner_requests SET status=?,decided_at=?,decided_by=? WHERE id=?',
                       ('approved' if approve else 'declined', time.time(), user['id'], request_id))
        return dict(id=request_id, account_id=row[0], text=row[1], status='approved' if approve else 'declined')

    def set_link_enabled(self, actor, account_id, enabled):
        if type(enabled) is not bool:
            raise ValueError('Enabled must be Boolean')
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            found_scope, data = self._qr_account(db, account_id)
            if found_scope != scope:
                raise LookupError('Account unavailable')
            data['link_enabled'] = enabled
            db.execute('UPDATE accounts SET data=? WHERE id=?', (json.dumps(data), account_id))
        return self.link_status(actor, account_id)

    def link_status(self, actor, account_id):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            found_scope, data = self._qr_account(db, account_id)
            if found_scope != scope:
                raise LookupError('Account unavailable')
            row = db.execute('SELECT state,number,detail,updated_at FROM link_state WHERE account_id=?', (account_id,)).fetchone()
        state, number, detail, updated = row if row else ('off', None, None, None)
        if not data.get('link_enabled'):
            state = 'off'
        return dict(account_id=account_id, enabled=bool(data.get('link_enabled')), state=state, number=number,
                    detail=detail, updated_at=updated)

    def set_hunt(self, actor, account_id, conversation_id, on):
        if type(on) is not bool:
            raise ValueError('Hunt must be Boolean')
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            key = (scope, account_id, conversation_id)
            if not db.execute('SELECT 1 FROM conversation_addresses WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone():
                raise LookupError('Customer unavailable')
            row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone()
            profile = json.loads(row[0]) if row else {}
            profile['hunt'] = on
            db.execute('INSERT INTO customer_profiles VALUES(?,?,?,?) ON CONFLICT(scope,account_id,conversation_id) DO UPDATE SET data=excluded.data',
                       (*key, json.dumps(profile)))
            self._team_event(db, scope, actor, 'hunt_on' if on else 'hunt_off', dict(conversation_id=conversation_id))
        return dict(account_id=account_id, conversation_id=conversation_id, hunt=on)

    def chats(self, actor, account_id):
        """One row per conversation, newest first, for the chat list."""
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            if not db.execute('SELECT 1 FROM accounts WHERE scope=? AND id=?', (scope, account_id)).fetchone():
                raise LookupError('Account unavailable')
            last = {}
            for conversation, seq, raw in db.execute(
                    '''SELECT conversation_id,seq,data FROM messages WHERE seq IN (SELECT MAX(seq) FROM messages
                       WHERE scope=? AND account_id=? GROUP BY conversation_id)''', (scope, account_id)):
                last[conversation] = (seq, json.loads(raw))
            counts = dict(db.execute('SELECT conversation_id,COUNT(*) FROM messages WHERE scope=? AND account_id=? GROUP BY conversation_id',
                                     (scope, account_id)).fetchall())
            addresses = {c: a for c, a in db.execute('SELECT conversation_id,address FROM conversation_addresses WHERE scope=? AND account_id=?',
                                                       (scope, account_id))}
            profiles = {c: json.loads(d) for c, d in db.execute('SELECT conversation_id,data FROM customer_profiles WHERE scope=? AND account_id=?',
                                                                 (scope, account_id))}
            paused = set()
            for raw, in db.execute('SELECT data FROM handoffs WHERE scope=? AND account_id=?', (scope, account_id)):
                handoff = json.loads(raw)
                if handoff['ai_paused']:
                    paused.add(handoff['conversation_id'])
        rows = []
        for conversation, (seq, data) in sorted(last.items(), key=lambda item: -item[1][0]):
            profile = self._profile_view(profiles.get(conversation, {}))
            rows.append(dict(conversation_id=conversation, address=addresses.get(conversation), name=profile['name'],
                             country=profile['country'], stage=profile['stage'], hunt=profile['hunt'],
                             ai_paused=conversation in paused, message_count=counts.get(conversation, 0),
                             last_text=(data.get('text') or '')[:160], last_origin=_origin(data),
                             last_at=data.get('received_at') or data.get('created_at')))
        return rows

    def queue(self, actor, limit=QUEUE_LIMIT):
        """One queue for every account the business has connected (WhatsApp, Gmail, web chat and the rest, as each
        channel's adapter is built): the conversations that need a person first, then the ones being hunted, then the
        newest. Each row names its account and channel, so a reply goes back the way the message came."""
        if type(limit) is not int or not 1 <= limit <= QUEUE_LIMIT:
            raise ValueError('Invalid queue size')
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            accounts = [(i, json.loads(d)) for i, d in db.execute('SELECT id,data FROM accounts WHERE scope=? ORDER BY rowid', (scope,))]
        rows = []
        for account_id, data in accounts:
            for row in self.chats(actor, account_id):
                rows.append(dict(row, account_id=account_id, channel=data.get('channel', ''), account_label=data.get('label', '')))

        def newest(row):
            try:
                return -float(row['last_at'] or 0)
            except (TypeError, ValueError):
                return 0.0
        rows.sort(key=lambda r: (not r['ai_paused'], not r['hunt'], newest(r)))
        channels = {}
        for row in rows:
            channels[row['channel']] = channels.get(row['channel'], 0) + 1
        return dict(total=len(rows), needs_person=sum(1 for r in rows if r['ai_paused']), channels=channels,
                    accounts=len(accounts), conversations=rows[:limit])

    def chat(self, actor, account_id, conversation_id, after=0):
        """Messages of one conversation with their delivery state, profile and handoff."""
        if type(after) is not int or after < 0:
            raise ValueError('Invalid cursor')
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            if not db.execute('SELECT 1 FROM accounts WHERE scope=? AND id=?', (scope, account_id)).fetchone():
                raise LookupError('Account unavailable')
            rows = db.execute('''SELECT seq,id,data FROM messages WHERE scope=? AND account_id=? AND conversation_id=? AND seq>?
                                 ORDER BY seq DESC LIMIT ?''', (scope, account_id, conversation_id, after, CHAT_PAGE)).fetchall()
            delivery = {m: (s, o) for m, s, o in db.execute(
                'SELECT message_id,status,id FROM outbox WHERE scope=? AND account_id=? AND conversation_id=?',
                (scope, account_id, conversation_id))}
            row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?',
                             (scope, account_id, conversation_id)).fetchone()
            bot_id = self._routed_bot(db, scope, account_id)
            handoff = self._handoff(db, scope, bot_id, conversation_id) if bot_id else None
            address = self.conversation_address(db, scope, account_id, conversation_id)
        messages = []
        for seq, identifier, raw in reversed(rows):
            data = json.loads(raw)
            status, operation = delivery.get(identifier, (None, None))
            messages.append(dict(seq=seq, id=identifier, origin=_origin(data), text=data.get('text') or '',
                                 at=data.get('received_at') or data.get('created_at'), delivery=status, operation_id=operation,
                                 attachments=data.get('attachments') or [], unsupported_type=data.get('unsupported_type')))
        return dict(account_id=account_id, conversation_id=conversation_id, address=address, bot_id=bot_id,
                    messages=messages, profile=self._profile_view(json.loads(row[0]) if row else {}),
                    handoff=handoff, cursor=messages[-1]['seq'] if messages else after)
