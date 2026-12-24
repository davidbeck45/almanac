// A layered pair as one scent, in words: what the two smell like worn
// together, how the blend opens and dries down, what it's for and how much
// of each to spray. Pure.
//
// src/layering.js says which bottles pair and why; this says what you get.
// Each bottle is its layering profile (families from its accords and voted
// notes, and the notes behind each family). The two are mixed by how much of
// itself each one is at the sprays the pair takes (blendSprays' count over
// what the bottle would take alone), and the mix is read three ways:
// - its feel (FEEL: sweet, warm, fresh…), then who brings what: what both
//   bring and what each adds when the two are alike, else the bottle that
//   leads and what the other does to it ("grounds it with cedarwood");
// - against one of the two alone, as what the other changes ("Fresher and
//   woodier than Cream Velvet alone, and less sweet");
// - as one bottle the engine can read (blendRecord): its occasion fits on
//   the engine's fixed scale, its seasons and its day or night lean say what
//   it's for.
// blendPicks, bestPairs and checkPair are layering's picks with these words
// on them, and for an occasion, the pairs whose blend suits it. Text never
// names a temperature.
import { accordNoun, heaviness } from './accords.js';
import { steadyShares, performanceLevel, performanceRating, ratingAtLevel, occasionRaw, occasionPart, SEASONS, STAYS_CLOSE } from './engine.js';
import { OCCASIONS, occasionById } from './occasions.js';
import { profileOf, noteFamily, layerPair, layerPicks, layerPick, sayNote, sameMaterial } from './layering.js';
import { sprayGuide } from './spray.js';
import { weakLongevity } from './candidates.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const listOf = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

// ---------- The mix ----------

// Neither bottle is less than this share of what's described: under it the
// pair would read as one bottle with a trace of the other.
const MIN_SHARE = 0.3;
// The blend carries about as far as its louder bottle, less a little of the
// gap to the quieter one (half the sprays of each go on), and lasts as long
// as the one that lasts longest.
const QUIETER_PULL = 0.25;
// A note nobody voted on, beside voted ones, as a share of the top note's votes.
const UNVOTED = 0.5;

/**
 * The first bottle's share of the mix, 0.3 to 0.7, from how much of itself
 * each one is: `presence` is [the first's, the other's], each the sprays it
 * takes in the pair over what it would take alone (a loud bottle's one spray
 * of two is as much of it as a quiet one's two of four).
 */
export const mixShare = ([first, other]) => clamp(first / (first + other), MIN_SHARE, 1 - MIN_SHARE);

// A bottle's notes as [tier, name, strength 0..1 of its top note's votes].
function notesOf(frag) {
  const votes = frag.noteVotes ?? null;
  const top = votes ? Math.max(1, ...Object.values(votes)) : 1;
  return Object.entries(frag.notes ?? {}).flatMap(([tier, list]) => list.map(name => [tier, name, votes ? (votes[name] ?? 0) / top : UNVOTED]));
}

const blends = new WeakMap();

/**
 * The two worn together as one engine record: `share` of it `a`'s (mixShare),
 * the rest `b`'s. Accords are the two bars mixed, so one both carry stays
 * strong and one only a bottle has is halved, then stretched so the strongest
 * reads 100 again; notes are the two pyramids together, each by how strongly
 * voters smell it in its bottle; seasons and day or night are the two's
 * steadied shares mixed. It lasts as long as the longer-lasting bottle and
 * carries about as far as the louder one, and Parfumo's occasion charts are
 * averaged where both have one. The engine reads it like any bottle
 * (occasionRaw, comfortRange, the scent styles); kept per pair and share.
 */
export function blendRecord(a, b, share = 0.5) {
  const key = Math.round(share * 100);
  const kept = blends.get(a)?.get(b)?.[key];
  if (kept) return kept;
  const parts = [[a, share], [b, 1 - share]];

  const widths = new Map();
  for (const [frag, w] of parts) {
    for (const [accord, width] of Object.entries(frag.accords ?? {})) widths.set(accord, (widths.get(accord) ?? 0) + w * width);
  }
  // Every accord of either: cut to a page's ten, a rich bottle's minor
  // accords (the ones an office or a hot day minds) fell off beside a
  // simple bottle's few, and the blend read as the simple one.
  const strongest = Math.max(1, ...widths.values());
  const accords = Object.fromEntries([...widths].sort((x, y) => y[1] - x[1]).map(([accord, w]) => [accord, Math.round(100 * w / strongest)]));

  const notes = {}, strength = new Map(), seen = new Map();
  for (const [frag, w] of parts) {
    for (const [tier, name, s] of notesOf(frag)) {
      const id = name.toLowerCase();
      if (!seen.has(id)) {
        seen.set(id, name);
        (notes[tier] ??= []).push(name);
      }
      strength.set(seen.get(id), (strength.get(seen.get(id)) ?? 0) + w * s);
    }
  }
  const voted = a.noteVotes || b.noteVotes;

  const [sa, sb] = [steadyShares(a), steadyShares(b)];
  const mix = (x, y) => share * x + (1 - share) * y;
  const season = Object.fromEntries(SEASONS.map(s => [s, mix(sa.season[s], sb.season[s])]));
  const night = mix(sa.dayNight.night, sb.dayNight.night);

  const rated = performanceRating(a) || performanceRating(b);
  const level = key => [performanceLevel(a, key), performanceLevel(b, key)];
  const [loud, quiet] = level('sillage').sort((x, y) => y - x);
  const charts = [a, b].map(f => f.parfumo).filter(p => p?.occasion && p.occasionVotes > 0);
  const occasion = charts.length ? Object.fromEntries([...new Set(charts.flatMap(p => Object.keys(p.occasion)))]
    .map(k => [k, charts.reduce((sum, p) => sum + (p.occasion[k] ?? 0), 0) / charts.length])) : null;

  const record = {
    id: `${a.id}+${b.id}`,
    name: `${a.name} + ${b.name}`,
    brand: '',
    blend: [a, b],
    accords,
    notes,
    ...(voted && { noteVotes: Object.fromEntries([...strength].map(([name, s]) => [name, Math.round(1000 * s)])) }),
    season,
    dayNight: { day: 1 - night, night },
    rating: mix(a.rating ?? 0, b.rating ?? 0),
    ratingVotes: Math.min(a.ratingVotes ?? 0, b.ratingVotes ?? 0),
    ...((rated || occasion) && { parfumo: {
      ...(rated && { longevity: ratingAtLevel(Math.max(...level('longevity')), 'longevity'), sillage: ratingAtLevel(loud - QUIETER_PULL * (loud - quiet), 'sillage'), votes: 1000 }),
      // One chart alone speaks for half the blend.
      ...(occasion && { occasion, occasionVotes: Math.min(...charts.map(p => p.occasionVotes)) / (charts.length === 2 ? 1 : 2) }),
    } }),
  };
  if (!blends.has(a)) blends.set(a, new WeakMap());
  if (!blends.get(a).has(b)) blends.get(a).set(b, {});
  blends.get(a).get(b)[key] = record;
  return record;
}

// ---------- What it's for ----------

