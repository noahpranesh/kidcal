import { KINDS, dayOf, addDays, daysUntil, at, nextDate, datesBetween, studySteps, remindAt, dueReminders, leftovers, summary, emptyState, readState } from './planner.js';
import { correct } from './spelling.js';
import { SYMBOLS } from './symbols.js';
import { THEMES } from './themes.js';

const KEY = 'kidcal', CHECK = 'kidcal-last-check';
const NAMES = { test: 'Test', homework: 'Homework', practice: 'Practice', birthday: 'Birthday', other: 'Other' };
const $ = id => document.getElementById(id);
const today = () => dayOf(new Date());
const say = (day, options) => at(day, '12:00').toLocaleDateString(undefined, options);
const clock = date => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const firstOf = day => day.slice(0, 8) + '01';
const inDays = n => n === 0 ? 'Today' : n === 1 ? '1 day' : `${n} days`;

/** Makes an element. Text always goes in as text, never as HTML. */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) k.includes('-') ? el.setAttribute(k, v) : el[k] = v;
  el.append(...kids);
  return el;
}
/** The symbol the child picked, or the drawing for this kind (always one of KINDS). */
function icon(kind, symbol) {
  const el = h('i', { className: 'icon', 'aria-hidden': 'true', textContent: symbol ?? '' });
  if (!symbol) el.innerHTML = `<svg><use href="#i-${kind}"/></svg>`;
  return el;
}

// ---------- saving ----------
let state = load();

function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return emptyState();
  try { return readState(JSON.parse(raw)); } catch {
    localStorage.setItem(`${KEY}-damaged-${Date.now()}`, raw); // keep it, so it can be rescued
    setTimeout(() => toast('Your saved calendar could not be opened. Ask a grown-up to load a copy in Settings.'));
    return emptyState();
  }
}

/** Runs a change, saves it and redraws. With a message, shows it with an Undo button. */
function change(fn, message) {
  const before = JSON.stringify(state);
  fn();
  save();
  if (message) toast(message, () => { state = JSON.parse(before); save(); });
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast('This could not be saved. The browser storage may be full or blocked.'); }
  draw();
}
addEventListener('storage', e => { if (e.key === KEY) { state = load(); draw(); } }); // another tab saved

// ---------- home screen ----------
function card({ event, date, step }, now) {
  const done = step ? step.done : event.done.includes(date);
  const n = daysUntil(date, now);
  const isSoonTest = !step && event.steps.length && n > 0;
  const plan = isSoonTest ? `Study: ${event.steps.map(s => say(s.date, { weekday: 'short' }) + (s.done ? ' ✓' : '')).join(', ')}` : '';
  const when = step ? `For ${event.title}` : n === 0 ? NAMES[event.kind] : `${n > 0 ? inDays(n) + ', ' : ''}${say(date, { weekday: 'long', month: 'short', day: 'numeric' })}`;
  const name = step ? step.title : event.title;
  const li = h('li', { className: `card${done ? ' done' : ''}` },
    h('button', { className: 'open', onclick: () => edit(event, date) }, h('span', { className: `pic ${event.kind}` }, icon(event.kind, event.symbol)),
      h('span', null, h('b', { textContent: name }), h('small', { textContent: when }), ...(plan ? [h('small', { textContent: plan })] : []))));
  // Only homework makes sense to finish early.
  if (n <= 0 || event.kind === 'homework') {
    const tick = h('button', { className: 'tick', textContent: done ? '✓' : '', 'aria-pressed': String(done), 'aria-label': `${name}: done` });
    tick.dataset.key = `${event.id} ${date} ${step?.title ?? ''}`;
    tick.onclick = () => {
      const { left, top } = tick.getBoundingClientRect();
      change(() => {
        if (step) step.done = !done;
        else if (done) event.done = event.done.filter(d => d !== date);
        else event.done.push(date);
      }, done ? '' : 'Roar! Nice work!');
      if (!done) celebrate(left, top);
      document.querySelector(`[data-key="${CSS.escape(tick.dataset.key)}"]`)?.focus();
    };
    li.append(tick);
  }
  return li;
}

