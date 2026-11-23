#!/usr/bin/env node
// Assimilis: point Roamies (the Assimilis Companion) at Assimilis's models. Not part of upstream Roamies.
//
//   node connect-assimilis.mjs                     connect (Assimilis at http://127.0.0.1:8787)
//   node connect-assimilis.mjs --url http://127.0.0.1:9000 --key-file ~/.assimilis/webui/assimilis-provider-key.json
//   node connect-assimilis.mjs --undo              put back the OpenAI sign-in you had before
//
// How: Roamies's OpenAI slot gets Assimilis's Companion address (server/api/companion_door.py) and its server key,
// through Roamies's own credential store (the same call Roamies makes when you paste a key). Whatever OpenAI model
// Roamies picks, Assimilis answers with the model you chose for the Companion on the Core (right-click it).
// Your previous OpenAI credential is kept in ~/.gg/assimilis-openai-backup.json for --undo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AuthStorage } from '@kenkaiiii/gg-core';

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
const home = os.homedir();
const url = String(arg('--url', 'http://127.0.0.1:8787')).replace(/\/$/, '');
const keyFile = String(arg('--key-file', path.join(process.env.ASSIMILIS_HOME || path.join(home, '.assimilis'), 'webui', 'assimilis-provider-key.json'))).replace(/^~/, home);
const backup = path.join(home, '.gg', 'assimilis-openai-backup.json');
const auth = new AuthStorage();

if (process.argv.includes('--undo')) {
  if (!fs.existsSync(backup)) { console.log('Nothing to undo.'); process.exit(0); }
  const prev = JSON.parse(fs.readFileSync(backup, 'utf8'));
  if (prev && prev.creds) await auth.setCredentials('openai', prev.creds); else await auth.clearCredentials('openai');
  fs.rmSync(backup);
  console.log('Roamies is back on your own OpenAI sign-in.');
  process.exit(0);
}

let key = '';
try { key = String(JSON.parse(fs.readFileSync(keyFile, 'utf8')).key || ''); } catch { /* below */ }
if (!/^asim_[0-9a-f]{48}$/.test(key)) {
  console.error(`No Assimilis provider key in ${keyFile}. Start Assimilis once (./start.sh), then run this again.`);
  process.exit(1);
}
if (!fs.existsSync(backup)) {
  let creds = null;
  try { creds = await auth.getCredentials('openai'); } catch { creds = null; }
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  fs.writeFileSync(backup, JSON.stringify({ creds: creds || null, at: new Date().toISOString() }), { mode: 0o600 });
}
await auth.setCredentials('openai', {
  accessToken: key, refreshToken: '', expiresAt: Date.now() + 100 * 365 * 864e5,
  baseUrl: url + '/api/public/assimilis/companion/v1'
});
console.log(`Roamies now talks to Assimilis at ${url}. Choose the Companion's model on the Core (right-click it).`);
console.log('In Roamies, pick any OpenAI model; undo with: node connect-assimilis.mjs --undo');
