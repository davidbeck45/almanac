// Finding bottles in a list by what they are, not only what they're called:
// Wardrobe › Owned's filter and the CLI's --find. "vanilla" finds the bottles
// with a vanilla accord or note, "skin scent" the ones a card shows that
// style on, "summer" the ones that wear best then, "night" the night scents,
// "office" the ones their page calls made or good for it, "gym" or "wedding"
// the ones it would call so when asked, "dark" or "creamy" the ones their
// page's first words call so, and several words together the bottles that
// are all of them ("vanilla winter", "for a date in summer"). Pure.
import { steadyShares, SEASONS } from './engine.js';
import { topStyles, wearsClose } from './scent-styles.js';
import { sayNote } from './layering.js';
import { SYNONYMS } from './similar.js';
import { describeBottle, smellOf, SUITS } from './blend.js';

// A season is a bottle's from this share of its steadied votes (its best
// season always is), and it's a day or a night scent outside NIGHT_LEAN, as a
// blend's description reads them (src/blend.js).
const SEASON_OWN = 0.27;
const NIGHT_LEAN = [0.38, 0.54]; // src/blend.js says why there
// An accord counts from this bar width (30 is no strength at all, 100 the
// bottle's strongest): under it it's a trace nobody would call the bottle by.
const ACCORD_MIN = 40;
// Words people type for a facet that isn't its own name.
const ALSO = { fall: ['autumn'], night: ['evening'], day: ['daytime'] };
// An occasion is found by these words, whole (so "out" isn't the outdoors),
// and by its phrases, which are read before the words in them ("night out"
// isn't a night scent that's also out).
const OCCASION_WORDS = {
  casual: { words: ['casual'], phrases: ['casual wear'] },
  office: { words: ['office', 'work'], phrases: [] },
  date: { words: ['date', 'dates'], phrases: ['date night'] },
  nightout: { words: ['party', 'club', 'clubbing'], phrases: ['night out', 'nights out', 'going out'] },
  formal: { words: ['formal'], phrases: ['formal wear', 'black tie'] },
  outdoors: { words: ['outdoors', 'outdoor', 'outside', 'hiking'], phrases: [] },
  cozy: { words: ['cozy', 'home'], phrases: ['night in', 'nights in', 'staying in'] },
  gym: { words: ['gym', 'workout', 'workouts', 'sport', 'sports'], phrases: ['working out'] },
  beach: { words: ['beach', 'pool', 'vacation'], phrases: [] },
  wedding: { words: ['wedding', 'weddings'], phrases: [] },
  bedtime: { words: ['bedtime', 'bed', 'sleep'], phrases: ['winding down'] },
  festive: { words: ['festive', 'holiday', 'holidays', 'christmas'], phrases: ['holiday party'] },
  interview: { words: ['interview', 'interviews'], phrases: ['job interview'] },
  flight: { words: ['flight', 'flights', 'plane', 'travel'], phrases: ['road trip'] },
};
// Words a question carries that say nothing about a bottle ("for the office").
const FILLER = new Set(['for', 'the', 'a', 'an', 'my', 'and', 'with', 'of', 'in', 'on', 'wear', 'scent', 'scents', 'bottle', 'bottles', 'ones']);
// At most this many matched facets are named on a row.
const WHY_MAX = 3;