// On the engine's occasion scale (0 at the dataset's 2nd percentile for the
// occasion, 1 at its 98th), a blend is made for an occasion from MADE_FOR and
// fine for one from SUITS; under WRONG_FOR it's worth a warning.
const MADE_FOR = 0.75;
export const SUITS = 0.6;
const NOT_FOR = 0.4;
const WRONG_FOR = 0.2;
// An occasion named beside a better one sits within this of it.
const BESIDE = 0.12;
// The season shares that make a blend a season's (or two seasons'), and how
// flat they have to be for "any season".
const SEASON_OWN = 0.3;
const SEASON_FLAT = 0.1;
// The night shares it's a day or a night one from. The band between them sits
// under an even split, as bottles do (their median night share is 0.39:
// voters tick day more readily). It was 0.42–0.58 until it was set beside
// Fragrantica members' summaries (12,767 bottles: the band chosen on half
// and held to the other, the figures here over them all). A bottle voted
// 0.38–0.42 night they called a daytime scent on 3% of bottles and an evening
// one on 5% (5% and 11% of bottles in general), one voted 0.54–0.58 an
// evening scent on 21% and a daytime one on 1%. Where both speak they agree
// with "by day" or "at night" on 91% of bottles (88% before), and of the
// bottles they call one or the other the words say so of 73% (66%). A step
// further at the day end held on one half only, and at the night end
// 0.50–0.54 is where they most often say "day or night". src/find.js reads
// the same band.
const NIGHT_LEAN = [0.38, 0.54];
// How far apart two bottles' seasons (half their summed differences) or
// night shares sit before their blend is torn between them, as src/layering.js
// reads a pair (SEASON_APART, TIME_APART).
const TORN = 0.35;
const SEASON_PAIRS = [['fall', 'winter'], ['spring', 'summer'], ['winter', 'spring'], ['summer', 'fall']];

/** Every occasion's fit for a record on the engine's scale, best first: [{ occasion, part }]. */
export function occasionFits(record) {
  return OCCASIONS.map(occasion => ({ occasion, part: occasionPart(occasionRaw(record, occasion, occasion.slot), occasion) }))
    .sort((x, y) => y.part - x.part);
}

// "fall and winter nights", "spring and summer days". A blend of two bottles
// worn at different times of year (or of day) is torn between them: mixed,
// their votes come out flat, which would read as an all-rounder's, so it
// says nothing of seasons (or of day and night).
function whenWords(record) {
  const { season, dayNight } = steadyShares(record);
  const [a, b] = (record.blend ?? []).map(profileOf);
  const apart = a && b ? { season: SEASONS.reduce((gap, s) => gap + Math.abs(a.season[s] - b.season[s]), 0) / 2 >= TORN, time: Math.abs(a.night - b.night) >= TORN } : {};
  const ranked = [...SEASONS].sort((x, y) => season[y] - season[x]);
  const flat = season[ranked[0]] - season[ranked[3]] < SEASON_FLAT;
  const two = !flat && season[ranked[1]] >= SEASON_OWN - 0.05 && SEASON_PAIRS.find(pair => pair.includes(ranked[0]) && pair.includes(ranked[1]));
  const seasons = apart.season || flat ? null : two ? two : season[ranked[0]] >= SEASON_OWN ? [ranked[0]] : null;
  const time = apart.time ? null : dayNight.night >= NIGHT_LEAN[1] ? 'night' : dayNight.night <= NIGHT_LEAN[0] ? 'day' : null;
  return { seasons, time, torn: Boolean(apart.season) };
}

/**
 * What a blend (blendRecord) is for:
 * { fits: occasionFits, best: the one or two broad occasions it's made for or
 *   suits, strength: 'made' | 'suits' | 'everyday', avoid: an occasion it's
 *   wrong for that's worth saying (the office), seasons, time, text }.
 * `occasion` (object or id): the one being dressed for, which leads `text`
 * with how the blend does there. `noun`: what an all-rounder is called ("An
 * everyday blend…"; a bottle on its own is a scent).
 */
export function blendFor(record, { occasion = null, noun = 'blend' } = {}) {
  const fits = occasionFits(record);
  const asked = typeof occasion === 'string' ? occasionById(occasion) : occasion;
  // What it's made for is said of the broad occasions: a specific one (the
  // gym, an interview) is mostly a twin of one of them, and is spoken of when
  // asked. One no broad occasion suits is said by a specific one it's made
  // for (a solar floral made for the beach), not called an everyday scent;
  // one a specific occasion only suits stays an all-rounder (Aventus, a hair
  // better for a flight than for anything else, isn't "good for a flight").
  const broad = fits.filter(f => !f.occasion.specific);
  const among = broad[0].part >= SUITS || fits[0].part < MADE_FOR ? broad : fits;
  const [top] = among;
  const strength = top.part >= MADE_FOR ? 'made' : top.part >= SUITS ? 'suits' : 'everyday';
  const floor = strength === 'made' ? MADE_FOR : SUITS;
  const best = strength === 'everyday' ? [] : among.filter(f => f.part >= floor && top.part - f.part <= BESIDE).slice(0, 2);
  const office = fits.find(f => f.occasion.id === 'office');
  const avoid = office && office.part <= WRONG_FOR && !best.includes(office) ? office : null;
  const when = whenWords(record), { seasons, torn } = when;

  const or = fits_ => listOf(fits_.map(f => f.occasion.phrase)).replace(/ and /, ' or ');
  // Each sentence with the occasions it names: the last one takes "at its best…".
  const sentences = [];
  if (asked) {
    const fit = fits.find(f => f.occasion.id === asked.id);
    const word = fit.part >= MADE_FOR ? 'Made for' : fit.part >= SUITS ? 'Good for' : fit.part >= NOT_FOR ? 'Fair for' : 'Not one for';
    sentences.push([`${word} ${asked.phrase}`, [fit]]);
    const others = best.filter(f => f.occasion.id !== asked.id);
    if (others.length && fit.part < SUITS) sentences.push([`Better for ${or(others)}`, others]);
  } else {
    sentences.push([strength === 'made' ? `Made for ${or(best)}` : strength === 'suits' ? `Good for ${or(best)}` : `An everyday ${noun}, not made for one occasion`, best]);
  }
  // A day or night lean that goes against every occasion its sentence names
  // says nothing useful ("a night in, at its best by day").
  const [, named] = sentences.at(-1);
  const slots = new Set(named.map(f => f.occasion.slot));
  const time = slots.size === 1 && when.time && !slots.has(when.time) ? null : when.time;
  const atBest = seasons ? (time ? `on ${listOf(seasons)} ${time}s` : `in ${listOf(seasons)}`) : !time ? '' : torn ? (time === 'day' ? 'by day' : 'at night') : `${time === 'day' ? 'by day' : 'at night'}, in any season`;
  const said = sentences.map(([text]) => text);
  if (atBest) said[said.length - 1] += `, at its best ${atBest}`;
  if (avoid && asked?.id !== 'office') said.push(`Too much for ${avoid.occasion.phrase}`);
  return { fits, best, strength, avoid, seasons, time, text: `${said.join('. ')}.` };
}

// ---------- What it smells like ----------

