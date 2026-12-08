#!/usr/bin/env node
// Check the occasion fits against what Fragrantica members say a bottle is
// for. data/fragrantica/occasion-labels.json (python3 scripts/decant.py
// labels) holds, for each occasion, the bottles whose members' summary calls
// them good for it ("Safe for office and school wear", "Perfect for beach
// vacations") and the ones it calls wrong for it ("Too heavy for gym
// environments"). For every occasion this prints how often its fit ranks a
// bottle called good for it over another (the AUC: 0.5 is a coin, 1 always),
// both against the bottles called wrong for it, where there are 50 or more,
// and against every other bottle with a summary, for the accords' fit alone
// and for the whole raw fit (accords, performance wish, night lean). A
// specific occasion (the gym, a wedding) also says what the best of the broad
// ones scores on its labels: what the preset adds.
//   node scripts/check-occasions.mjs            the table
//   node scripts/check-occasions.mjs --fit gym  what the labels alone would make its profile:
//                                               a regularized logistic fit on accord shares, loudness,
//                                               lastingness and night share (--vs con: against the
//                                               bottles called wrong for it; --l2 0.005), with its
//                                               held-out AUC, the ceiling a profile can reach
//   node scripts/check-occasions.mjs --json
// Members rarely name an interview or a flight, so those two are checked
// against what a seat neighbour would say (LABELS). The labels are evidence,
// not a target: a profile fitted to them learns their wording (coconut for
// the outdoors, from "beach vibe"), so set profiles by hand and read the fit
// as a hint. Rerun after changing a profile or a performance wish;
// test/occasions.test.js holds each occasion to a floor.
import { readdirSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fromFragrantica } from '../src/fragrantica.js';
import { occasionRaw, accordFit, performanceLevel, steadyShares } from '../src/engine.js';
import { OCCASIONS, BROAD_OCCASIONS, findOccasion } from '../src/occasions.js';

// Fewer bottles called wrong for an occasion than this say too little to rank
// against (the beach's 46 are mostly bottles named for the sea that members
// call "not a typical beach scent": near misses, not wrong for it).
export const MIN_AGAINST = 50;

const union = (...sets) => new Set(sets.flatMap(s => [...s]));
const both = (a, b) => new Set([...a].filter(x => b.has(x)));
const less = (a, ...others) => new Set([...a].filter(x => !others.some(o => o.has(x))));

// An occasion's labels where they aren't the set of its own name: an
// interview's are the bottles called both good for the office and
// inoffensive, beside the ones called wrong for work, overpowering or
// divisive; a flight's the inoffensive ones nobody calls overpowering or
// divisive and the ones called safe for close quarters, beside the
// overpowering ones and the ones called wrong for work or close quarters.
const LABELS = {
  interview: s => ({ pro: both(s.office.pro, s.safe.pro), con: less(union(s.office.con, s.divisive.pro, s.loud.pro), s.office.pro) }),
  flight: s => ({ pro: union(less(s.safe.pro, s.loud.pro, s.divisive.pro), s.close.pro), con: union(less(s.loud.pro, s.safe.pro), s.close.con, s.office.con) }),
};

/** -> { records: Map(id -> engine record) for every bottle with a summary, sets: { key: { pro, con } } as Sets of ids }. */
export function loadLabelled() {
  const file = JSON.parse(readFileSync(new URL('../data/fragrantica/occasion-labels.json', import.meta.url), 'utf8'));
  const want = new Set(file.bottles.map(String));
  const dir = new URL('../data/fragrantica/r/', import.meta.url);
  const records = new Map();
  for (const name of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    for (const [id, row] of Object.entries(JSON.parse(readFileSync(new URL(name, dir), 'utf8')))) {
      if (want.has(id)) records.set(id, fromFragrantica(id, row));
    }
  }
  const sets = Object.fromEntries(Object.entries(file.sets).map(([key, { pro, con }]) => [key, { pro: new Set(pro.map(String)), con: new Set(con.map(String)) }]));
  return { records, sets };
}

