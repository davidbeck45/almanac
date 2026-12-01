// The wardrobe's score: one number out of 100 for how well a wardrobe does
// what it's asked to do, the five parts behind it, how it stands beside
// wardrobes of its size, and what would raise it. Pure: the first three
// parts are read off a gap context (gapContext in src/gaps.js), cell for
// cell the coverage map's own table, so the score, the map and the
// suggestions never disagree; Range reads the bottles' scent styles, and
// Rotation the wear journal (rotationPart, added by whoever has the journal:
// the pool's worker doesn't).
//
//   Weather    daily picks, in each kind of weather that comes up, by day and by night
//   Occasions  each occasion you dress for, weighed by how often you do
//   Depth      how many strong picks stand behind each situation
//   Range      how many of the scent styles the bottles show
//   Rotation   how much of the wardrobe was worn in the last 90 days
//
// A situation's credit is 1 where the best bottle you'd wear reaches what
// the best bottles out there do (the mean of the reference's top 20, the gap
// finder's target), and falls with every point it sits under that, to 0 at
// CREDIT_REACH points short. Weather and Occasions are that credit averaged
// by how often each situation comes up; Depth gives each situation
// DEPTH_STEPS by its strong picks. Text never holds a temperature.
import { MIN_WEIGHT, STRONG_PCT, GAP_HEADROOM, FILL_MARGIN, cellTitle, placeText } from './gaps.js';
import { signalsOf } from './candidates.js';
import { STYLES, styleMix } from './scent-styles.js';
import { rotationFacts } from './history.js';

// The parts, in the order shown, each with its weight in the total: what a
// wardrobe covers is most of it (3 + 3 + 2 of 10), what it spans and how
// much of it gets worn the rest. A part that can't be scored (Rotation
// without enough wears, Occasions with every one set to Never) is left out,
// and the others carry the total.
export const PARTS = [
  { id: 'weather', label: 'Weather', weight: 3 },
  { id: 'occasions', label: 'Occasions', weight: 3 },
  { id: 'depth', label: 'Depth', weight: 2 },
  { id: 'range', label: 'Range', weight: 1 },
  { id: 'rotation', label: 'Rotation', weight: 1 },
];
export const partById = id => PARTS.find(p => p.id === id) ?? null;
// The three read off the gap context: what a wardrobe covers, which the
// standing compares (COVERAGE's own weights).
const COVERAGE = ['weather', 'occasions', 'depth'];

// How far under the best out there a situation's best can sit before it
// earns nothing: twice the gap finder's GAP_HEADROOM, so a best that falls a
// gap's 6 points short earns half. In points, as the gap finder counts a
// shortfall, not as a share of how far the reference spreads there: read
// that way (from its 75th percentile up to the target), 2 points under on
// cool days, where most bottles fit, cost as much as 5 under for the office
// in the cold. Drawn at random from what members own, 1, 9 and 32 bottles
// score 11, 51 and 79 on what they cover; David's 32 score 91, Brooke's nine 32.
export const CREDIT_REACH = 2 * GAP_HEADROOM;
// A situation's depth by its strong picks (0, 1, 2, 3, 4 or more): the
// second matters most, since one bottle can't be worn every day, and four
// is the gap finder's plenty.
export const DEPTH_STEPS = [0, 0.4, 0.7, 0.85, 1];
// A score in a word, from its floor up.
export const WORDS = [[90, 'Excellent'], [75, 'Strong'], [60, 'Good'], [40, 'Fair'], [0, 'Thin']];
/** A score (0–100) in a word: "Excellent", "Strong", "Good", "Fair" or "Thin". */
export const scoreWord = n => WORDS.find(([floor]) => n >= floor)[1];

// The standing: wardrobes of the same size drawn SIMS times from the
// reference, each bottle as likely as Fragrantica members are to own it.
// Past MAX_SIM_SIZE bottles (or a reference under four times the wardrobe)
// there's no standing: a draw that size is most of what's popular.
export const SIMS = 400;
export const MAX_SIM_SIZE = 300;