// How a blend feels, by the families that make it so: [word, its comparative,
// group, { family: weight }]. A blend takes one word a group (fresh or
// bright, not both), its strongest FEEL_WORDS at most.
const FEEL = [
  ['sweet', 'sweeter', 'sweet', { sweet: 1, caramel: 1, honey: 0.9, vanilla: 0.8, cacao: 0.5, almond: 0.5, tropical: 0.4, coconut: 0.4, fruity: 0.3, nutty: 0.3 }],
  ['creamy', 'creamier', 'soft', { lactonic: 1, coconut: 0.7, almond: 0.4, vanilla: 0.35, nutty: 0.3 }],
  ['warm', 'warmer', 'warm', { amber: 1, balsamic: 0.9, whiskey: 0.7, 'warm spicy': 0.6, tobacco: 0.6, honey: 0.4, cacao: 0.4, vanilla: 0.3 }],
  ['spicy', 'spicier', 'spicy', { 'warm spicy': 1, 'soft spicy': 1, 'fresh spicy': 0.9 }],
  ['woody', 'woodier', 'woody', { woody: 1, earthy: 0.4, mossy: 0.3, paper: 0.5 }],
  ['bright', 'brighter', 'fresh', { citrus: 1 }],
  ['fresh', 'fresher', 'fresh', { fresh: 1, aquatic: 0.9, ozonic: 0.9, citrus: 0.7, green: 0.6, herbal: 0.5, aromatic: 0.5, lavender: 0.4, tea: 0.4 }],
  ['dark', 'darker', 'dark', { oud: 1, leather: 0.9, animalic: 0.8, tobacco: 0.5, balsamic: 0.3, cacao: 0.3, earthy: 0.3 }],
  ['floral', 'more floral', 'floral', { floral: 1, 'white floral': 1, rose: 1, violet: 0.8 }],
  ['fruity', 'fruitier', 'fruity', { fruity: 1, tropical: 1 }],
  ['powdery', 'more powdery', 'soft', { powdery: 1, iris: 0.8, violet: 0.3 }],
  ['musky', 'muskier', 'soft', { musky: 1 }],
  ['green', 'greener', 'green', { green: 1, herbal: 0.6, mossy: 0.5, tea: 0.4 }],
  ['aromatic', 'more aromatic', 'green', { aromatic: 1, lavender: 0.8, herbal: 0.5 }],
  ['boozy', 'boozier', 'warm', { whiskey: 1 }],
  ['smoky', 'smokier', 'dark', { balsamic: 0.6, leather: 0.4, tobacco: 0.4 }],
];
const FEEL_WORDS = 3;
// A feel has to be this much of the blend to be said, and this far behind the
// strongest at most.
const FEEL_MIN = 0.14;
const FEEL_NEAR = 0.45;
// A bottle's own strongest feel is said from this much of the blend.
const FEEL_OWN = 0.08;
// The bottle sprayed first carries the blend unless it's under this share of the mix.
const LEAD_MIN = 0.4;
// What the other bottle has to move a feel by, up or down, to be worth saying.
const MORE = 0.05;
const LESS = 0.07;

// One bottle's accords are put into words (smellOf) by FEEL's rows read a
// little differently, sized against what Fragrantica members call a bottle:
// the agreed points of their summaries on 12,767 bottles, fitted on half and
// measured on the other (the figures here are that half's). A blend keeps
// FEEL as it stands: its mix of accords and notes isn't what these were
// sized on.
// - reach: what the word's score counts for. People don't use every word
//   from the same share of a bottle: with warm's score just over FEEL_MIN
//   (0.14–0.2) members called the bottle warm on 21%, with creamy's there on
//   52%, and with boozy's just under it (0.1–0.14) on 63%. Each reach was
//   raised only while the bottles that gained the word were called it more
//   often than the words it pushed out of the three. Boozy and smoky were
//   said of about 1 bottle in 1,000 before, and of 1 in 30 and 1 in 26 now,
//   where members say so of 55% and 42% of them; creamy of 1 in 9, from 1 in
//   33 (52%).
// - group: creamy, powdery, musky and boozy block no other word. The three
//   that were one group share no family, and boozy only whiskey with warm, so
//   none says an accord twice, and members use them together ("powdery and
//   musky", "warm and boozy") more often than chance would.
// - row: woody without the earthy family (patchouli). The bottles earthy
//   alone made woody were called woody no more often than any bottle (15%),
//   and the words that took its place more often (25%).
// With them the words said of a bottle are ones members use 40.9% of the
// time (39.4% before) and are 46.8% of the words they use (43.4%).
const ALONE = {
  creamy: { reach: 2, group: 'creamy' },
  woody: { row: { woody: 1, mossy: 0.3, paper: 0.5 } },
  powdery: { group: 'powdery' },
  musky: { reach: 1.2, group: 'musky' },
  green: { reach: 1.2 },
  boozy: { reach: 2.5, group: 'boozy' },
  smoky: { reach: 1.7 },
};

// Every word's score for a profile: its families' shares by the row's
// weights. `alone`: for one bottle's accords, as ALONE reads the rows.
const feelOf = (profile, alone = false) => FEEL.map(([word, more, group, families]) => {
  const own = (alone && ALONE[word]) || {};
  const row = own.row ?? families;
  let score = 0;
  for (const f in row) score += row[f] * (profile[f] ?? 0);
  return { word, more, group: own.group ?? group, score: score * (own.reach ?? 1) };
});

// What a family from the other bottle does to the blend ("grounds it with
// cedarwood"). One not listed just adds its note ("adds plum").
const DOES = {
  woody: 'grounds it', earthy: 'grounds it', mossy: 'grounds it',
  oud: 'deepens it', leather: 'deepens it', tobacco: 'deepens it', animalic: 'deepens it',
  amber: 'warms it', balsamic: 'warms it', whiskey: 'warms it',
  'warm spicy': 'spices it up', 'soft spicy': 'spices it up', 'fresh spicy': 'sharpens it', terpenic: 'sharpens it',
  citrus: 'brightens it', fresh: 'freshens it',
  green: 'freshens it', aquatic: 'freshens it', ozonic: 'freshens it', herbal: 'freshens it',
  aromatic: 'freshens it', lavender: 'freshens it', tea: 'dries it out', paper: 'dries it out',
  vanilla: 'rounds it out', cacao: 'rounds it out', almond: 'rounds it out', nutty: 'rounds it out',
  sweet: 'sweetens it', caramel: 'sweetens it', honey: 'sweetens it',
  musky: 'softens it', powdery: 'softens it', iris: 'softens it', lactonic: 'softens it', coconut: 'softens it',
};
// Families whose own noun only repeats the verb ("sweetens it with
// sweetness"): without a note of the bottle's to name, the verb says it.
const SAYS_ITSELF = new Set(['sweet', 'fresh', 'warm spicy', 'soft spicy']);
// A family has to be this much of a bottle to be named as what it brings.
const BRINGS_MIN = 0.06;
// The other bottle is said to change the blend only where it adds this much
// of a family more than the lead does.
const ADDS_MIN = 0.03;
// Two bottles that share this much of their profiles (the sum of each
// family's smaller share) are kindred: the blend is said by what both bring,
// then what each adds, since neither changes the other much. A family is
// shared from SHARED_MIN of each.
const KINDRED = 0.45;
const SHARED_MIN = 0.06;
const GENERIC_NOTE = /notes?$|accord$|^(citruses|citrus|white flowers|flowers|spices|woods)$/;

// A family as the bottle's own note for it ("bourbon vanilla"), a note that's
// mainly of that family (cardamom is a spice before it's an aromatic), or null.
const tidy = note => note.replace(/\s*\([^)]*\)/g, '').trim();
function noteFor(side, family) {
  const note = side.notesBy[family]?.find(n => !GENERIC_NOTE.test(n.note) && noteFamily(n.note) === family)?.note;
  return note ? tidy(sayNote(note)) : null;
}

// Base notes before heart before top, among notes voted alike.
const TIER_ORDER = { base: 0, mid: 1, all: 1, top: 2 };
// Whether a list of said names already holds this material under another
// name ("orange" beside "mandarin orange", "tonka" beside "tonka bean").
const saidIn = (names, name) => names.some(said => sameMaterial(said, name));

/**
 * The notes a bottle is known by: its most voted, one a family, `n` at most,
 * none from `skip`'s families. One with no notes listed (entered by hand)
 * gives its strongest families as nouns ("warm spice").
 */
