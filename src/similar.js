// How alike two bottles smell, for gap fillers, "More like this" and the buy
// check. A bottle is two sparse unit vectors: its accords (Fragrantica's
// strength, barStrength of the bar width) and its notes (by how strongly
// voters smell each). Likeness is a cosine on each, mostly accords. Pure (no
// DOM, no fetch), so a module Worker can run it over the whole pool.
//
// Checks on the pool: Liquid Brun and Althaïr (its original) 0.91,
// Club de Nuit Intense Man and Aventus 0.78, Atlantis Extrait and Liquid Brun
// 0.12. Similarity misses some voted dupes (Supremacy Collector's Edition and
// Absolu Aventus 0.31), which the "smells like" links in src/candidates.js
// catch.
import { barStrength, accordNoun } from './accords.js';

// Accords carry a bottle's character; notes tell near neighbours apart.
export const ACCORD_SHARE = 0.6;
// A note counts 0.25 + 0.75 × its votes over the top note's (NOTE_UNVOTED
// when nobody voted on it), and a top note 0.6 of that: the drydown is most
// of the wear. Only the strongest MAX_NOTES count, as many as the pool keeps,
// so an owned bottle's full pyramid compares with a pool row's on one footing.
const NOTE_FLOOR = 0.25;
const NOTE_UNVOTED = 0.5;
const TOP_NOTE = 0.6;
const MAX_NOTES = 8;

const noteKey = name => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---------- Misspellings ----------

// Edits between two words (insert, delete, change, swap two neighbours), or
// max + 1 once it's past max.
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      row.push(d);
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
    [prev2, prev] = [prev, row];
  }
  return prev[b.length];
}