// Rotation reads the last ROTATION_DAYS days, against what a wear a day of
// Now's own picks would wear in them (rotationAsked). Replayed over
// 2023–2025 in Chicago, New York, London and Houston, logging the night's
// pick each day (or the day's), that wears 19–20 of David's 32 bottles in a
// 90-day stretch (the median), 17 of 26 of them, 14–15 of 20, 13 of 16,
// 10–11 of 12, 8–9 of 9 and 5–6 of 6: about ROTATION_ROOT × the square root
// of the bottles, never more than ROTATION_SHARE of them. Two wears a day
// wear 27 of the 32. A log younger than that is asked for less, from
// ROTATION_START of it at its start (the replay wore 0.73 of its 90 days'
// bottles in the first 30 and 0.87 in 60), and none is scored before
// ROTATION_MIN_WEARS wears over ROTATION_MIN_DAYS days.
export const ROTATION_DAYS = 90;
export const ROTATION_ROOT = 3.4;
export const ROTATION_SHARE = 0.9;
export const ROTATION_START = 0.6;
export const ROTATION_MIN_WEARS = 10;
export const ROTATION_MIN_DAYS = 14;
/** How many of `n` bottles a wear a day of Now's picks would wear over a log's `age` days (up to ROTATION_DAYS). */
export const rotationAsked = (n, age = ROTATION_DAYS) => Math.min(ROTATION_SHARE * n, ROTATION_ROOT * Math.sqrt(n))
  * (ROTATION_START + (1 - ROTATION_START) * Math.min(1, age / ROTATION_DAYS));

const clamp = x => Math.max(0, Math.min(1, x));
const pct = x => `${Math.round(x * 100)}%`;
const round = (x, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
const list = (words, last = 'and') => (words.length <= 2 ? words.join(` ${last} `) : `${words.slice(0, -1).join(', ')} ${last} ${words.at(-1)}`);
const BAND_ORDER = ['cold', 'cool', 'mild', 'warm', 'hot'];
// Situations a sentence names before "and N more".
const NAMED = 2;

// ---------------------------------------------------------------- what a wardrobe covers

// Each cell that comes up, with what its credit and depth read: its weight,
// what the best bottles reach there (`target`), the strong line, and whether
// it's a daily pick's. Kept per context.
const cellsKept = new WeakMap();
function cellsOf(ctx) {
  if (cellsKept.has(ctx.cov)) return cellsKept.get(ctx.cov);
  const cells = [];
  ctx.cov.forEach((c, j) => {
    if (c.cell.weight > 0) cells.push({ j, w: c.cell.weight, target: c.target, strongAt: ctx.ref[j][STRONG_PCT], daily: c.cell.use === 'daily' });
  });
  cellsKept.set(ctx.cov, cells);
  return cells;
}
const creditOf = (target, best) => clamp(1 - (target - best) / CREDIT_REACH);

// The three coverage parts (0..1, null for one with no cell that comes up)
// of the bottles in `sources`: [[table, rows]], each table row-major with a
// column a cell, as the context's tables are.
function tally(cells, m, sources) {
  let wW = 0, wS = 0, oW = 0, oS = 0, dW = 0, dS = 0;
  for (const c of cells) {
    let best = 0, strong = 0;
    for (const [table, rows] of sources) {
      for (const i of rows) {
        const x = table[i * m + c.j];
        if (x > best) best = x;
        if (x >= c.strongAt) strong++;
      }
    }
    const credit = creditOf(c.target, best);
    if (c.daily) { wW += c.w; wS += c.w * credit; } else { oW += c.w; oS += c.w * credit; }
    dW += c.w;
    dS += c.w * DEPTH_STEPS[Math.min(DEPTH_STEPS.length - 1, strong)];
  }
  return { weather: wW ? wS / wW : null, occasions: oW ? oS / oW : null, depth: dW ? dS / dW : null };
}

// Parts ({ id: 0..1 or null }) as one number 0..1 by PARTS' weights, over
// `ids` (default every part); null when none of them is scored.
function weighed(values, ids = PARTS.map(p => p.id)) {
  let sum = 0, weight = 0;
  for (const id of ids) {
    if (values[id] == null) continue;
    sum += partById(id).weight * values[id];
    weight += partById(id).weight;
  }
  return weight ? sum / weight : null;
}

const rowsOf = n => Array.from({ length: n }, (_, i) => i);
// Where each of the pool's records sits in its table, by id: made once per pool.
const indexes = new WeakMap();
const rowIndex = records => indexes.get(records) ?? indexes.set(records, new Map(records.map((r, i) => [String(r.id), i]))).get(records);
const ownTally = ctx => tally(cellsOf(ctx), ctx.cc.cells.length, [[ctx.ownTable, rowsOf(ctx.worn.length)]]);

// A small seeded generator (mulberry32), so a wardrobe's standing is the
// same every time it's asked.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const standings = new WeakMap();
/**
 * How a wardrobe's coverage (Weather, Occasions and Depth by their weights)
 * stands beside SIMS wardrobes of its size drawn from the context's
 * reference, each bottle as likely as Fragrantica members are to own it
 * (`owners`; one nobody is known to own counts as 1): { beats (the share of
 * them it covers more than, 0..1), n (its bottles you'd wear), sims }. Null
 * with nothing to wear, past MAX_SIM_SIZE bottles, or when the reference
 * holds under four times as many. The same answer every time for one
 * context (the draws are seeded by the size).
 */
export function standingOf(ctx) {
  if (standings.has(ctx.cov)) return standings.get(ctx.cov);
  const n = ctx.worn.length, rows = ctx.rows, m = ctx.cc.cells.length;
  let out = null;
  if (n > 0 && n <= MAX_SIM_SIZE && rows.length >= n * 4) {
    const cells = cellsOf(ctx), mine = weighed(ownTally(ctx), COVERAGE);
    const cum = new Float64Array(rows.length);
    let total = 0;
    rows.forEach((i, r) => { total += Math.max(1, signalsOf(ctx.records[i]).owners ?? 0); cum[r] = total; });
    const random = seeded(0x5CE47 + n);
    const draw = () => {
      const picked = new Set();
      while (picked.size < n) {
        const x = random() * total;
        let lo = 0, hi = cum.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (cum[mid] < x) lo = mid + 1; else hi = mid;
        }
        picked.add(rows[lo]);
      }
      return [...picked];
    };
    let under = 0;
    for (let s = 0; s < SIMS; s++) if (weighed(tally(cells, m, [[ctx.table, draw()]]), COVERAGE) < mine) under++;
    out = { beats: under / SIMS, n, sims: SIMS };
  }
  standings.set(ctx.cov, out);
  return out;
}