function signature(frag, side, n = 2, skip = new Set()) {
  const ranked = notesOf(frag).map(([tier, name, strength]) => ({ name: tidy(sayNote(name)), strength, tier, family: noteFamily(name) }))
    .filter(x => x.family && !GENERIC_NOTE.test(x.name))
    .sort((x, y) => y.strength - x.strength || TIER_ORDER[x.tier] - TIER_ORDER[y.tier]);
  const out = [], used = new Set(skip);
  for (const x of ranked) {
    if (out.length === n) break;
    if (used.has(x.family) || saidIn(out, x.name)) continue;
    used.add(x.family);
    out.push(x.name);
  }
  if (ranked.length) return out;
  return side.entries.filter(([f, share]) => !skip.has(f) && share >= BRINGS_MIN).sort((x, y) => y[1] - x[1]).slice(0, n).map(([f]) => accordNoun(f));
}

const mixProfiles = (pa, pb, share) => {
  const out = {};
  for (const f in pa) out[f] = share * pa[f];
  for (const f in pb) out[f] = (out[f] ?? 0) + (1 - share) * pb[f];
  return out;
};

// The notes that open the blend and the ones it dries down to: each bottle's
// most voted top and base notes, the longer-lasting bottle's base first.
const TIER_NAMES = 2;
function wearOf(first, second, share) {
  const pick = (tier, weigh) => {
    const seen = new Set(), all = [];
    for (const [frag, w] of [[first, share], [second, 1 - share]]) {
      for (const [t, name, s] of notesOf(frag)) {
        const id = tidy(sayNote(name));
        if (t !== tier || GENERIC_NOTE.test(id) || seen.has(id)) continue;
        seen.add(id);
        all.push({ name: id, w: s * w * weigh(frag), from: frag });
      }
    }
    return all.sort((x, y) => y.w - x.w);
  };
  // One from each bottle before a second from either, so both are heard, and
  // a material once in a list ("orange", not "orange and mandarin orange").
  // The drydown leaves out a name the opening said (`skip`), but a scent can
  // open on vanilla and dry down to Madagascar vanilla.
  const spread = (ranked, n, skip = []) => {
    const out = [];
    const fresh = x => !skip.includes(x.name) && !saidIn(out.map(o => o.name), x.name);
    for (const frag of [first, second]) {
      const hit = ranked.find(x => x.from === frag && fresh(x));
      if (hit) out.push(hit);
    }
    for (const x of ranked) if (out.length < n && fresh(x)) out.push(x);
    return out.sort((x, y) => y.w - x.w).slice(0, n).map(x => x.name);
  };
  const opening = spread(pick('top', () => 1), TIER_NAMES);
  const drydown = spread(pick('base', frag => 1 + 0.5 * performanceLevel(frag, 'longevity')), TIER_NAMES + 1, opening);
  return { opening, drydown };
}

// ---------- How much of each ----------

// Worn together the two add up, so each goes on at about this share of what
// it would take alone, never under one spray; the pair never takes more than
// PAIR_MAX in all (one of each where it's worn quiet, the office to bed; 4
// where people sit close, a date to a wedding).
const TOGETHER = 0.55;
const PAIR_MAX = { office: 2, interview: 2, flight: 2, gym: 2, bedtime: 2, date: 4, cozy: 4, formal: 4, wedding: 4, festive: 4 };
const PAIR_MOST = 5;

/** Whether an occasion leaves room for more of one bottle than of the other (one of each is all the office takes). */
export const canLean = occasion => (PAIR_MAX[typeof occasion === 'string' ? occasion : occasion?.id] ?? PAIR_MOST) > 2;

/**
 * How much of each bottle of a pair to spray, `first` going on first:
 * { first: { fragrance, count, unit, alone: its own [lo, hi] }, second: {…}, where, text }. Each takes
 * about half its own spray guide for the window and occasion (sprayGuide, so
 * heat, cold, the occasion and your skin count), and the louder one gives way
 * when the pair would pass the most the occasion takes. `more`: the id of the
 * one to go heavier on, which takes a spray over from the other, or one more
 * where the other has none to spare (canLean).
 */
export function blendSprays(first, second, conditions = null, occasion = null, { more = null } = {}) {
  const key = typeof occasion === 'string' ? occasion : occasion?.id ?? null;
  const guides = [first, second].map(f => sprayGuide(f, conditions, occasion));
  const counts = guides.map(g => Math.max(1, Math.round(((g.sprays[0] + g.sprays[1]) / 2) * TOGETHER)));
  const most = PAIR_MAX[key] ?? PAIR_MOST;
  const loud = [first, second].map(f => performanceLevel(f, 'sillage'));
  while (counts[0] + counts[1] > most && Math.max(...counts) > 1) {
    // The louder of the two that can still give one up.
    const i = counts[0] > 1 && (counts[1] === 1 || loud[0] >= loud[1]) ? 0 : 1;
    counts[i]--;
  }
  const lean = more === null ? -1 : [first, second].findIndex(f => String(f.id) === String(more));
  if (lean >= 0 && canLean(key)) {
    if (counts[1 - lean] > 1) counts[1 - lean]--;
    if (counts[0] + counts[1] < most && counts[lean] < Math.max(2, guides[lean].sprays[1])) counts[lean]++;
  }
  const part = (fragrance, i) => ({ fragrance, count: counts[i], unit: guides[i].unit, alone: guides[i].sprays });
  const said = ({ count, unit }) => `${count} ${unit}${count === 1 ? '' : 's'}`;
  const parts = [part(first, 0), part(second, 1)];
  return {
    first: parts[0],
    second: parts[1],
    where: guides[0].where,
    text: `${said(parts[0])} of ${first.name} first, then ${parts[1].unit === parts[0].unit ? parts[1].count : said(parts[1])} of ${second.name} on top.`,
  };
}

// ---------- The whole description ----------

/**
 * The pair as it's worn: `base` goes on first and `top` over it (`first`,
 * layerPair's, else the heavier), `sprays` of each (blendSprays), `frag`'s
 * `share` of the mix at those counts and the blend as one `record`. What a
 * pair is called for an occasion and where it ranks for it both read this
 * one record, so the two never disagree. `more`: blendSprays'.
 */
function wornAs(frag, other, { conditions = null, occasion = null, first = null, more = null } = {}) {
  const base = first ?? (heaviness(frag.accords) >= heaviness(other.accords) ? frag : other);
  const top = base === frag ? other : frag;
  const sprays = blendSprays(base, top, conditions, occasion, { more });
  const presence = ({ count, alone }) => count / ((alone[0] + alone[1]) / 2);
  const baseShare = mixShare([presence(sprays.first), presence(sprays.second)]);
  const share = base === frag ? baseShare : 1 - baseShare;
  return { base, top, sprays, baseShare, share, record: blendRecord(frag, other, share) };
}

// A blend's feel, strongest first: its strongest word, then each bottle's own
// (the lead's, `L`, then the other's) when the blend's doesn't speak for it (a
// rich bottle's many families each come out small beside a simple one's few,
// and it's still half of what you smell), then the next strongest, one a group.
function feelsOf(L, A, profile) {
  const feels = feelOf(profile).sort((x, y) => y.score - x.score);
  const scoreIn = new Map(feels.map(f => [f.word, f]));
  const feel = [];
  const take = f => { if (f && feel.length < FEEL_WORDS && !feel.some(x => x.group === f.group)) feel.push(f); };
  if (feels[0].score >= FEEL_MIN) take(feels[0]);
  for (const side of [L, A]) {
    const own = feelOf(side.profile).sort((x, y) => y.score - x.score).slice(0, 2);
    if (feel.length && !own.some(f => feel.some(x => x.group === f.group)) && scoreIn.get(own[0].word).score >= FEEL_OWN) take(scoreIn.get(own[0].word));
  }
  for (const f of feels) if (f.score >= FEEL_MIN && f.score >= FEEL_NEAR * feels[0].score) take(f);
  return feel.sort((x, y) => y.score - x.score);
}

