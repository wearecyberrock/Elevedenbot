"""Authoritative identities, sessions, scoped records and encrypted BYOK credentials.
No provider keys, passwords or session tokens are returned by listing operations.
"""
import base64,hashlib,hmac,json,os,re,secrets,sqlite3,stat,time,uuid
try:import fcntl
except ImportError:fcntl=None  # Windows (Assimilis Desktop): msvcrt locks a lock file instead
# Windows has no O_NOFOLLOW, O_DIRECTORY, owner uid or POSIX mode bits. There the store lives in the user's own
# profile folder (NTFS permissions are the boundary), and O_BINARY keeps the vault key's bytes untranslated.
WINDOWS=os.name=='nt'
O_NOFOLLOW=getattr(os,'O_NOFOLLOW',0);O_DIRECTORY=getattr(os,'O_DIRECTORY',0);O_BINARY=getattr(os,'O_BINARY',0)
from pathlib import Path
from contextlib import contextmanager
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
PROVIDERS={'openai':'OPENAI_API_KEY','anthropic':'ANTHROPIC_API_KEY','openrouter':'OPENROUTER_API_KEY','gemini':'GEMINI_API_KEY'}
def ident(v):
 if not isinstance(v,str) or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}',v):raise ValueError('Invalid identifier')
 return v
def password_hash(password,salt=None):
 if not isinstance(password,str) or not 12<=len(password)<=128:raise ValueError('Password must be 12–128 characters')
 salt=salt or secrets.token_bytes(16)
 return salt,hashlib.scrypt(password.encode(),salt=salt,n=16384,r=8,p=1,dklen=32)