/** A standing in a sentence: "Covers more than 96% of 32-bottle wardrobes picked from what Fragrantica members own." */
export function standingText({ beats, n }) {
  const p = Math.floor(beats * 100), who = `${n}-bottle wardrobes picked from what Fragrantica members own`;
  if (p >= 99) return `Covers more than 99% of ${who}.`;
  if (p >= 50) return `Covers more than ${p}% of ${who}.`;
  return `${100 - p}% of ${who} cover more.`;
}

// Cells as situations in words: neighbouring bands of one use and slot
// merged, most worn first. `say(use, slot, bands)` words one.
function runsOf(cells, say) {
  const sorted = [...cells].sort((a, b) => a.cell.use.localeCompare(b.cell.use) || a.cell.slot.localeCompare(b.cell.slot)
    || BAND_ORDER.indexOf(a.cell.band) - BAND_ORDER.indexOf(b.cell.band));
  const runs = [];
  for (const c of sorted) {
    const last = runs.at(-1)?.at(-1);
    if (last && last.cell.use === c.cell.use && last.cell.slot === c.cell.slot && BAND_ORDER.indexOf(last.cell.band) + 1 === BAND_ORDER.indexOf(c.cell.band)) runs.at(-1).push(c);
    else runs.push([c]);
  }
  return runs.map(run => ({ weight: run.reduce((sum, c) => sum + c.cell.weight, 0), text: say(run[0].cell.use, run[0].cell.slot, run.map(c => c.cell.band)) }))
    .sort((a, b) => b.weight - a.weight).map(r => r.text);
}
const namedRuns = (texts, last) => (texts.length > NAMED + 1 ? `${texts.slice(0, NAMED).join(', ')} and ${texts.length - NAMED} more` : list(texts, last));
// Weather in a sentence's words: "on hot nights", "by day" for every band of
// one. An occasion's situation goes after one "for": "Office on cold days".
const weatherWords = (use, slot, bands) => (bands.length === BAND_ORDER.length ? (slot === 'day' ? 'by day' : 'at night') : `on ${placeText(slot, bands)}`);
const occasionWords = (use, slot, bands) => cellTitle(use, slot, bands);

