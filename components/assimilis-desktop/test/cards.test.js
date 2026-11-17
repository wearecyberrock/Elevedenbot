// On-screen explanations: the agent's <desktop_cards> block becomes safe cards; the words stay readable.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const c = require('../lib/cards');

const answer = `A black hole is a collapsed star with gravity so strong that light cannot escape. It forms when a huge star runs out of fuel.
<desktop_cards>{"caption":"The edge of no return is the event horizon.","cards":[
 {"type":"timeline","title":"timeline","steps":[{"label":"Star","note":"20x our sun"},{"label":"Supernova","note":"outer layers explode"},{"label":"Black hole","note":"light can't escape"}]},
 {"type":"photo","title":"photo","image":"https://upload.wikimedia.org/x.jpg","caption":"A real black hole shadow","source":"Wikipedia"},
 {"type":"note","title":"analogy","text":"Like a waterfall: past the edge, nothing swims back up.","icon":"🌊"},
 {"type":"point","x":0.5,"y":0.2,"label":"here"},
 {"type":"list","title":"extra","items":["one"]}]}</desktop_cards>`;

test('cards are pulled out of the answer and the words stay clean', () => {
  const r = c.extractCards(answer);
  assert.equal(r.text, 'A black hole is a collapsed star with gravity so strong that light cannot escape. It forms when a huge star runs out of fuel.');
  assert.deepEqual(r.cards.map((x) => x.type), ['timeline', 'photo', 'note', 'point']);   // at most 4
  assert.equal(r.caption, 'The edge of no return is the event horizon.');
  assert.equal(r.cards[0].steps[2].label, 'Black hole');
});

test('unsafe or broken cards are dropped; no block means just the words', () => {
  assert.equal(c.cleanCard({ type: 'photo', image: 'http://x/y.jpg' }), null);           // https only
  assert.equal(c.cleanCard({ type: 'photo', image: 'javascript:alert(1)' }), null);
  assert.equal(c.cleanCard({ type: 'point', x: 2, y: 0.5 }), null);
  assert.equal(c.cleanCard({ type: 'timeline', steps: [{ label: 'only one' }] }), null);
  assert.equal(c.cleanCard({ type: 'script', text: 'x' }), null);
  const broken = c.extractCards('Hello there. <desktop_cards>{not json</desktop_cards>');
  assert.deepEqual(broken.cards, []); assert.equal(broken.text, 'Hello there.'); assert.equal(broken.caption, 'Hello there.');
  assert.equal(c.extractCards('Half <desktop_cards>{"cards":[').text, 'Half');            // cut off mid-stream
  assert.equal(c.extractCards('Hi\n' + c.HINT).text, 'Hi');
});

test('spoken text has no markdown, links or code', () => {
  assert.equal(c.speakable('**Bold** [link](https://x.y) see https://a.b ```code```'), 'Bold link see');
});

