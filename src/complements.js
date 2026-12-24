// What goes with a note, or with a few put down together: the engine behind
// Notes › Pairings, the Goes with part of a note's page (src/views/notes/)
// and the terminal's --goes-with. Pure: the notes' files and their index
// come in as arguments (src/note-data.js loads them).
//
// A bond between two notes is how many bottles list both, beside how many
// would by chance (`times`), counted by scripts/notes.mjs over the
// dataset's 137,000 pyramids. Its `strength` weighs that by how many bottles
// say it (a normalized pointwise mutual information: ln(times) over how rare
// the pair is), so rum with vanilla in 1,271 bottles outranks amaretto with
// vanilla in 79 at the same 1.6 times. Notes put down together are asked for
// by the plain mean of their strengths: on 260 real pairs of notes that
// orders what perfumers add to both at a rank correlation of 0.76, better
// than any rule that goes by the weaker bond (0.67) or the stronger (0.65).
// A note that seldom meets one of them (under SELDOM) isn't offered all the
// same: it costs nothing (0.74), and "goes with both" stays true.
import { materialById } from './note-names.js';
import { profileOf } from './layering.js';

/** At most this many notes are put down at once: past it nearly nothing goes with all of them. */
export const MOST_NOTES = 4;
/** Bottles added to both sides of a bond as it's counted (scripts/notes.mjs), so a pair met five times can't read as one. */
export const SHRINK = 20;

const SELDOM = 0.8;
// A partner has to share this many bottles, and meet this much more often
// than chance, to be offered.
const MET = 5;
const OFTEN = 1.1;
// Notes that stand in for one another across shelves: a perfumer uses one or
// another, so their rarely meeting says nothing about how they smell together.
const LOOK_ALIKES = [new Set(['amber', 'ambergris', 'ambroxan', 'amberwood'])];
const alike = (a, b) => LOOK_ALIKES.some(set => set.has(a) && set.has(b));
// The best partners lead with one of each of these, not two of a kind, and
// with none that shares under LEAD of the rarest chosen note's bottles
// (spikenard, 81 of oud's 12,538): those still show under what they do.
const TWINS = new Map([['incense', 'frankincense'], ['musk', 'white-musk'], ['green-tea', 'black-tea', 'tea'], ['civet', 'castoreum', 'hyraceum'], ['orange', 'blood-orange', 'mandarin', 'bitter-orange'],
  ['sage', 'clary-sage'], ['cream', 'milk', 'custard'], ['pepper', 'sichuan-pepper'], ['leather', 'suede'], ['sugar', 'cotton-candy', 'candy']].flatMap(set => set.map(id => [id, set[0]])));
const LEAD = 0.01;

/**
 * What a note does to the ones it joins, a section each in the finder:
 * { id, label: said as advice, does: said of a note ("Rum warms it"), why }.
 */
export const WAYS = Object.freeze([
  ['brighten', 'Brighten it', 'brightens it', 'Citrus lifts the opening, and is the first to fade.'],
  ['freshen', 'Freshen it', 'freshens it', 'Leaves, herbs and sea air open it up.'],
  ['juice', 'Make it juicier', 'makes it juicier', 'Fruit rounds it and adds a little sugar.'],
  ['bloom', 'Give it petals', 'gives it petals', 'Flowers fill the middle once the opening settles.'],
  ['spice', 'Spice it up', 'spices it up', 'Spices wake it up, warm or cool.'],
  ['sweeten', 'Sweeten it', 'sweetens it', 'Sugar, vanilla and nuts turn it toward dessert.'],
  ['soften', 'Soften it', 'softens it', 'Musk, powder and cream take the edges off.'],
  ['warm', 'Warm it', 'warms it', 'Resins, amber and spirits give it a glow that lasts.'],
  ['ground', 'Ground it', 'grounds it', 'Woods, moss and roots give it something dry to stand on.'],
  ['darken', 'Darken it', 'darkens it', 'Oud, leather, smoke and coffee take it into the evening.'],
].map(([id, label, does, why]) => Object.freeze({ id, label, does, why })));
const wayById = new Map(WAYS.map(way => [way.id, way]));

