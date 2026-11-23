// Memory between the World on this computer and the VPS World: copy what the other lacks, once, no duplicates.
const test = require('node:test');
const assert = require('node:assert');
const { plan } = require('../lib/memsync');

test('each side gets what it lacks, matched by words, at most N per run', () => {
  const here = [{ text: 'Trains at 6am' }, { text: 'Likes lo-fi' }];
  const there = [{ text: 'trains  at 6AM' }, { text: 'Business: Wha Gwan' }, { text: 'Business: Wha Gwan' }, { text: '' }];
  const p = plan(here, there);
  assert.deepEqual(p.toHere.map((e) => e.text), ['Business: Wha Gwan']);
  assert.deepEqual(p.toThere.map((e) => e.text), ['Likes lo-fi']);
  assert.equal(plan([], Array.from({ length: 80 }, (_, i) => ({ text: 'm' + i })), 50).toHere.length, 50);
  assert.deepEqual(plan(null, undefined), { toHere: [], toThere: [] });
});