// Weather or Occasions from the coverage map's own cells: what has a strong
// pick, and where the best sits furthest under the best out there (in a
// situation that comes up, by FILL_MARGIN or more: under that a suggestion
// wouldn't count as lifting it either).
function fitPart(id, ctx, value) {
  const daily = id === 'weather', say = daily ? weatherWords : occasionWords, lead = daily ? '' : 'for ';
  const mine = ctx.cov.filter(c => c.cell.weight > 0 && (c.cell.use === 'daily') === daily);
  if (!mine.length) return { id, value: null, text: 'You dress for no occasion, so there’s nothing to score here.', weak: null, cell: null };
  if (!ctx.worn.length) return { id, value, text: 'Nothing you’d wear yet.', weak: null, cell: null };
  const total = mine.reduce((sum, c) => sum + c.cell.weight, 0);
  const strongShare = mine.reduce((sum, c) => sum + (c.strong ? c.cell.weight : 0), 0) / total;
  // Situations that come up often enough to name; all of them when none does.
  const often = mine.filter(c => c.cell.weight >= MIN_WEIGHT), named = often.length ? often : mine;
  const none = runsOf(named.filter(c => !c.strong), say);
  const what = daily ? 'A strong daily pick' : 'A strong pick';
  const whole = daily ? 'every kind of weather you get, day and night' : 'every occasion you dress for';
  const part = daily ? 'the weather you get' : 'what you dress for';
  const text = !none.length ? `${what} for ${whole}.` : `${what} for ${pct(strongShare)} of ${part}; none ${lead}${namedRuns(none, 'or')}.`;
  const worst = named.reduce((a, b) => (b.headroom > a.headroom ? b : a));
  const best = worst.top[0];
  const weak = !best || worst.headroom < FILL_MARGIN ? null
    : `Weakest ${lead}${say(worst.cell.use, worst.cell.slot, [worst.cell.band])}: your best is ${best.bottle.name} at ${pct(best.score)}, where top bottles average ${pct(worst.target)}.`;
  return { id, value, text, weak, cell: weak ? worst.cell.id : null };
}

// Depth: how much of what you wear has four strong picks, or two, and the
// situation with the fewest.
function depthPart(ctx, value) {
  const mine = ctx.cov.filter(c => c.cell.weight > 0);
  if (!mine.length || !ctx.worn.length) return { id: 'depth', value, text: 'Nothing you’d wear yet.', weak: null, cell: null };
  const total = mine.reduce((sum, c) => sum + c.cell.weight, 0);
  const share = k => mine.reduce((sum, c) => sum + (c.strong >= k ? c.cell.weight : 0), 0) / total;
  const four = share(4), two = share(2);
  const whole = x => x >= 0.995;
  const text = four >= 0.5 ? `Four or more strong picks for ${whole(four) ? 'everything' : `${pct(four)} of what`} you wear.`
    : two > 0 ? `Two or more strong picks for ${whole(two) ? 'everything' : `${pct(two)} of what`} you wear.`
      : share(1) > 0 ? 'No situation has a second strong pick yet.' : 'No strong picks yet.';
  const often = mine.filter(c => c.cell.weight >= MIN_WEIGHT), named = often.length ? often : mine;
  const thin = named.reduce((a, b) => (b.strong < a.strong || (b.strong === a.strong && b.cell.weight > a.cell.weight) ? b : a));
  const title = cellTitle(thin.cell.use, thin.cell.slot, thin.cell.band);
  const weak = thin.strong >= DEPTH_STEPS.length - 1 ? null
    : thin.strong === 0 ? `Nothing strong for ${title}.`
      : thin.strong === 1 ? `Only ${thin.top[0].bottle.name} is strong for ${title}.`
        : `Thinnest for ${title}: ${thin.strong} strong picks.`;
  return { id: 'depth', value, text, weak, cell: weak ? thin.cell.id : null };
}

// ---------------------------------------------------------------- what it spans

const SCENT_STYLES = STYLES.filter(s => s.kind === 'scent');
// A style mid-sentence: "skin scent", "chypre & mossy".
const styleWords = s => s.label.toLowerCase();

/**
 * Range: how many of the scent styles a wardrobe's bottles show (each
 * bottle's top two leans, as the style mix counts them: styleMix). `owned`:
 * every bottle switched on, liked or not, as Insights' style mix reads them.
 */
export function rangePart(owned) {
  const mix = styleMix(owned);
  const held = SCENT_STYLES.filter(s => mix.counts[s.id] > 0), missing = SCENT_STYLES.filter(s => !mix.counts[s.id]);
  const n = SCENT_STYLES.length;
  if (!owned.length) return { id: 'range', value: 0, text: 'No bottles yet.', weak: null, styles: [] };
  const text = !missing.length ? `Your bottles show every one of the ${n} scent styles.`
    : `Your ${owned.length === 1 ? 'bottle shows' : 'bottles show'} ${held.length} of the ${n} scent styles.`;
  const names = missing.map(styleWords);
  const weak = !missing.length ? null
    : `Not among them: ${names.length > NAMED + 2 ? `${names.slice(0, NAMED + 1).join(', ')} and ${names.length - NAMED - 1} more` : list(names)}.`;
  return { id: 'range', value: held.length / n, text, weak, styles: missing.map(s => s.id) };
}