// A shelf's notes mostly do one thing; these do another.
const SHELF_WAY = {
  citrus: 'brighten', fruit: 'juice', white: 'bloom', flower: 'bloom', green: 'freshen', herb: 'freshen', spice: 'spice', sweet: 'sweeten',
  drink: 'warm', wood: 'ground', earth: 'ground', resin: 'warm', dark: 'darken', musk: 'soften', water: 'freshen', effect: 'soften',
};
const OWN_WAY = {
  brighten: ['aldehydes', 'champagne'],
  freshen: ['juniper', 'fir', 'pine', 'cypress', 'soap', 'steam', 'cotton-and-linen', 'metallic-notes', 'gin', 'cocktails'],
  juice: ['sorbet'],
  sweeten: ['dates', 'dried-fruits'],
  spice: ['davana'],
  soften: ['iris', 'heliotrope', 'coconut', 'milk', 'cream', 'butter', 'rice', 'massoia'],
  warm: ['hay', 'immortelle', 'solar-notes', 'sand'],
  ground: ['paper', 'dust'],
  darken: ['coffee', 'civet', 'castoreum', 'hyraceum', 'costus', 'animal-notes', 'ink', 'rubber-and-tar', 'cannabis'],
};
const wayOfNote = new Map(Object.entries(OWN_WAY).flatMap(([way, ids]) => ids.map(id => [id, way])));

/** What a note does for the ones it joins (WAYS). */
export const wayOf = id => wayById.get(wayOfNote.get(id) ?? SHELF_WAY[materialById(id)?.group]) ?? null;

// ---------- Bonds ----------

const kept = new WeakMap();
/**
 * A note's bonds by the other note's id: Map(id -> { id, joint: bottles with
 * both, times: over how many would by chance, strength }). One missing here
 * never meets it (bondWith).
 */
export function bondsOf(note, index) {
  if (!kept.has(note)) {
    const all = index.totals.bottles;
    kept.set(note, new Map(note.with.map(([id, joint, lift]) => {
      const times = lift / 100;
      return [id, { id, joint, times, strength: Math.log(times) / -Math.log(Math.max(joint, 1) / all) }];
    })));
  }
  return kept.get(note);
}

// A note's bond with any other. Two that no bottle lists together are judged
// by how many would by chance, from how much each is used: iris and pumpkin
// would 16 times, so they stay apart; two rare ones wouldn't once, which says
// nothing.
function bondWith(note, id, index) {
  const met = bondsOf(note, index).get(id);
  if (met) return met;
  const all = index.totals.bottles, chance = note.n * index.byId.get(id).n / all, times = SHRINK / (chance + SHRINK);
  return { id, joint: 0, times, strength: Math.log(times) / Math.log(all), chance };
}

/** How two notes get along, in a word or two, by how often they meet beside chance. */
export function bondWord(times) {
  if (times >= 2.5) return 'Made for each other';
  if (times >= 1.5) return 'Good friends';
  if (times >= 1.12) return 'They get along';
  if (times > 0.88) return 'Neither here nor there';
  if (times > 0.62) return 'Seldom together';
  return 'Rarely together';
}

/**
 * Each two of the notes put down, best first: [{ a, b: their rows in the
 * index, joint, times, word, chance: for two that never meet, how many bottles
 * would have both by chance }].
 */
export function betweenThem(chosen, index) {
  const out = [];
  chosen.forEach((a, i) => chosen.slice(i + 1).forEach(b => {
    const { joint, times, chance } = bondWith(a, b.id, index), word = bondWord(times);
    out.push({ a: index.byId.get(a.id), b: index.byId.get(b.id), joint, times, word: !joint && times > 0.88 ? 'Too rare to say' : word, ...(!joint && { chance }) });
  }));
  return out.sort((x, y) => y.times - x.times);
}

// ---------- What goes with them ----------

/**
 * What goes with the notes put down (their files, `chosen`):
 * { best: the strongest partners, at most two a shelf, ways: [{ ...a WAY,
 *   picks }] each thing you could do to them with the notes that do it best,
 *   in WAYS' order, seldom: [WAY] the ones perfumers seldom do to them (never
 *   their own shelf's: a lemon is bright already), all:
 *   every note of another shelf that goes with them, strongest first, own:
 *   the ones of their own shelf when they all come from one, rare: the notes
 *   that meet them least }.
 * A pick is a note's row in the index with `way`, `strength`, `times` (the
 * geometric mean of its bonds'), `joint` (the fewest bottles it shares with
 * one of them) and `bonds`: [{ id, name, joint, times }] with each one put
 * down. General notes ("woods") are never offered.
 */