function draw() {
  const now = today(), todays = [], soon = [];
  for (const event of state.events) {
    if (nextDate(event, now) === now) todays.push({ event, date: now });
    for (const step of event.steps) if (step.date === now && event.date >= now) todays.push({ event, step, date: now });
    const next = nextDate(event, addDays(now, 1));
    if (next) soon.push({ event, date: next });
  }
  soon.sort((a, b) => a.date.localeCompare(b.date));
  const fill = (id, items, none) => document.querySelector(`#${id} ul`).replaceChildren(
    ...(items.length ? items.map(i => card(i, now)) : [h('li', { className: 'none', textContent: none })]));
  const old = leftovers(state.events, now);
  $('left').hidden = !old.length;
  fill('left', old, '');
  fill('today', todays, 'Nothing today. Enjoy it!');
  $('soon').hidden = !soon.length;
  fill('soon', soon, '');
  const open = i => !i.step && !i.event.done.includes(i.date);
  drawPad(todays.find(open) ?? soon.find(open), now);
  drawMonth(now);
  drawNotify();
  dress();
}

/** The tear-off page: how many days until the next thing. */
function drawPad(next, now) {
  const n = next ? daysUntil(next.date, now) : 0;
  const paws = h('p', { className: 'paws', 'aria-hidden': 'true' });
  // One paw print for each day. No user text goes into this HTML.
  paws.innerHTML = '<svg><use href="#paw"/></svg>'.repeat(Math.min(n, 7));
  const tiger = h('div', { className: 'tiger', 'aria-hidden': 'true' });
  tiger.innerHTML = '<svg><use href="#tiger"/></svg>';
  const title = next && `${next.event.symbol ? next.event.symbol + ' ' : ''}${next.event.title}`;
  const words = !next ? [h('p', { className: 'word', textContent: 'All clear!' }), h('p', { className: 'what', textContent: 'Tap a day to add something.' })]
    : n === 0 ? [h('p', { className: 'word', textContent: 'Today!' }), h('p', { className: 'what', textContent: title })]
    : [h('p', { className: 'count' }, h('span', { className: 'number', textContent: n }), n === 1 ? ' day' : ' days'), h('p', { className: 'what', textContent: `until ${title}` }), paws];
  $('pad').replaceChildren(h('div', { className: 'words' }, ...words), tiger);
}

// ---------- month ----------
let month = firstOf(today()), newest = null; // newest: the sticker that should pop in

function drawMonth(now) {
  const lead = at(month, '12:00').getDay(); // shortcut: weeks start on Sunday, change when used outside the US
  const end = addDays(shiftMonth(1), -1), start = addDays(month, -lead);
  const weeks = Math.ceil((lead + Number(end.slice(8))) / 7), last = addDays(start, weeks * 7 - 1);
  const on = {};
  for (const event of state.events) {
    for (const date of datesBetween(event, start, last)) (on[date] ??= []).push(sticker(event, date));
    for (const step of event.steps) (on[step.date] ??= []).push(sticker(event, step.date, step));
  }
  $('month').textContent = say(month, { month: 'long', year: 'numeric' });
  $('now').hidden = month === firstOf(now);
  document.querySelector('#calendar tbody').replaceChildren(...Array.from({ length: weeks }, (_, w) => h('tr', null, ...Array.from({ length: 7 }, (_, d) => {
    const day = addDays(start, w * 7 + d), text = String(Number(day.slice(8))), past = day < now;
    const cell = h('td', { className: [day === now && 'now', past && 'past', firstOf(day) !== month && 'out'].filter(Boolean).join(' ') },
      past ? h('span', { className: 'day', textContent: text })
        : h('button', { className: 'day', textContent: text, 'aria-label': `${say(day, { weekday: 'long', month: 'long', day: 'numeric' })}${day === now ? ', today' : ''}. Add something`, onclick: () => edit(null, day) }),
      ...(on[day] ?? []));
    if (!past) cell.onclick = e => { if (e.target === cell) edit(null, day); };
    return cell;
  }))));
  newest = null;
}

function sticker(event, date, step) {
  const done = step ? step.done : event.done.includes(date), name = step ? `Study: ${step.title}` : event.title;
  const el = h('button', { className: `sticker ${event.kind}${step ? ' step' : ''}${done ? ' done' : ''}${event.id === newest ? ' new' : ''}`,
    title: step ? `${event.title}: ${step.title}` : event.title, 'aria-label': `${step ? `${event.title}, study: ${step.title}` : name}${done ? ', done' : ''}`, onclick: () => edit(event, date) });
  el.append(icon(event.kind, event.symbol), h('span', { textContent: step ? 'Study' : name }));
  return el;
}

