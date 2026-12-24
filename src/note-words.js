// What the notes library's figures say, in words: how often two notes meet,
// where a note sits and when it's worn, how its use has gone, how clearly it
// smells, and which of your bottles have it. Pure, so a note's page and the
// finder (src/views/notes/) and the terminal (--note, --goes-with) say the
// same thing of the same figure.
import { PLACES } from './note-data.js';
import { isPlural, pluralVerb, sayNote } from './layering.js';
import { plural } from './ui.js';

const joined = (parts, last) => (parts.length < 3 ? parts.join(` ${last} `) : `${parts.slice(0, -1).join(', ')} ${last} ${parts.at(-1)}`);
/** "a", "a and b", "a, b and c"; and the same with "or". */
export const andList = parts => joined(parts, 'and');
export const orList = parts => joined(parts, 'or');
/** A note's name inside a sentence: "oud", "Iso E Super", "lily of the valley". */
export const said = name => sayNote(name);
export const count = n => n.toLocaleString('en-US');
/** "12,538 perfumes" (the dataset's bottles; "bottles" are yours). */
export const perfumes = n => `${count(n)} ${n === 1 ? 'perfume' : 'perfumes'}`;

export const PLACE_NOTE = { top: 'Top note', heart: 'Heart note', base: 'Base note' };

/** The written half of a note's file, in the order a page gives it: [key, heading]. */
export const NOTE_DEPTH = [['source', 'Where it comes from'], ['molecules', 'The molecules'], ['role', 'What it does'], ['layer', 'Layering it'], ['know', 'Worth knowing']];

// ---------- How two notes get along ----------

/** What's said of one note ("warms it", "Freshen it"), said of `many`. */
export const them = (text, many = true) => (many ? text.replace(/\bit\b/g, 'them') : text);
/** What a partner does for the note down, or for `many` (goesWith's row): "darkens it"; "soften them", of Powdery notes. */
export const doesTo = ({ name, way }, many = true) => them(isPlural(name) ? pluralVerb(way.does) : way.does, many);

/** How often two notes meet beside chance, as a figure: "2.9×". */
export const timesMark = times => `${times >= 9.95 ? Math.round(times) : times.toFixed(1)}×`;
/** What that figure means, said once over a list of partners (`many`: of several notes at once). */
export const timesKey = (many = false) => `2× means perfumers put ${many ? 'it with yours' : 'the two together'} twice as often as chance would.`;
/** And in a sentence: "2.9 times as often as chance", "about as often as chance", "half as often as chance". */
export function timesWords(times) {
  if (times >= 1.95) return `${times >= 9.95 ? Math.round(times) : times.toFixed(1).replace(/\.0$/, '')} times as often as chance`;
  if (times >= 1.45) return `${times.toFixed(1)} times as often as chance`;
  if (times >= 1.12) return `a little more often than chance`;
  if (times > 0.88) return 'about as often as chance';
  if (times > 0.62) return 'less often than chance';
  if (times > 0.42) return 'about half as often as chance';
  if (times > 0.28) return 'about a third as often as chance';
  return 'hardly ever';
}

/** How often two notes meet (betweenThem's row): "5,351 perfumes have both, 1.6 times as often as chance"; of two that never do, what chance would make of them. */
export function metText({ joint, times, chance }) {
  if (joint) return `${perfumes(joint)} ${joint === 1 ? 'has' : 'have'} both, ${timesWords(times)}`;
  return times > 0.88 ? 'No perfume has both' : `No perfume has both, where chance would give ${Math.round(chance)}`;
}

/** Whether a note mixes with anything, from complements.js mixing(): a sentence, or '' for one in between. */
export const mixingLine = kind => ({
  easy: 'An easy mixer: it goes with nearly anything.', choosy: 'Choosy: it has firm favorites, and notes it hardly ever meets.',
})[kind] ?? '';

// ---------- What a note's numbers say ----------
// Each says a figure in words, from where it stands among the library's
// notes: past the outer quarter or tenth of them it's worth a word, in
// between it's like the rest. '' when too few perfumes say.

const sum = xs => xs.reduce((a, b) => a + b, 0);
/** Counts as shares of their total. */
export const sharesOf = xs => xs.map(x => (sum(xs) ? x / sum(xs) : 0));

/** A share as a percent: "12%", "0.5%", "under 0.1%". */
export function percent(x) {
  const p = 100 * x;
  if (p >= 9.5) return `${Math.round(p)}%`;
  return p < 0.1 ? 'under 0.1%' : `${p.toFixed(1).replace(/\.0$/, '')}%`;
}

