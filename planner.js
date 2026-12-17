// Date rules for KidCal. No screen or storage code here, so it can be tested on its own.
// Days are local 'YYYY-MM-DD' strings; moments are Date objects.
export const KINDS = ['test', 'homework', 'practice', 'birthday', 'other'];
export const LATEST = '20:00';
const EARLIEST = '15:30';
const STUDY = ['Gather your notes', 'Practice the tricky parts', 'Quick review, then rest'];

const pad = n => String(n).padStart(2, '0');
const parts = day => day.split('-').map(Number);
// Whole-day sums use UTC so a 23 or 25 hour day cannot shift them.
const utc = day => { const [y, m, d] = parts(day); return Date.UTC(y, m - 1, d); };
export const dayOf = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const addDays = (day, n) => new Date(utc(day) + n * 864e5).toISOString().slice(0, 10);
export const daysUntil = (day, today) => Math.round((utc(day) - utc(today)) / 864e5);
export const at = (day, time) => { const [y, m, d] = parts(day), [h, min] = time.split(':').map(Number); return new Date(y, m - 1, d, h, min); };

// One emoji or one flag.
const isSymbol = s => typeof s === 'string' && /^(\p{Extended_Pictographic}\uFE0F?|\p{RI}{2})$/u.test(s);
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(utc(s)) && new Date(utc(s)).toISOString().slice(0, 10) === s;

/** First date of this event on or after `from` that was not skipped, or null. */
export function nextDate(event, from) {
  if (!event.repeat) return event.date >= from ? event.date : null;
  const start = event.date > from ? event.date : from;
  if (event.repeat === 'weekly') {
    let day = addDays(event.date, Math.ceil(daysUntil(start, event.date) / 7) * 7);
    while (event.skipped.includes(day)) day = addDays(day, 7);
    return day;
  }
  const [, month, dom] = parts(event.date);
  for (let year = parts(start)[0]; ; year++) {
    let day = `${year}-${pad(month)}-${pad(dom)}`;
    if (!isDay(day)) day = `${year}-02-28`; // Feb 29 birthday in a normal year
    if (day >= start && !event.skipped.includes(day)) return day;
  }
}

/** Every date of this event from `from` to `to`, both included. */
export function datesBetween(event, from, to) {
  const out = [];
  for (let day = nextDate(event, from); day && day <= to; day = nextDate(event, addDays(day, 1))) out.push(day);
  return out;
}

/** Study steps for a test: one a day, on the last `event.study` days (0 to 3) before it. Finished steps are kept when the test moves. */
export function studySteps(event, today) {
  if (event.kind !== 'test' || event.repeat) return [];
  const done = event.steps.filter(s => s.done);
  const count = Math.max(0, Math.min(event.study, daysUntil(event.date, today)));
  const fresh = STUDY.slice(STUDY.length - count)
    .map((title, i) => ({ title, date: addDays(event.date, i - count), done: false }))
    .filter(s => !done.some(d => d.title === s.title));
  return [...done, ...fresh];
}

/** When to remind on `day`. Saved too late for the usual time: an hour later, 8 pm at the latest, else null. */
export function remindAt(day, time, savedAt) {
  const usual = at(day, time);
  if (savedAt < usual) return usual;
  const latest = at(day, LATEST);
  if (savedAt >= latest) return null;
  return new Date(Math.min(savedAt.getTime() + 36e5, latest.getTime()));
}

/** Everything to remind about on `today`, as {text, at}. */
export function remindersOn(today, state) {
  const tomorrow = addDays(today, 1), out = [];
  for (const e of state.events) {
    const when = remindAt(today, state.remindTime, new Date(Math.max(e.savedAt, state.timeChangedAt)));
    if (!when) continue;
    if (nextDate(e, tomorrow) === tomorrow && !e.done.includes(tomorrow)) out.push({ text: `Tomorrow: ${e.title}`, at: when });
    for (const s of e.steps) if (s.date === today && !s.done) out.push({ text: `${e.title}: ${s.title}`, at: when });
  }
  return out;
}

/** Reminders that came due since the last check. Stays quiet after 8 pm (plus 10 minutes for a slow timer). */
export function dueReminders(state, lastCheck, now) {
  const today = dayOf(now);
  if (now - at(today, LATEST) > 6e5) return [];
  return remindersOn(today, state).filter(r => r.at > lastCheck && r.at <= now);
}

/** What is on from `from` to `to`, in day order: items [{ event, date, step? }], and how many to-dos (homework, study) are done. */
export function summary(events, from, to) {
  const items = events.flatMap(event => [
    ...datesBetween(event, from, to).map(date => ({ event, date })),
    ...event.steps.filter(s => s.date >= from && s.date <= to).map(step => ({ event, step, date: step.date })),
  ]).sort((a, b) => a.date.localeCompare(b.date));
  const todos = items.filter(i => i.step || i.event.kind === 'homework');
  return { items, todos: todos.length, done: todos.filter(i => i.step ? i.step.done : i.event.done.includes(i.date)).length };
}

/** Unfinished homework and study steps from earlier days. */
export function leftovers(events, today) {
  return events.flatMap(event => [
    ...(event.kind === 'homework' && !event.repeat && event.date < today && !event.done.includes(event.date) ? [{ event, date: event.date }] : []),
    ...(event.date >= today ? event.steps.filter(s => s.date < today && !s.done).map(step => ({ event, step, date: step.date })) : []),
  ]);
}

export const emptyState = () => ({ version: 1, events: [], remindTime: '16:00', timeChangedAt: 0, sound: true, theme: 'jungle', words: [] });

/** Checks saved or loaded data and returns a clean copy. Throws if anything is wrong. */
export function readState(raw) {
  const check = (ok, what) => { if (!ok) throw new Error(`Not a KidCal file: ${what}`); };
  const days = list => { check(Array.isArray(list) && list.every(isDay), 'day list'); return [...list]; };
  const text = s => { check(typeof s === 'string' && s.trim() && s.length <= 80, 'name'); return s; };
  check(raw && raw.version === 1 && Array.isArray(raw.events), 'version');
  check(/^\d\d:\d\d$/.test(raw.remindTime) && raw.remindTime >= EARLIEST && raw.remindTime <= LATEST, 'reminder time');
  const ids = new Set();
  const events = raw.events.map(e => {
    check(e && typeof e.id === 'string' && !ids.has(e.id), 'id');
    ids.add(e.id);
    check(KINDS.includes(e.kind) && isDay(e.date) && [null, 'weekly', 'yearly'].includes(e.repeat), 'event');
    check(Number.isFinite(e.savedAt) && Array.isArray(e.steps), 'event');
    return {
      study: [0, 1, 2].includes(e.study) ? e.study : 3, // older copies have no choice: 3
      id: e.id, kind: e.kind, symbol: isSymbol(e.symbol) ? e.symbol : null, title: text(e.title), date: e.date, repeat: e.repeat, savedAt: e.savedAt,
      skipped: days(e.skipped), done: days(e.done),
      steps: e.steps.map(s => { check(s && isDay(s.date), 'step'); return { title: text(s.title), date: s.date, done: s.done === true }; }),
    };
  });
  return { version: 1, events, remindTime: raw.remindTime, timeChangedAt: Number(raw.timeChangedAt) || 0, sound: raw.sound !== false,
    theme: typeof raw.theme === 'string' ? raw.theme : 'jungle',
    words: Array.isArray(raw.words) ? raw.words.filter(w => typeof w === 'string').slice(0, 500) : [] };
}
