const test = require('node:test');
const assert = require('node:assert');
const h = require('../lib/helper');
const NOW = new Date(2026, 10, 16, 9, 0, 0).getTime();       // Mon 16 Nov 2026, 09:00 local

test('reminder times: in N minutes, at a clock time (today or tomorrow), ISO', () => {
  assert.equal(h.dueTime('in 10 minutes', NOW), NOW + 600000);
  assert.equal(h.dueTime('in 2h', NOW), NOW + 7200000);
  assert.equal(new Date(h.dueTime('at 5pm', NOW)).getHours(), 17);
  assert.equal(new Date(h.dueTime('8:30', NOW)).getDate(), 17);             // already past: tomorrow
  assert.equal(h.dueTime('soonish', NOW), 0);
});

test('due reminders fire once; repeating ones move to the next time (weekdays skip the weekend)', () => {
  const fri = new Date(2026, 10, 20, 9, 0, 0).getTime();
  const list = [h.cleanReminder({ text: 'Stand-up', at: fri, repeat: 'weekdays' }, NOW), h.cleanReminder({ text: 'Call Hi-Lo', at: NOW - 1000 }, NOW), h.cleanReminder({ text: 'Later', in: 'in 1 hour' }, NOW)];
  const r1 = h.takeDue(list, NOW);
  assert.deepEqual(r1.due.map((x) => x.text), ['Call Hi-Lo']);
  assert.equal(r1.list.find((x) => x.text === 'Call Hi-Lo').done, true);
  const r2 = h.takeDue(r1.list, fri + 1000);
  const stand = r2.list.find((x) => x.text === 'Stand-up');
  assert.equal(new Date(stand.at).getDay(), 1);                              // Friday -> Monday
  assert.equal(h.cleanReminder({ text: '' }, NOW), null);
});

test('focus mode: parse, distractions (unless that is the task)', () => {
  assert.deepEqual(h.parseFocus('focus for 45 minutes on my report'), { minutes: 45, task: 'my report' });
  assert.deepEqual(h.parseFocus('focus 2 hours'), { minutes: 120, task: '' });
  assert.deepEqual(h.parseFocus('stop focus'), { stop: true });
  assert.equal(h.parseFocus('what is focus?'), null);
  assert.ok(h.isDistracting('chrome', 'Funny cats - YouTube', 'my report'));
  assert.ok(!h.isDistracting('chrome', 'Lecture - YouTube', 'watch the youtube lecture'));
  assert.ok(!h.isDistracting('WINWORD', 'Report.docx', 'my report'));
});

test('morning briefing once a day from 4 am; reminders questions', () => {
  assert.equal(h.briefingDue('', NOW), '2026-11-16');
  assert.equal(h.briefingDue('2026-11-16', NOW), false);
  assert.equal(h.briefingDue('', new Date(2026, 10, 16, 3, 0).getTime()), false);
  assert.ok(h.isRemindersQuestion('show my reminders') && h.isRemindersQuestion("what's my todo"));
});

test('snooze and monthly or yearly repeats', () => {
  const h = require('../lib/helper');
  assert.equal(h.parseSnooze('snooze'), 10);
  assert.equal(h.parseSnooze('snooze 20 minutes'), 20);
  assert.equal(h.parseSnooze('remind me again in an hour'), 60);
  assert.equal(h.parseSnooze('snooze the kitchen alarm'), null);
  assert.equal(new Date(h.nextRepeat(new Date(2026, 0, 31, 9).getTime(), 'monthly')).getDate(), 28);   // Jan 31 -> Feb 28
  assert.equal(new Date(h.nextRepeat(new Date(2026, 4, 2).getTime(), 'yearly')).getFullYear(), 2027);
  assert.equal(h.cleanReminder({ text: 'rent', in: 'in 2 hours', repeat: 'monthly' }, Date.now()).repeat, 'monthly');
});

test('interval reminders: every N minutes, hours or days, within limits', () => {
  assert.deepStrictEqual(['every 2 hours', 'every 30 min', 'EVERY 3 DAYS', 'every hour', 'hourly', 'weekly'].map(h.cleanRepeat),
    ['every 2 hours', 'every 30 minutes', 'every 3 days', 'every 1 hour', 'every 1 hour', 'weekly']);
  // too often, too rare, zero, or not a repeat at all
  assert.deepStrictEqual(['every 2 minutes', 'every 100 hours', 'every 0 days', 'every', 'sometimes', '__proto__'].map(h.cleanRepeat), ['', '', '', '', '', '']);
  assert.strictEqual(h.nextRepeat(NOW, 'every 2 hours') - NOW, 2 * 36e5);
  assert.strictEqual(h.nextRepeat(NOW, 'every 45 minutes') - NOW, 45 * 6e4);
});

test('an interval reminder fires once after a long sleep and moves on to its next slot', () => {
  const r = h.cleanReminder({ text: 'drink water', at: NOW, repeat: 'every 2 hours' }, NOW);
  assert.strictEqual(r.repeat, 'every 2 hours');
  const later = NOW + 7 * 36e5 + 60000;                    // 7 hours and a minute later
  const { due, list } = h.takeDue([r], later);
  assert.strictEqual(due.length, 1);
  assert.strictEqual(list[0].at, NOW + 8 * 36e5);         // the next even slot, not a burst of missed ones
  assert.strictEqual(list[0].done, false);
});