// Whether b is a with two neighbouring letters swapped.
function swapped(a, b) {
  if (a.length !== b.length) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i < a.length - 1 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

/** A word this short (iris, musk, rose) is misspelt only by a swap of two neighbours ("irsi"): any other edit turns too many short words into a note. */
export const SHORT_WORD = 4;

/**
 * How many edits a misspelt `word` is from a `name` it could mean, or
 * Infinity past what a slip runs to: one for a word of up to 6 letters, two
 * for a longer one, a swap alone for one of SHORT_WORD, none for a shorter
 * one. `letters`: the word's as typed, where `word` is its root.
 */
export function slipsTo(word, name, letters = word.length) {
  if (word === name) return 0;
  if (letters <= SHORT_WORD) return letters === SHORT_WORD && swapped(word, name) ? 1 : Infinity;
  const max = letters <= 6 ? 1 : 2, d = editDistance(word, name, max);
  return d > max ? Infinity : d;
}

// ---------- Note names ----------

// Words Fragrantica spells its own way in note names, most of them pages of
// their own beside the usual one ("Vanille" is on 2,044 dataset bottles,
// "Sandalowood" on 617, "Myrhh" on 481), as a sentence should say them.
const RESPELL = {
  vanille: 'vanilla', vanila: 'vanilla', sandalowood: 'sandalwood', myrhh: 'myrrh', vetyver: 'vetiver', gaiac: 'guaiac',
  hiacynth: 'hyacinth', cardamon: 'cardamom', cinammon: 'cinnamon', rhuburb: 'rhubarb', marshamallow: 'marshmallow',
  graperfuit: 'grapefruit', tabacco: 'tobacco', bloosom: 'blossom', lillac: 'lilac', massioa: 'massoia', 'acácia': 'acacia',
  camelia: 'camellia', pitosporum: 'pittosporum', civetta: 'civet', coton: 'cotton', anemona: 'anemone', cocktal: 'cocktail',
  licor: 'liqueur', rumenian: 'romanian',
};
const RESPELL_RE = new RegExp(`(^|[^a-zà-ÿ])(${Object.keys(RESPELL).join('|')})(?![a-zà-ÿ])`, 'g');
// Whole names that read as something else as listed: "Lime (Linden) Blossom"
// is the linden tree's flower, not the citrus; of two names for one plant,
// the one English uses.
const RENAMED = {
  'lime (linden) blossom': 'linden blossom', 'lime (linden blossom)': 'linden blossom',
  'nard himalayan (jatamansi)': 'spikenard', 'jatamansi or spikenard': 'spikenard', 'hamanasu or japanese rose': 'japanese rose',
  'chimonanthus or wintersweet': 'wintersweet', 'melilot or sweet clover': 'sweet clover', gaiac: 'guaiac wood', guaiac: 'guaiac wood',
  tiare: 'tiare flower',
};

/**
 * A note's name as it's said, in lower case: Fragrantica's own spellings put
 * right ("vanille", "myrhh"), trade marks off ("Ambrofix™"), and the first of
 * two names it gives one thing ("cypriol oil", of "Cypriol Oil or
 * Nagarmotha"). For words only: a note is still looked up (its family, its
 * glossary row, its votes) by the name its page gives it.
 */
export function spellNote(name) {
  const known = spelled.get(name);
  if (known !== undefined) return known;
  const n = String(name).toLowerCase().replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();
  const one = RENAMED[n] ?? n.replace(/^([^(]*?)(?: or |, |\/).*$/, '$1').trim();
  const said = (one || n).replace(RESPELL_RE, (_, before, word) => before + RESPELL[word]);
  spelled.set(name, said);
  return said;
}
// Kept by name: a wardrobe's pairs read the same few hundred over and over.
const spelled = new Map();

// Names for one note or accord, any of which finds them all: Discover's notes
// search (an accord's name finds the accord, any other name a note) and the
// filter over the bottles you own (src/find.js) read it. Plurals and adjective
// endings meet on their own there: smoke, smoky and smokey, musk and musky.
export const SYNONYMS = [
  ['oud', 'agarwood', 'aoud', 'oudh'],
  ['iris', 'orris'],
  ['tonka', 'coumarin'],
  ['frankincense', 'olibanum', 'incense'],
  ['vetiver', 'vetyver'],
  ['ambroxan', 'ambrox', 'ambroxide', 'cetalox'],
  ['lily of the valley', 'muguet'],
  ['patchouli', 'patchouly'],
  ['cedar', 'cedarwood'],
  ['guaiac', 'guaiac wood', 'gaiac'],
  ['cocoa', 'cacao', 'chocolate'],
  ['vanilla', 'vanille'],
  ['leather', 'suede', 'cuir'],
  ['tobacco', 'tabac'],
  ['sandalwood', 'sandal wood', 'santal'],
  ['whisky', 'whiskey'],
];

const vectors = new WeakMap();
const isVector = x => x?.acc instanceof Map;

function unit(map) {
  let s = 0;
  for (const v of map.values()) s += v * v;
  s = Math.sqrt(s) || 1;
  for (const [k, v] of map) map.set(k, v / s);
  return map;
}

function dot(a, b) {
  if (a.size > b.size) [a, b] = [b, a];
  let s = 0;
  for (const [k, v] of a) {
    const w = b.get(k);
    if (w) s += v * w;
  }
  return s;
}

/**
 * An engine record's scent as { acc, notes, names }: unit Maps of accord ->
 * weight and note key -> weight, and note key -> the note's name. Cached per
 * record object; a vector passes through.
 */
export function scentVector(record) {
  if (isVector(record)) return record;
  let v = vectors.get(record);
  if (v) return v;
  const acc = new Map(), accords = record.accords ?? {};
  for (const a in accords) {
    const s = barStrength(accords[a]);
    if (s > 0) acc.set(a, s);
  }
  const votes = record.noteVotes ?? {};
  let top = 1;
  for (const n in votes) if (votes[n] > top) top = votes[n];
  const weights = new Map(), names = new Map();
  for (const [tier, list] of Object.entries(record.notes ?? {})) {
    for (const name of list) {
      const key = noteKey(name);
      if (!key) continue;
      const w = (tier === 'top' ? TOP_NOTE : 1) * (votes[name] != null ? NOTE_FLOOR + (1 - NOTE_FLOOR) * votes[name] / top : NOTE_UNVOTED);
      if (w > (weights.get(key) ?? 0)) weights.set(key, w);
      if (!names.has(key)) names.set(key, name);
    }
  }
  const notes = weights.size > MAX_NOTES ? new Map([...weights].sort((a, b) => b[1] - a[1]).slice(0, MAX_NOTES)) : weights;
  v = { acc: unit(acc), notes: unit(notes), names };
  vectors.set(record, v);
  return v;
}

/**
 * 0..1, symmetric: ACCORD_SHARE × cosine of accords + the rest × cosine of
 * notes, accords alone when either has no notes (hand-entered bottles).
 * Takes records or vectors.
 */
export function similarity(a, b) {
  const x = scentVector(a), y = scentVector(b);
  const acc = dot(x.acc, y.acc);
  const notes = x.notes.size && y.notes.size ? dot(x.notes, y.notes) : acc;
  const share = x.share ?? y.share ?? ACCORD_SHARE;
  return share * acc + (1 - share) * notes;
}

const norm = map => Math.sqrt([...map.values()].reduce((s, v) => s + v * v, 0));

/**
 * The (weighted) mean direction of several bottles: what they share, as one
 * vector. When some have notes and some don't (a hand-entered bottle beside
 * a dataset one), a bottle without notes counts its accords in their place,
 * as similarity() reads it, and the vector carries the accords' `share`, so
 * likeness to it ranks as the mean likeness to each: the notes of the one
 * with notes don't outweigh the other.
 */
export function centroid(items, weights = null) {
  const acc = new Map(), notes = new Map(), names = new Map();
  const vecs = items.map(scentVector);
  const mixed = vecs.some(v => v.notes.size) && vecs.some(v => !v.notes.size);
  vecs.forEach((v, i) => {
    const w = weights?.[i] ?? 1;
    // Mixed: accords count ACCORD_SHARE, and all of it for a bottle without notes.
    const wa = mixed ? w * (v.notes.size ? ACCORD_SHARE : 1) : w, wn = mixed ? w * (1 - ACCORD_SHARE) : w;
    for (const [k, x] of v.acc) acc.set(k, (acc.get(k) ?? 0) + wa * x);
    for (const [k, x] of v.notes) notes.set(k, (notes.get(k) ?? 0) + wn * x);
    for (const [k, name] of v.names) if (!names.has(k)) names.set(k, name);
  });
  if (!mixed) return { acc: unit(acc), notes: unit(notes), names };
  const [a, n] = [norm(acc), norm(notes)];
  return { acc: unit(acc), notes: unit(notes), names, share: a / ((a + n) || 1) };
}

// A note folds into the one-word accord its last word names ("Bourbon
// Vanilla" into vanilla, "White Musk" into musky, "Guaiac Wood" into woody),
// unless that word only names a kind ("Green Notes", "Violet Leaf").
const KINDS = new Set('notes note leaf leaves tree trees flower flowers blossom blossoms'.split(' '));
// An adjective's or a plural's ending off: "aldehydic" and "aldehydes", "musky" and "musk" meet.
const stem = word => word.replace(/(?:ic|es|[eys])+$/, '');
// What a name says, for leaving out one that adds nothing to a name already
// listed ("fresh" beside "fresh spicy", "woody notes" beside "woody").
const sayings = name => new Set(noteKey(name).split(' ').filter(w => w !== 'notes').map(stem));
const within = (a, b) => [...a].every(w => b.has(w));

/**
 * The strongest accords and notes two bottles share, by name, lowercase, for
 * copy like "shares vanilla, praline and musk". A shared note names the
 * accord it folds into; a name that only repeats one listed before it is left
 * out. Accords come as nouns, as the engine's reasons name them ("warm
 * spice", "woods": accordNoun).
 */
export function sharedTraits(a, b, n = 4) {
  const x = scentVector(a), y = scentVector(b);
  const items = [], accords = new Map(); // one-word accord stem -> its item
  for (const [k, w] of x.acc) {
    if (!y.acc.has(k)) continue;
    const item = { name: k.toLowerCase(), weight: ACCORD_SHARE * w * y.acc.get(k), note: 0, accord: true };
    items.push(item);
    if (!item.name.includes(' ')) accords.set(stem(noteKey(item.name)), item);
  }
  for (const [k, w] of x.notes) {
    if (!y.notes.has(k)) continue;
    // As it's said ("vanilla" for a shared "Vanille"), which is also what folds it into its accord.
    const name = spellNote(x.names.get(k) ?? y.names.get(k) ?? k), weight = (1 - ACCORD_SHARE) * w * y.notes.get(k);
    const head = noteKey(name).split(' ').pop(), accord = KINDS.has(head) ? null : accords.get(stem(head));
    if (!accord) items.push({ name, weight, note: weight });
    else {
      accord.weight += weight;
      if (weight > accord.note) [accord.name, accord.note, accord.accord] = [name, weight, false];
    }
  }
  const shown = [];
  for (const { name, accord } of items.sort((p, q) => q.weight - p.weight)) {
    const says = sayings(name);
    if (!says.size || shown.some(s => within(says, s.says) || within(s.says, says))) continue;
    shown.push({ name: accord ? accordNoun(name) : name, says });
    if (shown.length === n) break;
  }
  return shown.map(s => s.name);
}

/** The closest of `vecs` (records or vectors) to `vec`: { index, sim }, index -1 when there are none. */
export function nearestOf(vec, vecs) {
  let index = -1, sim = -1;
  vecs.forEach((v, i) => {
    const s = similarity(vec, v);
    if (s > sim) [index, sim] = [i, s];
  });
  return { index, sim: Math.max(0, sim) };
}