/** The labelled bottles for an occasion id: { pro, con, rest }, arrays of ids; a bottle called both is neither. */
export function labelsFor(id, { records, sets }) {
  const { pro, con } = LABELS[id]?.(sets) ?? sets[id] ?? { pro: new Set(), con: new Set() };
  const ids = [...records.keys()];
  return {
    pro: ids.filter(x => pro.has(x) && !con.has(x)),
    con: ids.filter(x => con.has(x) && !pro.has(x)),
    rest: ids.filter(x => !pro.has(x) && !con.has(x)),
  };
}

/** How often a score from `pos` is over one from `neg` (ties count half). */
export function auc(pos, neg) {
  const all = [...pos.map(v => [v, 1]), ...neg.map(v => [v, 0])].sort((a, b) => a[0] - b[0]);
  let ranks = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j < all.length && all[j][0] === all[i][0]) j++;
    for (let k = i; k < j; k++) if (all[k][1]) ranks += (i + j + 1) / 2;
    i = j;
  }
  return (ranks - pos.length * (pos.length + 1) / 2) / (pos.length * neg.length);
}

const whole = (frag, occasion) => occasionRaw(frag, occasion, occasion.slot);

/**
 * How well `occasion`'s fit ranks the bottles called good for something
 * (`sets`: labelsFor's { pro, con, rest }) over the rest: { rest, con }, the
 * AUC against the other bottles with a summary and against the ones called
 * wrong for it (null under MIN_AGAINST of them, or with nothing called good).
 * `score` is the whole raw fit in the occasion's own slot unless given.
 */
export function agreement(occasion, sets, { records }, score = whole) {
  const of = ids => ids.map(id => score(records.get(id), occasion));
  const good = of(sets.pro);
  return {
    rest: good.length ? auc(good, of(sets.rest)) : null,
    con: good.length && sets.con.length >= MIN_AGAINST ? auc(good, of(sets.con)) : null,
  };
}

/**
 * Every occasion's agreement with its labels:
 * [{ id, label, pro, con, accords: { rest, con }, fit: { rest, con }, broad }].
 * `accords` is the accords' fit alone, `fit` the whole raw fit in the
 * occasion's own slot (agreement). `broad`, for a specific occasion: the
 * broad occasion whose fit does best on these labels, { id, rest, con }.
 */
export function checkOccasions(occasions = OCCASIONS, labelled = loadLabelled()) {
  return occasions.map(o => {
    const sets = labelsFor(o.id, labelled);
    const broad = o.specific && sets.pro.length
      ? BROAD_OCCASIONS.map(b => ({ id: b.id, ...agreement(b, sets, labelled) })).sort((a, b) => b.rest - a.rest)[0]
      : null;
    return { id: o.id, label: o.label, pro: sets.pro.length, con: sets.con.length, accords: agreement(o, sets, labelled, accordFit), fit: agreement(o, sets, labelled), broad };
  });
}

// ---------- What the labels alone would make a profile ----------