test('the overlay is click-through except over cards, escapes text, and the World hides the hint', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'app', 'overlay.js'), 'utf8');
  assert.match(js, /closest\('\.card, #captionWrap, #agents \.agent'\)/);
  assert.match(js, /const esc = /);
  assert.ok(!/innerHTML = [^`]*\$\{c\.(text|caption|label)\}/.test(js));                 // every value goes through esc
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /overlayWin\.setIgnoreMouseEvents\(true, \{ forward: true \}\)/);
  const world = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'webui', 'static', 'assimilis-notes.js'), 'utf8');
  assert.match(world, /replace\(\/<desktop_hint>\[\\s\\S\]\*\?<\\\/desktop_hint>\/gi, ''\)/);
});

test('table and bar-chart cards are checked too', () => {
  const t = c.cleanCard({ type: 'table', title: 'prices', columns: ['Phone', 'Price', 'x', 'y', 'z', 'too many'], rows: [['A', '$300'], ['B', '$250']] });
  assert.equal(t.columns.length, 5); assert.equal(t.rows[1][1], '$250');
  assert.equal(c.cleanCard({ type: 'table', columns: [], rows: [['x']] }), null);
  const b = c.cleanCard({ type: 'bars', title: 'sales', unit: 'JMD', items: [{ label: 'Mon', value: 10 }, { label: 'Tue', value: 'x' }, { label: 'Wed', value: 30 }] });
  assert.deepEqual(b.items.map((i) => i.label), ['Mon', 'Wed']);
  assert.equal(c.cleanCard({ type: 'bars', items: [{ label: 'only', value: 1 }] }), null);
});

test('flow, quiz, maths and reminder cards are checked', () => {
  const f = c.cleanCard({ type: 'flow', nodes: [{ id: 'a', label: 'Order' }, { id: 'b', label: 'Pay', shape: 'diamond' }, { id: 'c', label: 'Ship' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c', label: 'paid' }, { from: 'b', to: 'zzz' }, { from: 'a', to: 'a' }] });
  assert.equal(f.edges.length, 2); assert.equal(f.nodes[1].shape, 'diamond');
  const q = c.cleanCard({ type: 'quiz', questions: [{ q: '2+2?', options: ['3', '4'], answer: 1, why: 'Count' }, { q: 'bad', options: ['x'], answer: 0 }, { q: 'oob', options: ['a', 'b'], answer: 5 }] });
  assert.equal(q.questions.length, 1);
  assert.equal(c.cleanCard({ type: 'maths', steps: [{ expr: '2x+3=11' }] }), null);
  assert.equal(c.cleanCard({ type: 'maths', steps: [{ expr: '2x+3=11' }, { expr: 'x=4', note: 'divide' }] }).steps[1].note, 'divide');
  assert.equal(c.cleanCard({ type: 'reminders', items: [{ text: 'Call Hi-Lo', due: '5pm', done: 1 }] }).items[0].done, true);
});

test('ink marks are checked and do not count as cards', () => {
  assert.equal(c.cleanCard({ type: 'mark', kind: 'circle', x: 0.5, y: 0.5, w: 0.1, h: 0.05 }).kind, 'circle');
  assert.equal(c.cleanCard({ type: 'mark', kind: 'arrow', x: 0.1, y: 0.1 }), null);                 // an arrow needs an end
  assert.equal(c.cleanCard({ type: 'mark', kind: 'laser', x: 0.1, y: 0.1 }), null);
  assert.equal(c.cleanCard({ type: 'mark', kind: 'box', x: 1.5, y: 0.1 }), null);
  const many = c.extractCards('Hi. <desktop_cards>{"cards":[' + Array(6).fill('{"type":"note","text":"x"}').concat(Array(10).fill('{"type":"mark","kind":"tick","x":0.1,"y":0.1}')).join(',') + ']}</desktop_cards>');
  assert.equal(many.cards.filter((x) => x.type === 'note').length, 4);
  assert.equal(many.cards.filter((x) => x.type === 'mark').length, 8);
});

test('sources open only https links, and cards move away from where you work', () => {
  const s = c.cleanCard({ type: 'sources', items: [{ title: 'NASA', url: 'https://nasa.gov/x' }, { title: 'bad', url: 'javascript:alert(1)' }, { title: 'http', url: 'http://x.y' }] });
  assert.deepEqual(s.items.map((i) => i.title), ['NASA']);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /side: cursor\.x - ob\.x < ob\.width \/ 2 \? 'right' : 'left'/);
  assert.match(main, /core\.isExternalLink\(url\) && \/\^https:\/i\.test\(url\)/);
  assert.match(main, /overlayOnDisplay\(handsRunning \? screen\.getPrimaryDisplay\(\) : screen\.getDisplayNearestPoint\(cursor\)\)/);
});

test('remind cards are checked: text and a time, repeat only from the list or an interval', () => {
  const p = require('../lib/cards').extractCards('Okay.<desktop_cards>{"cards":[{"type":"remind","text":"call mum","in":"in 20 minutes","repeat":"constantly"},{"type":"remind","text":""}]}</desktop_cards>');
  assert.deepStrictEqual(p.cards, [{ type: 'remind', text: 'call mum', when: 'in 20 minutes', repeat: '' }]);
  const q = require('../lib/cards').extractCards('Okay.<desktop_cards>{"cards":[{"type":"remind","text":"stretch","in":"in 20 minutes","repeat":"hourly"},{"type":"remind","text":"water","in":"in 5 minutes","repeat":"every 2 hours"}]}</desktop_cards>');
  assert.deepStrictEqual(q.cards.map((c) => c.repeat), ['every 1 hour', 'every 2 hours']);
});

test('buttons cards: yes/no and follow-ups are checked (https links only)', () => {
  const p = require('../lib/cards').extractCards('Shall I? <desktop_cards>{"cards":[{"type":"buttons","text":"Play the next one?","items":[{"label":"Yes","ask":"yes, play the next one"},{"label":"No"},{"label":"Open","open":"javascript:alert(1)"},{"label":"Copy link","copy":"https://x.example"},{"label":"Fifth"}]}]}</desktop_cards>');
  assert.deepStrictEqual(p.cards[0].items, [{ label: 'Yes', ask: 'yes, play the next one' }, { label: 'No', ask: 'No' }, { label: 'Open', ask: 'Open' }, { label: 'Copy link', copy: 'https://x.example' }]);
});

test('line charts: numbers only, 1-3 lines', () => {
  const p = require('../lib/cards').extractCards('Up. <desktop_cards>{"cards":[{"type":"line","title":"steps","unit":"k","labels":["Mon","Tue","Wed"],"series":[{"name":"me","values":[3,5,4]},{"name":"bad","values":[1,"x"]},{"name":"one","values":[2]}]}]}</desktop_cards>');
  assert.deepStrictEqual(p.cards[0], { type: 'line', title: 'steps', unit: 'k', labels: ['Mon', 'Tue', 'Wed'], series: [{ name: 'me', values: [3, 5, 4] }] });
});

test('edits change what is already on the screen (by id): colour, words or remove', () => {
  const p = require('../lib/cards').extractCards('Done. <desktop_cards>{"cards":[{"type":"edit","target":"k3","color":"red"},{"type":"edit","target":"k4","remove":true},{"type":"edit","target":"evil","remove":true},{"type":"edit","target":"k5","color":"url(javascript:1)"}]}</desktop_cards>');
  assert.deepStrictEqual(p.cards, [{ type: 'edit', target: 'k3', color: '#ff4d6d', text: '', remove: false }, { type: 'edit', target: 'k4', color: '', text: '', remove: true }]);
});
