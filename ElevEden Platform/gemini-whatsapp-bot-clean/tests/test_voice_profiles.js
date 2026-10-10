const assert=require('assert/strict'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=path.resolve(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'public/eden/voice-profiles.json'),'utf8'));
assert.equal(manifest.schemaVersion,1);
const ids=new Set();
for(const bot of ['eden','chappa','quantgent']) {
 const p=manifest.profiles[bot];
 assert.equal(p.activeVoice.provider,'vidiq');assert(p.activeVoice.voiceId);assert(!ids.has(p.activeVoice.voiceId));ids.add(p.activeVoice.voiceId);
 assert(p.script.length>10);assert(p.sampleDurationSeconds+p.voiceOffsetSeconds<p.introDurationSeconds);
 for(const [kind,url] of Object.entries(p.assets)) {
  assert.match(url,new RegExp('^/eden/'+bot+'-(voice|effects|boot)\\.mp3$'));
  const data=fs.readFileSync(path.join(root,'public',url));assert(data.length>1000);
  if(kind==='voiceSample') assert.equal(crypto.createHash('sha256').update(data).digest('hex'),p.sampleSha256);
 }
}
assert.equal(manifest.profiles.chappa.activeVoice.accentVerified,false);
assert.match(manifest.profiles.chappa.accentUpgrade.instructions,/Jamaican Patois/);
assert.match(manifest.profiles.quantgent.script,/Find the edge/);
console.log('PASS: distinct persisted voice identities, unchanged clean samples, local mix/effects assets, valid timing and explicit accent-upgrade provenance.');