const PLACED = 20;
/** Whether enough perfumes give the note a place to say where it sits (tiers: [top, heart, base]). */
export const isPlaced = tiers => sum(tiers) >= PLACED;
/** Where it sits, from the perfumes that say (tiers: [top, heart, base]). */
export function placeText(tiers) {
  if (!isPlaced(tiers)) return '';
  const shares = sharesOf(tiers), [first, second, last] = [0, 1, 2].sort((i, j) => shares[j] - shares[i]);
  if (shares[first] >= 0.8) return `Nearly always a ${PLACES[first]} note.`;
  if (shares[first] >= 0.6) return `Mostly a ${PLACES[first]} note.`;
  if (shares[last] <= 0.2) return `A ${PLACES[first]} or a ${PLACES[second]} note, seldom a ${PLACES[last]} one.`;
  return 'At home anywhere, from the first spray to the end of the day.';
}

/** A file's season shares, in order. */
export const SEASON_KEYS = Object.freeze(['winter', 'spring', 'summer', 'fall']);
// A note is a season's from this much over the season's usual share of votes:
// 87 of the 308 read as winter's, 57 spring's, 99 summer's, 78 fall's.
export const SEASON_LEAN = 1.17;
const LATE = 0.46, EARLY = 0.29; // night shares: the outer quarter and tenth of the notes
/** When it's worn: its seasons' and night's shares of votes beside every perfume's. */
export function seasonText({ season, night }, totals) {
  if (!season) return '';
  const lean = season.map((x, i) => x / totals.season[i]);
  const best = [0, 1, 2, 3].filter(i => lean[i] >= SEASON_LEAN).sort((i, j) => lean[j] - lean[i]).slice(0, 2).sort((i, j) => i - j);
  // Fall before winter, as people say it.
  const names = (best.join() === '0,3' ? [3, 0] : best).map(i => SEASON_KEYS[i]);
  const most = lean.indexOf(Math.max(...lean));
  const when = names.length ? `At its best in ${andList(names)}` : lean[most] >= 1.08 ? `Worn all year, a little more in ${SEASON_KEYS[most]}` : 'Worn all year';
  return `${when}${night >= LATE ? ', and after dark more than most' : night <= EARLY ? ', and by day' : ''}.`;
}

/** Who the perfumes with it are sold to: [women, everyone, men] beside every perfume's. */
export function soldText(gender, totals) {
  const lean = sharesOf(gender).map((x, i) => x / sharesOf(totals.gender)[i]);
  if (lean[2] >= 1.35 && lean[0] <= 1) return 'Turns up most in men’s scents.';
  if (lean[0] >= 1.35 && lean[2] <= 1) return 'Turns up most in women’s scents.';
  if (lean[1] >= 1.2) return 'Mostly in scents sold to everyone.';
  return 'In scents for women, for men and for everyone.';
}

const DECADES = ['before 1970', 'in the 1970s', 'in the 1980s', 'in the 1990s', 'in the 2000s', 'in the 2010s', 'since 2020'];
const DATED = 8; // perfumes in a decade, before its share is anything to go by
/**
 * How its use has gone: the share of each decade's perfumes that list it. The
 * words go by that share over how many notes a perfume of the decade lists
 * (`totals.listed`), or everything would read as past its peak.
 */
export function yearsText(decades, totals) {
  const shares = decades.map((n, i) => n / totals.decades[i]), rates = shares.map((x, i) => x / totals.listed[i]);
  const told = [0, 1, 2, 3, 4, 5, 6].filter(i => decades[i] >= DATED);
  if (!told.includes(6)) return `Rare: ${plural(sum(decades), 'perfume')} in all these years.`;
  if (!told.includes(4) && !told.some(i => i < 4)) return `Hardly listed before the 2010s: in ${percent(shares[6])} of perfumes since 2020.`;
  const peak = told.reduce((a, b) => (rates[b] > rates[a] ? b : a)), fall = rates[peak] / rates[6];
  const then = i => `in ${percent(shares[i])} of perfumes ${DECADES[i]}`;
  if (fall >= 2) return `Once far more common: ${then(peak)}, ${percent(shares[6])} since 2020.`;
  if (fall >= 1.3) return `A little past its peak: ${then(peak)}, ${percent(shares[6])} since 2020.`;
  // Against the 1990s where it was used enough to say, else the 2000s.
  const from = told.includes(3) ? 3 : 4;
  if (told.includes(from) && rates[6] >= 1.6 * rates[from]) return `On the rise: ${then(6)}, up from ${percent(shares[from])} ${DECADES[from]}.`;
  return peak === 6 ? `As common now as it has ever been: ${then(6)}.` : `Much the same for decades: ${then(6)}.`;
}