export function goesWith(chosen, index, { best = 8, each = 5, rare = 6 } = {}) {
  if (!chosen.length) return { best: [], ways: [], seldom: [], all: [], own: [], rare: [] };
  const ids = new Set(chosen.map(note => note.id)), shelves = new Set(chosen.map(note => materialById(note.id).group));
  const shelf = shelves.size === 1 ? [...shelves][0] : null;
  const rows = index.notes.filter(row => !row.general && !ids.has(row.id)).map(row => {
    const bonds = chosen.map(note => {
      const { joint, times, strength } = bondWith(note, row.id, index);
      return { id: note.id, name: materialById(note.id).name, joint, times, strength };
    });
    const mean = read => bonds.reduce((sum, bond) => sum + read(bond), 0) / bonds.length;
    return {
      ...row, way: wayOf(row.id), bonds, strength: mean(b => b.strength), times: Math.exp(mean(b => Math.log(b.times))),
      joint: Math.min(...bonds.map(b => b.joint)), least: Math.min(...bonds.map(b => b.times)), most: Math.max(...bonds.map(b => b.times)),
    };
  }).sort((x, y) => y.strength - x.strength || y.n - x.n);

  const goes = rows.filter(row => row.joint >= MET && row.times >= OFTEN && row.least >= SELDOM);
  const own = goes.filter(row => row.group === shelf), all = goes.filter(row => row.group !== shelf);
  const top = [], used = new Map(), least = LEAD * Math.min(...chosen.map(note => note.n));
  for (const row of all) {
    if (top.length === best) break;
    const kind = TWINS.get(row.id) ?? row.id;
    if (row.joint < least || used.has(kind) || (used.get(row.group) ?? 0) >= 2) continue;
    used.set(kind, 1).set(row.group, (used.get(row.group) ?? 0) + 1);
    top.push(row);
  }
  const ways = WAYS.map(way => ({ ...way, picks: all.filter(row => row.way.id === way.id).slice(0, each) }));
  return {
    best: top,
    ways: ways.filter(way => way.picks.length),
    // Only where the notes that would do it are used enough to say so.
    seldom: ways.filter(way => way.id !== SHELF_WAY[shelf] && !way.picks.length && rows.some(row => row.way.id === way.id && row.group !== shelf && row.times <= SELDOM))
      .map(way => wayById.get(way.id)),
    all,
    own,
    rare: rows.filter(row => row.group !== shelf && row.most <= SELDOM && !chosen.some(note => alike(note.id, row.id))).reverse().slice(0, rare),
  };
}

/**
 * The notes put down as a pyramid: [{ at: 'top' | 'heart' | 'base', notes:
 * their rows, add: for a part with none of them, the two that go with them
 *   best there }]. `goes` is goesWith's.
 */
export function pyramidOf(chosen, goes, index) {
  const rows = chosen.map(note => index.byId.get(note.id));
  return ['top', 'heart', 'base'].map(at => {
    const notes = rows.filter(row => row.at === at);
    return { at, notes, add: notes.length ? [] : [...goes.all, ...goes.own].filter(row => row.at === at).slice(0, 2) };
  });
}

// How far a note's bonds stray from chance, each partner counting by how
// often it would come up (COMMON at most, or musk and vanilla would decide
// it): sandalwood 0.13, bergamot 0.23, the median note 0.30, oud 0.41, cream
// 0.55. Under MIXERS notes don't mind what they're put with; from CHOOSY
// they have favorites, and notes they hardly meet.
const COMMON = 400;
const MIXERS = 0.24;
const CHOOSY = 0.38;
const USED = 1000;

/** Whether a note mixes with anything ('easy') or keeps to its favorites ('choosy'), or null for one in between or too rare to say. */
export function mixing(note, index) {
  if (note.n < USED || materialById(note.id).general) return null;
  let weight = 0, spread = 0;
  for (const { id, joint, times } of bondsOf(note, index).values()) {
    const other = materialById(id);
    if (other.general || other.group === note.group) continue;
    const w = Math.min(joint / times, COMMON);
    weight += w;
    spread += w * Math.log(times) ** 2;
  }
  const far = Math.sqrt(spread / weight);
  return far <= MIXERS ? 'easy' : far >= CHOOSY ? 'choosy' : null;
}

// ---------- Bottles that hold them ----------

// A note counts as one a bottle has from this share of its strongest note's
// votes: under it, it's listed but voters don't pick it out. One nobody voted
// on is taken as half as strong.
const PICKED_OUT = 0.25;
const UNVOTED = 0.5;

