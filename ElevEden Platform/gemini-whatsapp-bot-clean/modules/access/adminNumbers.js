const fs = require('fs');
const path = require('path');
function normalizeNumbers(value) {
  if (!Array.isArray(value) || value.length > 50) throw new Error('Use at most 50 admin phone numbers');
  return [...new Set(value.map(number => {
    if (typeof number !== 'string' || !/^\+?[\d\s().-]+$/.test(number.trim())) throw new Error('Admin numbers must include country code');
    const normalized = number.replace(/\D/g, '');
    if (!/^\d{8,15}$/.test(normalized)) throw new Error('Admin numbers must have 8–15 digits including country code');
    return normalized;
  }))];
}
function primaryNumbers(root, env = process.env) {
  const file = path.join(root, 'data', 'admin-numbers.json');
  if (fs.existsSync(file)) return normalizeNumbers(JSON.parse(fs.readFileSync(file, 'utf8')).adminNumbers);
  return normalizeNumbers(String(env.ADMIN_PHONES || env.ADMIN_PHONE || '').split(/[,;\n]/).map(n => n.trim()).filter(Boolean));
}
function savePrimaryNumbers(root, numbers) {
  const adminNumbers = normalizeNumbers(numbers), file = path.join(root, 'data', 'admin-numbers.json');
  fs.mkdirSync(path.dirname(file), {recursive:true, mode:0o700});
  fs.writeFileSync(file+'.tmp', JSON.stringify({adminNumbers}), {mode:0o600});
  fs.renameSync(file+'.tmp', file);
  return adminNumbers;
}
async function isAdminSender(chat, numbers, getContact) {
  if (!numbers.length || !/^\d{5,20}@(c\.us|lid)$/.test(String(chat))) return false;
  const rawId = String(chat).split('@')[0];
  if (chat.endsWith('@c.us') && numbers.includes(rawId)) return true;
  // A WhatsApp LID is not a phone number; resolve it through WhatsApp itself.
  let timer;
  try {
    const contact = await Promise.race([getContact(), new Promise((_,reject) => {timer=setTimeout(()=>reject(new Error('Contact timeout')),5000);})]);
    const contactNum = String(contact.number || '').replace(/\D/g,'');
    if (contactNum && numbers.includes(contactNum)) return true;
    return false;
  } catch { return false; } finally { clearTimeout(timer); }
}
function creatorNumbers(env = process.env) {
  return normalizeNumbers(String(env.CREATOR_PHONES || '18768090451').split(/[,;\n]/).map(n => n.trim()).filter(Boolean));
}
module.exports = {creatorNumbers, normalizeNumbers, primaryNumbers, savePrimaryNumbers, isAdminSender};