const shiftMonth = n => { const [y, m] = month.split('-').map(Number); return dayOf(new Date(y, m - 1 + n, 1)); };
const showMonth = day => { month = firstOf(day); drawMonth(today()); };
$('prev').onclick = () => showMonth(shiftMonth(-1));
$('next').onclick = () => showMonth(shiftMonth(1));
$('now').onclick = () => { showMonth(today()); $('next').focus(); };
document.querySelector('#calendar thead tr').append(...Array.from({ length: 7 }, (_, i) => {
  const day = addDays('2026-11-01', i); // a Sunday
  return h('th', { scope: 'col', abbr: say(day, { weekday: 'long' }), textContent: say(day, { weekday: 'short' }) });
}));

// ---------- add and edit ----------
let editing = null; // { event, date } or null when adding
let symbol = null, study = 3, lastFix = null;
const picked = () => document.querySelector('[name=kind]:checked').value;

$('kinds').append(...KINDS.map(kind => {
  const el = h('label', { className: `kind ${kind}` }, h('input', { type: 'radio', name: 'kind', value: kind, onchange: updateForm }));
  el.insertAdjacentHTML('beforeend', `<svg aria-hidden="true"><use href="#i-${kind}"/></svg>${NAMES[kind]}`);
  return el;
}));

/** Opens the form: to change `event`, or with no event to add one, on `date` if given. */
function edit(event, date) {
  editing = event ? { event, date } : null;
  const now = today(), first = event ? nextDate(event, now) ?? event.date : date ?? '';
  $('editor-h').textContent = event ? 'Change it' : 'Add something';
  document.querySelector(`[name=kind][value=${event?.kind ?? 'test'}]`).checked = true;
  $('title').value = event?.title ?? '';
  symbol = event?.symbol ?? null;
  study = event?.study ?? 3;
  $('fixed').replaceChildren();
  fixTitle(); // also offers a fix for names saved before autocorrect knew the word
  $('date').min = first && first < now ? first : now;
  $('date').value = first;
  $('weekly').checked = event?.repeat === 'weekly';
  $('delete').hidden = !event;
  document.querySelector('#days .chips').replaceChildren(...Array.from({ length: 7 }, (_, i) => {
    const day = addDays(now, i);
    const b = h('button', { type: 'button', textContent: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : say(day, { weekday: 'long' }), onclick: () => { $('date').value = day; updateForm(); } });
    b.dataset.day = day;
    return b;
  }));
  updateForm();
  $('editor').showModal();
  $('title').focus();
}