// A note is found by any of its names (SYNONYMS, which Discover's notes search
// reads too): "cocoa" finds a bottle that lists cacao, "incense" one with
// olibanum or frankincense, each said as the bottle has it.
const wordsOf = text => String(text).toLowerCase().split(/[^a-z0-9']+/i).filter(Boolean);
const OTHER_NAMES = SYNONYMS.flatMap(group => group.map(name => ({ run: wordsOf(name), others: group.filter(other => other !== name).flatMap(wordsOf) })));
const hasRun = (words, run) => words.some((_, i) => run.every((word, j) => words[i + j] === word));
const otherNames = words => [...new Set(OTHER_NAMES.filter(({ run }) => hasRun(words, run)).flatMap(({ others }) => others))].filter(word => !words.includes(word));

const facets = new WeakMap();

/**
 * What a bottle can be found by beside its name and brand, in the order a
 * match is named: [{ kind: 'season' | 'time' | 'occasion' | 'feel' |
 * 'accord' | 'style' | 'note', label: as a row says it, words: what a typed word is
 * tried against, exact: a word has to be one of them whole }]. An occasion
 * (with its `id`) is one its page names (the For
 * line of describeBottle: "Made for the office", "Good for a date"), or a
 * specific one (the gym, a wedding) its page would call made or good for it
 * when asked (SUITS), so the filter and the page agree. Kept per record.
 */
export function facetsOf(record) {
  if (facets.has(record)) return facets.get(record);
  const out = [];
  const add = (kind, label, also = []) => out.push({ kind, label, words: [...wordsOf(label), ...also] });
  const accords = Object.keys(record.accords ?? {});
  if (record.season && record.dayNight) {
    const { season, dayNight } = steadyShares(record);
    const best = [...SEASONS].sort((a, b) => season[b] - season[a]);
    for (const s of best) if (s === best[0] || season[s] >= SEASON_OWN) add('season', s, ALSO[s]);
    if (dayNight.night >= NIGHT_LEAN[1]) add('time', 'night', ALSO.night);
    else if (dayNight.night <= NIGHT_LEAN[0]) add('time', 'day', ALSO.day);
    if (accords.length) {
      const said = describeBottle(record).for;
      const occasion = ({ id, phrase }) => out.some(f => f.id === id) || out.push({ kind: 'occasion', id, label: `for ${phrase}`, exact: true, words: OCCASION_WORDS[id].words });
      for (const fit of said.best) occasion(fit.occasion);
      // A specific occasion (the gym, a wedding) is rarely in a page's For
      // line: it's found from the fit a page asked about it would call good.
      for (const fit of said.fits) if (fit.occasion.specific && fit.part >= SUITS) occasion(fit.occasion);
    }
  }
  // The feel its page gives it ("dark", "creamy", "warm"), so the words read there find it here.
  if (accords.length && record.season && record.dayNight) for (const word of smellOf(record).feel) add('feel', word);
  for (const accord of accords) {
    if (record.accords[accord] >= ACCORD_MIN && !out.some(f => f.label === accord.toLowerCase())) add('accord', accord.toLowerCase(), otherNames(wordsOf(accord)));
  }
  if (accords.length) {
    for (const style of topStyles(record)) if (!style.leans) add('style', style.label.toLowerCase());
    if (wearsClose(record)) add('style', 'wears close', ['intimate', 'quiet']);
  }
  const seen = new Set(out.map(f => f.label));
  for (const note of Object.values(record.notes ?? {}).flat()) {
    const label = sayNote(note);
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    // Its page's second name for it too ("nagarmotha", of "Cypriol Oil or Nagarmotha"), which the label leaves out.
    const words = wordsOf(label), second = / or |, |\//.test(note) ? wordsOf(note).filter(word => word !== 'or' && !words.includes(word)) : [];
    add('note', label, [...second, ...otherNames([...words, ...second])]);
  }
  facets.set(record, out);
  return out;
}

/**
 * Whether `query` finds a bottle, and by what: { hit, why: [labels] }. A
 * query that's part of its name or brand finds it by name (`why` empty).
 * Otherwise every word has to be in its name or start a word of one of its
 * facets ("van" finds vanilla; an occasion's word whole), filler aside ("for
 * the office"), and `why` names the facets that matched, at most WHY_MAX
 * ("vanilla", "summer").
 */
export function foundBy(record, query) {
  const q = String(query ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return { hit: true, why: [] };
  const name = `${record.name ?? ''} ${record.brand ?? ''}`.toLowerCase();
  if (name.includes(q)) return { hit: true, why: [] };
  const all = facetsOf(record), why = [];
  const named = facet => { if (!why.includes(facet.label)) why.push(facet.label); };
  // An occasion's phrase is read whole, before the words in it: "night in"
  // asks for a night in, which a night scent isn't unless its page says so.
  let rest = ` ${q} `;
  for (const [id, { phrases }] of Object.entries(OCCASION_WORDS)) {
    for (const phrase of phrases) {
      if (!rest.includes(` ${phrase} `)) continue;
      const facet = all.find(f => f.kind === 'occasion' && f.id === id);
      if (!facet) return { hit: false, why: [] };
      rest = rest.replace(` ${phrase} `, ' ');
      named(facet);
    }
  }
  const words = rest.split(' ').filter(Boolean);
  // A question that's all filter words ("for the") finds nothing by them.
  if (!why.length && words.every(w => FILLER.has(w))) return { hit: false, why: [] };
  for (const word of words) {
    if (FILLER.has(word) || name.includes(word)) continue;
    const facet = all.find(f => (f.exact ? f.words.includes(word) : f.words.some(w => w.startsWith(word))));
    if (!facet) return { hit: false, why: [] };
    named(facet);
  }
  return { hit: true, why: why.slice(0, WHY_MAX) };
}

/** The bottles of `list` a query finds, in the list's order: [{ fragrance, why }]. */
export const findIn = (list, query) => list.map(fragrance => ({ fragrance, ...foundBy(fragrance, query) })).filter(r => r.hit).map(({ fragrance, why }) => ({ fragrance, why }));
