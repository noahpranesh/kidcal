// Autocorrect for event names: fixes a word only when it is not a real word or name and sits close to a common one.
import { COMMON, REAL } from './words.js';

const SPECIAL = { excersize: 'exercise', teh: 'the', hte: 'the', adn: 'and', nad: 'and', dont: "don't", doesnt: "doesn't", grandmas: "grandma's", grandpas: "grandpa's" };

/** Letters to change, add, drop or swap to turn a into b. Stops counting at 3. */
function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let before = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}

const bones = word => word.replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1'); // "leson" and "lesson" are both "lsn"

/** The common word this typo most likely means, or null. */
function guess(low) {
  if (low.length < 3 || (low.length === 3 && /[aeiouy]/.test(low))) return null; // too short to be sure
  let best = null, bestScore = 3;
  for (const word of COMMON) {
    const sameStart = word[0] === low[0];
    if (!sameStart && low.length < 5) continue;
    const d = distance(low, word);
    if (d > 2 || (d === 2 && (low.length < 7 || !sameStart))) continue;
    const score = d + (sameStart ? 0 : 0.5) - (bones(word) === bones(low) ? 0.5 : 0);
    if (score < bestScore) [best, bestScore] = [word, score];
  }
  return best;
}

const matchCase = (word, like) => like.length > 1 && like === like.toUpperCase() ? word.toUpperCase()
  : like[0] === like[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;

/** Fixes typos in `text`. Words in `keep` (lower case) are left alone. Returns { text, fixes: [[from, to]] }. */
export function correct(text, keep = new Set()) {
  const fixes = [];
  const fixed = text.replace(/[\p{L}'’]+/gu, whole => {
    const [, word, ending] = whole.match(/^(.*?)(['’]s?)?$/u); // keep the 's of "Grandma's"
    const low = word.toLowerCase();
    if (!low || keep.has(low) || COMMON.has(low) || REAL.has(low) || (low.endsWith('s') && COMMON.has(low.slice(0, -1)))) return whole;
    const right = Object.hasOwn(SPECIAL, low) ? SPECIAL[low] : guess(low);
    if (!right) return whole;
    const to = matchCase(right, word);
    fixes.push([word, to]);
    return to + (ending ?? '');
  });
  return { text: fixed, fixes };
}