/**
 * A pair in words, for `frag`'s page: what `frag` and `other` smell like
 * layered, in `conditions` (a window, for the spray counts) and for an
 * `occasion` when one is being dressed for.
 * -> { record: the blend as one engine record (blendRecord), share: frag's
 *      part of the mix, lead and accent: the bottle that carries the blend
 *      and the one that changes it, kindred: the two are much alike (said by
 *      what both bring), feel: [words], smell: the sentences,
 *      change: what `other` does to `frag` ({ more, less, text }, text ''
 *      when it changes little), wear: { opening, drydown, text }, loud:
 *      how far it carries in a word or null, for: blendFor's, sprays:
 *      blendSprays', text: the lot as one paragraph }.
 * `first` is the bottle sprayed first (layerPair's; the heavier one when not
 * given), `more` the id of the one to go heavier on (blendSprays), and `feel`
 * the word asked for (FEELS), which `change` leads with when the pair does it.
 */
export function describeBlend(frag, other, { conditions = null, occasion = null, first = null, more: leaning = null, feel: asked = null } = {}) {
  const { base, top, sprays, baseShare, share, record } = wornAs(frag, other, { conditions, occasion, first, more: leaning });
  const [a, b] = [profileOf(frag), profileOf(other)];
  const profile = mixProfiles(a.profile, b.profile, share);

  // The bottle that carries the blend: the one sprayed first, unless the
  // other is most of the mix.
  const lead = baseShare >= LEAD_MIN ? base : top, accent = lead === frag ? other : frag;
  const [L, A] = lead === frag ? [a, b] : [b, a];
  const leadShare = lead === frag ? share : 1 - share;

  const feel = feelsOf(L, A, profile);

  // Kindred bottles: what both bring, then what each adds. Others: what the
  // lead is known by, then what the accent does to it (the families it adds
  // most over the lead, by its own notes).
  let bridge = 0;
  for (const [f, part] of L.entries) bridge += Math.min(part, A.profile[f] ?? 0);
  const both = L.entries.map(([f, part]) => [f, Math.min(part, A.profile[f] ?? 0)]).filter(([, least]) => least >= SHARED_MIN)
    .sort((x, y) => y[1] - x[1]).slice(0, 2).map(([f]) => f);
  const kindred = bridge >= KINDRED && both.length > 0;
  let said;
  if (kindred) {
    const shared = new Set(both);
    const own = [[lead, signature(lead, L, 2, shared)], [accent, signature(accent, A, 2, shared)]];
    // A note both list isn't what one of them adds.
    const [first, second] = own.map(([bottle, notes]) => [bottle, notes.filter(n => !own.some(([other, theirs]) => other !== bottle && saidIn(theirs, n)))])
      .filter(([, notes]) => notes.length);
    said = `Both bring ${listOf(both.map(accordNoun))}${first ? `; ${first[0].name} adds ${listOf(first[1])}${second ? `, ${second[0].name} ${listOf(second[1])}` : ''}.` : ', and little sets them apart.'}`;
  } else {
    const brings = signature(lead, L);
    const adds = A.entries.map(([f, part]) => ({ f, by: (1 - leadShare) * part - leadShare * (L.profile[f] ?? 0), note: noteFor(A, f) }))
      .filter(x => x.by >= ADDS_MIN && !saidIn(brings, x.note ?? accordNoun(x.f))).sort((x, y) => y.by - x.by).slice(0, 2);
    const byVerb = new Map();
    for (const x of adds) {
      const verb = DOES[x.f] ?? 'adds';
      const noun = x.note ?? (DOES[x.f] && SAYS_ITSELF.has(x.f) ? null : accordNoun(x.f));
      byVerb.set(verb, [...(byVerb.get(verb) ?? []), ...(noun ? [noun] : [])]);
    }
    const does = [...byVerb].map(([verb, nouns]) => (nouns.length ? `${verb}${verb === 'adds' ? '' : ' with'} ${listOf([...new Set(nouns)])}` : verb));
    const more = does.length ? does : signature(accent, A, 2, new Set(brings.map(n => noteFamily(n)))).map(n => `adds ${n}`).slice(0, 1);
    said = !brings.length ? '' : more.length ? `${lead.name} leads with ${listOf(brings)}; ${accent.name} ${more.join(' and ')}.` : `${lead.name} leads with ${listOf(brings)}.`;
  }
  const smell = [feel.length ? `${cap(listOf(feel.map(f => f.word)))}.` : '', said].filter(Boolean).join(' ');

  // Against `frag` alone: what `other` changes.
  const alone = new Map(feelOf(a.profile).map(f => [f.word, f.score]));
  const moved = feelOf(profile).map(f => ({ ...f, by: f.score - alone.get(f.word) }));
  const more = [], lessOf = moved.filter(f => f.by <= -LESS).sort((x, y) => x.by - y.by)[0] ?? null;
  for (const f of moved.filter(f => f.by >= MORE).sort((x, y) => (y.word === asked) - (x.word === asked) || y.by - x.by)) {
    if (more.length < 2 && !more.some(x => x.group === f.group)) more.push(f);
  }
  const less = lessOf && !more.some(x => x.group === lessOf.group) ? lessOf : null;
  const change = {
    more: more.map(f => f.more),
    less: less ? [less.word] : [],
    text: more.length ? `${cap(listOf(more.map(f => f.more)))} than ${frag.name} alone${less ? `, and less ${less.word}` : ''}.`
      : less ? `Less ${less.word} than ${frag.name} alone.` : '',
  };

  const { opening, drydown } = wearOf(base, top, baseShare);
  const wearText = opening.length && drydown.length ? `Opens on ${listOf(opening)}, then dries down to ${listOf(drydown)}.`
    : drydown.length ? `Dries down to ${listOf(drydown)}.` : opening.length ? `Opens on ${listOf(opening)}.` : '';

  const loudness = performanceLevel(record, 'sillage');
  const loud = !performanceRating(record) ? null : loudness >= CARRIES ? 'Carries a long way' : loudness <= -CLOSE ? 'Stays close to the skin' : null;

  const purpose = blendFor(record, { occasion });
  return {
    record, share, lead, accent, kindred,
    feel: feel.map(f => f.word),
    smell,
    change,
    wear: { opening, drydown, text: wearText },
    loud,
    for: purpose,
    sprays,
    text: [smell, change.text, wearText, purpose.text, loud ? `${loud}.` : '', sprays.text].filter(Boolean).join(' '),
  };
}

// ---------- One bottle, in the same words ----------

// A bottle, or a pair, carries a long way from a sillage level of CARRIES
// (performanceLevel: the pool's loudest fifth; Fragrantica members call 72%
// of those loud and 2% weak) and stays close to the skin under CLOSE, the
// engine's STAYS_CLOSE (its quietest sixth, about what the Intimate style
// marks), which the spray guide and an occasion's reasons say it by too. It
// lasts for hours from a longevity level of LASTS: members praise the
// longevity of 88% of those bottles and fault it in 0.2%, as often at LASTS
// as anywhere above it and less often under it (84% a tenth of a level
// down, 80% on the half of the bottles LASTS wasn't picked on). From
// CARRIES, where it was, the word was no surer (88%, 90% on that half) and
// passed a third of them over. It fades early by weakLongevity, the bottom
// tenth, never by a level under the middle: the middle is the wardrobe's,
// and half the pool sits a third of a level under it for longevity, most of
// it bottles whose longevity members praise. His own skin's word wins.
const CARRIES = 0.35;
const CLOSE = STAYS_CLOSE;
const LASTS = 0.2;
// The notes a bottle leads with, and the ones behind them.
const LEADS = 2;
const BACKED = 2;

