"""Staged canonical issuer, not an enabled HTTP endpoint or deployment bridge.

Store/HubStore/ConnectorVault are trusted constructor inputs. Browser identity
claims, URLs and credentials are not accepted here. A broker with network access
must run separately from the deployed accounts unit (which denies connect()).
The accepted-connection authority seam is exercised by authority_ipc.py in
disposable restricted units. Production broker deployment remains a release
gate; this module never enables a public route or discovers owner credentials.
"""
import hashlib
import importlib.util
import json
from pathlib import Path
import secrets
import threading
import time

_spec = importlib.util.spec_from_file_location('assimilis_egress_broker',
    Path(__file__).resolve().parents[1]/'runtime/egress_broker.py')
broker_module = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(broker_module)


class ScopedEgress:
    def __init__(self, store, hub, vault, *, models, sender=None, oauth_app=None, authority=None):
        self.store,self.hub,self.vault = store,hub,vault
        if (type(models) is not dict or not models or set(models)-{'openai','openrouter'}
                or any(not isinstance(v,(set,frozenset)) or not v for v in models.values())):
            raise ValueError('Server-owned model allowlist required')
        self.models = {p:frozenset(v) for p,v in models.items()}
        self.records = {}
        self.lock = threading.RLock()
        if authority is not None and (sender is not None or oauth_app is not None):
            raise ValueError('Remote authority owns egress configuration')
        self.broker = authority if authority is not None else broker_module.Authority(
            check=self.current,sender=sender,oauth_app=oauth_app)

    def snapshot(self, session_hash, account_id, context_id, provider):
        # Authority is re-read AFTER acquiring the canonical write lock. Never
        # resolve a claimed actor before a lock wait and then trust it afterward.
        with self.store.db() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('''SELECT u.*,s.expires FROM sessions s JOIN users u ON u.id=s.user_id
                WHERE s.token_hash=? AND s.expires>? AND u.enabled=1''',(session_hash,time.time())).fetchone()
            if row is None or row['role'] not in ('developer','admin','client'):
                raise PermissionError('Egress unavailable')
            actor = self.store.public(row)
            if row['role']=='developer':self.store.require_developer(actor)
            context = db.execute('SELECT * FROM contexts WHERE id=? AND user_id=?',
                                 (context_id,row['id'])).fetchone()
            if context is None:raise PermissionError('Egress unavailable')
            account = next((a for a in self.hub.accounts(actor) if a['id']==account_id),None)
            if account is None:raise PermissionError('Egress unavailable')
            credential = db.execute('SELECT cipher FROM credentials WHERE user_id=? AND provider=?',
                                    (row['id'],provider)).fetchone() if provider else None
            signature = {'actor':actor,'context':dict(context),'account':account,'expires':row['expires'],
                         'credential':hashlib.sha256(credential['cipher']).hexdigest() if credential else None}
            signature = hashlib.sha256(broker_module.packed(signature)).hexdigest()
            return actor,signature,bytes(credential['cipher']) if credential else None

    def current(self, scope):
        try:
            with self.lock:
                record = self.records.get(scope['revision'])
            if record is None or record['scope'] != scope or record['expires'] <= time.monotonic():
                return False
            _,signature,_ = self.snapshot(record['session_hash'],scope['account_id'],scope['context_id'],record['provider'])
            if record.get('vault_snapshot') is not None:
                self.vault.check_snapshot({'id':scope['user_id']},scope['account_id'],record['vault_snapshot'])
            return signature == record['signature']
        except Exception:
            return False

    def inference(self, *, session, account_id, context_id, request_id, provider, model,
                  context_text, history, prompt):
        try:
            if provider not in self.models or model not in self.models[provider]:
                raise PermissionError('Egress unavailable')
            if not isinstance(session,str) or not 1 <= len(session) <= 256:
                raise PermissionError('Egress unavailable')
            session_hash = hashlib.sha256(session.encode()).hexdigest()
            actor,signature,cipher = self.snapshot(session_hash,account_id,context_id,provider)
            if cipher is None:raise PermissionError('Egress unavailable')
            key = self.store.aes.decrypt(cipher[:12],cipher[12:],f'{actor["id"]}:{provider}'.encode()).decode()
            scope = dict(tenant_id=actor['tenant_id'] if actor['role']=='client' else actor['id'],
                user_id=actor['id'],account_id=account_id,context_id=context_id,request_id=request_id,
                revision=secrets.token_hex(16))
            with self.lock:
                self.records = {k:v for k,v in self.records.items() if v['expires'] > time.monotonic()}
                if len(self.records)>=128:raise PermissionError('Egress unavailable')
                self.records[scope['revision']] = dict(scope=dict(scope),session_hash=session_hash,
                    provider=provider,signature=signature,expires=time.monotonic()+30)
            grant = self.broker.issue(scope,'inference',{'provider':provider,'model':model,'key':key},
                expected={'history':history,'prompt':prompt,'context_text':context_text})
            return grant,scope
        except Exception:
            raise PermissionError('Egress unavailable') from None

    def profile(self, *, session, account_id, context_id, request_id):
        """Read-only connector verification, not permission to send or listen."""
        try:
            if not isinstance(session,str) or not 1 <= len(session) <= 256:
                raise PermissionError('Egress unavailable')
            session_hash = hashlib.sha256(session.encode()).hexdigest()
            actor,signature,_ = self.snapshot(session_hash,account_id,context_id,None)
            snapshot = self.vault.snapshot(actor,account_id)
            config = snapshot['config']
            if config is None:raise PermissionError('Egress unavailable')
            if snapshot['channel']=='whatsapp':
                operation = 'cloud_profile'
                credential = {k:config[k] for k in ('access_token','phone_number_id','graph_version')}
            elif snapshot['channel']=='gmail' and config['expires_at']>time.time():
                operation = 'gmail_profile'
                credential = {'access_token':config['access_token']}
            else:raise PermissionError('Egress unavailable')
            scope = dict(tenant_id=actor['tenant_id'] if actor['role']=='client' else actor['id'],
                user_id=actor['id'],account_id=account_id,context_id=context_id,request_id=request_id,
                revision=secrets.token_hex(16))
            # Retain only the revision binding, never a second plaintext config.
            snapshot = dict(snapshot,config=None)
            with self.lock:
                self.records = {k:v for k,v in self.records.items() if v['expires']>time.monotonic()}
                if len(self.records)>=128:raise PermissionError('Egress unavailable')
                self.records[scope['revision']] = dict(scope=dict(scope),session_hash=session_hash,
                    provider=None,signature=signature,expires=time.monotonic()+30,vault_snapshot=snapshot)
            grant = self.broker.issue(scope,operation,credential,expected={})
            return grant,scope
        except Exception:
            raise PermissionError('Egress unavailable') from None
