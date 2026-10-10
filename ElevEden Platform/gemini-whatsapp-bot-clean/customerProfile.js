// Operational facts explicitly supplied by a customer, with provenance.
function updateCustomerProfile(previous = {}, text = '', metadata = {}) {
  const profile = JSON.parse(JSON.stringify(previous));
  profile.fields ||= {}; profile.updatedAt = metadata.at || Date.now();
  const put = (field, value, source = 'customer_statement') => {
    if (typeof value === 'string' && /sk-[A-Za-z0-9_-]{12,}|\b(?:password|pin|otp)\s*(?:is|:)/i.test(value)) return;
    if ((profile.fields[field]?.observedAt || 0) > profile.updatedAt) return;
    profile.fields[field] = { value, source, observedAt: profile.updatedAt, messageId: metadata.messageId || null };
  };
  if (metadata.number && /^\d{7,15}$/.test(String(metadata.number))) put('number', String(metadata.number), 'whatsapp_contact');
  if (metadata.displayName && !profile.fields.name) put('name', String(metadata.displayName).slice(0,80), 'whatsapp_display_name');
  const message = String(text).trim();
  const name = message.match(/(?:^|[.!?\n]\s*|\b(?:hi|hey|hello)[, ]+)(?:my name is|mi name (?:a|is)|call me|name\s*:)\s+([\p{L}][\p{L}' -]{0,79})/iu);
  if (name) {
    const candidate=name[1].split(/\s+(?:and|but|mi|i|i'm|im|my|password|pin|otp|account|age|address)\b/i)[0].trim();
    if (candidate && candidate.split(/\s+/).length<=4) put('name',candidate);
  } else if (metadata.expectingName && /^[\p{L}][\p{L}' -]{1,50}$/u.test(message) && message.split(/\s+/).length<=3 && !/\b(hi|hello|hey|yes|no|okay|ok|thanks|not|maybe|i|mi|my|paid|account|have|already|please|help|need|want|trading|price|how|what)\b/i.test(message)) put('name',message);
  const age=message.match(/\b(?:my age is|age\s*:|i am|i'm|im|mi a)\s*(\d{1,3})(?:\s*(?:years? old|yo|y\/o))?\b/i);
  if(age && Number(age[1])>=1 && Number(age[1])<=120 && !/\b(?:dollars?|usd|jmd|percent|%)\b/i.test(message.slice((age.index||0)+age[0].length,(age.index||0)+age[0].length+15)))put('age',Number(age[1]));
  const address=message.match(/(?:^|\b)(?:my address is|i live at|delivery address\s*:|address\s*:)\s*([^\n!?]{3,200})/i);
  if(address)put('address',address[1].split(/\.\s|\s+(?:and|but)\s/i)[0].trim());
  if(/\b(?:already (?:have|got)|mi have|i have|i've got)\b.{0,40}\b(?:deriv|account)\b/i.test(message))put('accountStatus','existing');
  if(/\b(?:no account|don't have (?:a |an )?account|not (?:created|opened).{0,20}account)\b/i.test(message))put('accountStatus','not_created');
  const reference=message.match(/\b(?:my (?:deriv |account |cr )?(?:number|id|reference)?\s*(?:is|:)\s*)?(CR\d{5,12})\b/i);
  if(reference && !/\b(?:his|her|their|friend|client)\b/i.test(message))put('accountReference',reference[1].toUpperCase());
  if(/\b(?:i(?:'m| am)?|mi a)\s+(?:a )?(?:beginner|new (?:to|at) trading)|never traded|first time trading/i.test(message))put('tradingExperience','beginner');
  if(/\b(?:i have|i've|mi have)\s+(?:been )?trad(?:ed|ing)\s+(?:for )?\d+\s+(?:years?|months?)/i.test(message))put('tradingExperience','experienced');
  const budget=message.match(/\b(?:my budget is|i can spend|mi budget a|budget\s*:)\s*(?:(USD|JMD)\s*)?(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(USD|JMD)?\b/i);
  if(budget && (budget[1]||budget[3]))put('statedBudget',{amount:Number(budget[2].replace(/,/g,'')),currency:(budget[1]||budget[3]).toUpperCase()});
  profile.currentNeed=require('./customerService').getCustomerContext(message).intent;
  profile.relationship=metadata.returning?'returning_conversation':profile.relationship||'unconfirmed';
  profile.updatedAt = Math.max(profile.updatedAt, previous.updatedAt || 0);
  return profile;
}
function profileContext(profile) {
  const fields=profile?.fields||{};
  // Address, account reference and phone are stored for staff, not routinely sent to AI.
  const selected={};for(const key of ['name','tradingExperience','accountStatus','statedBudget'])if(fields[key]?.value != null)selected[key]=fields[key].value;
  return JSON.stringify(selected);
}
function editCustomerProfile(previous, fields) {
  const profile=JSON.parse(JSON.stringify(previous||{fields:{}}));profile.fields||={};
  const allowed=new Set(['name','age','address','accountStatus','accountReference','tradingExperience']);
  for(const [field,value] of Object.entries(fields||{})) {
    if(!allowed.has(field))throw new Error('Unsupported profile field');
    if(value!==null){
      if(field==='age'&&(!Number.isInteger(value)||value<1||value>120))throw new Error('Age must be 1–120 or unknown');
      if(field!=='age'&&(typeof value!=='string'||value.length>300))throw new Error('Profile values must be text under 300 characters');
      if(typeof value==='string'&&/sk-[A-Za-z0-9_-]{12,}|\b(?:password|pin|otp)\s*(?:is|:)/i.test(value))throw new Error('Credentials cannot be stored in a customer profile');
      if(field==='accountStatus'&&!['existing','not_created','unknown'].includes(value))throw new Error('Invalid account status');
      if(field==='tradingExperience'&&!['beginner','experienced','unknown'].includes(value))throw new Error('Invalid experience');
      if(field==='accountReference'&&!/^CR\d{5,12}$/i.test(value))throw new Error('Only a customer CR reference can be stored here; never passwords or PINs');
    }
    profile.fields[field]={value,source:'owner_edit',observedAt:Date.now(),messageId:null};
  }
  profile.updatedAt=Date.now();return profile;
}
module.exports={updateCustomerProfile,profileContext,editCustomerProfile};