// The suggestion pool keeps a bottle's 8 strongest notes, a top note counting
// 0.7 of its votes in the choice, with votes in tenths of the most voted
// (scripts/decant.py top_notes). A bottle on its own is read the same way
// from any record, so the pool's row and the whole pyramid name the same notes.
const STRONGEST = 8;
const TOP_COUNTS = 0.7;

/**
 * The notes one bottle is known by, `n` at most, one a family: of its
 * STRONGEST notes, the most voted in tenths, base before heart before top
 * among equals, then as listed. One with no notes to name (entered by hand,
 * or all too generic) gives its strongest families as nouns, as `signature` does.
 */
function knownBy(frag, side, n) {
  const all = notesOf(frag).map(([tier, name, strength], i) => ({ tier, name, strength, i }));
  const kept = new Set([...all].sort((x, y) => y.strength * (y.tier === 'top' ? TOP_COUNTS : 1) - x.strength * (x.tier === 'top' ? TOP_COUNTS : 1) || x.i - y.i).slice(0, STRONGEST));
  const ranked = all.filter(x => kept.has(x))
    .map(x => ({ ...x, said: tidy(sayNote(x.name)), family: noteFamily(x.name), tenths: Math.max(Math.round(10 * x.strength), 1) }))
    .filter(x => x.family && !GENERIC_NOTE.test(x.said))
    .sort((x, y) => y.tenths - x.tenths || TIER_ORDER[x.tier] - TIER_ORDER[y.tier] || x.i - y.i);
  const out = [], used = new Set();
  for (const x of ranked) {
    if (out.length === n) break;
    if (used.has(x.family) || saidIn(out, x.said)) continue;
    used.add(x.family);
    out.push(x.said);
  }
  return ranked.length ? out : signature(frag, side, n);
}

/**
 * What a bottle smells like, in a sentence or two (describeBottle's `smell`,
 * for a card with room for no more): { feel: its feel in up to three words,
 * leads, backed: the notes it's known by, smell: "Sweet, creamy and warm.
 * Leads with vanilla and caramel, backed by butter and honey." }, '' with
 * nothing to read.
 */
export function smellOf(frag) {
  const side = profileOf(frag);
  // Its feel goes by its accords alone (the rows as ALONE sizes them for one
  // bottle), and its notes by the eight voters smell most (knownBy), so a
  // suggestion's card, made from the pool's row, and its page, made from its
  // whole record, say the same thing.
  const feels = feelOf(side.byAccord, true).sort((x, y) => y.score - x.score);
  const feel = [];
  for (const f of feels) {
    if (feel.length < FEEL_WORDS && f.score >= FEEL_MIN && f.score >= FEEL_NEAR * feels[0].score && !feel.some(x => x.group === f.group)) feel.push(f);
  }
  const known = knownBy(frag, side, LEADS + BACKED);
  const leads = known.slice(0, LEADS), backed = known.slice(LEADS);
  const said = !leads.length ? '' : `Leads with ${listOf(leads)}${backed.length ? `, backed by ${listOf(backed)}` : ''}.`;
  return { feel: feel.map(f => f.word), leads, backed, smell: [feel.length ? `${cap(listOf(feel.map(f => f.word)))}.` : '', said].filter(Boolean).join(' ') };
}

/** A bottle's feel as a few words for a tight spot ("sweet, creamy and warm"), '' with nothing to read. */
export const scentWords = frag => (Object.keys(frag.accords ?? {}).length && frag.season && frag.dayNight ? listOf(smellOf(frag).feel) : '');

/**
 * One bottle in words, as describeBlend puts a pair: what it smells like
 * (its feel, then the notes voters smell most in it, one a family), what it
 * opens on and dries down to, how far it carries, and what it's for
 * (blendFor: its occasions on the engine's scale, its seasons and its day or
 * night lean; with an `occasion`, how it does there first).
 * -> { feel: [words], leads, backed: the notes named, smell, wear: { opening,
 *      drydown, text }, loud, lasts: a few words or null, for: blendFor's,
 *      text: the lot as one paragraph }.
 * Never names a temperature. A bottle with no notes listed (entered by hand)
 * is said by its strongest families, and has no opening or drydown.
 */
export function describeBottle(frag, { occasion = null } = {}) {
  const { feel, leads, backed, smell } = smellOf(frag);

  const { opening, drydown } = wearOf(frag, frag, 1);
  const wearText = opening.length && drydown.length ? `Opens on ${listOf(opening)}, then dries down to ${listOf(drydown)}.`
    : drydown.length ? `Dries down to ${listOf(drydown)}.` : opening.length ? `Opens on ${listOf(opening)}.` : '';

  const rated = performanceRating(frag), mine = frag.personal ?? {};
  const level = key => (rated ? performanceLevel(frag, key) : 0);
  const loud = mine.sillage > 0 ? 'Projects more on you' : mine.sillage < 0 ? 'Sits closer on you'
    : level('sillage') >= CARRIES ? 'Carries a long way' : level('sillage') <= -CLOSE ? 'Stays close to the skin' : null;
  const lasts = mine.longevity > 0 ? 'Lasts longer on you' : mine.longevity < 0 ? 'Fades faster on you'
    : level('longevity') >= LASTS ? 'Lasts for hours' : weakLongevity(frag) ? 'Fades early' : null;
  // "Carries a long way and lasts for hours", "Stays close to the skin, though it lasts for hours".
  const more = phrase => /^(Projects more|Carries|Lasts)/.test(phrase);
  const carries = loud && lasts ? `${loud}${more(loud) === more(lasts) ? ' and ' : ', though it '}${lasts.charAt(0).toLowerCase()}${lasts.slice(1)}.` : loud || lasts ? `${loud ?? lasts}.` : '';

  const purpose = blendFor(frag, { occasion, noun: 'scent' });
  return {
    feel, leads, backed,
    smell,
    wear: { opening, drydown, text: wearText },
    loud, lasts, carries,
    for: purpose,
    text: [smell, wearText, carries, purpose.text].filter(Boolean).join(' '),
  };
}

/** A bottle's description as rows for a page or the terminal: [[label, text]], empty ones left out. */
export const bottleFacts = said => [
  ['Smells', said.smell],
  ['Wears', [said.wear.text, said.carries].filter(Boolean).join(' ')],
  ['For', said.for.text],
].filter(([, text]) => text);

/** describeBottle's as plain data, for the CLI's --json. */
export function wordsJSON(said) {
  const fit = f => ({ id: f.occasion.id, label: f.occasion.label, fit: Math.round(f.part * 100) / 100 });
  return {
    feel: said.feel,
    smell: said.smell,
    ...(said.wear.text && { wear: said.wear.text }),
    ...(said.carries && { carries: said.carries }),
    for: {
      text: said.for.text,
      best: said.for.best.map(fit),
      ...(said.for.avoid && { avoid: said.for.avoid.occasion.id }),
      ...(said.for.seasons && { seasons: said.for.seasons }),
      ...(said.for.time && { time: said.for.time }),
      occasions: said.for.fits.map(fit),
    },
    text: said.text,
  };
}

// ---------- Picks, with what each smells like ----------

