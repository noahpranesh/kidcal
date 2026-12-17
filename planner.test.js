process.env.TZ = 'America/New_York';
const { test } = await import('node:test');
const { default: eq } = await import('node:assert/strict');
const p = await import('./planner.js');

const ev = o => ({ id: 'a', study: 3, kind: 'test', symbol: null, title: 'Math', date: '2026-12-18', repeat: null, savedAt: 0, skipped: [], done: [], steps: [], ...o });
const state = (...events) => ({ ...p.emptyState(), events });
const days = steps => steps.map(s => s.date);

test('days across month end, year end and clock changes', () => {
  eq.equal(p.daysUntil('2026-12-18', '2026-12-18'), 0);
  eq.equal(p.daysUntil('2027-01-01', '2026-12-31'), 1);
  eq.equal(p.daysUntil('2026-03-09', '2026-03-07'), 2);
  eq.equal(p.daysUntil('2026-11-02', '2026-10-31'), 2);
  eq.equal(p.addDays('2028-02-28', 1), '2028-02-29');
  eq.equal(p.dayOf(new Date(2026, 11, 16, 23, 59)), '2026-12-16');
});

test('study steps: full, short notice, same day', () => {
  eq.deepEqual(days(p.studySteps(ev(), '2026-12-10')), ['2026-12-15', '2026-12-16', '2026-12-17']);
  eq.deepEqual(days(p.studySteps(ev(), '2026-12-17')), ['2026-12-17']);
  eq.deepEqual(p.studySteps(ev(), '2026-12-18'), []);
  eq.deepEqual(days(p.studySteps(ev({ study: 1 }), '2026-12-10')), ['2026-12-17']);
  eq.deepEqual(p.studySteps(ev({ study: 0 }), '2026-12-10'), []);
  eq.deepEqual(p.studySteps(ev({ kind: 'homework' }), '2026-12-10'), []);
});

test('moving a test keeps finished steps and moves the rest', () => {
  const e = ev(); e.steps = p.studySteps(e, '2026-12-10'); e.steps[0].done = true; e.date = '2026-12-23';
  eq.deepEqual(days(p.studySteps(e, '2026-12-16')), ['2026-12-15', '2026-12-21', '2026-12-22']);
});

test('repeats: weekly, skipped, and Feb 29 birthdays', () => {
  const w = ev({ kind: 'practice', repeat: 'weekly', date: '2026-12-15' });
  eq.equal(p.nextDate(w, '2026-12-01'), '2026-12-15');
  eq.equal(p.nextDate(w, '2026-12-15'), '2026-12-15');
  eq.equal(p.nextDate(w, '2026-12-16'), '2026-12-22');
  eq.equal(p.nextDate({ ...w, skipped: ['2026-12-22'] }, '2026-12-16'), '2026-12-29');
  const b = ev({ kind: 'birthday', repeat: 'yearly', date: '2028-02-29' });
  eq.equal(p.nextDate(b, '2028-03-01'), '2029-02-28');
  eq.equal(p.nextDate(b, '2032-01-01'), '2032-02-29');
  eq.equal(p.nextDate({ ...b, skipped: ['2029-02-28'] }, '2029-01-01'), '2030-02-28');
  eq.equal(p.nextDate(ev(), '2026-12-19'), null);
});

test('dates in a month: weekly with a skip, yearly, single', () => {
  const w = ev({ kind: 'practice', repeat: 'weekly', date: '2026-12-08', skipped: ['2026-12-22'] });
  eq.deepEqual(p.datesBetween(w, '2026-12-01', '2026-12-29'), ['2026-12-08', '2026-12-15', '2026-12-29']);
  eq.deepEqual(p.datesBetween(ev({ repeat: 'yearly' }), '2027-12-01', '2027-12-31'), ['2027-12-18']);
  eq.deepEqual(p.datesBetween(ev(), '2026-12-19', '2026-12-31'), []);
});

test('reminder time: usual, late, near 8 pm, after 8 pm', () => {
  const r = (h, m) => p.remindAt('2026-12-17', '16:00', new Date(2026, 11, 17, h, m));
  const t = (h, m) => new Date(2026, 11, 17, h, m);
  eq.deepEqual(r(15, 59), t(16, 0));
  eq.deepEqual(r(16, 0), t(17, 0));
  eq.deepEqual(r(17, 0), t(18, 0));
  eq.deepEqual(r(19, 30), t(20, 0));
  eq.equal(r(20, 0), null);
});

test('due reminders fire once, skip finished things, and stay quiet at night', () => {
  const now = new Date(2026, 11, 17, 16, 0, 20), before = new Date(2026, 11, 17, 15, 59);
  const e = ev(); e.steps = p.studySteps(e, '2026-12-10');
  eq.deepEqual(p.dueReminders(state(e), before, now).map(r => r.text), ['Tomorrow: Math', 'Math: Quick review, then rest']);
  eq.deepEqual(p.dueReminders(state(e), now, new Date(2026, 11, 17, 16, 1)), []);
  eq.deepEqual(p.dueReminders(state(ev({ done: ['2026-12-18'] })), before, now), []);
  eq.equal(p.dueReminders(state(ev()), before, new Date(2026, 11, 17, 20, 10)).length, 1);
  eq.deepEqual(p.dueReminders(state(ev()), before, new Date(2026, 11, 17, 20, 11)), []);
});

test('summary: in order, inside the dates, counts only to-dos', () => {
  const t = ev({ steps: [{ title: 'x', date: '2026-12-16', done: true }, { title: 'y', date: '2026-12-20', done: false }] });
  const hw = ev({ kind: 'homework', title: 'Read', date: '2026-12-15' }), gym = ev({ kind: 'practice', title: 'Gym', date: '2026-12-01', repeat: 'weekly' });
  const s = p.summary([t, hw, gym], '2026-12-13', '2026-12-19');
  eq.deepEqual(s.items.map(i => i.date), ['2026-12-15', '2026-12-15', '2026-12-16', '2026-12-18']);
  eq.deepEqual([s.todos, s.done], [2, 1]);
  eq.deepEqual(p.summary([], '2026-12-13', '2026-12-19'), { items: [], todos: 0, done: 0 });
});

test('leftovers: old homework and study steps, not old tests', () => {
  const hw = ev({ kind: 'homework', date: '2026-12-14' });
  const t = ev({ steps: [{ title: 'x', date: '2026-12-15', done: false }] });
  eq.equal(p.leftovers([hw, t, ev({ date: '2026-12-14' })], '2026-12-16').length, 2);
  eq.equal(p.leftovers([{ ...hw, done: ['2026-12-14'] }], '2026-12-16').length, 0);
});

test('loaded files are checked', () => {
  const good = state(ev({ steps: [{ title: 'x', date: '2026-12-15', done: true }] }));
  eq.deepEqual(p.readState(JSON.parse(JSON.stringify(good))), good);
  const symbol = s => p.readState(state(ev({ symbol: s }))).events[0].symbol;
  eq.deepEqual(['🐯', '✏️', '🇨🇦', undefined, '<b>', '🐯🐯'].map(symbol), ['🐯', '✏️', '🇨🇦', null, null, null]);
  for (const bad of [null, {}, [], { ...good, version: 2 }, { ...good, remindTime: '23:00' }, state(ev({ date: '2026-02-30' })),
    state(ev({ kind: 'party' })), state(ev({ title: ' ' })), state(ev(), ev()), state(ev({ done: 'no' })), state(null)]) eq.throws(() => p.readState(bad));
});
