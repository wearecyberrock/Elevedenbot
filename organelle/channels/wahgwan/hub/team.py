"""Bot-specific team desk. Grants never authorize connector or owner APIs."""
import json
import time
import uuid
from typing import Any


class TeamMethods:
    _identity: Any
    _user_scope: Any
    _scope: Any
    _fields: Any
    _text: Any
    _tx: Any
    _dispatch_scope: Any
    _dispatch_event: Any
    _delivery: Any
    _operation: Any
    _recipient: Any
    _payload: Any
    _budget: Any
    conversation_address: Any
    _cancel_holds: Any
    _policy_admits: Any
    _handoff: Any
    _bot_row: Any
    _outbound_full: Any
    _require_window: Any
    capacity: dict
    resolve_user: Any

    @staticmethod
    def _team_init(db):
        db.execute('''CREATE TABLE IF NOT EXISTS staff_grants (
            scope TEXT NOT NULL, bot_id TEXT NOT NULL, user_id TEXT NOT NULL,
            PRIMARY KEY(scope,bot_id,user_id))''')
        db.execute('''CREATE TABLE IF NOT EXISTS handoffs (
            scope TEXT NOT NULL, bot_id TEXT NOT NULL, account_id TEXT NOT NULL,
            conversation_id TEXT NOT NULL, data TEXT NOT NULL,
            PRIMARY KEY(scope,bot_id,conversation_id))''')
        db.execute('''CREATE TABLE IF NOT EXISTS team_audit (
            seq INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL,
            actor_id TEXT NOT NULL, event TEXT NOT NULL, data TEXT NOT NULL, at REAL NOT NULL)''')

    @staticmethod
    def _team_event(db, scope, actor, event, data):
        db.execute('INSERT INTO team_audit(scope,actor_id,event,data,at) VALUES(?,?,?,?,?)',
                   (scope,actor['id'],event,json.dumps(data),time.time()))

    @staticmethod
    def _lane_paused(db, scope, account_id, conversation_id):
        rows = db.execute('SELECT data FROM handoffs WHERE scope=? AND account_id=? AND conversation_id=?',
                          (scope,account_id,conversation_id))
        return any(json.loads(row[0])['ai_paused'] for row in rows)

    @staticmethod
    def _resume_seq(db, scope, account_id, conversation_id):
        rows = db.execute('SELECT data FROM handoffs WHERE scope=? AND account_id=? AND conversation_id=?',
                          (scope,account_id,conversation_id))
        return max((json.loads(row[0]).get('resume_after_seq',0) for row in rows), default=0)

    @staticmethod
    def _lane_human(db, scope, account_id, conversation_id, statuses):
        marks = ','.join('?'*len(statuses))
        rows = db.execute(f'SELECT data FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status IN ({marks})',
                          (scope,account_id,conversation_id,*statuses))
        return [data for data in (json.loads(row[0]) for row in rows) if data.get('origin') == 'human']

    def _reply_allowed(self, db, scope, bot_id, conversation_id, author_id):
        # Recomputed from canonical identity, grant and handoff on every use,
        # including the last-mile send gate; approval alone never suffices.
        handoff = self._handoff(db,scope,bot_id,conversation_id)
        author = self.resolve_user(author_id)
        if not handoff or not handoff['ai_paused'] or not author or author.get('enabled') is not True:
            return False
        if author.get('role') == 'staff':
            return (handoff['assignee_id'] == author_id and bool(author.get('tenant_id'))
                    and json.dumps(['business',author['tenant_id']]) == scope
                    and db.execute('SELECT 1 FROM staff_grants WHERE scope=? AND bot_id=? AND user_id=?',
                                   (scope,bot_id,author_id)).fetchone() is not None)
        try:
            owner_scope = self._user_scope(author)
        except PermissionError:
            return False
        return handoff['assignee_id'] is None and owner_scope == scope

    def _lane_admits(self, db, scope, row):
        if not self._policy_admits(db,scope,row['account_id'],row['conversation_id']):
            return False
        data = json.loads(row['data'])
        if data.get('origin') == 'hold':
            handoff = self._handoff(db,scope,data['bot_id'],row['conversation_id'])
            bot = self._bot_row(db,scope,data['bot_id'])
            return bool(handoff and handoff['ai_paused'] and not handoff.get('first_reply_at')
                        and time.time() - row['created_at'] <= bot['hold_minutes'] * 60)
        if data.get('origin') != 'human':
            return (self._bot_row(db,scope,data['bot_id'])['enabled']
                    and not self._lane_paused(db,scope,row['account_id'],row['conversation_id']))
        return self._reply_allowed(db,scope,data['bot_id'],row['conversation_id'],data['author_id'])

    # Legacy handoff.js threshold: unanswered waits over eight minutes are overdue.
    OVERDUE_SECONDS = 8 * 60

    def _reply_confirmed(self, db, scope, data):
        # Only provider acceptance (or the owner confirming an uncertain send)
        # counts as a staff response. Bookkeeping only: control version unchanged.
        if data.get('origin') != 'human':
            return
        key = (scope,data['bot_id'],data['conversation_id'])
        handoff = self._handoff(db,*key)
        if not handoff or not handoff['ai_paused']:
            return
        now = time.time()
        handoff.update(status='responded',first_reply_at=handoff.get('first_reply_at') or now,last_reply_at=now)
        db.execute('UPDATE handoffs SET data=? WHERE scope=? AND bot_id=? AND conversation_id=?',(json.dumps(handoff),*key))

    @classmethod
    def _handoff_view(cls, handoff, now):
        opened, replied = handoff.get('opened_at'), handoff.get('first_reply_at')
        end = replied or (now if handoff['ai_paused'] else handoff.get('resolved_at') or now)
        return dict(handoff,wait_seconds=max(0,int(end-opened)) if opened else 0,
                    overdue=bool(opened and handoff['ai_paused'] and not replied and now-opened > cls.OVERDUE_SECONDS))

    def _fence_lane(self, db, scope, account_id, conversation_id):
        # Handoff and last-mile admission serialize on this same database lock.
        # A network send admitted earlier cannot be unsent; retain uncertainty.
        rows = db.execute("SELECT id,status FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status IN ('pending_approval','approved','leased','sending')",
                          (scope,account_id,conversation_id)).fetchall()
        for identifier, status in rows:
            status = 'delivery_unknown' if status == 'sending' else 'cancelled'
            db.execute('UPDATE outbox SET status=?,lease_until=NULL,updated_at=? WHERE id=?',
                       (status,time.time(),identifier))
            self._dispatch_event(db,scope,identifier,'handoff_'+status)

    def _desk_scope(self, actor):
        user = self._identity(actor)
        if user['role'] == 'staff' and user.get('tenant_id'):
            return json.dumps(['business', user['tenant_id']])
        return self._user_scope(user)

    def _team_bot(self, db, actor, scope, bot_id):
        # Called only after BEGIN IMMEDIATE. Resolve canonical membership again.
        if self._desk_scope(actor) != scope:
            raise PermissionError('Scope changed')
        user = self._identity(actor)
        row = db.execute('SELECT data FROM bots WHERE scope=? AND id=?', (scope,bot_id)).fetchone()
        if not row:
            raise LookupError('Bot unavailable')
        if user['role'] == 'staff' and not db.execute(
                'SELECT 1 FROM staff_grants WHERE scope=? AND bot_id=? AND user_id=?',
                (scope,bot_id,user['id'])).fetchone():
            raise PermissionError('Bot unavailable')
        return json.loads(row[0])

    def set_staff_grant(self, actor, data):
        scope = self._scope(actor)
        self._fields(data, ('bot_id','user_id','enabled'))
        self._text(data['bot_id']); self._text(data['user_id'])
        if type(data['enabled']) is not bool:
            raise ValueError('Enabled must be Boolean')
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            self._team_bot(db,actor,scope,data['bot_id'])
            owner = self._identity(actor)
            target = self.resolve_user(data['user_id'])
            if (owner['role'] != 'client' or not target or target.get('role') != 'staff'
                    or target.get('tenant_id') != owner.get('tenant_id')
                    or (data['enabled'] and target.get('enabled') is not True)):
                raise PermissionError('Staff membership unavailable')
            key = (scope,data['bot_id'],data['user_id'])
            if data['enabled']:
                db.execute('INSERT OR IGNORE INTO staff_grants VALUES(?,?,?)',key)
            else:
                db.execute('DELETE FROM staff_grants WHERE scope=? AND bot_id=? AND user_id=?',key)
                rows = db.execute('SELECT conversation_id,data FROM handoffs WHERE scope=? AND bot_id=?',key[:2]).fetchall()
                for conversation, raw in rows:
                    handoff = json.loads(raw)
                    if handoff.get('assignee_id') == data['user_id'] and handoff['ai_paused']:
                        handoff.update(assignee_id=None,status='responded' if handoff.get('first_reply_at') else 'waiting',version=handoff['version']+1,updated_at=time.time())
                        db.execute('UPDATE handoffs SET data=? WHERE scope=? AND bot_id=? AND conversation_id=?',
                                   (json.dumps(handoff),scope,data['bot_id'],conversation))
                        self._fence_lane(db,scope,handoff['account_id'],conversation)
            self._dispatch_event(db,scope,None,'staff_granted' if data['enabled'] else 'staff_revoked')
            self._team_event(db,scope,actor,'grant_changed',data)
            return dict(data)

    def change_handoff(self, actor, data):
        from . import ConflictError
        self._fields(data,('bot_id','conversation_id','action','version','reason'),('assignee_id',))
        for key in ('bot_id','conversation_id','reason'):
            self._text(data[key],512)
        if type(data['version']) is not int or data['version'] < 0:
            raise ValueError('Version required')
        action = data['action']
        if action not in ('open','claim','assign','resolve'):
            raise ValueError('Invalid handoff action')
        if (action == 'assign') != ('assignee_id' in data):
            raise ValueError('Assignee only allowed for assign')
        scope = self._desk_scope(actor)
        with self._tx() as db:
            bot = self._team_bot(db,actor,scope,data['bot_id'])
            user = self._identity(actor)
            key = (scope,bot['id'],data['conversation_id'])
            previous = self._handoff(db,*key)
            if data['version'] != (previous['version'] if previous else 0):
                raise ConflictError('Handoff changed')
            now = time.time()
            value = dict(previous or {},bot_id=bot['id'],account_id=bot['account_id'],
                         conversation_id=data['conversation_id'],version=data['version']+1,
                         reason=data['reason'],updated_at=now,updated_by=user['id'])
            if action == 'open':
                if previous and previous['ai_paused']:
                    raise ConflictError('Already open')
                value.update(status='waiting',assignee_id=None,ai_paused=True,opened_at=now,resolved_at=None,
                             first_reply_at=None,last_reply_at=None,
                             customer=self.conversation_address(db,scope,bot['account_id'],data['conversation_id']))
            else:
                if not previous or not previous['ai_paused']:
                    raise ConflictError('No open handoff')
                if action == 'claim':
                    if previous['assignee_id'] is not None:
                        raise ConflictError('Already assigned')
                    if user['role'] != 'staff':
                        raise PermissionError('Staff self-claim required')
                    value.update(status='responded' if previous.get('first_reply_at') else 'assigned',assignee_id=user['id'])
                elif action == 'assign':
                    if user['role'] != 'client':
                        raise PermissionError('Business owner required')
                    self._text(data['assignee_id'])
                    target = self._identity({'id':data['assignee_id']})
                    if target['role'] != 'staff' or target.get('tenant_id') != user.get('tenant_id'):
                        raise PermissionError('Staff unavailable')
                    self._team_bot(db,target,scope,bot['id'])
                    value.update(status='responded' if previous.get('first_reply_at') else 'assigned',assignee_id=target['id'])
                else:
                    if user['role'] == 'staff' and previous['assignee_id'] != user['id']:
                        raise PermissionError('Assigned staff required')
                    # Unsent replies are cancelled by the fence below; one already
                    # being sent must settle first.
                    if self._lane_human(db,scope,bot['account_id'],data['conversation_id'],('leased','sending')):
                        raise ConflictError('Human reply still sending')
                    resume = db.execute('SELECT COALESCE(MAX(seq),0) FROM messages WHERE scope=? AND account_id=? AND conversation_id=?',
                                        (scope,bot['account_id'],data['conversation_id'])).fetchone()[0]
                    value.update(status='resolved',ai_paused=False,resolved_at=now,resume_after_seq=resume)
            # Also cancel work proposed during the hold; resume is future-only.
            self._fence_lane(db,scope,bot['account_id'],data['conversation_id'])
            db.execute('INSERT INTO handoffs VALUES(?,?,?,?,?) ON CONFLICT(scope,bot_id,conversation_id) DO UPDATE SET data=excluded.data',
                       (*key[:2],bot['account_id'],key[2],json.dumps(value)))
            self._team_event(db,scope,actor,'handoff_'+action,value)
            return value

    def human_reply(self, actor, data):
        from . import ConflictError, CapacityError
        self._fields(data,('bot_id','conversation_id','request_id','text'),('recipient',))
        for key in ('bot_id','conversation_id'):
            self._text(data[key],512)
        self._text(data['request_id'],128); self._text(data['text'],4096)
        if not isinstance(data.get('recipient',''),str):
            raise ValueError('Recipient required')
        scope = self._desk_scope(actor)
        with self._tx() as db:
            bot = self._team_bot(db,actor,scope,data['bot_id'])
            user = self._identity(actor)
            account_id, conversation = bot['account_id'], data['conversation_id']
            account = json.loads(db.execute('SELECT data FROM accounts WHERE scope=? AND id=?',(scope,account_id)).fetchone()[0])
            # A provider-verified sender address always wins over a typed one.
            verified = self.conversation_address(db,scope,account_id,conversation)
            if verified and data.get('recipient',verified) != verified:
                raise ValueError('Recipient differs from verified customer')
            data = dict(data,recipient=verified or data.get('recipient'))
            if not data['recipient']:
                raise ValueError('Recipient required')
            self._recipient(account['channel'],data['recipient'])
            message = dict(account_id=account_id,bot_id=bot['id'],conversation_id=conversation,
                           event_id='human:'+data['request_id'],text=data['text'],attachments=[],
                           recipient=data['recipient'],origin='human',author_id=user['id'])
            payload = self._payload(message)
            key = (scope,account_id,conversation,message['event_id'])
            existing = db.execute('SELECT id,payload FROM messages WHERE scope=? AND account_id=? AND conversation_id=? AND event_id=?',key).fetchone()
            if existing:
                if existing[1] != payload:
                    raise ConflictError('Request identity has different reply')
                operation = db.execute('SELECT id FROM outbox WHERE scope=? AND message_id=?',(scope,existing[0])).fetchone()
                return self._delivery(self._operation(db,scope,operation[0]))
            if not self._reply_allowed(db,scope,bot['id'],conversation,user['id']):
                raise PermissionError('Open handoff assigned to you required')
            self._require_window(db,scope,account_id,conversation)
            # Without verified ingress, one typed customer per lane.
            if any(d['recipient'] != data['recipient'] for d in self._lane_human(db,scope,account_id,conversation,
                    ('approved','leased','sending','provider_accepted','sent','delivered','read','failed','delivery_unknown',
                     'confirmed_delivered','confirmed_not_delivered'))):
                raise ConflictError('Recipient differs from this conversation')
            if db.execute("SELECT 1 FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status='delivery_unknown'",
                          (scope,account_id,conversation)).fetchone():
                raise ConflictError('Earlier delivery uncertain; confirm it before replying')
            self._budget(db,scope,'messages','max_pending')
            if self._outbound_full(db,scope):
                raise CapacityError('Outbound proposal capacity reached')
            message_id, identifier, now = uuid.uuid4().hex, uuid.uuid4().hex, time.time()
            self._cancel_holds(db,scope,account_id,conversation,now)
            db.execute('INSERT INTO messages (id,scope,account_id,conversation_id,event_id,payload,data) VALUES (?,?,?,?,?,?,?)',
                       (message_id,*key,payload,json.dumps(dict(message,id=message_id,status='human_reply',created_at=now))))
            operation = {k:message[k] for k in ('account_id','bot_id','conversation_id','text','recipient','origin','author_id')}
            operation.update(channel=account['channel'],connection_mode=account['connection_mode'])
            db.execute('INSERT INTO outbox(id,scope,message_id,account_id,conversation_id,status,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
                       (identifier,scope,message_id,account_id,conversation,'approved',json.dumps(operation),now,now))
            self._dispatch_event(db,scope,identifier,'human_reply_approved')
            self._team_event(db,scope,actor,'human_reply',dict(operation_id=identifier,bot_id=bot['id'],conversation_id=conversation))
            return self._delivery(self._operation(db,scope,identifier))

    def desk(self, actor):
        scope = self._desk_scope(actor)
        with self._tx() as db:
            if self._desk_scope(actor) != scope:
                raise PermissionError('Scope changed')
            user = self._identity(actor)
            rows = db.execute('SELECT id FROM bots WHERE scope=? ORDER BY rowid',(scope,)).fetchall()
            bots = []
            for bot_id, in rows:
                if user['role'] == 'staff' and not db.execute(
                        'SELECT 1 FROM staff_grants WHERE scope=? AND bot_id=? AND user_id=?',
                        (scope,bot_id,user['id'])).fetchone():
                    continue
                bot = self._team_bot(db,actor,scope,bot_id)
                bots.append({key:bot[key] for key in ('id','account_id','label')})
            ids = {bot['id'] for bot in bots}
            accounts = [json.loads(row[0]) for row in db.execute('SELECT data FROM accounts WHERE scope=?',(scope,))]
            accounts = [account for account in accounts if account['id'] in {bot['account_id'] for bot in bots}]
            messages = [json.loads(row[0]) for row in db.execute('SELECT data FROM messages WHERE scope=? ORDER BY seq',(scope,))]
            messages = [message for message in messages if message['bot_id'] in ids]
            grants = [] if user['role'] == 'staff' else [dict(bot_id=row[0],user_id=row[1]) for row in db.execute(
                'SELECT bot_id,user_id FROM staff_grants WHERE scope=? ORDER BY bot_id,user_id',(scope,))]
            handoffs = [json.loads(row[0]) for row in db.execute('SELECT data FROM handoffs WHERE scope=?',(scope,))]
            now = time.time()
            handoffs = [self._handoff_view(value,now) for value in handoffs if value['bot_id'] in ids]
            audit = []
            # Bounded recent audit projection. No staff grant/user directory leakage.
            for row in db.execute('SELECT seq,actor_id,event,data,at FROM team_audit WHERE scope=? ORDER BY seq DESC LIMIT 100',(scope,)):
                data = json.loads(row[3])
                if data.get('bot_id') not in ids or (user['role']=='staff' and not row[2].startswith('handoff_')):
                    continue
                audit.append(dict(seq=row[0],actor_id=row[1],event=row[2],bot_id=data['bot_id'],
                                  conversation_id=data.get('conversation_id'),at=row[4]))
            return dict(bots=bots,accounts=accounts,messages=messages,grants=grants,handoffs=handoffs,
                        audit=list(reversed(audit)))