// What a blend's fit for the occasion being dressed for moves a pair's rank
// by: 0.5 on the engine's scale is neither here nor there, a blend made for
// it gains about 0.2 and one that's wrong for it loses as much, about what
// separates a bottle's first partner from its fifth. The pairs that suit the
// occasion (SUITS) list first all the same, then the fair ones.
const OCCASION_PULL = 0.45;
// Under this fit a blend isn't one for the occasion ("Not one for the
// office"), and lists after every pair that is, as a pair off for the
// weather does.
const OCCASION_OFF = NOT_FOR;
// A bottle is in this many of a collection's best pairs at most, so one
// easy partner doesn't fill the list.
const PAIRS_EACH = 2;

const occasionOf = occasion => (typeof occasion === 'string' ? occasionById(occasion) : occasion);
// A pick for the occasion asked: its rank moved by the blend's fit there, and
// where it stands for it (0 suits it, 1 fair, 2 not one for it), in
// blendFor's own words and from the record it reads.
function forOccasion(frag, pick, occasion, conditions, more = null) {
  const { record } = wornAs(frag, pick.fragrance, { conditions, occasion, first: pick.first, more });
  const fit = occasionPart(occasionRaw(record, occasion, occasion.slot), occasion);
  const pull = OCCASION_PULL * (fit - 0.5), rank = pick.rank + pull;
  return { ...pick, rank, score: clamp(rank, 0, 1), pull, occasionFit: fit, offOccasion: fit < OCCASION_OFF, occasionTier: fit >= SUITS ? 0 : fit >= OCCASION_OFF ? 1 : 2 };
}
// Best first: pairs that suit the weather before any that don't; two scents
// before one twice (as byPick orders them); for an occasion, the pairs that
// suit it, then the fair ones, then the rest; for a feel, the ones that do
// most for it move up (`order`).
const byFit = (x, y) => x.offWeather - y.offWeather || x.tooAlike - y.tooAlike
  || (x.occasionTier ?? 0) - (y.occasionTier ?? 0) || (y.order ?? y.rank) - (x.order ?? x.rank);

// ---------- Asked for a feel ----------

// The feels people ask a blend for by name, light to rich. The rest of
// FEEL's words are close to one of these, or hardly ever a blend's.
const ASKED = ['fresh', 'bright', 'aromatic', 'floral', 'fruity', 'powdery', 'sweet', 'creamy', 'warm', 'spicy', 'woody', 'dark'];
/** What a pair can be asked to smell, light to rich: [{ id: 'fresh', more: 'fresher' }]. */
export const FEELS = Object.freeze(ASKED.map(id => Object.freeze({ id, more: FEEL.find(([word]) => word === id)[1] })));
/** A feel by its word or its comparative, in any case ("fresh", "Fresher", "more floral"), or null. */
export const feelById = text => {
  const said = String(text ?? '').trim().toLowerCase();
  return FEELS.find(f => f.id === said || f.more === said) ?? null;
};
// What the feel asked for moves a pair up the list by: its score in the
// blend, or how far the pair moves a bottle toward it, as it stands. That
// runs to about 0.3, what separates a bottle's first partner from its tenth,
// so a pair that turns it properly fresh passes one that hardly does, but not
// one that barely goes together. The pair's own score doesn't move: how well
// two bottles go together doesn't hang on what was asked.
const FEEL_PULL = 1;
const feelScore = (profile, word) => feelOf(profile).find(f => f.word === word).score;

// A bottle's partners that make it more of a feel, by MORE at least (what its
// blend's words say "fresher than X alone" from): each with `feelBy`, how far.
function towardFeel(frag, picks, word, conditions, occasion) {
  const own = profileOf(frag).profile, alone = feelScore(own, word);
  return picks.map(pick => {
    const { share } = wornAs(frag, pick.fragrance, { conditions, occasion, first: pick.first });
    const feelBy = feelScore(mixProfiles(own, profileOf(pick.fragrance).profile, share), word) - alone;
    return { ...pick, feelBy, order: pick.rank + FEEL_PULL * feelBy };
  }).filter(pick => pick.feelBy >= MORE);
}

// The pairs of a list whose own words say a feel ("Fresh, warm and spicy.").
function withFeel(rows, word, conditions, occasion) {
  return rows.map(({ base, pair }) => {
    const { base: first, top, share, baseShare } = wornAs(base, pair.fragrance, { conditions, occasion, first: pair.first });
    const [a, b] = [profileOf(base), profileOf(pair.fragrance)];
    const [L, A] = (baseShare >= LEAD_MIN ? first : top) === base ? [a, b] : [b, a];
    const said = feelsOf(L, A, mixProfiles(a.profile, b.profile, share)).find(f => f.word === word);
    return said && { base, pair: { ...pair, feelBy: said.score, order: pair.rank + FEEL_PULL * said.score } };
  }).filter(Boolean).sort((x, y) => byFit(x.pair, y.pair));
}

// ---------- Lists ----------

// The last answer: a page drawn twice asks twice.
let lastPicks = { key: [], picks: [] };

/**
 * The best partners for `frag` among `collection` (layerPicks: for the
 * weather when `conditions` are given), each with `blend`, what the pair
 * smells like and is for (describeBlend). They're chosen as this bottle's own
 * (layerPicks), then listed and scored by the pair's own standing, so a pair
 * reads the same here as when the two are asked about by name (checkPair).
 * With an `occasion` (object or id)
 * the partners are the ones whose blend suits it: the pairs that suit it
 * first, then the fair ones, then any that aren't for it (`offOccasion`),
 * each by its rank moved by the blend's fit there (`occasionFit`), and the
 * description leads with how it does. With a `feel` (a FEELS id) only the
 * partners that move `frag` that way are listed, the ones that do it most
 * moved up (`feelBy`: how far).
 */
export function blendPicks(frag, collection, limit = 3, conditions = null, { occasion = null, feel = null } = {}) {
  const asked = occasionOf(occasion);
  const key = [frag, limit, conditions, asked, feel, collection.length, ...collection];
  if (key.length === lastPicks.key.length && key.every((k, i) => k === lastPicks.key[i])) return [...lastPicks.picks];
  const asAsked = picks => {
    const dressed = asked ? picks.map(p => forOccasion(frag, p, asked, conditions)) : picks;
    return (feel ? towardFeel(frag, dressed, feel, conditions, asked) : dressed).sort(byFit);
  };
  const mine = layerPicks(frag, collection, asked || feel ? Infinity : limit, conditions);
  const all = collection.some(f => f.id === frag.id) ? collection : [...collection, frag];
  const own = asAsked(mine).slice(0, limit).map(({ fragrance }) => ownStanding(mine.find(p => p.fragrance === fragrance), layerPick(fragrance, frag, all, conditions)));
  const picks = asAsked(own).map(p => ({ ...p, blend: describeBlend(frag, p.fragrance, { conditions, occasion: asked, first: p.first, feel }) }));
  lastPicks = { key, picks };
  return [...picks];
}

// A pair's own standing, the same whichever of the two is named first: its
// two sides' ranks averaged. From one side, the partner's all-round pairing
// comes off its rank (layerPicks: which partner is this bottle's own?);
// asked of two bottles neither is the partner, so each one's counts half.
// Read from the first bottle's side alone, 198 of the wardrobe's 496 pairs
// changed their word with the order they were named in (Animal Cafe + Amber
// Empire 53%, a stretch; Amber Empire + Animal Cafe 77%, a natural pair).
function ownStanding(here, there) {
  const rank = (here.rank + there.rank) / 2;
  return { ...here, rank, score: Math.min(1, rank), pairs: here.pairs || there.pairs };
}

/**
 * Every pair of a collection at the pair's own standing (ownStanding: what
 * checkPair says of the two, so a pair listed here reads the same asked
 * about by name), best first: [{ base, pair }], from the side that ranks it
 * lower, `pair` as layerPicks gives one for `base` (its `fragrance` the
 * other bottle). A pair is here when either bottle would list the other;
 * none has its reasons or its words yet (describePair), so choosing among
 * hundreds is cheap.
 */