from invitations import InviteMethods
class Store(InviteMethods):
 def __init__(self,root,owner_username):
  self.root=Path(root).absolute()
  for path in (self.root,*self.root.parents):
   if path.is_symlink():raise RuntimeError('Symlinked storage path refused')
  self.root.mkdir(parents=True,exist_ok=True,mode=0o700)
  self._private_path(self.root,directory=True)
  if fcntl is None:
   import msvcrt
   fd=os.open(self.root/'.lock',os.O_RDWR|os.O_CREAT|O_BINARY,0o600)
   try:
    msvcrt.locking(fd,msvcrt.LK_LOCK,1)
    try:self._initialize(owner_username)
    finally:
     os.lseek(fd,0,os.SEEK_SET);msvcrt.locking(fd,msvcrt.LK_UNLCK,1)
   finally:os.close(fd)
   return
  fd=os.open(self.root,os.O_RDONLY|O_DIRECTORY|O_NOFOLLOW)
  try:
   fcntl.flock(fd,fcntl.LOCK_EX)
   self._initialize(owner_username)
  finally:os.close(fd)
 def _initialize(self,owner_username):
  self.db_path=self.root/'accounts.sqlite';self.key_path=self.root/'vault.key'
  for path in (self.db_path,self.key_path):
   if path.exists() or path.is_symlink():self._private_path(path)
  if not self.db_path.exists():
   fd=os.open(self.db_path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|O_NOFOLLOW|O_BINARY,0o600);os.close(fd)
  if not self.key_path.exists():
   if self.db_path.exists():
    with self.db() as d:
     table=d.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='credentials'").fetchone()
     if table and d.execute('SELECT 1 FROM credentials LIMIT 1').fetchone():raise RuntimeError('Vault key missing; recovery required')
   fd=os.open(self.key_path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|O_BINARY,0o600)
   with os.fdopen(fd,'wb') as f:f.write(secrets.token_bytes(32));f.flush();os.fsync(f.fileno())
  key=self.key_path.read_bytes()
  if len(key)!=32:raise RuntimeError('Invalid vault key; recovery required')
  self.aes=AESGCM(key);self.owner_username=ident(owner_username)
  with self.db() as d:
   d.executescript('''CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username TEXT UNIQUE NOT NULL,display_name TEXT,role TEXT NOT NULL,tenant_id TEXT,enabled INTEGER DEFAULT 1,salt BLOB,password_hash BLOB,created_at REAL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS credentials(user_id TEXT,provider TEXT,label TEXT,cipher BLOB,updated_at REAL,PRIMARY KEY(user_id,provider));
CREATE TABLE IF NOT EXISTS credential_keys(user_id TEXT,provider TEXT,slot TEXT,label TEXT,cipher BLOB,updated_at REAL,PRIMARY KEY(user_id,provider,slot));
CREATE TABLE IF NOT EXISTS contexts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,isolated INTEGER,created_at REAL,uid INTEGER UNIQUE,socket TEXT);
CREATE TABLE IF NOT EXISTS context_notes(user_id TEXT NOT NULL,context_id TEXT NOT NULL,kind TEXT NOT NULL,name TEXT NOT NULL,content TEXT,state TEXT,PRIMARY KEY(user_id,context_id,kind,name));
CREATE TABLE IF NOT EXISTS notes(user_id TEXT,kind TEXT,name TEXT,content TEXT,state TEXT,PRIMARY KEY(user_id,kind,name));
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at REAL,actor TEXT,event TEXT,target TEXT);
CREATE TABLE IF NOT EXISTS creator_binding(singleton INTEGER PRIMARY KEY CHECK(singleton=1),user_id TEXT NOT NULL,username TEXT NOT NULL);
''')
   creators=d.execute("SELECT * FROM users WHERE role='developer'").fetchall()
   binding=d.execute('SELECT * FROM creator_binding WHERE singleton=1').fetchone()
   if binding:
    existing=d.execute('SELECT * FROM users WHERE id=?',(binding['user_id'],)).fetchone()
    if not existing or existing['role']!='developer' or existing['username']!=binding['username']:raise RuntimeError('Creator binding mismatch; migration required')
   else:
    if len(creators)>1:raise RuntimeError('Ambiguous creator binding; migration required')
    existing=creators[0] if creators else None
   if existing and existing['username']!=self.owner_username:raise RuntimeError('Creator binding mismatch; migration required')
   if not existing:
    if d.execute('SELECT 1 FROM users LIMIT 1').fetchone():raise RuntimeError('Missing creator binding; migration required')
    d.execute('INSERT INTO users(id,username,display_name,role,created_at) VALUES(?,?,?,?,?)',(uuid.uuid4().hex,self.owner_username,'Shakir','developer',time.time()))
    existing=d.execute("SELECT * FROM users WHERE role='developer'").fetchone()
   self.creator_id=existing['id']
   if not binding:d.execute('INSERT INTO creator_binding VALUES(1,?,?)',(self.creator_id,self.owner_username))
   self._init_invites(d)
   self._init_credential_keys(d)
  os.chmod(self.db_path,0o600)
 @staticmethod
 def _private_path(path,directory=False):
  info=path.lstat()
  valid=stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)
  if not valid or (not WINDOWS and (info.st_uid!=os.geteuid() or stat.S_IMODE(info.st_mode)&0o077)):raise RuntimeError('Unsafe storage ownership, type or permissions')
 @contextmanager
 def db(self):
  d=sqlite3.connect(self.db_path,timeout=15);d.row_factory=sqlite3.Row;d.execute('PRAGMA foreign_keys=ON')
  try:yield d;d.commit()
  except: d.rollback();raise
  finally:d.close()
 @staticmethod
 def public(row):
  result={k:row[k] for k in ['id','username','display_name','role','tenant_id','enabled']}
  result['enabled']=row['enabled']==1
  return result
 def user(self,uid):
  with self.db() as d:r=d.execute('SELECT * FROM users WHERE id=?',(uid,)).fetchone()
  if not r or not r['enabled']:raise PermissionError('Account unavailable')
  return self.public(r)
 def developer(self):
  with self.db() as d:r=d.execute('SELECT * FROM users WHERE id=?',(self.creator_id,)).fetchone()
  return self.public(r)
 def require_developer(self,actor):
  a=self.user(actor['id'])
  if a['role']!='developer':raise PermissionError('Developer authority required')
  return a
 def require_creator(self,actor):
  a=self.require_developer(actor)
  if a['id']!=self.creator_id or a['username']!=self.owner_username:raise PermissionError('Creator authority required')
  return a
 def set_role(self,actor,uid,role):
  self.require_developer(actor)
  if role not in ('developer','admin','client','staff'):raise ValueError('Invalid role')
  with self.db() as d:
   d.execute('BEGIN IMMEDIATE')
   current=d.execute('SELECT role,enabled FROM users WHERE id=?',(actor['id'],)).fetchone()
   if not current or current['role']!='developer' or current['enabled']!=1:raise PermissionError('Developer authority required')
   target=d.execute('SELECT * FROM users WHERE id=?',(uid,)).fetchone()
   if not target:raise PermissionError('Account unavailable')
   if uid==self.creator_id and role!='developer':raise PermissionError('Creator cannot be demoted')
   if role in ('client','staff') and not target['tenant_id']:raise ValueError('Tenant membership required for this role')
   d.execute('UPDATE users SET role=? WHERE id=?',(role,uid))
   d.execute('DELETE FROM sessions WHERE user_id=?',(uid,))
   d.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)',(time.time(),actor['id'],'account.role.'+role,uid))
  return self.public(dict(target,role=role))
 def audit(self,actor,event,target):
  with self.db() as d:d.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)',(time.time(),actor['id'],event,target))
 def create_user(self,actor,body):
  self.require_developer(actor);username=ident(body.get('username'));role=body.get('role')
  if role not in ['admin','client','staff']:raise ValueError('Only admin, client or staff may be created; creator binding is immutable')
  tenant=body.get('tenant_id')
  if role in ['client','staff']:tenant=ident(tenant)
  elif tenant:tenant=ident(tenant)
  display=str(body.get('display_name') or username).strip()
  if not 1<=len(display)<=80:raise ValueError('Invalid display name')
  salt,pw=password_hash(body.get('password'));uid=uuid.uuid4().hex
  try:
   with self.db() as d:d.execute('INSERT INTO users VALUES(?,?,?,?,?,1,?,?,?)',(uid,username,display,role,tenant,salt,pw,time.time()))
  except sqlite3.IntegrityError:raise ValueError('Username already exists')
  self.audit(actor,'account.create',uid);return self.user(uid)
 def users(self,actor):
  self.require_developer(actor)
  with self.db() as d:return [self.public(r) for r in d.execute('SELECT * FROM users ORDER BY created_at')]
 def team_members(self,actor):
  """Business-owner staff picker, never the platform user/credential directory."""
  with self.db() as d:
   d.execute('BEGIN IMMEDIATE')
   user=d.execute('SELECT role,tenant_id,enabled FROM users WHERE id=?',(actor.get('id'),)).fetchone()
   if not user or user['enabled']!=1 or user['role']!='client' or not user['tenant_id']:
    raise PermissionError('Business owner required')
   return [dict(id=row['id'],display_name=row['display_name'],enabled=row['enabled']==1)
           for row in d.execute("SELECT id,display_name,enabled FROM users WHERE role='staff' AND tenant_id=? ORDER BY created_at",(user['tenant_id'],))]
 def authenticate(self,username,password):
  uname=str(username).strip()
  with self.db() as d:
   r=d.execute('SELECT * FROM users WHERE username=?',(uname,)).fetchone()
   if r is None:
    r=d.execute('SELECT * FROM users WHERE LOWER(username)=LOWER(?)',(uname,)).fetchone()
  valid_password=isinstance(password,str) and 12<=len(password)<=128
  # Spend the same KDF work for unknown/disabled accounts; generic errors alone
  # do not remove the most obvious username-enumeration timing difference.
  salt=r['salt'] if r and r['salt'] else b'\x00'*16
  _,candidate=password_hash(password if valid_password else 'Invalid-input-placeholder',salt)
  if not valid_password or not r or not r['enabled'] or not r['password_hash']:return None
  if r['role']=='developer':
   try:self.require_developer(self.public(r))
   except PermissionError:return None
  return self.public(r) if hmac.compare_digest(candidate,r['password_hash']) else None
 def session(self,uid):
  self.user(uid);token=secrets.token_urlsafe(40)
  with self.db() as d:d.execute('INSERT INTO sessions VALUES(?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),uid,time.time()+28800))
  return token
 def resolve_session(self,token):
  if not isinstance(token,str) or len(token)>256:return None
  with self.db() as d:r=d.execute('SELECT user_id FROM sessions WHERE token_hash=? AND expires>?',(hashlib.sha256(token.encode()).hexdigest(),time.time())).fetchone()
  if not r:return None
  try:
   actor=self.user(r['user_id'])
   if actor['role']=='developer':self.require_developer(actor)
   return actor
  except PermissionError:return None
 def logout(self,token):
  with self.db() as d:d.execute('DELETE FROM sessions WHERE token_hash=?',(hashlib.sha256(str(token).encode()).hexdigest(),))
 def set_enabled(self,actor,uid,value):
  self.require_developer(actor)
  with self.db() as d:target=d.execute('SELECT * FROM users WHERE id=?',(uid,)).fetchone()
  if not target:raise PermissionError('Account unavailable')
  if target['id']==self.creator_id:raise PermissionError('Creator cannot be disabled through account management')
  with self.db() as d:
   d.execute('UPDATE users SET enabled=? WHERE id=?',(int(bool(value)),uid))
   if not value:d.execute('DELETE FROM sessions WHERE user_id=?',(uid,))
  self.audit(actor,'account.enable' if value else 'account.disable',uid)
 # Provider keys: credential_keys holds every saved key (several per provider, each labelled);
 # credentials holds the active one per provider, which is what every caller reads.
 def _init_credential_keys(self,d):
  if 'slot' not in {r[1] for r in d.execute('PRAGMA table_info(credentials)')}:d.execute('ALTER TABLE credentials ADD COLUMN slot TEXT')
  for r in d.execute("SELECT user_id,provider,label,cipher,updated_at FROM credentials WHERE slot IS NULL AND provider NOT LIKE 'tool:%'").fetchall():
   key=self.aes.decrypt(r['cipher'][:12],r['cipher'][12:],f'{r["user_id"]}:{r["provider"]}'.encode()).decode()
   slot=secrets.token_hex(6)
   d.execute('INSERT INTO credential_keys VALUES(?,?,?,?,?,?)',(r['user_id'],r['provider'],slot,r['label'] or 'Key 1',self._seal(r['user_id'],f'{r["provider"]}:{slot}',key),r['updated_at']))
   d.execute('UPDATE credentials SET slot=? WHERE user_id=? AND provider=?',(slot,r['user_id'],r['provider']))
 def _seal(self,uid,row,key):
  nonce=secrets.token_bytes(12);return nonce+self.aes.encrypt(nonce,key.encode(),f'{uid}:{row}'.encode())
 def _open(self,uid,row,cipher):return self.aes.decrypt(cipher[:12],cipher[12:],f'{uid}:{row}'.encode()).decode()
 def _activate(self,d,uid,provider,slot):
  r=d.execute('SELECT label,cipher FROM credential_keys WHERE user_id=? AND provider=? AND slot=?',(uid,provider,slot)).fetchone()
  if not r:raise LookupError('Key not found')
  key=self._open(uid,f'{provider}:{slot}',r['cipher'])
  d.execute('INSERT OR REPLACE INTO credentials(user_id,provider,label,cipher,updated_at,slot) VALUES(?,?,?,?,?,?)',(uid,provider,r['label'],self._seal(uid,provider,key),time.time(),slot))
 def add_credential_key(self,actor,provider,key,label='',active=None):
  """Save one more key for a provider (at most 10). The first key, or active=True, becomes the one in use."""
  a=self.user(actor['id'])
  if provider not in PROVIDERS:raise ValueError('Unsupported provider')
  if not isinstance(key,str) or not 8<=len(key)<=8192 or any(c in key for c in '\r\n\x00'):raise ValueError('Invalid API key')
  if not isinstance(label,str) or len(label)>80:raise ValueError('Label up to 80 characters')
  slot=secrets.token_hex(6)
  with self.db() as d:
   count=d.execute('SELECT COUNT(*) FROM credential_keys WHERE user_id=? AND provider=?',(a['id'],provider)).fetchone()[0]
   if count>=10:raise ValueError('At most 10 keys per provider')
   d.execute('INSERT INTO credential_keys VALUES(?,?,?,?,?,?)',(a['id'],provider,slot,label.strip() or f'Key {count+1}',self._seal(a['id'],f'{provider}:{slot}',key),time.time()))
   if active or not d.execute('SELECT 1 FROM credentials WHERE user_id=? AND provider=?',(a['id'],provider)).fetchone():self._activate(d,a['id'],provider,slot)
  self.audit(a,'credential.save',provider)
  return slot
 def save_credential(self,actor,provider,key,label=''):
  """Legacy single-key save: adds the key and makes it the one in use."""
  return self.add_credential_key(actor,provider,key,str(label)[:80],active=True)
 def credential_keys(self,actor):
  a=self.user(actor['id'])
  with self.db() as d:
   active={r['provider']:r['slot'] for r in d.execute("SELECT provider,slot FROM credentials WHERE user_id=? AND provider NOT LIKE 'tool:%'",(a['id'],))}
   return [dict(provider=r['provider'],slot=r['slot'],label=r['label'],updated_at=r['updated_at'],active=active.get(r['provider'])==r['slot'])
           for r in d.execute('SELECT provider,slot,label,updated_at FROM credential_keys WHERE user_id=? ORDER BY provider,updated_at',(a['id'],))]
 def use_credential_key(self,actor,provider,slot):
  a=self.user(actor['id'])
  with self.db() as d:self._activate(d,a['id'],provider,slot)
  self.audit(a,'credential.use',provider)
 def delete_credential_key(self,actor,provider,slot):
  """Remove one key; if it was in use, the newest remaining key takes over."""
  a=self.user(actor['id'])
  with self.db() as d:
   if not d.execute('DELETE FROM credential_keys WHERE user_id=? AND provider=? AND slot=?',(a['id'],provider,slot)).rowcount:raise LookupError('Key not found')
   if d.execute('SELECT 1 FROM credentials WHERE user_id=? AND provider=? AND slot=?',(a['id'],provider,slot)).fetchone():
    nxt=d.execute('SELECT slot FROM credential_keys WHERE user_id=? AND provider=? ORDER BY updated_at DESC LIMIT 1',(a['id'],provider)).fetchone()
    if nxt:self._activate(d,a['id'],provider,nxt['slot'])
    else:d.execute('DELETE FROM credentials WHERE user_id=? AND provider=?',(a['id'],provider))
  self.audit(a,'credential.delete',provider)
 def credentials(self,actor):
  a=self.user(actor['id'])
  with self.db() as d:return [dict(r) for r in d.execute("SELECT provider,label,updated_at FROM credentials WHERE user_id=? AND provider NOT LIKE 'tool:%'",(a['id'],))]
 def credential_env(self,uid,provider=None):
  """Request-local selected key. Legacy calls infer only an unambiguous key."""
  self.user(uid)
  if provider is not None and provider not in PROVIDERS:raise ValueError('Unsupported provider')
  with self.db() as d:
   if provider is None:
    rows=d.execute("SELECT provider FROM credentials WHERE user_id=? AND provider NOT LIKE 'tool:%'",(uid,)).fetchall()
    if not rows:return {}
    if len(rows)!=1:raise ValueError('Select a provider explicitly')
    provider=rows[0]['provider']
   r=d.execute('SELECT cipher FROM credentials WHERE user_id=? AND provider=?',(uid,provider)).fetchone()
  if not r:raise PermissionError('Selected provider credential unavailable')
  cipher=r['cipher']
  return {PROVIDERS[provider]:self.aes.decrypt(cipher[:12],cipher[12:],f'{uid}:{provider}'.encode()).decode()}
 # Assimilis tool keys (AgentMail, fal.ai, Notion, …): same vault, rows named tool:<ENV NAME>.
 def save_tool_key(self,actor,name,key):
  from assimilis_tools import tool_key_name
  a=self.user(actor['id']);row='tool:'+tool_key_name(name)
  if not isinstance(key,str) or not 1<=len(key.strip())<=8192 or any(c in key for c in '\r\n\x00'):raise ValueError('Invalid key')
  nonce=secrets.token_bytes(12);cipher=nonce+self.aes.encrypt(nonce,key.strip().encode(),f'{a["id"]}:{row}'.encode())
  with self.db() as d:d.execute('INSERT OR REPLACE INTO credentials(user_id,provider,label,cipher,updated_at) VALUES(?,?,?,?,?)',(a['id'],row,'',cipher,time.time()))
  self.audit(a,'tool_key.save',name)
 def tool_keys(self,actor):
  a=self.user(actor['id'])
  with self.db() as d:return [dict(name=r['provider'][5:],updated_at=r['updated_at']) for r in d.execute("SELECT provider,updated_at FROM credentials WHERE user_id=? AND provider LIKE 'tool:%' ORDER BY provider",(a['id'],))]
 def tool_env(self,uid):
  """Trusted: every tool key this person saved, for their own sandboxed agent run only."""
  self.user(uid)
  with self.db() as d:rows=d.execute("SELECT provider,cipher FROM credentials WHERE user_id=? AND provider LIKE 'tool:%'",(uid,)).fetchall()
  return {r['provider'][5:]:self.aes.decrypt(r['cipher'][:12],r['cipher'][12:],f'{uid}:{r["provider"]}'.encode()).decode() for r in rows}
 def delete_tool_key(self,actor,name):
  from assimilis_tools import tool_key_name
  a=self.user(actor['id'])
  with self.db() as d:d.execute('DELETE FROM credentials WHERE user_id=? AND provider=?',(a['id'],'tool:'+tool_key_name(name)))
  self.audit(a,'tool_key.delete',name)
 def delete_credential(self,actor,provider):
  a=self.user(actor['id'])
  with self.db() as d:
   d.execute('DELETE FROM credentials WHERE user_id=? AND provider=?',(a['id'],provider))
   d.execute('DELETE FROM credential_keys WHERE user_id=? AND provider=?',(a['id'],provider))
  self.audit(a,'credential.delete',provider)
 def create_context(self,actor,isolated=False):
  a=self.user(actor['id']);cid=uuid.uuid4().hex
  with self.db() as d:d.execute('INSERT INTO contexts(id,user_id,isolated,created_at) VALUES(?,?,?,?)',(cid,a['id'],int(bool(isolated)),time.time()))
  self.audit(a,'context.create',cid);return self.context(a,cid)
 def context(self,actor,cid):
  a=self.user(actor['id'])
  with self.db() as d:r=d.execute('SELECT * FROM contexts WHERE id=? AND user_id=?',(cid,a['id'])).fetchone()
  if not r:raise PermissionError('Context not owned by this account')
  return dict(r)
 def contexts(self,actor):
  a=self.user(actor['id'])
  with self.db() as d:return [dict(r) for r in d.execute('SELECT * FROM contexts WHERE user_id=? ORDER BY created_at',(a['id'],))]
 def context_for_uid(self,uid):
  with self.db() as d:r=d.execute('SELECT * FROM contexts WHERE uid=?',(uid,)).fetchone()
  if not r:raise PermissionError('Unknown worker identity')
  self.user(r['user_id']);return dict(r)
 def bind_worker(self,actor,cid,uid,socket):
  self.context(actor,cid)
  with self.db() as d:d.execute('UPDATE contexts SET uid=?,socket=? WHERE id=?',(uid,str(socket),cid))
 def save_note(self,actor,kind,name,content,context_id=None):
  a=self.user(actor['id']);ident(name)
  if context_id is not None:self.context(a,context_id)
  if kind not in ['memory','skills']:raise ValueError('Invalid resource kind')
  if not isinstance(content,str) or len(content)>40000:raise ValueError('Content too large')
  state='private-quarantine' if kind=='skills' else 'private'
  with self.db() as d:
   if context_id is None:d.execute('INSERT OR REPLACE INTO notes VALUES(?,?,?,?,?)',(a['id'],kind,name,content,state))
   else:d.execute('INSERT OR REPLACE INTO context_notes VALUES(?,?,?,?,?,?)',(a['id'],context_id,kind,name,content,state))
  self.audit(a,kind+'.save',name if context_id is None else context_id+':'+name);return {'name':name,'state':state}
 def inspect_notes(self,actor,target_uid,kind,context_id=None,reason=''):
  """Exceptional developer inspection, never a model-context aggregation API."""
  a=self.require_developer(actor)
  if not isinstance(reason,str) or not 1<=len(reason.strip())<=500:raise ValueError('Inspection reason required')
  target=self.user(target_uid)
  records=self.notes(target,kind,context_id)
  self.audit(a,'notes.inspect',json.dumps({'user_id':target_uid,'kind':kind,'context_id':context_id,'reason':reason.strip()},sort_keys=True))
  return records
 def export_notes(self,actor,kind,context_id=None):
  records=self.notes(actor,kind,context_id)
  self.audit(actor,'notes.export',kind+':'+(context_id if context_id is not None else 'personal'))
  return records
 def search_notes(self,actor,kind,query,context_id=None):
  if not isinstance(query,str) or not 1<=len(query)<=1000:raise ValueError('Invalid search query')
  return [n for n in self.notes(actor,kind,context_id) if query.casefold() in (n['name']+'\n'+n['content']).casefold()]
 def read_note(self,actor,kind,name,context_id=None):
  ident(name)
  for note in self.notes(actor,kind,context_id):
   if note['name']==name:return note
  raise KeyError('Note not found')
 def notes(self,actor,kind,context_id=None):
  a=self.user(actor['id'])
  if kind not in ['memory','skills']:raise ValueError('Invalid resource kind')
  if context_id is not None:self.context(a,context_id)
  with self.db() as d:
   if context_id is None:rows=d.execute('SELECT name,content,state FROM notes WHERE user_id=? AND kind=? ORDER BY name',(a['id'],kind))
   else:rows=d.execute('SELECT name,content,state FROM context_notes WHERE user_id=? AND context_id=? AND kind=? ORDER BY name',(a['id'],context_id,kind))
   return [dict(r) for r in rows]
