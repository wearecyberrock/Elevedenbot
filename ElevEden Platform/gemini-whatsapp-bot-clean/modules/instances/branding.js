'use strict';
// Company branding for a business phone: display name + profile picture.
const fs = require('fs');
const path = require('path');

function sniff(buf) {
  if (buf.length > 12 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}
// Accepts a Buffer or a data: URL / base64 string. Returns a square 640px JPEG (what WhatsApp expects).
async function normalizeLogo(input, { maxBytes = 3 * 1024 * 1024 } = {}) {
  let buf = input;
  if (typeof input === 'string') {
    const m = input.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
    buf = Buffer.from(m ? m[2] : input, 'base64');
  }
  if (!Buffer.isBuffer(buf) || !buf.length) throw new Error('Choose a logo image');
  if (buf.length > maxBytes) throw new Error('Logo must be under 3 MB');
  if (!sniff(buf)) throw new Error('Logo must be a PNG, JPG or WebP image');
  const sharp = require('sharp');
  try {
    return await sharp(buf, { limitInputPixels: 40e6 }).rotate().resize(640, 640, { fit: 'cover', position: 'centre' }).flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer();
  } catch { throw new Error('That image could not be read. Try exporting it as PNG or JPG.'); }
}
const logoPath = dir => path.join(dir, 'logo.jpg');
function saveLogo(dir, jpegBuffer) { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const f = logoPath(dir); fs.writeFileSync(f + '.tmp', jpegBuffer, { mode: 0o600 }); fs.renameSync(f + '.tmp', f); return f; }
function readLogo(dir) { try { return fs.readFileSync(logoPath(dir)); } catch { return null; } }

// Sets the WhatsApp profile name and photo. Never throws: reports what worked so the dashboard can say so.
// (WhatsApp Business accounts and some account types do not allow changing the name from a linked session.)
async function applyBrand(client, brand, dir) {
  const result = { at: Date.now(), name: 'skipped', photo: 'skipped', error: null };
  if (!client) { result.error = 'Phone is not connected'; return result; }
  const company = String(brand?.company || '').trim();
  if (company) {
    try { result.name = (await client.setDisplayName(company.slice(0, 25))) ? 'applied' : 'not_allowed'; }
    catch (e) { result.name = 'failed'; result.error = e.message; }
  }
  const jpeg = readLogo(dir);
  if (jpeg) {
    try {
      const { MessageMedia } = require('whatsapp-web.js');
      const media = new MessageMedia('image/jpeg', jpeg.toString('base64'), 'logo.jpg');
      result.photo = (await client.setProfilePicture(media)) ? 'applied' : 'not_allowed';
    } catch (e) { result.photo = 'failed'; result.error = result.error || e.message; }
  }
  return result;
}
module.exports = { normalizeLogo, saveLogo, readLogo, logoPath, applyBrand, sniff };
