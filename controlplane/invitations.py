"""Invite-only admission methods; invitation secrets are never persisted raw."""
import hashlib
import secrets
import sqlite3
import re
import time
import uuid
from typing import Any, Callable, ContextManager

class InviteMethods:
    # Supplied by the existing authoritative Store; not a separate state store.
    creator_id: str
    owner_username: str
    db: Callable[[], ContextManager[sqlite3.Connection]]
    public: Callable[[Any], dict]
    @staticmethod
    def _init_invites(db):
        db.executescript('''
CREATE TABLE IF NOT EXISTS invites (
 id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','client','staff')),
 tenant_id TEXT, issued_by TEXT NOT NULL REFERENCES users(id),
 issued_at REAL NOT NULL, expires_at REAL NOT NULL,
 revoked_at REAL, redeemed_at REAL, redeemed_by TEXT REFERENCES users(id));
CREATE TABLE IF NOT EXISTS businesses (
 id TEXT PRIMARY KEY, owner_user_id TEXT UNIQUE NOT NULL REFERENCES users(id));
''')

    def _invite_authority(self,db,actor):
        uid=actor.get('id') if isinstance(actor,dict) else None
        row=db.execute('SELECT u.* FROM users u JOIN creator_binding b ON b.user_id=u.id WHERE b.singleton=1 AND u.id=?',(uid,)).fetchone()
        if not row or not row['enabled'] or row['role']!='developer' or row['id']!=self.creator_id or row['username']!=self.owner_username:
            raise PermissionError('Developer authority required')
        return row

    def _issuer(self,db,actor,role=None,tenant_id=None):
        """The creator may issue any invite. A business owner (enabled client) may issue staff invites for their own business only."""
        developer=db.execute("SELECT * FROM users WHERE id=? AND role='developer' AND enabled=1",(actor.get('id') if isinstance(actor,dict) else None,)).fetchone()
        if developer:return developer
        uid=actor.get('id') if isinstance(actor,dict) else None
        row=db.execute("SELECT u.* FROM users u JOIN businesses b ON b.owner_user_id=u.id AND b.id=u.tenant_id WHERE u.id=? AND u.role='client' AND u.enabled=1",(uid,)).fetchone()
        if not row or (role is not None and (role!='staff' or tenant_id!=row['tenant_id'])):raise PermissionError('Developer authority required')
        return row

    @staticmethod
    def _active_business(db,tenant_id):
        row=db.execute("SELECT u.id FROM businesses b JOIN users u ON u.id=b.owner_user_id WHERE b.id=? AND u.tenant_id=b.id AND u.role='client' AND u.enabled=1",(tenant_id,)).fetchone()
        if not row:raise PermissionError('Business unavailable')

    @staticmethod
    def _public_invite(row):
        status='redeemed' if row['redeemed_at'] is not None else 'revoked' if row['revoked_at'] is not None else 'expired' if row['expires_at']<=time.time() else 'pending'
        return {k:row[k] for k in ('id','role','tenant_id','expires_at')} | {'status':status}

    def issue_invite(self,actor,role,tenant_id=None,ttl_seconds=86400):
        from storage import ident
        if role not in ('admin','client','staff'):raise ValueError('Invalid invitation role')
        if type(ttl_seconds) is not int or not 1<=ttl_seconds<=604800:raise ValueError('Invalid invitation expiry')
        if role in ('client','staff'):tenant_id=ident(tenant_id)
        elif tenant_id is not None:raise ValueError('Administrator invites cannot assign a business')
        token=secrets.token_urlsafe(32);iid=uuid.uuid4().hex;now=time.time()
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            creator=self._issuer(db,actor,role,tenant_id)
            if role=='staff':self._active_business(db,tenant_id)
            db.execute('INSERT INTO invites(id,token_hash,role,tenant_id,issued_by,issued_at,expires_at) VALUES(?,?,?,?,?,?,?)',(iid,hashlib.sha256(token.encode()).hexdigest(),role,tenant_id,creator['id'],now,now+ttl_seconds))
            db.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)',(now,creator['id'],'invite.issue',iid))
            result=self._public_invite(db.execute('SELECT * FROM invites WHERE id=?',(iid,)).fetchone())
        return result | {'token':token}

    def list_invites(self,actor):
        with self.db() as db:
            issuer=self._issuer(db,actor)
            if issuer['role']=='developer':
                return [self._public_invite(row) for row in db.execute('SELECT * FROM invites ORDER BY issued_at,rowid')]
            # A business owner sees only the staff invitations for their own business.
            return [self._public_invite(row) for row in db.execute("SELECT * FROM invites WHERE role='staff' AND tenant_id=? ORDER BY issued_at,rowid",(issuer['tenant_id'],))]

    def set_creator_password(self,actor,password):
        """Out-of-band operator setup only; no HTTP bootstrap endpoint."""
        from storage import password_hash
        salt,pw=password_hash(password)
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            creator=self._invite_authority(db,actor)
            db.execute('UPDATE users SET salt=?,password_hash=? WHERE id=?',(salt,pw,creator['id']))
            db.execute('DELETE FROM sessions WHERE user_id=?',(creator['id'],))
            db.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)',(time.time(),creator['id'],'creator.password-change',creator['id']))

    def revoke_invite(self,actor,invite_id):
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            creator=self._issuer(db,actor)
            row=db.execute('SELECT * FROM invites WHERE id=?',(invite_id,)).fetchone()
            if not row or (creator['role']!='developer' and (row['role']!='staff' or row['tenant_id']!=creator['tenant_id'])):raise PermissionError('Invitation unavailable')
            if row['redeemed_at'] is None and row['revoked_at'] is None:
                now=time.time()
                db.execute('UPDATE invites SET revoked_at=? WHERE id=?',(now,invite_id))
                db.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)',(now,creator['id'],'invite.revoke',invite_id))
            return self._public_invite(db.execute('SELECT * FROM invites WHERE id=?',(invite_id,)).fetchone())

    def redeem_invite(self,token,username,password,display_name=None):
        from storage import ident,password_hash
        username=ident(username)
        if username.casefold() in (self.owner_username.casefold(),'creator','developer'):raise ValueError('Reserved username')
        display=username if display_name is None else display_name
        if not isinstance(display,str) or not 1<=len(display.strip())<=80:raise ValueError('Invalid display name')
        if not isinstance(token,str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}',token):raise PermissionError('Invitation unavailable')
        salt,pw=password_hash(password);now=time.time();uid=uuid.uuid4().hex
        try:
            with self.db() as db:
                db.execute('BEGIN IMMEDIATE')
                now=time.time()
                row=db.execute('SELECT * FROM invites WHERE token_hash=?',(hashlib.sha256(token.encode()).hexdigest(),)).fetchone()
                if not row or row['revoked_at'] is not None or row['redeemed_at'] is not None or row['expires_at']<=now:raise PermissionError('Invitation unavailable')
                self._issuer(db,{'id':row['issued_by']},row['role'],row['tenant_id'])
                if row['role']=='staff':self._active_business(db,row['tenant_id'])
                db.execute('INSERT INTO users VALUES(?,?,?,?,?,1,?,?,?)',(uid,username,display.strip(),row['role'],row['tenant_id'],salt,pw,now))
                if row['role']=='client':db.execute('INSERT INTO businesses VALUES(?,?)',(row['tenant_id'],uid))
                db.execute('UPDATE invites SET redeemed_at=?,redeemed_by=? WHERE id=?',(now,uid,row['id']))
                db.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)',(now,uid,'invite.redeem',row['id']))
                result=self.public(db.execute('SELECT * FROM users WHERE id=?',(uid,)).fetchone())
            return result
        except sqlite3.IntegrityError:
            raise ValueError('Username or business unavailable') from None

