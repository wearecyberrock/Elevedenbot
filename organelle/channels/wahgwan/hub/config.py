"""Owner-only bot configuration: versioned playbooks with explicit approval,
operational settings, clean clones and truthful capability states.
Provider selection names a tenant BYOK slot only; no credential is stored here.
"""
import json
import re
import time
import uuid
from typing import Any

PROVIDERS = ('openai', 'anthropic', 'openrouter', 'gemini')
SETTINGS = ('provider', 'model', 'enabled', 'daily_allowance_usd', 'task_allowance_usd',
            'hold_enabled', 'hold_minutes', 'hold_text', 'auto_reply', 'hunt_playbook', 'fallbacks', 'reply_only_to', 'follow_up_minutes',
            'identity', 'identity_name', 'identity_soul')
# Holding defaults preserve legacy instance behaviour (10 minutes, built-in text).
DEFAULTS = dict(revision=0, playbook_version=1, approved_version=1, provider=None, model='',
                enabled=True, daily_allowance_usd=0, task_allowance_usd=0,
                hold_enabled=True, hold_minutes=10, hold_text=None,
                # Owner decision 2026-10-25: AI replies go out without per-message approval.
                auto_reply=True, hunt_playbook='',
                # Tried in order when the main provider fails; each uses the owner's own key.
                fallbacks=[],
                # Testing: when set, AI answers only these numbers.
                reply_only_to=[],
                # Minutes a lead may stay quiet before one follow-up (hunt mode: two). 0 = off.
                follow_up_minutes=0,
                # Who the bot is (engine/identities.py): assistant, marketer, sales, customer_service, receptionist,
                # natural or custom, with an optional persona name and the owner's own words.
                identity='assistant', identity_name='', identity_soul='')