/** How much of a bottle a note is, 0..1 of its strongest by voters (0.5 where nobody voted), 0 when it isn't listed. */
export function shareOf(frag, id) {
  const found = profileOf(frag).materials.find(m => m.id === id);
  return found ? found.votes ?? UNVOTED : 0;
}

/** The bottles that list a note, the ones it leads first: [{ frag, share, note: as that bottle lists it }]. */
export const bottlesWith = (bottles, id) => bottles.flatMap(frag => {
  const found = profileOf(frag).materials.find(m => m.id === id);
  return found ? [{ frag, share: found.votes ?? UNVOTED, note: found.note }] : [];
}).sort((x, y) => y.share - x.share);

/** How many of the bottles list each note: Map(id -> count), for the library's rows. */
export function noteCounts(bottles) {
  const counts = new Map();
  for (const frag of bottles) for (const { id } of profileOf(frag).materials) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

/** The bottles where voters pick out every one of the notes, the ones that hold them most evenly first: [{ frag, share }]. */
export const holdingAll = (bottles, ids) => bottles.map(frag => ({ frag, shares: ids.map(id => shareOf(frag, id)) }))
  .filter(({ shares }) => shares.every(share => share >= PICKED_OUT))
  .map(({ frag, shares }) => ({ frag, share: shares.reduce((p, s) => p * s, 1) ** (1 / shares.length) }))
  .sort((x, y) => y.share - x.share);

// A pair is offered for the notes from this score, by how it layers (its own
// score, src/blend.js) and how well the two bring the notes.
const LAYERS = 0.45;
const BY_NOTES = 0.45;
// A partner from the note's own shelf (caramel for vanilla) adds more of the
// same, so it counts for this much of one from another.
const OWN_SHELF = 0.5;

/**
 * Pairs of bottles to layer for the notes put down, best first: for several,
 * the two that bring them all between them, neither alone; for one, a bottle
 * that has it with one that has a note it goes with (`goes`, goesWith's).
 * `pairs` are the wardrobe's, as rankedPairs gives them (src/blend.js).
 * -> [{ base, pair, brings: [{ id, name, frag, share }], score }], no bottle
 * in more than two. A pair that's off for the weather comes after the rest.
 */
export function layersFor(chosen, goes, pairs, { limit = 3 } = {}) {
  const ids = chosen.map(note => note.id), found = [];
  const named = (id, frag, share) => ({ id, name: materialById(id).name, frag, share });
  for (const { base, pair } of pairs) {
    if (pair.score < LAYERS || pair.tooAlike) continue;
    const two = [base, pair.fragrance];
    let brings = null, held = 0;
    if (ids.length > 1) {
      const from = ids.map(id => two.map(frag => named(id, frag, shareOf(frag, id))).sort((x, y) => y.share - x.share)[0]);
      const both = new Set(from.map(b => b.frag));
      if (both.size < 2 || from.some(b => b.share < PICKED_OUT)) continue;
      brings = from;
      held = from.reduce((p, b) => p * b.share, 1) ** (1 / from.length);
    } else {
      const partners = [...goes.all.map(row => [row, 1]), ...goes.own.map(row => [row, OWN_SHELF])];
      const best = Math.max(...partners.map(([row, counts]) => counts * row.strength), 0) || 1;
      for (const [has, other] of [two, [...two].reverse()]) {
        const share = shareOf(has, ids[0]);
        if (share < PICKED_OUT) continue;
        for (const [partner, counts] of partners) {
          const theirs = shareOf(other, partner.id);
          if (theirs < PICKED_OUT) continue;
          const worth = share * theirs * Math.sqrt(Math.min(1, counts * partner.strength / best));
          if (worth > held) {
            held = worth;
            brings = [named(ids[0], has, share), named(partner.id, other, theirs)];
          }
        }
      }
    }
    if (brings) found.push({ base, pair, brings, score: (1 - BY_NOTES) * pair.score + BY_NOTES * held });
  }
  const used = new Map(), out = [];
  for (const row of found.sort((x, y) => x.pair.offWeather - y.pair.offWeather || y.score - x.score)) {
    const two = [row.base.id, row.pair.fragrance.id].map(String);
    if (two.some(id => (used.get(id) ?? 0) >= 2)) continue;
    for (const id of two) used.set(id, (used.get(id) ?? 0) + 1);
    out.push(row);
    if (out.length === limit) break;
  }
  return out;
}
