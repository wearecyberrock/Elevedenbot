"""Durable outbound lifecycle. Internal lease/receipt methods are not browser APIs.
No transport is called here; approved data still requires a verified connector.
"""
import json
import re
import secrets
import time
import uuid
from typing import Any

PENDING=('pending_approval','approved','leased','sending')
TERMINAL=('provider_accepted','sent','delivered','read','failed','cancelled','delivery_unknown','confirmed_delivered','confirmed_not_delivered')

class DispatchMethods:
    _scope: Any
    _tx: Any
    _text: Any
    _lane_paused: Any
    _lane_admits: Any
    _resume_seq: Any
    _reply_confirmed: Any
    _require_window: Any
    _bot_row: Any
    _outbound_full: Any
    capacity: dict
    dispatch_capacity: dict

    @staticmethod
    def _dispatch_init(db):
        statements='''
CREATE TABLE IF NOT EXISTS outbox (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,scope TEXT NOT NULL,
 message_id TEXT NOT NULL,account_id TEXT NOT NULL,conversation_id TEXT NOT NULL,
 status TEXT NOT NULL,data TEXT NOT NULL,lease_token TEXT,lease_until REAL,
 provider_id TEXT,created_at REAL NOT NULL,updated_at REAL NOT NULL,worker TEXT,
 UNIQUE(scope,message_id));
CREATE INDEX IF NOT EXISTS outbox_scope_state ON outbox(scope,status,seq);
CREATE TABLE IF NOT EXISTS dispatch_policy (
 scope TEXT NOT NULL,account_id TEXT NOT NULL,paused INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(scope,account_id));
CREATE TABLE IF NOT EXISTS dispatch_audit (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,scope TEXT NOT NULL,operation_id TEXT,
 event TEXT NOT NULL,at REAL NOT NULL);
'''
        for statement in statements.split(';'):
            if statement.strip():db.execute(statement)

    def _dispatch_scope(self,actor,scope):
        if self._scope(actor)!=scope:raise PermissionError('Scope changed')

    @staticmethod
    def _operation(db,scope,operation_id):
        cursor=db.execute('SELECT * FROM outbox WHERE scope=? AND id=?',(scope,operation_id))
        row=cursor.fetchone()
        if not row:raise LookupError('Operation unavailable')
        return dict(zip((c[0] for c in cursor.description),row))

    @staticmethod
    def _delivery(row):
        return dict(json.loads(row['data']),id=row['id'],message_id=row['message_id'],
                    status=row['status'],provider_message_id=row['provider_id'],
                    created_at=row['created_at'],updated_at=row['updated_at'])

    @staticmethod
    def _dispatch_event(db,scope,operation_id,event):
        db.execute('INSERT INTO dispatch_audit(scope,operation_id,event,at) VALUES(?,?,?,?)',
                   (scope,operation_id,event,time.time()))

    def propose_send(self,actor,message_id,recipient):
        from . import ConflictError,CapacityError
        scope=self._scope(actor);self._text(message_id)
        if not isinstance(recipient,str):raise ValueError('Recipient required')
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            row=db.execute('SELECT data FROM messages WHERE scope=? AND id=?',(scope,message_id)).fetchone()
            if not row:raise LookupError('Message unavailable')
            message=json.loads(row[0])
            account_row=db.execute('SELECT data FROM accounts WHERE scope=? AND id=?',(scope,message['account_id'])).fetchone()
            if not account_row:raise LookupError('Account unavailable')
            account=json.loads(account_row[0]);channel=account['channel']
            if message.get('attachments'):raise ValueError('Resolved media transport required')
            self._recipient(channel,recipient)
            if not message['text'].strip():raise ValueError('Message text required')
            existing=db.execute('SELECT id FROM outbox WHERE scope=? AND message_id=?',(scope,message_id)).fetchone()
            if existing:
                operation=self._operation(db,scope,existing[0]);data=self._delivery(operation)
                if data['recipient']!=recipient:raise ConflictError('Recipient differs from original proposal')
                return data
            if self._lane_paused(db,scope,message['account_id'],message['conversation_id']):raise ConflictError('Human handoff active')
            if not self._bot_row(db,scope,message['bot_id'])['enabled']:raise ConflictError('Bot disabled')
            self._require_window(db,scope,message['account_id'],message['conversation_id'])
            seq=db.execute('SELECT seq FROM messages WHERE id=?',(message_id,)).fetchone()[0]
            # Resume is future-only: work held or unproposed at resolve never replays.
            if seq<=self._resume_seq(db,scope,message['account_id'],message['conversation_id']):raise ConflictError('Held backlog is not replayed')
            if self._outbound_full(db,scope):raise CapacityError('Outbound proposal capacity reached')
            data={k:message[k] for k in ('account_id','bot_id','conversation_id','text')}
            data.update(recipient=recipient,channel=channel,connection_mode=account['connection_mode'])
            identifier=uuid.uuid4().hex;now=time.time()
            db.execute('INSERT INTO outbox(id,scope,message_id,account_id,conversation_id,status,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
                       (identifier,scope,message_id,message['account_id'],message['conversation_id'],'pending_approval',json.dumps(data),now,now))
            self._dispatch_event(db,scope,identifier,'proposed')
            return self._delivery(self._operation(db,scope,identifier))

    @staticmethod
    def _recipient(channel,recipient):
        if channel=='whatsapp':
            valid=re.fullmatch(r'\+[1-9][0-9]{7,14}',recipient)
        elif channel in ('gmail','email'):
            valid=re.fullmatch(r'[A-Za-z0-9_.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+',recipient)
        elif channel=='webchat':
            valid=re.fullmatch(r'web:[A-Za-z0-9_-]{22,64}',recipient)
        else:raise ValueError('Transport not enabled for outbound proposals')
        if not valid:raise ValueError('Invalid explicit recipient')

    def approve_send(self,actor,operation_id):
        from . import ConflictError
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope);row=self._operation(db,scope,operation_id)
            if row['status']=='pending_approval':
                db.execute("UPDATE outbox SET status='approved',updated_at=? WHERE id=?",(time.time(),operation_id))
                self._dispatch_event(db,scope,operation_id,'approved')
            elif row['status']!='approved':raise ConflictError('Operation no longer awaiting approval')
            return self._delivery(self._operation(db,scope,operation_id))

    def deliveries(self,actor):
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            ids=db.execute('SELECT id FROM outbox WHERE scope=? ORDER BY seq',(scope,)).fetchall()
            return [self._delivery(self._operation(db,scope,row[0])) for row in ids]

    @staticmethod
    def _paused(db,scope,account_id):
        row=db.execute('SELECT paused FROM dispatch_policy WHERE scope=? AND account_id=?',(scope,account_id)).fetchone()
        return bool(row and row[0])

    def _lease(self,db,scope,lease_token):
        self._text(lease_token,256)
        row=db.execute('SELECT id FROM outbox WHERE scope=? AND lease_token=?',(scope,lease_token)).fetchone()
        if not row:raise LookupError('Lease unavailable')
        return self._operation(db,scope,row[0])

    def claim_send(self,actor,worker_id,lease_seconds=30,*,accounts=None):
        # accounts limits a transport-specific worker to the lines it can serve.
        scope=self._scope(actor);self._text(worker_id,128)
        if type(lease_seconds) is not int or not 1<=lease_seconds<=120:raise ValueError('Invalid lease duration')
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            active=db.execute("SELECT COUNT(*) FROM outbox WHERE scope=? AND status IN ('leased','sending')",(scope,)).fetchone()[0]
            if active>=self.dispatch_capacity['scope']:return None
            ids=db.execute("SELECT id FROM outbox WHERE scope=? AND status='approved' ORDER BY seq",(scope,)).fetchall()
            for identifier, in ids:
                row=self._operation(db,scope,identifier)
                if accounts is not None and row['account_id'] not in accounts:continue
                if self._paused(db,scope,row['account_id']):continue
                if not self._lane_admits(db,scope,row):
                    if json.loads(row['data']).get('origin')=='hold':
                        # A hold that can no longer go out is stale; never send it late.
                        db.execute("UPDATE outbox SET status='cancelled',updated_at=? WHERE id=?",(time.time(),identifier))
                        self._dispatch_event(db,scope,identifier,'hold_expired')
                    continue
                active=db.execute("SELECT COUNT(*) FROM outbox WHERE scope=? AND account_id=? AND status IN ('leased','sending')",(scope,row['account_id'])).fetchone()[0]
                if active>=self.dispatch_capacity['account']:continue
                older=db.execute("SELECT 1 FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND seq<? AND status IN ('pending_approval','approved','leased','sending','delivery_unknown') LIMIT 1",(scope,row['account_id'],row['conversation_id'],row['seq'])).fetchone()
                if older:continue
                now=time.time();token=secrets.token_urlsafe(32)
                db.execute("UPDATE outbox SET status='leased',lease_token=?,lease_until=?,worker=?,updated_at=? WHERE id=?",(token,now+lease_seconds,worker_id,now,identifier))
                self._dispatch_event(db,scope,identifier,'leased')
                return dict(self._delivery(self._operation(db,scope,identifier)),lease_token=token)
            return None

    def mark_sending(self,actor,lease_token):
        from . import ConflictError
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope);row=self._lease(db,scope,lease_token)
            if row['status']!='leased' or row['lease_until']<=time.time():raise ConflictError('Lease no longer sendable')
            if self._paused(db,scope,row['account_id']):raise ConflictError('Account paused')
            if not self._lane_admits(db,scope,row):raise ConflictError('Lane admission revoked')
            db.execute("UPDATE outbox SET status='sending',updated_at=? WHERE id=?",(time.time(),row['id']))
            self._dispatch_event(db,scope,row['id'],'sending')
            return self._delivery(self._operation(db,scope,row['id']))

    def set_account_paused(self,actor,account_id,paused):
        if type(paused) is not bool:raise ValueError('Paused must be Boolean')
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            if not db.execute('SELECT 1 FROM accounts WHERE scope=? AND id=?',(scope,account_id)).fetchone():raise LookupError('Account unavailable')
            db.execute('INSERT INTO dispatch_policy(scope,account_id,paused) VALUES(?,?,?) ON CONFLICT(scope,account_id) DO UPDATE SET paused=excluded.paused',(scope,account_id,int(paused)))
            self._dispatch_event(db,scope,None,'account_paused' if paused else 'account_resumed')
            return {'account_id':account_id,'paused':paused}

    def cancel_send(self,actor,operation_id):
        from . import ConflictError
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope);row=self._operation(db,scope,operation_id)
            if row['status'] in ('cancelled','delivery_unknown'):return self._delivery(row)
            if row['status'] not in ('pending_approval','approved','leased','sending'):raise ConflictError('Operation cannot be safely cancelled')
            status='delivery_unknown' if row['status']=='sending' else 'cancelled'
            db.execute('UPDATE outbox SET status=?,lease_until=NULL,updated_at=? WHERE id=?',(status,time.time(),operation_id))
            self._dispatch_event(db,scope,operation_id,'cancel_requested_unknown' if status=='delivery_unknown' else 'cancelled')
            return self._delivery(self._operation(db,scope,operation_id))

    def confirm_unknown(self,actor,operation_id,delivered):
        """A person records what happened to an uncertain send. Unblocks the
        conversation; never resends. A late provider result is refused after."""
        from . import ConflictError
        if type(delivered) is not bool:raise ValueError('Delivered must be Boolean')
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope);row=self._operation(db,scope,operation_id)
            if row['status']!='delivery_unknown':raise ConflictError('Only uncertain sends can be confirmed')
            status='confirmed_delivered' if delivered else 'confirmed_not_delivered'
            db.execute('UPDATE outbox SET status=?,updated_at=? WHERE id=?',(status,time.time(),operation_id))
            self._dispatch_event(db,scope,operation_id,'owner_'+status)
            if delivered:self._reply_confirmed(db,scope,json.loads(row['data']))
            return self._delivery(self._operation(db,scope,operation_id))

    def recover_expired(self,actor):
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope);now=time.time()
            rows=db.execute("SELECT id,status FROM outbox WHERE scope=? AND status IN ('leased','sending') AND lease_until<=? ORDER BY seq",(scope,now)).fetchall()
            result=[]
            for identifier,status in rows:
                if status=='leased':
                    db.execute("UPDATE outbox SET status='approved',lease_token=NULL,lease_until=NULL,worker=NULL,updated_at=? WHERE id=?",(now,identifier))
                    event='unstarted_lease_recovered'
                else:
                    db.execute("UPDATE outbox SET status='delivery_unknown',lease_until=NULL,updated_at=? WHERE id=?",(now,identifier))
                    event='expired_send_unknown'
                self._dispatch_event(db,scope,identifier,event)
                result.append(self._delivery(self._operation(db,scope,identifier)))
            return result

    def record_receipt(self,actor,account_id,provider_message_id,status,*,verified=False):
        if verified is not True:raise PermissionError('Verified provider ingress required')
        ranks={'provider_accepted':0,'sent':1,'delivered':2,'read':3}
        if not isinstance(status,str) or status not in ('sent','delivered','read','failed'):raise ValueError('Invalid receipt status')
        self._text(provider_message_id,512);scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope)
            result=self._apply_receipt(db,scope,account_id,provider_message_id,status)
            if result is None:raise LookupError('Provider operation unavailable')
            return result

    def _apply_receipt(self,db,scope,account_id,provider_message_id,status):
        ranks={'provider_accepted':0,'sent':1,'delivered':2,'read':3}
        found=db.execute('SELECT id FROM outbox WHERE scope=? AND account_id=? AND provider_id=?',(scope,account_id,provider_message_id)).fetchone()
        if not found:return None
        row=self._operation(db,scope,found[0]);data=self._delivery(row)
        if data['channel']!='whatsapp':raise ValueError('Delivery receipt semantics unavailable for this channel')
        current=row['status']
        if current not in ranks and current!='failed':raise ValueError('Receipt before provider acceptance')
        if current in ('read','failed') or (status=='failed' and current=='delivered'):return data
        if status!='failed' and ranks[status]<=ranks[current]:return data
        db.execute('UPDATE outbox SET status=?,updated_at=? WHERE id=?',(status,time.time(),row['id']))
        self._dispatch_event(db,scope,row['id'],'receipt_'+status)
        return self._delivery(self._operation(db,scope,row['id']))

    def settle_send(self,actor,lease_token,*,outcome,provider_message_id=None):
        from . import ConflictError
        if outcome not in ('provider_accepted','failed','delivery_unknown'):raise ValueError('Invalid transport outcome')
        if outcome=='provider_accepted':
            if not isinstance(provider_message_id,str) or not 1<=len(provider_message_id)<=512 or not provider_message_id.isascii() or any(ord(c)<=32 or ord(c)==127 for c in provider_message_id):raise ValueError('Provider message identity required')
        elif provider_message_id is not None:raise ValueError('Unexpected provider identity')
        scope=self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor,scope);row=self._lease(db,scope,lease_token)
            if outcome=='provider_accepted' and row['status'] in ('provider_accepted','sent','delivered','read') and row['provider_id']==provider_message_id:
                return self._delivery(row)
            if row['status'] not in ('leased','sending','delivery_unknown'):raise ConflictError('Operation already settled')
            if outcome=='provider_accepted' and row['status']=='leased':raise ConflictError('Provider send not started')
            if provider_message_id is not None and db.execute('SELECT 1 FROM outbox WHERE scope=? AND account_id=? AND provider_id=? AND id<>?',(scope,row['account_id'],provider_message_id,row['id'])).fetchone():raise ConflictError('Provider identity already associated')
            db.execute('UPDATE outbox SET status=?,provider_id=?,lease_until=NULL,updated_at=? WHERE id=?',(outcome,provider_message_id,time.time(),row['id']))
            self._dispatch_event(db,scope,row['id'],outcome)
            if outcome=='provider_accepted':self._reply_confirmed(db,scope,json.loads(row['data']))
            return self._delivery(self._operation(db,scope,row['id']))