function updateForm() {
  const kind = picked(), day = $('date').value;
  $('symbol').replaceChildren(h('span', { className: `pic ${kind}` }, icon(kind, symbol)), symbol ? 'Change the symbol' : 'Pick a symbol');
  $('title').placeholder = { test: 'Math test', homework: 'Reading homework', practice: 'Soccer practice', birthday: "Sam's birthday", other: 'Museum trip' }[kind];
  $('weekly-row').hidden = kind !== 'practice';
  $('study').hidden = kind !== 'test';
  for (const b of document.querySelectorAll('#study button')) b.setAttribute('aria-pressed', String(Number(b.value) === study));
  const plan = kind === 'test' && day ? studySteps({ kind, study, date: day, repeat: null, steps: [] }, today()) : [];
  $('hint').textContent = plan.length ? `Study on ${plan.map(s => say(s.date, { weekday: 'long' })).join(', ')}.`
    : kind === 'birthday' ? 'This comes back every year.'
    : kind === 'practice' && $('weekly').checked && editing ? 'Changes are for every week.' : '';
  for (const b of document.querySelectorAll('#days .chips button')) b.setAttribute('aria-pressed', String(b.dataset.day === day));
}
// ---------- autocorrect ----------
function fixTitle() {
  const { text, fixes } = correct($('title').value, new Set(state.words));
  if (!fixes.length) return '';
  lastFix = { before: $('title').value, after: text, words: fixes.map(([from]) => from.toLowerCase()) };
  $('title').value = text;
  $('fixed').replaceChildren(h('span', { textContent: `Fixed: ${fixes.map(([from, to]) => `${from} → ${to}`).join(', ')}` }),
    h('button', { type: 'button', textContent: 'Undo', onclick: () => {
      state.words.push(...lastFix.words); // never change these again
      save();
      $('title').value = $('title').value.replace(lastFix.after, () => lastFix.before);
      $('fixed').replaceChildren();
      $('title').focus();
    } }));
  return ` Fixed the spelling: ${text}.`;
}
$('title').oninput = e => { // after a finished word, when typing at the end
  const el = $('title');
  if (!e.isComposing && el.selectionStart === el.value.length && /[^\p{L}'’]$/u.test(el.value)) fixTitle();
};
$('title').onchange = fixTitle;

// ---------- symbol picker ----------
const groups = Object.entries(SYMBOLS).map(([name, lines]) => [name, lines.split('\n').map(line => {
  const space = line.indexOf(' ');
  return { emoji: line.slice(0, space), name: line.slice(space + 1) };
})]);
const every = [...new Map(groups.flatMap(([, list]) => list).map(s => [s.emoji, s])).values()];

function showSymbols(list, group) {
  $('grid').replaceChildren(...(list.length ? list.map(s => h('button', { type: 'button', textContent: s.emoji, value: s.emoji, title: s.name, 'aria-label': s.name }))
    : [h('p', { textContent: 'No symbol found. Try another word.' })]));
  $('grid').scrollTop = 0;
  for (const b of $('groups').children) b.setAttribute('aria-pressed', String(b.textContent === group));
}
const showGroup = ([name, list]) => { $('find').value = ''; showSymbols(list, name); };
$('groups').append(...groups.map(g => h('button', { type: 'button', textContent: g[0], onclick: () => showGroup(g) })));
$('find').placeholder = `Search ${every.length.toLocaleString()} symbols`;
$('find').oninput = () => {
  const words = $('find').value.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return showGroup(groups[0]);
  // Each search word must start a word in the name: "cat" finds cat, not "education".
  showSymbols(every.filter(s => words.every(w => ` ${s.name}`.includes(` ${w}`))));
};
function choose(emoji) { symbol = emoji; $('picker').close(); updateForm(); $('symbol').focus(); }
$('grid').onclick = e => { const b = e.target.closest('button'); if (b) choose(b.value); };
$('no-symbol').onclick = () => choose(null);
$('symbol').onclick = () => { showGroup(groups[0]); $('picker').showModal(); $('find').focus(); };

$('add').onclick = () => edit();
$('editor').addEventListener('close', () => { if (document.activeElement === document.body) $('add').focus(); }); // its opener was redrawn
$('date').oninput = $('weekly').onchange = updateForm;
$('study').querySelector('.chips').append(...['No thanks', '1 day', '2 days', '3 days'].map((textContent, value) => h('button', { type: 'button', value, textContent, onclick: () => { study = value; updateForm(); } })));

document.querySelector('#editor form').onsubmit = () => {
  const fixed = fixTitle();
  const now = today(), kind = picked(), date = $('date').value;
  const repeat = kind === 'birthday' ? 'yearly' : kind === 'practice' && $('weekly').checked ? 'weekly' : null;
  const title = $('title').value.trim() || NAMES[kind];
  const old = editing?.event, shown = old && (nextDate(old, now) ?? old.date);
  const moved = !old || date !== shown || repeat !== old.repeat;
  change(() => {
    // Look it up again: another tab may have saved since this form opened.
    let event = old && state.events.find(e => e.id === old.id);
    if (!event) state.events.push(event = { id: crypto.randomUUID(), skipped: [], done: [], steps: [] });
    const newPlan = moved || kind !== event.kind || study !== event.study;
    Object.assign(event, { kind, symbol, study, title, repeat });
    if (moved) Object.assign(event, { date, savedAt: Date.now() });
    if (newPlan) event.steps = studySteps(event, now);
    if (moved) { month = firstOf(date); newest = event.id; } // show where it landed
  });
  const n = daysUntil(date, now), time = n > 0 && remindAt(addDays(date, -1), state.remindTime, new Date());
  toast((n === 1 && !time ? "Saved! It's tomorrow, so get ready now."
    : time ? `Saved! Reminder: ${n === 1 ? 'today' : say(addDays(date, -1), { weekday: 'long', month: 'short', day: 'numeric' })} at ${clock(time)}.` : 'Saved!') + fixed);
};

$('delete').onclick = async () => {
  const { event, date } = editing;
  $('editor').close();
  const answer = event.repeat ? await ask(`Delete ${event.title}?`, 'It repeats. Which ones should go?', { one: 'Just this one', all: 'All of them' }) : 'all';
  if (!answer) return;
  change(() => {
    if (answer === 'one') state.events.find(e => e.id === event.id)?.skipped.push(date);
    else state.events = state.events.filter(e => e.id !== event.id);
  }, 'Deleted.');
};

/** Asks a question. Resolves to the chosen key, or '' for Cancel or Escape. */
function ask(title, text, choices) {
  $('ask-h').textContent = title;
  $('ask-p').textContent = text;
  $('ask').querySelector('.actions').replaceChildren(
    ...Object.entries(choices).map(([value, textContent]) => h('button', { value, textContent })), h('button', { value: '', className: 'plain', textContent: 'Cancel' }));
  $('ask').returnValue = '';
  $('ask').showModal();
  return new Promise(done => $('ask').addEventListener('close', () => done($('ask').returnValue), { once: true }));
}
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();

// ---------- small moments ----------
let toastTimer;
function toast(message, undo) {
  clearTimeout(toastTimer);
  $('toast').replaceChildren(h('span', { textContent: message }), ...(undo ? [h('button', { textContent: 'Undo', onclick: () => { $('toast').replaceChildren(); undo(); } })] : []));
  toastTimer = setTimeout(() => $('toast').replaceChildren(), 10000);
}
function play(file, volume) {
  if (state.sound) Object.assign(new Audio(file), { volume }).play().catch(() => {}); // blocked until the first click
}
function celebrate(x, y) {
  play('success-warm-chime.wav', 0.48);
  for (let i = 0; i < 10; i++) {
    const star = h('i', { className: 'star' }), a = i / 10 * 2 * Math.PI;
    star.style.cssText = `left:${x + 15}px;top:${y + 15}px;--x:${Math.cos(a) * 110}px;--y:${Math.sin(a) * 110}px`;
    document.body.append(star);
    setTimeout(() => star.remove(), 1000);
  }
}

// ---------- reminders (only while KidCal is open) ----------
function drawNotify() {
  const box = $('notify'), status = 'Notification' in window ? Notification.permission : 'none';
  if (status === 'granted') return box.replaceChildren();
  const text = { default: 'Want a reminder the day before? Keep KidCal open and it will tell you.',
    denied: 'Reminders are blocked in this browser. Ask a grown-up to allow notifications for KidCal.',
    none: 'This browser cannot show pop-up reminders. Check KidCal each day instead.' }[status];
  box.replaceChildren(h('p', { textContent: text }), ...(status === 'default' ? [h('button', { textContent: 'Turn on reminders', onclick: async () => { await Notification.requestPermission(); drawNotify(); } })] : []));
}

async function remind(list) {
  const body = list.map(r => r.text).join('\n');
  toast(body);
  play('notification-gentle-bell.wav', 0.42);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options = { body, icon: 'icon-512.png', tag: 'kidcal' }; // same tag: two open tabs show one pop-up
  const worker = await navigator.serviceWorker?.getRegistration();
  if (worker?.active) await worker.showNotification('KidCal', options);
  else new Notification('KidCal', options);
}

let drawnDay = today();
function tick() {
  const now = new Date(), last = Number(localStorage.getItem(CHECK)) || 0;
  try { localStorage.setItem(CHECK, now.getTime()); } catch { return; } // cannot remember it, so do not repeat it forever
  const due = dueReminders(state, last, now);
  if (due.length) remind(due);
  if (drawnDay !== dayOf(now)) { drawnDay = dayOf(now); draw(); }
}
setInterval(tick, 20000);
document.addEventListener('visibilitychange', tick);

// ---------- themes ----------
function dress() {
  const t = THEMES[state.theme] ?? THEMES.jungle, style = document.documentElement.style;
  for (const [name, value] of Object.entries({ wall: t.wall[0], wall2: t.wall[1], shade: t.shade, 'on-wall': t.ink, pattern: t.pattern, ground: t.ground })) style.setProperty(`--${name}`, value);
  $('hat').innerHTML = t.hat; // themes.js is our own art, never user text
  document.querySelector('.corner.l').innerHTML = t.left;
  document.querySelector('.corner.r').innerHTML = t.right;
  document.querySelector('[name=theme-color]').content = t.wall[0];
  for (const b of $('theme-list').children) b.setAttribute('aria-pressed', String(THEMES[b.value] === t));
}
$('theme-list').append(...Object.entries(THEMES).map(([value, t]) => {
  const b = h('button', { type: 'button', value, onclick: () => change(() => { state.theme = value; }) });
  b.style.background = `linear-gradient(${t.wall})`;
  b.style.color = t.ink;
  b.innerHTML = `<svg viewBox="-6 -24 132 146" aria-hidden="true"><use href="#face" width="120" height="120"/>${t.hat}</svg>`;
  b.append(t.name);
  return b;
}));
$('themes-open').onclick = () => $('themes').showModal();

// ---------- summary show ----------
const RANGES = {
  Daily: now => [now, now, 'Today'],
  Weekly: now => { const from = addDays(now, -at(now, '12:00').getDay()); return [from, addDays(from, 6), 'This week']; },
  Monthly: now => { const from = firstOf(now), [y, m] = from.split('-').map(Number); return [from, dayOf(new Date(y, m, 0)), 'This month']; },
};
let showTimers = [];

$('summary').onclick = () => {
  $('show').classList.remove('reading');
  $('report').hidden = true;
  $('says').textContent = '';
  for (const b of $('picks').children) b.setAttribute('aria-pressed', 'false');
  $('show').showModal(); // the animation is CSS: it starts over each time the dialog opens
  $('picks').firstChild.focus({ preventScroll: true });
  if (!matchMedia('(prefers-reduced-motion:reduce)').matches) showTimers = [[450, 'whoosh-short.wav', 0.4], [1650, 'pop-bubble.wav', 0.45]].map(([ms, file, volume]) => setTimeout(play, ms, file, volume));
};
function skipShow() { // jump to the end, but let the tiger keep breathing
  showTimers.forEach(clearTimeout);
  for (const a of $('show').getAnimations({ subtree: true })) if (a.effect.getTiming().iterations !== Infinity) a.finish();
}
$('show').addEventListener('pointerdown', skipShow);
$('show').addEventListener('close', () => showTimers.forEach(clearTimeout));
$('picks').append(...Object.keys(RANGES).map((name, i) => {
  const b = h('button', { type: 'button', onclick: () => { skipShow(); report(name); } }, h('b', { textContent: name }), h('small', { textContent: ['Just today', 'Sunday to Saturday', 'The whole month'][i] }));
  b.style.setProperty('--i', i);
  return b;
}));

function report(name) {
  const now = today(), [from, to, title] = RANGES[name](now), { items, todos, done } = summary(state.events, from, to);
  const things = items.filter(i => !i.step);
  const tile = i => { const el = h('span', { className: `pic ${i.event.kind}${i.step ? ' step' : ''}`, title: i.step ? `${i.event.title}: ${i.step.title}` : i.event.title }, icon(i.event.kind, i.event.symbol)); return el; };
  const dates = from === to ? say(from, { weekday: 'long', month: 'long', day: 'numeric' }) : `${say(from, { month: 'short', day: 'numeric' })} to ${say(to, { month: 'short', day: 'numeric' })}`;
  const counts = KINDS.map(kind => [kind, things.filter(i => i.event.kind === kind).length]).filter(([, n]) => n);
  const plural = { test: 'tests', homework: 'homework', practice: 'practices', birthday: 'birthdays', other: 'other' };
  const perDay = Object.entries(Object.groupBy(items, i => i.date)).sort(([, a], [, b]) => b.length - a.length);

  // Daily lists things. Weekly has a column for each day, monthly a row for each week.
  const days = daysUntil(to, from) + 1, columns = Array.from({ length: days }, (_, i) => addDays(from, i));
  const list = () => h('ul', null, ...items.map(i => h('li', null, tile(i), h('span', { textContent: i.step ? `${i.step.title} (${i.event.title})` : i.event.title }))));
  const week = () => h('ol', { className: 'week' }, ...columns.map(day => h('li', { className: day === now ? 'now' : '' }, h('b', { textContent: say(day, { weekday: 'short' }) }), ...items.filter(i => i.date === day).map(tile))));
  const weeks = () => {
    const rows = Map.groupBy(columns, day => addDays(day, -at(day, '12:00').getDay()));
    return h('ol', { className: 'weeks' }, ...[...rows.values()].map(d => h('li', { className: d.includes(now) ? 'now' : '' }, h('b', { textContent: `${say(d[0], { month: 'short', day: 'numeric' })} – ${Number(d.at(-1).slice(8))}` }), h('span', null, ...items.filter(i => d.includes(i.date)).map(tile)))));
  };
  // The pictures above have no words, so screen readers get the same thing as a list.
  const spoken = name === 'Daily' ? [] : [h('ul', { className: 'spoken' }, ...items.map(i => h('li', { textContent: `${say(i.date, { weekday: 'long', month: 'long', day: 'numeric' })}: ${i.event.title}${i.step ? `, ${i.step.title}` : ''}` })))];
  const picture = items.length ? { Daily: list, Weekly: week, Monthly: weeks }[name]() : null;
  picture?.setAttribute('aria-hidden', String(name !== 'Daily'));

  $('report').replaceChildren(
    h('h3', { textContent: title }), h('p', { className: 'dates', textContent: dates }),
    h('p', { className: 'counts' }, ...counts.map(([kind, n]) => h('span', { className: kind }, h('b', { textContent: n }), ` ${n === 1 && kind !== 'homework' && kind !== 'other' ? kind : plural[kind]}`))),
    ...(picture ? [picture] : []), ...spoken,
    ...(todos ? [h('label', null, `To-dos finished: ${done} of ${todos}`, h('progress', { max: todos, value: done }))] : []),
    ...(name !== 'Daily' && perDay.length > 1 && perDay[0][1].length > perDay[1][1].length ? [h('p', { textContent: `Busiest day: ${say(perDay[0][0], { weekday: 'long', month: 'short', day: 'numeric' })}` })] : []));
  $('says').textContent = !items.length ? 'Nothing here. Cat nap time!' : todos && done === todos ? 'All done! You are a legend!' : things.some(i => i.event.kind === 'birthday' && i.date === now) ? "It's a birthday today! ROAR!" : items.length > 8 ? "Busy! We've got this." : "Easy! You've got this.";
  for (const b of $('picks').children) b.setAttribute('aria-pressed', String(b.firstChild.textContent === name));
  $('report').hidden = false;
  $('show').classList.add('reading');
  $('report').scrollTop = 0;
  if (!matchMedia('(prefers-reduced-motion:reduce)').matches) $('rig').animate([ // crouch, jump, land
    { transform: 'none', easing: 'ease-out' }, { transform: 'translateY(6%) scale(1.15,.8)', offset: .25, easing: 'cubic-bezier(.2,.8,.4,1)' },
    { transform: 'translateY(-28%) scale(.92,1.1) rotate(8deg)', offset: .55, easing: 'ease-in' }, { transform: 'translateY(4%) scale(1.12,.86)', offset: .82 }, { transform: 'none' }], 650);
}

// ---------- settings ----------
for (let m = 15 * 60 + 30; m <= 20 * 60; m += 30) {
  const value = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  $('remind').append(h('option', { value, textContent: clock(at('2026-01-01', value)) }));
}
$('settings-open').onclick = () => { $('remind').value = state.remindTime; $('sound').checked = state.sound; $('settings').showModal(); };
$('remind').onchange = () => change(() => { state.remindTime = $('remind').value; state.timeChangedAt = Date.now(); });
$('sound').onchange = () => change(() => { state.sound = $('sound').checked; });
$('backup').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
  h('a', { href: url, download: `kidcal-${today()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
$('restore').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  $('settings').close();
  let loaded;
  try { loaded = readState(JSON.parse(await file.text())); } catch { return toast("That file isn't a KidCal copy. Nothing was changed."); }
  const answer = await ask('Load this copy?', `Your ${state.events.length} saved things will be replaced by the ${loaded.events.length} in this file.`, { yes: 'Load it' });
  if (answer) change(() => { state = loaded; }, 'Loaded.');
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // only offline use needs it
draw();
tick();