const JUDGED = 30;
/** How clearly it smells: in how many of the perfumes that list it voters pick it out, and how many it leads. */
export function clearText({ voted, felt, leads }) {
  if (voted < JUDGED) return '';
  const plain = felt / voted;
  return `${plain >= 0.69 ? 'Hard to miss: voters' : plain <= 0.44 ? 'Easy to miss: voters' : 'Voters'} smell it plainly in ${percent(plain)} of the perfumes that list it, and it leads ${percent(leads / voted)} of them.`;
}

/** How perfumes wear where it stands out ([longevity of 5, sillage of 4] beside every perfume's), and how they rate. */
export function wearText({ lasting, rating }) {
  const parts = [];
  if (lasting) {
    const [long, far] = lasting;
    const lasts = long >= 3.37 ? 'last longer than most' : long <= 3.08 ? 'fade sooner than most' : '';
    const carries = far >= 2.38 ? 'carry further' : far <= 2.2 ? 'stay closer to the skin' : '';
    parts.push(`Perfumes where it stands out ${lasts && carries ? `${lasts} and ${carries}` : lasts ? `${lasts}, and carry about as far` : `last about as long as most, and ${carries || 'carry about as far'}`}.`);
  }
  if (Math.abs(rating) >= 0.03) parts.push(`${parts.length ? 'They’re' : 'Perfumes with it are'} rated a shade ${rating > 0 ? 'above' : 'below'} others of their day.`);
  return parts.join(' ');
}

/** What the perfumes it stands out in smell of, from their accords ([[accord, strength]], strongest first). */
export const partOfText = accords => (accords.length ? `Where it stands out, the whole perfume mostly smells ${andList(accords.slice(0, 3).map(([accord]) => accord.toLowerCase()))}.` : '');

// ---------- Your bottles ----------

const STRENGTH = [[0.9, 'It leads here'], [0.5, 'Easy to pick out'], [0.25, 'In the mix'], [0, 'Listed, but few smell it']];
/** How much of a bottle a note is, in words. */
export const strengthWord = share => STRENGTH.find(([from]) => share >= from)[1];

/**
 * How many of your bottles have the notes: "12 of your 33 bottles have
 * vanilla, and it leads in 3." `found`: complements.js bottlesWith's for one
 * note, holdingAll's for several; `total`: how many bottles there are;
 * `names`: the notes', as a sentence says them; `off`: how many switched-off
 * bottles have the one note.
 */
export function yoursText(found, total, names, off = 0) {
  const who = andList(names), many = names.length > 1, both = names.length === 2 ? 'both' : 'all of them', n = found.length;
  if (!n && !many && off) return `Only ${off === 1 ? 'a bottle' : 'bottles'} you’ve switched off ${off === 1 ? 'has' : 'have'} ${who}.`;
  if (!n) {
    const nobody = total === 1 ? 'Your bottle doesn’t have' : total === 2 ? 'Neither of your bottles has' : `None of your ${total} bottles has`;
    return `${nobody} ${many ? `${both} to speak of` : who}.`;
  }
  const some = total === 1 ? 'Your bottle has' : n < total ? `${n} of your ${total} bottles ${n === 1 ? 'has' : 'have'}`
    : total === 2 ? 'Both your bottles have' : `All ${total} of your bottles have`;
  if (many) return `${some} ${both} already.`;
  const leads = found.filter(b => b.share >= 0.9).length;
  const where = n === 1 ? 'there' : leads < n ? `in ${leads}` : n === 2 ? 'in both' : 'in every one';
  return `${some} ${who}${leads ? `, and it leads ${where}` : ''}.`;
}

/** Who brings what to a pair layered for its notes (layersFor's `brings`): "Animal Cafe brings the coffee and vanilla, Sticky Fingers the rum." */
export function bringsText(brings) {
  const by = new Map();
  for (const { frag, name } of brings) by.set(frag, [...(by.get(frag) ?? []), said(name)]);
  return `${[...by].map(([frag, names], i) => `${frag.name} ${i ? '' : 'brings '}the ${andList(names)}`).join(', ')}.`;
}
