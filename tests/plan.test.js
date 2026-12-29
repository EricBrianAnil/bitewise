import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tidy, goalFor, finishDay, portionEnd, firstUnread, setSeen, runs, WPM } from '../public/js/plan.js';
import { accept } from '../api/_lib/prompts.js';
const para = (n) => ({ t: Array(n).fill('word').join(' '), k: 'p' });

test('a missed day is spread over the days left', () => {
  const plan = { mode: 'date', finish: '2027-01-10' };
  assert.equal(goalFor(plan, 1000, '2027-01-01'), 100);
  assert.equal(goalFor(plan, 1000, '2027-01-06'), 200);
  assert.equal(goalFor(plan, 1000, '2027-02-01'), 1000);
});
test('minutes a day gives a finish date', () => {
  const plan = { mode: 'minutes', minutes: 10 };
  assert.equal(goalFor(plan, 99999, '2027-01-01'), 10 * WPM); assert.equal(goalFor(plan, 50, '2027-01-01'), 50);
  assert.equal(finishDay(plan, 10 * WPM * 3, '2027-01-30'), '2027-02-01');
});
test('the daily portion skips side matter and what is already read', () => {
  const ch = [{ skip: true, paras: [para(500)] }, { paras: [para(100), para(100)] }, { paras: [para(100), para(100)] }];
  assert.deepEqual(portionEnd(ch, ['0', '10', '00'], 150), { c: 2, p: 0 });
  assert.deepEqual(firstUnread(ch, ['0', '11', '00']), { c: 2, p: 0 }); assert.equal(setSeen('000', 1), '010');
});
test('long chapters are split without losing text', () => {
  const out = tidy([{ title: 'Contents', paras: [para(40)] }, { title: 'One', paras: Array.from({ length: 200 }, () => para(100)) }]);
  assert.equal(out[0].skip, true); assert.ok(out.length > 3); assert.equal(out.slice(1).reduce((n, c) => n + c.words, 0), 20000); assert.match(out[1].title, /One, part 1/);
});
test('highlights rebuild the exact paragraph', () => {
  const t = 'The quick brown fox', r = runs(t, [{ start: 4, end: 9, id: 'a' }, { start: 16, end: 19, id: 'b' }]);
  assert.equal(r.map((x) => x.text).join(''), t); assert.deepEqual(r.filter((x) => x.mark).map((x) => x.text), ['quick', 'fox']);
});
test('a bite that points at a missing paragraph loses its link', () => {
  const body = Array(30).fill('word').join(' '), q = { q: 'x', options: ['a', 'b', 'c', 'd'], answer: 0, why: '' };
  const made = accept.chapter(5)({ tags: [], bites: [{ title: 'A', body, from: 2 }, { title: 'B', body, from: 9 }, { title: 'C', body, from: -1 }], quiz: [q, q] });
  assert.deepEqual(made.bites.map((b) => b.from), [2, null, null]);
});