// ---------------------------------------------------------------- how much of it gets worn

/**
 * Rotation: how much of a wardrobe was worn in the last ROTATION_DAYS days,
 * from the wear journal. `bottles`: the records in rotation (switched on,
 * not rated 2★ or lower); `wears`: how many wears the log holds, when
 * `history` is only part of it (a Copy for Claude's `counts`, added up).
 * -> a part ({ id, value, text, weak, idle }), `value` null (not scored)
 * before ROTATION_MIN_WEARS wears over ROTATION_MIN_DAYS days, its text
 * saying what's missing.
 */
export function rotationPart(history, bottles, todayISO, { wears = null } = {}) {
  const facts = rotationFacts(history ?? [], bottles.map(b => b.id), todayISO, ROTATION_DAYS);
  const logged = Math.max(wears ?? 0, facts.wears), n = facts.total;
  const part = { id: 'rotation', value: null, weak: null, idle: facts.idle.length };
  if (!n) return { ...part, text: 'No bottles in rotation yet.' };
  if (!logged) return { ...part, text: 'Log what you wear and this scores how much of your wardrobe gets worn.' };
  if (logged < ROTATION_MIN_WEARS) {
    const more = ROTATION_MIN_WEARS - logged;
    return { ...part, text: `Scored once you’ve logged ${ROTATION_MIN_WEARS} wears: ${more} to go.` };
  }
  if (facts.age < ROTATION_MIN_DAYS) return { ...part, text: `Scored once your journal is ${ROTATION_MIN_DAYS} days old: it’s ${facts.age}.` };
  // The yardstick, in whole bottles as the sentence says it (at least one).
  const asked = Math.max(1, Math.round(rotationAsked(n, facts.age)));
  const since = facts.span < ROTATION_DAYS ? `the ${facts.span} days since your first logged wear` : `the last ${ROTATION_DAYS} days`;
  const text = facts.worn === n ? `You wore ${n === 1 ? 'your one bottle' : n === 2 ? 'both of your bottles' : `all ${n} of your bottles`} in ${since}.`
    : `You wore ${facts.worn} of your ${n} bottles in ${since}; a wear a day of Now’s picks would wear about ${asked}.`;
  const nameOf = id => bottles.find(b => String(b.id) === id)?.name ?? 'A bottle';
  const never = facts.idle.filter(r => r.last === null), longest = facts.idle.find(r => r.last !== null);
  const weak = never.length > 1 ? `${never.length} haven’t been worn since the journal began, ${nameOf(never[0].id)} among them.`
    : never.length === 1 ? `${nameOf(never[0].id)} hasn’t been worn since the journal began.`
      : longest ? `Longest idle: ${nameOf(longest.id)}, not worn in ${longest.days} days.` : null;
  return { ...part, value: clamp(facts.worn / asked), text, weak };
}

// ---------------------------------------------------------------- the whole score

const scoreOf = value => (value == null ? null : Math.round(value * 100));

// A part as the score carries it: its label and weight, its value (0..1,
// null when it isn't scored) and that as a whole number with its word. What
// a part measures is the header's table and its own `text` ("A strong daily
// pick for every kind of weather you get…"): a line of its own restated it.
function partOut(part) {
  const { label, weight } = partById(part.id), score = scoreOf(part.value);
  const { id, value, text, weak = null, ...rest } = part;
  return { id, label, weight, value: value == null ? null : round(value), score, word: score == null ? null : scoreWord(score), text, weak, tip: null, ...rest };
}

// The total from the parts as they stand, and what the suggestions would
// make it (`lift`: the coverage parts with them owned), when that's more.
function totalled(score) {
  const values = Object.fromEntries(score.parts.map(p => [p.id, p.value]));
  const total = scoreOf(weighed(values) ?? 0);
  const lift = score.lift;
  const to = lift ? scoreOf(weighed({ ...values, ...lift.values }) ?? 0) : null;
  const after = lift && to > total ? { total: to, ids: lift.ids, names: lift.names, text: `${list(lift.names)} would take it to ${to}.` } : null;
  return { ...score, total, word: scoreWord(total), after };
}