export function rankedPairs(collection, conditions = null, { occasion = null } = {}) {
  const asked = occasionOf(occasion);
  const sides = new Map();
  for (const f of collection) {
    for (const found of layerPicks(f, collection, Infinity, conditions, { all: true, bare: true })) {
      const key = [String(f.id), String(found.fragrance.id)].sort().join('+');
      sides.set(key, [...(sides.get(key) ?? []), { base: f, pair: found }]);
    }
  }
  const pairs = [];
  for (const [x, y = x] of sides.values()) {
    if (!x.pair.pairs && !y.pair.pairs) continue;
    const { base, pair: here } = y.pair.rank < x.pair.rank ? y : x, there = (base === x.base ? y : x).pair;
    const own = ownStanding(here, there);
    pairs.push({ base, pair: asked ? forOccasion(base, own, asked, conditions) : own });
  }
  return pairs.sort((x, y) => byFit(x.pair, y.pair));
}

/** A row of rankedPairs with its `reasons` and `blend`, what the two smell like together (describeBlend), on its pair. */
export const describePair = ({ base, pair }, conditions = null, { occasion = null } = {}) => ({
  base,
  pair: {
    ...pair,
    reasons: pair.reasons ?? layerPair(base, pair.fragrance, conditions, { common: pair.common }).reasons,
    blend: describeBlend(base, pair.fragrance, { conditions, occasion: occasionOf(occasion), first: pair.first }),
  },
});

/**
 * A collection's best pairs, best first: rankedPairs' with their words
 * (`pair.blend`), `limit` at most, no bottle in more than PAIRS_EACH of them
 * and never two that are nearly one scent twice (`tooAlike`: worn together
 * they smell like either). With a `feel` (a FEELS id), only the pairs whose
 * words say it.
 */
export function bestPairs(collection, limit = 10, conditions = null, { occasion = null, feel = null } = {}) {
  const used = new Map(), out = [], all = rankedPairs(collection, conditions, { occasion });
  for (const row of feel ? withFeel(all, feel, conditions, occasionOf(occasion)) : all) {
    const ids = [String(row.base.id), String(row.pair.fragrance.id)];
    if (row.pair.tooAlike || ids.some(id => (used.get(id) ?? 0) >= PAIRS_EACH)) continue;
    for (const id of ids) used.set(id, (used.get(id) ?? 0) + 1);
    out.push(describePair(row, conditions, { occasion }));
    if (out.length === limit) break;
  }
  return out;
}

/**
 * One pair's verdict, wherever it would rank: layerPair's score and reasons
 * for the two with the blend's description, for checking any two bottles
 * against each other ("would these layer?"). The score is the pair's own
 * (ownStanding), the same whichever of the two is `frag`; the reasons and
 * the description read from `frag`'s side. `collection` gives the notes too
 * common there to tie a pair together, and each bottle's all-round pairing.
 * `more`: the id of the one to go heavier on (blendSprays), which the words
 * and the occasion's fit read; the two's score is the same either way.
 */
export function checkPair(frag, other, conditions = null, { occasion = null, collection = null, more = null } = {}) {
  const asked = occasionOf(occasion);
  const all = [frag, other, ...(collection ?? []).filter(f => f.id !== other.id && f.id !== frag.id)];
  const pick = ownStanding(layerPick(frag, other, all, conditions), layerPick(other, frag, all, conditions));
  const scored = asked ? forOccasion(frag, pick, asked, conditions, more) : pick;
  return { ...scored, blend: describeBlend(frag, other, { conditions, occasion: asked, first: pick.first, more }) };
}

/** From this score two bottles are worth layering ("Worth trying"). */
export const WORTH_TRYING = 0.55;
const NATURAL = 0.75;
const STRETCH = 0.4;

/**
 * What a pair's score reads as, for two bottles someone asked about: what
 * holds it back first (this weather, the occasion asked for, two that are
 * nearly one scent twice, whose score says they'd blend, not that the blend
 * adds anything), else how well the two go together.
 */
export function verdictWord(pair, occasion = null) {
  if (pair.offWeather) return 'Not for this weather';
  if (pair.offOccasion && occasion) return `Not one for ${occasion.phrase}`;
  if (pair.tooAlike) return 'Too alike to add much';
  return pair.score >= NATURAL ? 'A natural pair' : pair.score >= WORTH_TRYING ? 'Worth trying' : pair.score >= STRETCH ? 'A stretch' : 'Not a natural pair';
}

// Whether a pair is worth offering with nothing said of how good it is.
const holdsUp = (pair, occasion = null) => pair.score >= WORTH_TRYING && !pair.offWeather && !(pair.offOccasion && occasion) && !pair.tooAlike;

/**
 * What a listed pair says of itself beside its score: verdictWord's words for
 * a bottle's partners or the pairs with a feel (`always`), which run further
 * down than the best; for a collection's best pairs nothing, as each is a good
 * one, save where a small collection's isn't.
 */
export const listedWord = (pair, occasion = null, always = false) => (always || !holdsUp(pair, occasion) ? verdictWord(pair, occasion) : '');

/**
 * The pairs worth layering among a few bottles packed for a trip, best
 * first, `limit` at most: [{ base, pair }] as bestPairs gives them, each
 * judged as checkPair judges it within the whole `collection` (in any
 * weather: a trip has many). A pair is one more scent from the same bag,
 * so never two that are nearly one scent twice (`tooAlike`: Rifaaqat and
 * Terra score 0.67 together, and smell like either).
 */
export function bagLayers(packed, collection, { limit = 2 } = {}) {
  const out = [];
  for (let i = 0; i < packed.length; i++) {
    for (let j = i + 1; j < packed.length; j++) {
      const pair = checkPair(packed[i], packed[j], null, { collection });
      if (holdsUp(pair)) out.push({ base: packed[i], pair });
    }
  }
  return out.sort((x, y) => y.pair.rank - x.pair.rank).slice(0, limit);
}

/** A pair in a line, for a list or the clipboard: "Cream Velvet + Liam: <what it smells like> <what it's for> <how much of each>". */
export const pairLine = ({ base, pair }) => {
  const [first, second] = pair.first.id === base.id ? [base, pair.fragrance] : [pair.fragrance, base];
  return `${first.name} + ${second.name}: ${pair.blend.smell} ${pair.blend.for.text} ${pair.blend.sprays.text}`;
};

/** A description as plain data, for the CLI's --json and the widget: no records, the two bottles by name. */
export function blendJSON(blend) {
  const fit = f => ({ id: f.occasion.id, label: f.occasion.label, fit: Math.round(f.part * 100) / 100 });
  const part = p => ({ name: p.fragrance.name, count: p.count, unit: p.unit });
  return {
    feel: blend.feel,
    smell: blend.smell,
    ...(blend.change.text && { change: blend.change.text }),
    ...(blend.wear.text && { wear: blend.wear.text }),
    ...(blend.loud && { projection: blend.loud }),
    for: {
      text: blend.for.text,
      best: blend.for.best.map(fit),
      ...(blend.for.avoid && { avoid: blend.for.avoid.occasion.id }),
      ...(blend.for.seasons && { seasons: blend.for.seasons }),
      ...(blend.for.time && { time: blend.for.time }),
      occasions: blend.for.fits.map(fit),
    },
    sprays: { first: part(blend.sprays.first), second: part(blend.sprays.second), where: blend.sprays.where, text: blend.sprays.text },
  };
}
