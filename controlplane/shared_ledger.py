"""Creator-approved model grants. Integer USD-micro accounting; no provider credentials.

Role policies (DAOP phase 1, role_policy.py): a staff member on a tiered position may call only the models the role
allows, within the role's daily and monthly dollars and daily subscription requests. These checks run here, in the
root broker, so a member's own World can't change them. Members without a role policy keep the limits below.
"""
import sqlite3,secrets,hashlib,hmac,time,json,re,calendar
import role_policy
from contextlib import closing
from pathlib import Path
from contextlib import contextmanager
LIMIT=5_000_000
class Ledger:
 def __init__(self,path,accounts,clock=time.time,roles=None):
  self.path=Path(path);self.accounts=Path(accounts);self.clock=clock
  self.roles=roles or (lambda uid:role_policy.for_user(self.accounts,self.accounts.parent/'business',uid))
  with self.db() as d:d.executescript('''CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1),salt BLOB,digest BLOB,models TEXT,enabled INTEGER);
CREATE TABLE IF NOT EXISTS grants(uid TEXT PRIMARY KEY,expires REAL);
CREATE TABLE IF NOT EXISTS attempts(uid TEXT PRIMARY KEY,n INTEGER,until REAL);
CREATE TABLE IF NOT EXISTS charges(id TEXT PRIMARY KEY,uid TEXT,model TEXT,day INTEGER,reserved INTEGER,cost INTEGER,settled INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS subscription_policy(id INTEGER PRIMARY KEY CHECK(id=1),daily_limit INTEGER NOT NULL);
INSERT OR IGNORE INTO subscription_policy VALUES(1,20);
CREATE TABLE IF NOT EXISTS subscription_overrides(uid TEXT PRIMARY KEY,daily_limit INTEGER CHECK(daily_limit IS NULL OR (typeof(daily_limit)='integer' AND daily_limit BETWEEN 1 AND 1000)),updated_by TEXT NOT NULL,updated_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS subscription_requests(id TEXT PRIMARY KEY,uid TEXT NOT NULL,model TEXT NOT NULL,day INTEGER NOT NULL,status TEXT NOT NULL,input_tokens INTEGER,output_tokens INTEGER);''')
  self.path.chmod(0o600)
 @contextmanager
 def db(self):
  d=sqlite3.connect(self.path,timeout=20);d.row_factory=sqlite3.Row
  try:yield d;d.commit()
  except: d.rollback();raise
  finally:d.close()
 def actor(self,uid,creator=False):
  with closing(sqlite3.connect('file:'+str(self.accounts)+'?mode=ro',uri=True)) as d:
   row=d.execute('SELECT role,enabled FROM users WHERE id=?',(uid,)).fetchone()
   binding=d.execute('SELECT user_id FROM creator_binding WHERE singleton=1').fetchone()
  if not row or row[1]!=1 or row[0] not in ('developer','admin','staff','client'):raise PermissionError('Account unavailable')
  if creator and (not binding or binding[0]!=uid or row[0]!='developer'):raise PermissionError('Creator authority required')
  return bool(binding and binding[0]==uid)
 @staticmethod
 def digest(password,salt):
  return hashlib.scrypt(password.encode(),salt=salt,n=16384,r=8,p=1,dklen=32)
 def configure(self,uid,password,models,enabled=True,subscription_daily_limit=None):
  self.actor(uid,True)
  if not isinstance(password,str) or not 12<=len(password)<=128:raise ValueError('Password must be 12–128 characters')
  if type(enabled) is not bool or not isinstance(models,list) or not 1<=len(models)<=1000 or any(not isinstance(x,str) or not re.fullmatch(r'[A-Za-z0-9_.:/@+\-]{1,180}',x) for x in models):raise ValueError('Select 1–1000 supported models')
  if subscription_daily_limit is not None and (type(subscription_daily_limit) is not int or not 1<=subscription_daily_limit<=1000):raise ValueError('Subscription daily request limit must be 1–1000')
  salt=secrets.token_bytes(16);digest=self.digest(password,salt)
  with self.db() as d:
   d.execute('BEGIN IMMEDIATE');d.execute('INSERT OR REPLACE INTO settings VALUES(1,?,?,?,?)',(salt,digest,json.dumps(list(dict.fromkeys(models))),int(enabled)))
   d.execute('DELETE FROM grants');d.execute('DELETE FROM attempts')
   if subscription_daily_limit is not None:d.execute('UPDATE subscription_policy SET daily_limit=? WHERE id=1',(subscription_daily_limit,))
 def set_subscription_limit(self,uid,target,daily_limit):
  """Creator-only recipient override. None removes the local request cap only."""
  self.actor(uid,True);self.actor(target)
  if daily_limit is not None and (type(daily_limit) is not int or not 1<=daily_limit<=1000):raise ValueError('Subscription override must be None or 1–1000')
  with self.db() as d:
   d.execute('BEGIN IMMEDIATE')
   d.execute('INSERT OR REPLACE INTO subscription_overrides VALUES(?,?,?,?)',(target,daily_limit,uid,self.clock()))
  return self.status(target)
 @staticmethod
 def _subscription_limit(d,uid):
  row=d.execute('SELECT daily_limit FROM subscription_overrides WHERE uid=?',(uid,)).fetchone()
  return row[0] if row else d.execute('SELECT daily_limit FROM subscription_policy WHERE id=1').fetchone()[0]
 def role(self,uid):
  """The member's role policy, or None. A team file that can't be read closes access; it never opens it."""
  try:return self.roles(uid)
  except Exception:return dict(role_policy.CLOSED)
 def data_scopes(self,uid):
  """What a member's own World server enforces (DAOP phase 1): None when no role policy binds them, else the role's
  tier and its data scopes (memory, files, connections). A closed policy has empty scopes."""
  pol=self.role(uid)
  if pol is None:return None
  return dict(tier=pol['tier'],closed=bool(pol.get('closed')),scopes={k:list((pol.get('scopes') or {}).get(k) or []) for k in role_policy.SCOPE_KEYS})
 @staticmethod
 def month_start(now):
  t=time.gmtime(now);return int(calendar.timegm((t.tm_year,t.tm_mon,1,0,0,0))//86400)
 def status(self,uid):
  creator=self.actor(uid);now=self.clock();day=int(now//86400);pol=self.role(uid)
  with self.db() as d:
   s=d.execute('SELECT models,enabled FROM settings WHERE id=1').fetchone();g=d.execute('SELECT expires FROM grants WHERE uid=?',(uid,)).fetchone()
   used=d.execute('SELECT COALESCE(SUM(CASE WHEN settled=1 THEN cost ELSE reserved END),0) FROM charges WHERE uid=? AND day=?',(uid,day)).fetchone()[0]
   sub_limit=self._subscription_limit(d,uid)
   sub_used=d.execute('SELECT COUNT(*) FROM subscription_requests WHERE uid=? AND day=?',(uid,day)).fetchone()[0]
   month=d.execute('SELECT COALESCE(SUM(CASE WHEN settled=1 THEN cost ELSE reserved END),0) FROM charges WHERE uid=? AND day>=?',(uid,self.month_start(now))).fetchone()[0]
  models=json.loads(s['models']) if s else []
  role=None
  if pol is not None:
   models=[m for m in models if role_policy.model_allowed(pol,m)];b=pol['budget']
   if b['daily_requests']:sub_limit=b['daily_requests'] if sub_limit is None else min(sub_limit,b['daily_requests'])
   role=dict(tier=pol['tier'],budget=dict(b),month_used_micros=month,approval=pol['approval'],canvas=pol['canvas'])
  return dict(role=role,subscription_daily_limit=sub_limit,subscription_unlimited=sub_limit is None,subscription_requests_used=sub_used,configured=bool(s),enabled=bool(s and s['enabled']),granted=bool(s and s['enabled'] and g and g[0]>now),models=models,daily_limit_usd=5,used_micros=used,remaining_micros=max(0,LIMIT-used),is_creator=creator,expires_at=g[0] if g else None)
 def unlock(self,uid,password):
  self.actor(uid);now=self.clock();ok=False
  with self.db() as d:
   d.execute('BEGIN IMMEDIATE');s=d.execute('SELECT * FROM settings WHERE id=1').fetchone();a=d.execute('SELECT * FROM attempts WHERE uid=?',(uid,)).fetchone()
   n=a['n'] if a and a['until']>now else 0;until=a['until'] if a and a['until']>now else now+900
   if n>=5:raise PermissionError('Too many attempts; try later')
   valid=isinstance(password,str) and 12<=len(password)<=128
   candidate=self.digest(password if valid else 'Invalid-password-placeholder',s['salt'] if s else b'\0'*16)
   ok=bool(valid and s and s['enabled'] and hmac.compare_digest(candidate,s['digest']))
   d.execute('INSERT OR REPLACE INTO attempts VALUES(?,?,?)',(uid,0 if ok else n+1,until))
   if ok:d.execute('INSERT OR REPLACE INTO grants VALUES(?,?)',(uid,now+28800))
  if not ok:raise PermissionError('Shared access unavailable or password incorrect')
  return self.status(uid)
 def revoke(self,uid,target):
  self.actor(uid,True)
  with self.db() as d:d.execute('DELETE FROM grants WHERE uid=?',(target,))
 def reserve(self,uid,model,rid,micros):
  self.actor(uid)
  if type(micros) is not int or not 0<micros<=LIMIT or not isinstance(rid,str) or not 1<=len(rid)<=128:raise PermissionError('Request exceeds shared budget')
  now=self.clock();day=int(now//86400);pol=self.role(uid)
  if pol is not None and not role_policy.model_allowed(pol,model):raise PermissionError('Your role does not allow this model')
  with self.db() as d:
   d.execute('BEGIN IMMEDIATE');s=d.execute('SELECT * FROM settings WHERE id=1').fetchone();g=d.execute('SELECT expires FROM grants WHERE uid=?',(uid,)).fetchone()
   if not s or not s['enabled'] or not g or g[0]<=now or model not in json.loads(s['models']):raise PermissionError('Unlock an approved creator model first')
   if d.execute('SELECT 1 FROM charges WHERE id=?',(rid,)).fetchone():raise PermissionError('Request already reserved')
   used=d.execute('SELECT COALESCE(SUM(CASE WHEN settled=1 THEN cost ELSE reserved END),0) FROM charges WHERE uid=? AND day=?',(uid,day)).fetchone()[0]
   if used+micros>LIMIT:raise PermissionError('Daily shared-model budget exhausted')
   if pol is not None:
    b=pol['budget']
    if b['daily_usd'] and used+micros>int(b['daily_usd']*1_000_000):raise PermissionError("Your role's daily AI budget is used up")
    if b['monthly_usd']:
     month=d.execute('SELECT COALESCE(SUM(CASE WHEN settled=1 THEN cost ELSE reserved END),0) FROM charges WHERE uid=? AND day>=?',(uid,self.month_start(now))).fetchone()[0]
     if month+micros>int(b['monthly_usd']*1_000_000):raise PermissionError("Your role's monthly AI budget is used up")
   d.execute('INSERT INTO charges(id,uid,model,day,reserved,cost) VALUES(?,?,?,?,?,?)',(rid,uid,model,day,micros,micros))
 def reserve_subscription(self,uid,model,rid):
  self.actor(uid);now=self.clock();day=int(now//86400);pol=self.role(uid)
  if pol is not None and not role_policy.model_allowed(pol,model):raise PermissionError('Your role does not allow this model')
  if not isinstance(rid,str) or not 1<=len(rid)<=128:raise ValueError('Invalid request identifier')
  with self.db() as d:
   d.execute('BEGIN IMMEDIATE');s=d.execute('SELECT * FROM settings WHERE id=1').fetchone();g=d.execute('SELECT expires FROM grants WHERE uid=?',(uid,)).fetchone()
   if not s or not s['enabled'] or not g or g[0]<=now or model not in json.loads(s['models']):raise PermissionError('Unlock an approved creator model first')
   limit=self._subscription_limit(d,uid)
   if pol is not None and pol['budget']['daily_requests']:limit=pol['budget']['daily_requests'] if limit is None else min(limit,pol['budget']['daily_requests'])
   used=d.execute('SELECT COUNT(*) FROM subscription_requests WHERE uid=? AND day=?',(uid,day)).fetchone()[0]
   if limit is not None and used>=limit:raise PermissionError('Daily subscription/OAuth request limit reached')
   try:d.execute('INSERT INTO subscription_requests(id,uid,model,day,status) VALUES(?,?,?,?,?)',(rid,uid,model,day,'reserved'))
   except sqlite3.IntegrityError:raise PermissionError('Request already reserved')
 def finish_subscription(self,uid,rid,usage=None,failed=False):
  usage=usage or {};incoming=usage.get('prompt_tokens');outgoing=usage.get('completion_tokens')
  incoming=incoming if type(incoming) is int and incoming>=0 else None
  outgoing=outgoing if type(outgoing) is int and outgoing>=0 else None
  with self.db() as d:d.execute("UPDATE subscription_requests SET status=?,input_tokens=?,output_tokens=? WHERE id=? AND uid=? AND status='reserved'",('failed' if failed else 'completed',incoming,outgoing,rid,uid))
 def settle(self,uid,rid,micros):
  if type(micros) is not int or micros<0:raise ValueError('Invalid cost')
  with self.db() as d:
   d.execute('BEGIN IMMEDIATE');r=d.execute('SELECT * FROM charges WHERE id=? AND uid=?',(rid,uid)).fetchone()
   if not r:raise PermissionError('Unknown reservation')
   if r['settled']:return
   d.execute('UPDATE charges SET cost=?,settled=1 WHERE id=?',(micros,rid))
   if micros>r['reserved']:d.execute('UPDATE settings SET enabled=0 WHERE id=1')