// What would raise a part, from the report's picks: the one that does most
// in the part's weakest situation.
function pickTip(part, picks) {
  if (!part.cell) return null;
  const hits = picks.map(p => ({ p, f: p.fills?.find(f => f.cell === part.cell && f.matters) })).filter(x => x.f).sort((a, b) => b.f.to - a.f.to);
  if (!hits.length) return null;
  const { p, f } = hits[0];
  const text = part.id === 'depth' ? `${p.name} would add a strong pick there.`
    : f.first ? `${p.name} would lift it to ${pct(f.to)}.` : `${p.name} would back it up at ${pct(f.to)}.`;
  return { text, kind: 'bottle', id: String(p.id), name: p.name };
}

/**
 * A wardrobe's score from its gap context, as plain data (JSON and
 * postMessage safe). `picks`: the gap report's suggestions (gapReport's
 * `picks`), for what would raise it. Rotation comes back unscored: add the
 * journal's with withRotation.
 * -> { total (0–100), word, bottles (the ones you'd wear), parts: [{ id,
 *      label, weight, value (0..1 | null), score (0–100 | null), word,
 *      text (what it read), weak (its weakest spot, or null), tip ({ text,
 *      kind: 'bottle' | 'styles' | 'worn', id?, name?, styles? } | null),
 *      cell (the coverage map's cell `weak` is about, or null) }],
 *      standing ({ beats, n, sims, text } | null),
 *      after ({ total, ids, names, text } | null: what the picks would make it),
 *      lift (the picks' coverage, for withRotation to total again) }
 */
export function wardrobeScore(ctx, { picks = [] } = {}) {
  const own = ownTally(ctx);
  const parts = [
    fitPart('weather', ctx, own.weather),
    fitPart('occasions', ctx, own.occasions),
    depthPart(ctx, own.depth),
    rangePart(ctx.owned),
    { id: 'rotation', value: null, text: 'Log what you wear and this scores how much of your wardrobe gets worn.', weak: null, idle: 0 },
  ].map(partOut);
  for (const part of parts) {
    if (COVERAGE.includes(part.id)) part.tip = pickTip(part, picks);
    else if (part.id === 'range' && part.styles.length) {
      const first = SCENT_STYLES.filter(s => part.styles.includes(s.id)).slice(0, NAMED).map(styleWords);
      const a = /^[aeiou]/.test(first[0]) ? 'An' : 'A';
      part.tip = { text: `${a} ${first.join(' or ')} scent would add one.`, kind: 'styles', styles: part.styles };
    }
  }
  // The picks as owned: their rows of the pool's table beside the wardrobe's own.
  const index = picks.length ? rowIndex(ctx.records) : new Map();
  const found = picks.filter(p => index.has(String(p.id)));
  const lift = !found.length ? null : {
    values: Object.fromEntries(Object.entries(tally(cellsOf(ctx), ctx.cc.cells.length, [[ctx.ownTable, rowsOf(ctx.worn.length)], [ctx.table, found.map(p => index.get(String(p.id)))]]))
      .map(([id, v]) => [id, v == null ? null : round(v)])),
    ids: found.map(p => String(p.id)), names: found.map(p => p.name),
  };
  const stand = standingOf(ctx);
  return totalled({
    bottles: ctx.worn.length, parts, lift,
    standing: stand && { ...stand, beats: round(stand.beats), text: standingText(stand) },
  });
}

/**
 * A score with the journal's Rotation (rotationPart) in place of the
 * unscored one, totalled again. Its tip points at Worn when bottles sit idle.
 */
export function withRotation(score, rotation) {
  const part = partOut(rotation);
  if (rotation.value != null && rotation.weak) part.tip = { text: 'Gathering dust says when each would suit this week.', kind: 'worn' };
  return totalled({ ...score, parts: score.parts.map(p => (p.id === 'rotation' ? part : p)) });
}

/**
 * A score in a few sentences to send someone: the number and its word, each
 * part scored, and how it stands. No bottle names.
 */
export function scoreSummary(score) {
  const scored = score.parts.filter(p => p.score != null).map(p => `${p.label.toLowerCase()} ${p.score}`);
  return [
    `My fragrance wardrobe scores ${score.total} of 100 on Almanac (${score.word.toLowerCase()}): ${list(scored)}.`,
    // "It covers more than…"; a standing under half reads as its own sentence.
    !score.standing ? '' : score.standing.beats >= 0.5 ? `It ${score.standing.text.charAt(0).toLowerCase()}${score.standing.text.slice(1)}` : score.standing.text,
  ].filter(Boolean).join(' ');
}
