'use strict';
// Private runtime policy, never customer-supplied text. This gate grants no roles.
const fs = require('fs');
const path = require('path');
const WRAPPED = Symbol.for('eleveden.whatsapp.test-mode-gate');
const EVENTS = new Set(['message', 'message_create']);
function blocked() {
  const error = new Error('WhatsApp test mode: account or destination is not permitted');
  error.code = 'WHATSAPP_TEST_MODE_BLOCKED';
  return error;
}
function validate(value) {
  if (!value || typeof value.enabled !== 'boolean') throw new Error('enabled must be boolean');
  if (!value.enabled) return {version:1, enabled:false, identities:[]};
  if (!Array.isArray(value.identities) || value.identities.length !== 2) throw new Error('Exactly two verified test identities are required');
  const ids = new Set();
  const identities = value.identities.map(identity => {
    if (!identity || typeof identity.phone !== 'string' || !/^\d{8,15}$/.test(identity.phone)) throw new Error('Canonical phone digits required');
    const phoneId = identity.phone + '@c.us';
    if (ids.has(phoneId)) throw new Error('Duplicate phone identity');
    ids.add(phoneId);
    const aliases = identity.aliases || [];
    if (!Array.isArray(aliases) || aliases.length > 2) throw new Error('Invalid verified aliases');
    for (const alias of aliases) {
      if (typeof alias !== 'string' || !/^\d{8,20}@lid$/.test(alias) || ids.has(alias)) throw new Error('Only distinct, verified LID aliases are accepted');
      ids.add(alias);
    }
    return {phone:identity.phone, aliases:[...aliases]};
  });
  return {version:1, enabled:true, identities};
}
function createGate(options = {}) {
  const file = options.file || process.env.WHATSAPP_TEST_POLICY_FILE || path.resolve(__dirname, '../../data/whatsapp-test-mode.json');
  function status() {
    try { return validate(JSON.parse(fs.readFileSync(file,'utf8'))); }
    catch (error) {
      if (error.code === 'ENOENT') return {version:1,enabled:false,identities:[]};
      return {version:1,enabled:true,identities:[],invalid:true}; // corrupt/unreadable config fails closed
    }
  }
  function configure(value) {
    const policy = validate(value);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const temp = file + '.' + process.pid + '.' + require('crypto').randomBytes(6).toString('hex');
    try {
      fs.writeFileSync(temp,JSON.stringify(policy,null,2)+'\n',{mode:0o600,flag:'wx'});
      fs.renameSync(temp,file);
    } finally { try { fs.unlinkSync(temp); } catch (_) {} }
    return status();
  }
  function allowedId(id, policy) {
    if (!policy.enabled) return true;
    if (typeof id !== 'string' || !/^\d+@(?:c\.us|lid)$/.test(id)) return false;
    return policy.identities.some(identity => id === identity.phone+'@c.us' || identity.aliases.includes(id));
  }
  function accountId(client) {
    const wid = client?.info?.wid;
    if (wid?._serialized) return wid._serialized;
    if (wid?.user && wid?.server) return wid.user+'@'+wid.server;
    const display = client?.display_phone_number;
    return typeof display === 'string' && display.replace(/\D/g,'') ? display.replace(/\D/g,'')+'@c.us' : '';
  }
  function isPermitted(client, destination) {
    const policy = status();
    return !policy.enabled || (allowedId(accountId(client),policy) && allowedId(destination,policy));
  }
  function wrapClient(client) {
    if (!client || client[WRAPPED]) return client;
    if (typeof client.sendMessage !== 'function' || typeof client.emit !== 'function') throw new Error('Unsupported WhatsApp transport');
    const send = client.sendMessage;
    const emit = client.emit;
    client.sendMessage = async function(destination,...args) {
      if (!isPermitted(this,destination)) throw blocked();
      return send.call(this,destination,...args);
    };
    client.emit = function(event,...args) {
      if (EVENTS.has(event)) {
        const message=args[0];
        if (!isPermitted(this,message?.fromMe ? message.to : message?.from)) return false;
      }
      return emit.call(this,event,...args);
    };
    Object.defineProperty(client,WRAPPED,{value:true});
    return client;
  }
  function filterHistories(histories,getClient) {
    return new Proxy(histories,{
      ownKeys(target) { return Reflect.ownKeys(target).filter(id=>isPermitted(getClient(),id)); },
      get(target,id,receiver) {
        if (typeof id === 'string' && !isPermitted(getClient(),id)) return undefined;
        return Reflect.get(target,id,receiver);
      }
    });
  }
  function guardReplyBot(bot,getClient) {
    return new Proxy(bot,{
      get(target,key) {
        if (key==='reply') return async function(text,history,chatId,...rest) {
          if (!isPermitted(getClient(),chatId)) throw blocked();
          return target.reply(text,history,chatId,...rest);
        };
        const value=Reflect.get(target,key);
        return typeof value==='function' ? value.bind(target) : value;
      }
    });
  }
  function guardFollowupLLM(llm) {
    return new Proxy(llm,{
      get(target,key) {
        const value=Reflect.get(target,key);
        if (typeof value !== 'function') return value;
        // Legacy bulk generators have no trusted per-recipient context. Do not
        // spend on these while rehearsing; target-aware inbound replies still work.
        return async function(...args) {
          if (status().enabled) throw blocked();
          return value.apply(target,args);
        };
      }
    });
  }
  return {status,configure,isPermitted,wrapClient,filterHistories,guardReplyBot,guardFollowupLLM};
}
module.exports = {...createGate(),createGate};
