'use strict';
// Assimilis integration. Hermes Agent by Nous Research owns the native transcript.
const crypto = require('node:crypto');
const bindings = new WeakSet();
function binding(env) {
  const username = env.DASHBOARD_USER || env.ADMIN_USER;
  if (!username) return null; // Never grant private history to a generic admin role.
  const value = Object.freeze({ sessionId: 'assimilis-owner-' + crypto.createHash('sha256').update(username).digest('hex').slice(0,32) });
  bindings.add(value);
  return value;
}
function ownerForDashboard(actor, env = process.env) {
  const username = env.DASHBOARD_USER || env.ADMIN_USER;
  return username && actor?.username === username && actor.role === 'admin' && actor.enabled !== false && (!actor.instances || actor.instances.length === 0) ? binding(env) : null;
}
function ownerForWhatsApp({ verifiedSelf, selfPhone, target, fromMe } = {}, env = process.env) {
  const expected = String(env.CREATOR_PHONE || env.ADMIN_PHONE || String(env.ADMIN_PHONES || '').split(',')[0]).replace(/\D/g,'');
  return verifiedSelf === true && fromMe === true && expected && String(selfPhone).replace(/\D/g,'') === expected && /^[^@]+@(c\.us|lid)$/.test(String(target)) ? binding(env) : null;
}
function isOwnerBinding(value) { return !!value && bindings.has(value); }
function createOwnerConversation({ env = process.env, stateDir, ask, fetchImpl } = {}) {
  const fs = require('node:fs'), path = require('node:path');
  const root = stateDir || path.join(env.HOME || require('node:os').homedir(), '.local/state/assimilis/owner');
  const fail = code => Object.assign(new Error({OWNER_BUSY:'Owner execution is active or uncertain. It was not replayed; reconcile the saved receipt before another turn.',OWNER_DENIED:'Private owner conversation is not available.',OWNER_REQUEST_CONFLICT:'Request identifier already used for different content.'}[code] || 'Owner conversation unavailable; no automatic retry.'), {code});
  function authorize(owner) { if (!isOwnerBinding(owner)) throw fail('OWNER_DENIED'); }
  function privateRoot() {
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    const st=fs.lstatSync(root);
    if(!st.isDirectory() || st.isSymbolicLink() || st.uid!==process.getuid?.() || (st.mode & 0o077)) throw fail('OWNER_STORAGE');
  }
  function read(file) { return JSON.parse(fs.readFileSync(file,'utf8')); }
  function write(file,value) {
    const tmp=file+'.'+crypto.randomUUID();
    const fd=fs.openSync(tmp,'wx',0o600);
    try { fs.writeFileSync(fd,JSON.stringify(value));fs.fsyncSync(fd); } finally {fs.closeSync(fd);}
    fs.renameSync(tmp,file);
    const dir=fs.openSync(root,'r');try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}
  }
  async function transcript(owner, { limit = 50, offset = 0 } = {}) {
    authorize(owner);
    const limitNum = Math.max(1, Math.min(100, Number(limit) || 50));
    const offsetNum = Math.max(0, Number(offset) || 0);
    const base = String(env.HERMES_API_URL || 'http://127.0.0.1:8642/v1').trim().replace(/\/+$/, '').replace(/\/v1$/, '');
    const url = `${base}/api/sessions/${encodeURIComponent(owner.sessionId)}/messages?order=latest&limit=${limitNum}&offset=${offsetNum}`;
    const fetcher = fetchImpl || globalThis.fetch;
    const headers = { 'Accept': 'application/json' };
    if (env.HERMES_API_KEY) headers['Authorization'] = 'Bearer ' + env.HERMES_API_KEY;
    const resp = await fetcher(url, { headers });
    if (resp?.status === 404) {
      return {
        sessionId: owner.sessionId,
        resolvedSessionId: owner.sessionId,
        messages: [],
        hasMore: false
      };
    }
    if (!resp || !resp.ok) throw fail('OWNER_STORAGE');
    const data = await resp.json();
    const rawList = Array.isArray(data?.data) ? data.data : (Array.isArray(data?.messages) ? data.messages : []);
    const messages = rawList
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map(m => ({ role: m.role, content: m.content }));
    return {
      sessionId: owner.sessionId,
      resolvedSessionId: data?.session_id || owner.sessionId,
      messages,
      ...(data?.pagination?.has_more !== undefined ? { hasMore: Boolean(data.pagination.has_more) } : {})
    };
  }
  async function turn(owner,{message,requestId=crypto.randomUUID(),signal}={}) {
    authorize(owner);
    if(typeof message!=='string'||!message.trim()||message.length>8000||typeof requestId!=='string'||!/^[A-Za-z0-9_.:-]{1,160}$/.test(requestId)) throw fail('OWNER_INPUT');
    privateRoot();
    const hash=crypto.createHash('sha256').update(message).digest('hex');
    const receipt=path.join(root,crypto.createHash('sha256').update(owner.sessionId+':'+requestId).digest('hex')+'.json');
    const lock=path.join(root,owner.sessionId+'.lock');
    if(fs.existsSync(receipt)) {
      const prior=read(receipt);
      if(prior.hash!==hash)throw fail('OWNER_REQUEST_CONFLICT');
      if(prior.status==='completed')return prior.result;
      throw fail('OWNER_BUSY');
    }
    let fd;
    try{fd=fs.openSync(lock,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw fail('OWNER_BUSY');throw e;}
    const token=crypto.randomUUID();
    try{fs.writeFileSync(fd,JSON.stringify({token,requestId,sessionId:owner.sessionId,pid:process.pid}));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
    const entry={hash,requestId,sessionId:owner.sessionId,status:'executing',startedAt:new Date().toISOString()};
    // Reservation is durable before network admission. Never age out an uncertain lock.
    write(receipt,entry);
    try {
      if(signal?.aborted)throw Object.assign(new Error('Cancelled before admission'),{executionStarted:false});
      const result=await (ask || require('./hermesBrain').askHermes)({system:require('./hermesBrain').edenSoul(),message,history:[],ownerSession:owner,returnMetadata:true,env,signal});
      if(!result || typeof result.reply!=='string'||!result.reply.trim()||result.route!=='hermes-http')throw fail('OWNER_RESULT');
      write(receipt,{...entry,status:'completed',completedAt:new Date().toISOString(),result});
      if(read(lock).token!==token)throw fail('OWNER_FENCE');
      fs.unlinkSync(lock);
      return result;
    } catch(e) {
      write(receipt,{...entry,status:e.executionStarted===false?'not_started':'uncertain',code:e.code||'OWNER_UNCERTAIN'});
      if(e.executionStarted===false && read(lock).token===token)fs.unlinkSync(lock);
      throw e;
    }
  }
  return { turn, transcript };
}
const ownerConversation = createOwnerConversation();
module.exports = { ownerForDashboard, ownerForWhatsApp, isOwnerBinding, createOwnerConversation, ownerConversation };
