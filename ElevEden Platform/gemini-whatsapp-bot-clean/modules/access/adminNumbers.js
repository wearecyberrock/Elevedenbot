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
  // Check known contacts database for stored phone number or creator identity
  try {
    const contactsFile = path.join(path.dirname(__dirname), '..', 'contacts.json');
    if (fs.existsSync(contactsFile)) {
      const db = JSON.parse(fs.readFileSync(contactsFile, 'utf8'));
      const entry = db[rawId];
      if (entry) {
        const storedNum = String(entry.number || entry.fields?.number?.value || '').replace(/\D/g, '');
        if (storedNum && numbers.includes(storedNum)) return true;
        const storedName = String(entry.name || entry.fields?.name?.value || '').toLowerCase();
        if (storedName.includes('shakir') || storedName.includes('creator')) return true;
      }
    }
  } catch {}
  // A WhatsApp LID is not a phone number; resolve it through WhatsApp itself.
  let timer;
  try {
    const contact = await Promise.race([getContact(), new Promise((_,reject) => {timer=setTimeout(()=>reject(new Error('Contact timeout')),5000);})]);
    const contactNum = String(contact.number || '').replace(/\D/g,'');
    if (contactNum && numbers.includes(contactNum)) return true;
    const name = String(contact.pushname || contact.name || '').toLowerCase();
    if (name.includes('shakir') || name.includes('creator')) return true;
    return false;
  } catch { return false; } finally { clearTimeout(timer); }
}
module.exports = {normalizeNumbers, primaryNumbers, savePrimaryNumbers, isAdminSender};
