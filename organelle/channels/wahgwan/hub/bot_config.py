"""Staged, versioned bot metadata. Not a running prompt/provider mutation API."""
import hashlib
import json
import time
import uuid
from typing import Any


class BotConfigMethods:
    _scope: Any
    _tx: Any
    _fields: Any
    _text: Any
    _payload: Any
    _dispatch_scope: Any
    _team_bot: Any
    _budget: Any
    _team_event: Any

    @staticmethod
    def _bot_config_init(db):
        db.execute('''CREATE TABLE IF NOT EXISTS bot_versions (
            scope TEXT NOT NULL, bot_id TEXT NOT NULL, version INTEGER NOT NULL,
            data TEXT NOT NULL, sha256 TEXT NOT NULL, actor_id TEXT NOT NULL, at REAL NOT NULL,
            PRIMARY KEY(scope,bot_id,version))''')

    @staticmethod
    def _save_bot_version(db,scope,bot,actor):
        raw=json.dumps(bot,sort_keys=True,separators=(',',':'))
        db.execute('INSERT OR IGNORE INTO bot_versions VALUES(?,?,?,?,?,?,?)',
                   (scope,bot['id'],bot.get('version',1),raw,hashlib.sha256(raw.encode()).hexdigest(),actor['id'],time.time()))

    def edit_bot(self,actor,data):
        from . import ConflictError
        scope=self._scope(actor)
        self._fields(data,('bot_id','version','label','playbook'))
        self._text(data['bot_id']);self._text(data['label']);self._text(data['playbook'],65536,empty=True)
        if type(data['version']) is not int or data['version']<1:raise ValueError('Version required')
        self._payload(data)
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            bot=self._team_bot(db,actor,scope,data['bot_id'])
            if bot.get('version',1)!=data['version']:raise ConflictError('Bot changed')
            for raw, in db.execute('''SELECT m.data FROM messages m WHERE m.scope=?
                    AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.scope=m.scope
                    AND o.message_id=m.id AND o.status IN
                    ('provider_accepted','sent','delivered','read','failed','cancelled'))''',(scope,)):
                if json.loads(raw)['bot_id']==bot['id']:raise ConflictError('Settle pending bot work before changing policy')
            for status,raw in db.execute("SELECT status,data FROM outbox WHERE scope=? AND status IN ('pending_approval','approved','leased','sending','delivery_unknown')",(scope,)):
                if json.loads(raw)['bot_id']==bot['id']:raise ConflictError('Settle pending bot work before changing policy')
            self._save_bot_version(db,scope,bot,actor)
            result=dict(bot,label=data['label'],playbook=data['playbook'],version=data['version']+1)
            self._save_bot_version(db,scope,result,actor)
            db.execute('UPDATE bots SET data=? WHERE scope=? AND id=?',(json.dumps(result),scope,bot['id']))
            self._team_event(db,scope,actor,'bot_metadata_edited',dict(bot_id=bot['id'],version=result['version']))
            return result

    def bot_versions(self,actor,bot_id):
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            bot=self._team_bot(db,actor,scope,bot_id)
            rows=db.execute('SELECT data,sha256 FROM bot_versions WHERE scope=? AND bot_id=? ORDER BY version',(scope,bot_id)).fetchall()
            result=[]
            for raw,digest in rows:
                if hashlib.sha256(raw.encode()).hexdigest()!=digest:raise ValueError('Version integrity failure')
                result.append(json.loads(raw))
            return result or [dict(bot,version=bot.get('version',1))]

    def clone_bot(self,actor,data):
        scope=self._scope(actor)
        self._fields(data,('bot_id','label'))
        self._text(data['label']);self._text(data['bot_id'])
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            bot=self._team_bot(db,actor,scope,data['bot_id'])
            row=db.execute('SELECT data FROM accounts WHERE scope=? AND id=?',(scope,bot['account_id'])).fetchone()
            if not row:raise LookupError('Account unavailable')
            account=json.loads(row[0])
            self._budget(db,scope,'accounts','max_accounts');self._budget(db,scope,'bots','max_bots')
            account=dict(id=uuid.uuid4().hex,label=data['label']+' account',channel=account['channel'],
                         connection_mode=account['connection_mode'],connection_status='not_connected')
            result=dict(id=uuid.uuid4().hex,account_id=account['id'],label=data['label'],playbook=bot['playbook'],version=1)
            self._payload(result)
            db.execute('INSERT INTO accounts VALUES(?,?,?)',(account['id'],scope,json.dumps(account)))
            db.execute('INSERT INTO bots VALUES(?,?,?,?)',(result['id'],scope,account['id'],json.dumps(result)))
            self._save_bot_version(db,scope,result,actor)
            self._team_event(db,scope,actor,'bot_cloned_clean',dict(bot_id=result['id']))
            return result