class ConfigMethods:
    _scope: Any
    _tx: Any
    _text: Any
    _fields: Any
    _payload: Any
    _budget: Any
    _account: Any
    _dispatch_scope: Any
    _dispatch_event: Any
    has_credential: Any

    @staticmethod
    def _config_init(db):
        db.execute('''CREATE TABLE IF NOT EXISTS bot_versions (
            scope TEXT NOT NULL, bot_id TEXT NOT NULL, version INTEGER NOT NULL,
            playbook TEXT NOT NULL, created_by TEXT NOT NULL, created_at REAL NOT NULL,
            PRIMARY KEY(scope,bot_id,version))''')

    @staticmethod
    def _bot_row(db, scope, bot_id):
        row = db.execute('SELECT data FROM bots WHERE scope=? AND id=?', (scope, bot_id)).fetchone()
        if not row:
            raise LookupError('Bot unavailable')
        # Bots created before versioning read as their creation playbook, approved.
        return dict(DEFAULTS, **json.loads(row[0]))

    def _versions(self, db, scope, bot):
        rows = db.execute('SELECT version,playbook,created_by,created_at FROM bot_versions WHERE scope=? AND bot_id=? ORDER BY version',
                          (scope, bot['id'])).fetchall()
        found = [dict(version=v, playbook=p, created_by=c, created_at=t) for v, p, c, t in rows]
        if not found or found[0]['version'] != 1:
            found.insert(0, dict(version=1, playbook=bot['playbook'], created_by=None, created_at=None))
        return found

    def _config_view(self, db, scope, bot):
        versions = {v['version']: v['playbook'] for v in self._versions(db, scope, bot)}
        return dict(bot, playbook=versions[bot['playbook_version']], approved_playbook=versions[bot['approved_version']])

    def _save_bot(self, db, scope, bot, actor, event):
        db.execute('UPDATE bots SET data=? WHERE scope=? AND id=?', (json.dumps(bot), scope, bot['id']))
        self._dispatch_event(db, scope, None, event)
        return self._config_view(db, scope, bot)

    def _config_target(self, db, actor, scope, bot_id, revision):
        from . import ConflictError
        self._dispatch_scope(actor, scope)
        bot = self._bot_row(db, scope, bot_id)
        if type(revision) is not int or revision != bot['revision']:
            raise ConflictError('Bot configuration changed')
        bot['revision'] += 1
        return bot

    def bot_config(self, actor, bot_id):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            return self._config_view(db, scope, self._bot_row(db, scope, bot_id))

    def bot_versions(self, actor, bot_id):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            return self._versions(db, scope, self._bot_row(db, scope, bot_id))

    def propose_playbook(self, actor, bot_id, data):
        self._fields(data, ('revision', 'playbook'), ('label',))
        self._text(data['playbook'], 65536, empty=True)
        if 'label' in data:
            self._text(data['label'])
        scope = self._scope(actor)
        with self._tx() as db:
            bot = self._config_target(db, actor, scope, bot_id, data['revision'])
            versions = self._versions(db, scope, bot)
            if not db.execute('SELECT 1 FROM bot_versions WHERE scope=? AND bot_id=? AND version=1', (scope, bot['id'])).fetchone():
                db.execute('INSERT INTO bot_versions VALUES(?,?,?,?,?,?)', (scope, bot['id'], 1, bot['playbook'], '', 0.0))
            version = versions[-1]['version'] + 1
            db.execute('INSERT INTO bot_versions VALUES(?,?,?,?,?,?)',
                       (scope, bot['id'], version, data['playbook'], actor['id'], time.time()))
            bot.update(playbook_version=version, label=data.get('label', bot['label']))
            return self._save_bot(db, scope, bot, actor, 'playbook_proposed')

    def approve_playbook(self, actor, bot_id, data):
        self._fields(data, ('revision', 'version'))
        if type(data['version']) is not int:
            raise ValueError('Version required')
        scope = self._scope(actor)
        with self._tx() as db:
            bot = self._config_target(db, actor, scope, bot_id, data['revision'])
            if data['version'] not in {v['version'] for v in self._versions(db, scope, bot)}:
                raise LookupError('Version unavailable')
            bot['approved_version'] = data['version']
            return self._save_bot(db, scope, bot, actor, 'playbook_approved')

    @staticmethod
    def _settings(data, current):
        for key in ('daily_allowance_usd', 'task_allowance_usd'):
            value = data.get(key, current[key])
            if type(value) not in (int, float) or not 0 <= value <= 100000:
                raise ValueError('Allowance must be a non-negative amount')
        if data.get('provider', current['provider']) not in (None, *PROVIDERS):
            raise ValueError('Unsupported provider')
        if 'model' in data and (not isinstance(data['model'], str) or len(data['model']) > 128):
            raise ValueError('Invalid model')
        if 'fallbacks' in data:
            fallbacks = data['fallbacks']
            if (not isinstance(fallbacks, list) or len(fallbacks) > 2 or any(
                    not isinstance(f, dict) or set(f) != {'provider', 'model'} or f['provider'] not in PROVIDERS
                    or not isinstance(f['model'], str) or not 1 <= len(f['model']) <= 128 for f in fallbacks)):
                raise ValueError('Up to two fallbacks, each a provider and a model')
        if 'reply_only_to' in data:
            numbers = data['reply_only_to']
            if not isinstance(numbers, list) or len(numbers) > 20 or any(
                    not isinstance(n, str) or not re.fullmatch(r'\+[1-9][0-9]{6,14}', n) for n in numbers):
                raise ValueError('Test numbers must be up to 20 numbers in +E.164 form')
        if 'follow_up_minutes' in data and (type(data['follow_up_minutes']) is not int or not 0 <= data['follow_up_minutes'] <= 1440):
            raise ValueError('Follow-up wait must be 0 (off) to 1440 minutes')
        if 'hunt_playbook' in data and (not isinstance(data['hunt_playbook'], str) or len(data['hunt_playbook']) > 20000):
            raise ValueError('Hunt playbook must be at most 20000 characters')
        from engine import identities
        identities.validate(data)
        for key in ('enabled', 'hold_enabled', 'auto_reply'):
            if key in data and type(data[key]) is not bool:
                raise ValueError('Switches must be Boolean')
        if 'hold_minutes' in data and (type(data['hold_minutes']) is not int or not 1 <= data['hold_minutes'] <= 1440):
            raise ValueError('Holding interval must be 1 to 1440 minutes')
        if 'hold_text' in data and data['hold_text'] is not None and (
                not isinstance(data['hold_text'], str) or not data['hold_text'].strip() or len(data['hold_text']) > 1000):
            raise ValueError('Holding text must be 1 to 1000 characters')
        merged = dict(current, **data)
        if merged['task_allowance_usd'] > merged['daily_allowance_usd']:
            raise ValueError('Task allowance cannot exceed daily allowance')
        return merged

    def update_bot_settings(self, actor, bot_id, data):
        self._fields(data, ('revision',), SETTINGS)
        changes = {key: data[key] for key in SETTINGS if key in data}
        scope = self._scope(actor)
        with self._tx() as db:
            bot = self._config_target(db, actor, scope, bot_id, data['revision'])
            bot = self._settings(changes, bot)
            if changes.get('enabled') is False:
                self._stop_bot_work(db, scope, bot['id'])
            return self._save_bot(db, scope, bot, actor, 'bot_settings_changed')

    def _stop_bot_work(self, db, scope, bot_id):
        # Unstarted AI work stops now; an admitted send cannot be recalled.
        rows = db.execute("SELECT id,data FROM outbox WHERE scope=? AND status IN ('pending_approval','approved','leased')", (scope,)).fetchall()
        for identifier, raw in rows:
            data = json.loads(raw)
            if data['bot_id'] == bot_id and data.get('origin') != 'human':
                db.execute("UPDATE outbox SET status='cancelled',lease_until=NULL,updated_at=? WHERE id=?", (time.time(), identifier))
                self._dispatch_event(db, scope, identifier, 'bot_disabled_cancelled')

    def clone_bot(self, actor, bot_id, data):
        self._fields(data, ('label', 'account_id'))
        self._text(data['label'])
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            source = self._config_view(db, scope, self._bot_row(db, scope, bot_id))
            self._account(db, scope, data['account_id'])
            self._budget(db, scope, 'bots', 'max_bots')
            # Approved policy and settings only: no grants, history, drafts or spend.
            clone = dict(DEFAULTS, id=uuid.uuid4().hex, label=data['label'], account_id=data['account_id'],
                         playbook=source['approved_playbook'], enabled=False,
                         **{key: source[key] for key in SETTINGS if key != 'enabled'})
            self._payload(clone)
            db.execute('INSERT INTO bots VALUES (?,?,?,?)', (clone['id'], scope, clone['account_id'], json.dumps(clone)))
            self._dispatch_event(db, scope, None, 'bot_cloned')
            return self._config_view(db, scope, clone)

    def capability(self, actor, bot_id):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            bot = self._bot_row(db, scope, bot_id)
            acc_row = db.execute('SELECT data FROM accounts WHERE scope=? AND id=?', (scope, bot['account_id'])).fetchone()
            account = json.loads(acc_row[0]) if acc_row else {}
        reasons = []
        if not bot['enabled']:
            reasons.append('bot_disabled')
        if bot['provider'] is None:
            reasons.append('provider_not_selected')
        elif not (self.has_credential and self.has_credential(actor['id'], bot['provider'])):
            reasons.append('provider_credential_missing')
        if account.get('connection_status') != 'connected':
            reasons.append('account_not_connected')
        # Linked (QR) lines answer through the link service; other modes have no runtime yet.
        if account.get('connection_mode') != 'qr':
            reasons.append('contained_runtime_unavailable')
        return dict(bot_id=bot['id'], ready=not reasons, reasons=reasons)

    def runtime_config(self, actor, bot_id):
        from . import ConflictError
        config = self.bot_config(actor, bot_id)
        if not config['enabled']:
            raise ConflictError('Bot disabled')
        return dict(bot_id=config['id'], account_id=config['account_id'], playbook=config['approved_playbook'],
                    playbook_version=config['approved_version'], provider=config['provider'], model=config['model'])