function fitLabels(id, labelled, { vs = 'rest', l2 = 0.005 } = {}) {
  const { records } = labelled, sets = labelsFor(id, labelled);
  const neg = vs === 'con' ? sets.con : [...sets.rest, ...sets.con];
  const accords = [...new Set([...records.values()].flatMap(r => Object.keys(r.accords)))].sort();
  const names = [...accords, '(projects)', '(lasts)', '(night votes)'];
  const features = id => {
    const r = records.get(id), total = Object.values(r.accords).reduce((s, v) => s + v, 0) || 1;
    return [...accords.map(a => (r.accords[a] ?? 0) / total), performanceLevel(r, 'sillage'), performanceLevel(r, 'longevity'), steadyShares(r).dayNight.night - 0.5];
  };
  const rows = [...sets.pro.map(x => [features(x), 1]), ...neg.map(x => [features(x), 0])];
  const weightOf = y => rows.length / (2 * (y ? sets.pro.length : neg.length));
  // Adam on the class-balanced logistic loss.
  const train = data => {
    const n = names.length, w = new Float64Array(n + 1), m = new Float64Array(n + 1), v = new Float64Array(n + 1);
    for (let step = 1; step <= 400; step++) {
      const g = new Float64Array(n + 1);
      let total = 0;
      for (const [x, y] of data) {
        let z = w[n];
        for (let k = 0; k < n; k++) z += w[k] * x[k];
        const e = (1 / (1 + Math.exp(-z)) - y) * weightOf(y);
        total += weightOf(y);
        for (let k = 0; k < n; k++) g[k] += e * x[k];
        g[n] += e;
      }
      for (let k = 0; k <= n; k++) {
        const gk = g[k] / total + (k < n ? l2 * w[k] : 0);
        m[k] = 0.9 * m[k] + 0.1 * gk;
        v[k] = 0.999 * v[k] + 0.001 * gk * gk;
        w[k] -= 0.3 * (m[k] / (1 - 0.9 ** step)) / (Math.sqrt(v[k] / (1 - 0.999 ** step)) + 1e-8);
      }
    }
    return x => x.reduce((s, value, k) => s + w[k] * value, 0);
  };
  let held = 0;
  for (let fold = 0; fold < 4; fold++) {
    const score = train(rows.filter((_, i) => i % 4 !== fold)), test = rows.filter((_, i) => i % 4 === fold);
    held += auc(test.filter(r => r[1]).map(r => score(r[0])), test.filter(r => !r[1]).map(r => score(r[0]))) / 4;
  }
  const unit = k => names.map((_, i) => (i === k ? 1 : 0));
  const score = train(rows), weights = names.map((_, k) => score(unit(k)));
  const top = Math.max(...weights.map(Math.abs));
  const carried = names.map((_, k) => rows.filter(r => r[0][k] !== 0).length);
  return { pro: sets.pro.length, against: neg.length, held, weights: names.map((name, k) => ({ name, weight: weights[k] / top, bottles: carried[k] })).filter(x => x.bottles >= 40).sort((a, b) => b.weight - a.weight) };
}

if (import.meta.main) {
  const { values: args } = parseArgs({ options: { fit: { type: 'string' }, vs: { type: 'string', default: 'rest' }, l2: { type: 'string', default: '0.005' }, json: { type: 'boolean', default: false } } });
  const labelled = loadLabelled();
  const f3 = x => (x == null ? '  -  ' : x.toFixed(3));
  if (args.fit) {
    const id = findOccasion(args.fit)?.id ?? args.fit;
    if (!LABELS[id] && !labelled.sets[id]) {
      console.error(`No labels for "${args.fit}". Pick one of: ${[...new Set([...OCCASIONS.map(o => o.id), ...Object.keys(labelled.sets)])].join(', ')}`);
      process.exit(1);
    }
    const fit = fitLabels(id, labelled, { vs: args.vs, l2: Number(args.l2) });
    if (args.json) console.log(JSON.stringify(fit));
    else {
      console.log(`${id}: ${fit.pro} called good for it against ${fit.against} ${args.vs === 'con' ? 'called wrong for it' : 'others'}; held-out AUC ${f3(fit.held)}`);
      console.log(fit.weights.map(x => `${x.name} ${x.weight.toFixed(2)}`).join(', '));
    }
  } else {
    const rows = checkOccasions(OCCASIONS, labelled);
    if (args.json) console.log(JSON.stringify(rows));
    else {
      console.log(`${labelled.records.size} bottles with a members' summary. AUC: how often the fit ranks a bottle called good for the occasion over another.`);
      console.log('occasion     good  wrong | accords: vs wrong  vs rest | whole fit: vs wrong  vs rest | best broad preset on its labels');
      for (const r of rows) {
        console.log(`${r.label.padEnd(11)} ${String(r.pro).padStart(5)} ${String(r.con).padStart(6)} |            ${f3(r.accords.con)}    ${f3(r.accords.rest)} |              ${f3(r.fit.con)}    ${f3(r.fit.rest)} |${r.broad ? ` ${r.broad.id} ${f3(r.broad.rest)}` : ''}`);
      }
    }
  }
}
