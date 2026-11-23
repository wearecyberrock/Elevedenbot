const test = require('node:test');
const assert = require('node:assert');
const v = require('../lib/voice');

test('speech is cut into whole sentences, the first piece short so the voice starts fast', () => {
  const t = 'A black hole is a collapsed star. Its gravity is so strong that light cannot escape. It forms when a huge star runs out of fuel and collapses. Scientists photographed one in 2019.';
  const c = v.chunks(t);
  assert.ok(c.length >= 2);
  assert.ok(c[0].length <= 140 && c[0].endsWith('.'));
  assert.equal(c.join(' '), t);
  const long = v.chunks('word '.repeat(200));
  assert.ok(long.every((x) => x.length <= 281));
  assert.deepEqual(v.chunks(''), []);
});

test('fillers and pacing', () => {
  assert.equal(v.filler(0), 'On it.'); assert.equal(v.filler(7), v.FILLERS[2]);
  assert.equal(v.waitBefore(1000, 2000), 1100); assert.equal(v.waitBefore(0, 5000), 0);
});
