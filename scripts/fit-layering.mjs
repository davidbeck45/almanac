#!/usr/bin/env node
// Check the layering model (src/layering.js) against what Parfumo's members
// layer, and find its partners in the dataset.
//
// data/layering.jsonl holds the "Good to layer" list of every base bottle
// (the wardrobe, catalog, originals and calibration bottles that have a
// Parfumo page: scripts/parfumo.py --layers), up to 30 partners each with the
// members' consensus, and data/layering-partners.jsonl names those partners.
// A list is what members suggested and voted up, so it says two things: which
// bottles get layered with a base at all (a listed partner against the other
// lists' partners, which are as popular and as "layerable" but weren't
// suggested for this one), and among them which the members agree on (its
// consensus). The report gives both for the model, base by base:
//   node scripts/fit-layering.mjs              how the model ranks them (AUC, and against the consensus)
//   node scripts/fit-layering.mjs --match      look up each partner in the dataset (fills `id` in layering-partners.jsonl)
//   node scripts/fit-layering.mjs --parts      what each part of the score, and a few it doesn't use, says on its own
//   node scripts/fit-layering.mjs --json       the report's figures
// Rerun after changing how pairs score (the part weights, the note families,
// the note evidence: scripts/notes.mjs --write) or refreshing the lists; test/layering-fit.test.js holds the
// figures the model has to keep.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fromFragrantica } from '../src/fragrantica.js';

const DATA = new URL('../data/', import.meta.url);
const readLines = name => readFileSync(new URL(name, DATA), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const writeLines = (name, rows) => writeFileSync(new URL(name, DATA), rows.map(r => `${JSON.stringify(r)}\n`).join(''));

// ---------- The dataset, by id and by name ----------

/** Every dataset row with accords: Map of id -> row (data/fragrantica/r/). */
export function datasetRows() {
  const dir = new URL('fragrantica/r/', DATA), rows = new Map();
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    for (const [id, row] of Object.entries(JSON.parse(readFileSync(new URL(file, dir), 'utf8')))) rows.set(id, row);
  }
  return rows;
}

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’`´]/g, '')
  .replace(/n[°ºo]\s*(?=\d)/g, 'no ').replace(/№\s*/g, 'no ').replace(/[^a-z0-9]+/g, ' ').trim();
// Words a brand is found without ("Afnan Perfumes" is Fragrantica's "Afnan").
const BRAND_NOISE = new Set('perfumes perfume parfums parfum fragrances fragrance paris london and by the de'.split(' '));
const brandWords = brand => new Set(fold(brand).split(' ').filter(w => w && !BRAND_NOISE.has(w)));
// Houses the two sites name differently.
const BRAND_ALIAS = {
  'maison margiela': 'Maison Martin Margiela', 'thierry mugler': 'Mugler', armani: 'Giorgio Armani', 'pink sugar': 'Aquolina',
  'roja parfums': 'Roja Dove', 'bdk parfums': 'BDK Parfums', 'al rehab': 'Al-Rehab', 'procter and gamble': 'Old Spice', 'aesop': 'Aesop',
};
const subset = (a, b) => a.size > 0 && [...a].every(w => b.has(w));
// A concentration as either site writes it, for telling an EDT from its EDP.
const CONCENTRATION = /\b(eau de parfum|eau de toilette|eau de cologne|extrait de parfum|extrait|parfum|cologne|elixir|eau fraiche)\b/;
// What a name can carry without being another bottle: its concentration and a year.
const FILLER = new Set('eau de parfum toilette cologne extrait le la l edp edt by and replica'.split(' '));
// A bracket that says how a bottle comes rather than which one it is.
const FORMAT = /\b(eau|parfum|perfume|cologne|extrait|elixir|mist|lotion|splash|shave|oil|musk)\b/;
// Partners the rules can't find, by Parfumo's name and brand -> the dataset's id
// (the dataset files them under a line's name: "XJ 1861 Naxos", "Bade'e Al Oud Oud for Glory").
const KNOWN = {
  'naxos|xerjoff': 30529, 'oud for glory|lattafa': 64948, 'honor and glory|lattafa': 84302, 'pistachio gelato 33|kayali': 79846,
  'boujee marshmallow 81|kayali': 99254, 'echt kolnisch wasser|4711': 3256, 'under the lemon trees|maison margiela': 53379,
  'fico di amalfi|acqua di parma': 1687, 'arancia di capri|acqua di parma': 1685, 'mandorlo di sicilia|acqua di parma': 1688,
  'bergamotto di calabria|acqua di parma': 7826, 'black phantom memento mori|kilian': 43632, 'limperatrice|dolce and gabbana': 6086,
  'tabac original|maurer and wirtz': 28000,
};
// Words one site adds to a name and the other leaves off ("Guilty Absolute
// pour Homme" is the dataset's "Gucci Guilty Absolute"): a match that adds or
// drops them is only `near`. "Intense" isn't one: it names another bottle.
const TELLING = new Set('pour homme femme for men women man woman him her uomo donna'.split(' '));

/**
 * Parfumo's "Name (2018) (Eau de Parfum)" as { names, year, strength }: the
 * name alone (each of the names it goes by: "Gris Dior / Gris Montaigne"), a
 * year it's told apart by, and its concentration in words.
 */
export function parfumoName(text) {
  let name = String(text), year = null, strength = null;
  for (const [whole, inner] of name.matchAll(/\(([^()]*)\)/g)) {
    const said = fold(inner);
    if (/^(19|20)\d\d$/.test(said)) year = said;
    else if (CONCENTRATION.test(said)) strength = said.match(CONCENTRATION)[1];
    // "(Silver)" is part of the name; "(Fragrance Mist)" isn't.
    name = name.replace(whole, year === said || FORMAT.test(said) ? ' ' : ` ${inner} `);
  }
  // "Gris Dior / Gris Montaigne" goes by either name; "Black Phantom - Memento Mori" by the whole or a half.
  const whole = name.split(' / ').map(n => n.replace(/\s+/g, ' ').trim()).filter(n => fold(n));
  const halves = whole.flatMap(n => (n.includes(' - ') ? n.split(' - ').map(h => h.trim()).filter(h => fold(h)) : []));
  return { names: whole.length ? [...whole, ...halves] : [name.trim()], year, strength };
}

/**
 * A matcher over the dataset: find({ name, brand }) -> { id, how } or null.
 * `how` is 'exact' (the name, with or without its concentration, year or
 * brand: Parfumo's "L'Homme" by Prada is the dataset's "Prada L'Homme") or
 * 'near' (the names differ by a word that can tell two bottles apart, "pour
 * Homme" or "Intense": the most voted of those, listed for a look).
 */
export function partnerFinder(rows) {
  const byBrand = new Map();
  for (const [id, row] of rows) {
    const key = fold(row.b);
    if (!byBrand.has(key)) byBrand.set(key, { words: brandWords(row.b), list: [] });
    byBrand.get(key).list.push({ id, name: fold(row.n), votes: row.r?.[1] ?? 0 });
  }
  const brands = [...byBrand.values()];
  const most = list => [...list].sort((a, b) => b.votes - a.votes)[0];
  return function find({ name: text, brand }) {
    const { names, year, strength } = parfumoName(text);
    const known = KNOWN[`${fold(names[0])}|${fold(brand)}`];
    if (known && rows.has(String(known))) return { id: String(known), how: 'exact' };
    const wanted = brandWords(BRAND_ALIAS[fold(brand)] ?? brand);
    const pool = brands.filter(b => subset(wanted, b.words) || subset(b.words, wanted)).flatMap(b => b.list);
    if (!pool.length) return null;
    // A name without its concentration and its year, and without its
    // brand's words unless they're all it has ("Chloé" by Chloé).
    const core = (name, keep) => {
      const words = name.split(' ').filter(w => w && !FILLER.has(w) && !/^(19|20)\d\d$/.test(w) && (keep || !TELLING.has(w)));
      const own = words.filter(w => !wanted.has(w));
      return own.length ? own : words;
    };
    const telling = name => new Set(name.split(' ').filter(w => TELLING.has(w)));
    const same = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);
    for (const loose of [false, true]) {
      for (const name of names.map(fold)) {
        const want = core(name, !loose);
        if (!want.length) continue;
        // Loosely, one name may say "pour Homme" where the other doesn't, never "Woman" for "Man".
        const said = telling(name);
        const agrees = c => !loose || [telling(c.name)].some(t => [...t].every(w => said.has(w)) || [...said].every(w => t.has(w)));
        let hits = pool.filter(c => same(core(c.name, !loose), want) && agrees(c));
        if (!hits.length) continue;
        // Of several, the one that says the same year and concentration.
        for (const said of [year, strength]) {
          const fits = said ? hits.filter(c => c.name.includes(said)) : [];
          if (fits.length) hits = fits;
          else if (said === strength && strength) {
            // Parfumo's EDT is the dataset's plain name where it names the EDP ("Sauvage", "Sauvage Eau de Parfum").
            const plain = hits.filter(c => !CONCENTRATION.test(c.name));
            if (plain.length) hits = plain;
          }
        }
        return { id: most(hits).id, how: loose ? 'near' : 'exact' };
      }
    }
    return null;
  };
}

// ---------- The lists ----------

/** The bases and the partners their lists name: { bases, partners: Map of pid -> line }. */
export function readLists() {
  const partners = new Map(readLines('layering-partners.jsonl').map(p => [p.pid, p]));
  return { bases: readLines('layering.jsonl'), partners };
}

function match() {
  const rows = datasetRows(), find = partnerFinder(rows);
  const { bases, partners } = readLists();
  // A partner that is itself a base is the bottle we fetched it as.
  const ownId = new Map(bases.map(b => [b.pid, String(b.id)]));
  let found = 0, near = 0;
  const missing = [];
  for (const p of partners.values()) {
    const own = ownId.get(p.pid);
    const hit = own && rows.has(own) ? { id: own, how: 'exact' } : find(p);
    p.id = hit ? Number(hit.id) : null;
    if (hit) found++;
    if (hit?.how === 'near') near++;
    if (!hit) missing.push(`${p.name} by ${p.brand}`);
    if (hit?.how === 'near') console.log(`near: ${p.name} by ${p.brand}  ->  ${rows.get(String(hit.id)).n} by ${rows.get(String(hit.id)).b}`);
  }
  writeLines('layering-partners.jsonl', [...partners.values()].sort((a, b) => a.pid - b.pid));
  const lists = new Map();
  for (const b of bases) for (const [pid] of b.layer) lists.set(pid, (lists.get(pid) ?? 0) + 1);
  const entries = [...lists.values()].reduce((a, b) => a + b, 0);
  const placed = [...partners.values()].filter(p => p.id != null).reduce((n, p) => n + (lists.get(p.pid) ?? 0), 0);
  console.log(`\n${found} of ${partners.size} partners found in the dataset (${near} by a near name), ${placed} of the lists' ${entries} entries.`);
  if (missing.length) console.log(`Not found:\n  ${missing.join('\n  ')}`);
}

// ---------- The report ----------

const MIN_LISTED = 3; // a base with fewer partners found says too little to rank by
// A partner's popularity, as the number of lists naming it, in strata: a
// listed partner is only set against unlisted ones about as often suggested.
const stratum = lists => (lists <= 1 ? 0 : lists <= 2 ? 1 : lists <= 4 ? 2 : lists <= 9 ? 3 : 4);

// P(a listed pair outscores an unlisted one), ties counting half.
export function auc(pos, neg) {
  if (!pos.length || !neg.length) return NaN;
  const all = [...pos.map(x => [x, 1]), ...neg.map(x => [x, 0])].sort((x, y) => x[0] - y[0]);
  let sum = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j < all.length && all[j][0] === all[i][0]) j++;
    for (let k = i; k < j; k++) if (all[k][1]) sum += (i + j + 1) / 2;
    i = j;
  }
  return (sum - pos.length * (pos.length + 1) / 2) / (pos.length * neg.length);
}

// Spearman's rank correlation.
export function spearman(xs, ys) {
  const ranks = values => {
    const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), out = new Array(values.length);
    for (let i = 0; i < order.length;) {
      let j = i;
      while (j < order.length && order[j][0] === order[i][0]) j++;
      for (let k = i; k < j; k++) out[order[k][1]] = (i + j - 1) / 2;
      i = j;
    }
    return out;
  };
  const [x, y] = [ranks(xs), ranks(ys)], mean = (xs.length - 1) / 2;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < x.length; i++) {
    num += (x[i] - mean) * (y[i] - mean);
    dx += (x[i] - mean) ** 2;
    dy += (y[i] - mean) ** 2;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0;
}

/**
 * Every base with its listed partners and the partners of the other lists,
 * as engine records on one footing (the dataset's row for each, a bottle
 * newer than the dataset as data/ has it):
 * [{ base, record, listed: Map of id -> consensus, pool: [{ id, record, lists }] }].
 */
export function listPairs({ rows = datasetRows(), lists = readLists() } = {}) {
  const { bases, partners } = lists;
  const built = new Map();
  for (const stem of ['collection', 'catalog', 'originals', 'calibration']) {
    for (const f of JSON.parse(readFileSync(new URL(`${stem}.json`, DATA), 'utf8')).fragrances) built.set(String(f.id), f);
  }
  const records = new Map();
  const recordOf = id => {
    const key = String(id);
    if (!records.has(key)) records.set(key, rows.has(key) ? fromFragrantica(key, rows.get(key)) : built.get(key) ?? null);
    return records.get(key);
  };
  const named = new Map();
  for (const b of bases) {
    for (const [pid] of b.layer) {
      const id = partners.get(pid)?.id;
      if (id != null && recordOf(id)) named.set(String(id), (named.get(String(id)) ?? 0) + 1);
    }
  }
  const pool = [...named].map(([id, count]) => ({ id, record: recordOf(id), lists: count }));
  const out = [];
  for (const base of bases) {
    const record = recordOf(base.id);
    if (!record) continue;
    const listed = new Map();
    for (const [pid, consensus] of base.layer) {
      const id = partners.get(pid)?.id;
      if (id != null && String(id) !== String(base.id) && named.has(String(id))) listed.set(String(id), consensus);
    }
    if (listed.size >= MIN_LISTED) out.push({ base, record, listed, pool: pool.filter(p => p.id !== String(base.id)) });
  }
  return out;
}

/**
 * How pair scores rank the lists: `scores(base record, partner record)`
 * gives several at once, by name ({ model, alike, … }), each ranked on its
 * own. -> { name: { auc: a listed partner over an unlisted one of the same
 * stratum, by base, weighted by how many it lists; rho: the score against
 * the members' consensus among a base's listed partners (lists of 8 or
 * more); bases, pairs } }.
 */
export function rankListsBy(pairs, scores) {
  const sums = new Map();
  for (const { record, listed, pool } of pairs) {
    const scored = pool.map(p => ({ s: scores(record, p.record), lists: p.lists, consensus: listed.get(p.id) ?? null }));
    const yes = scored.filter(x => x.consensus !== null);
    for (const key of Object.keys(scored[0]?.s ?? {})) {
      if (!sums.has(key)) sums.set(key, { hit: 0, weight: 0, rho: 0, rhoWeight: 0, count: 0 });
      const sum = sums.get(key);
      sum.count += yes.length;
      for (let k = 0; k < 5; k++) {
        const pos = yes.filter(x => stratum(x.lists) === k), neg = scored.filter(x => x.consensus === null && stratum(x.lists) === k);
        if (!pos.length || !neg.length) continue;
        sum.hit += pos.length * auc(pos.map(x => x.s[key]), neg.map(x => x.s[key]));
        sum.weight += pos.length;
      }
      if (yes.length >= 8) {
        sum.rho += yes.length * spearman(yes.map(x => x.s[key]), yes.map(x => x.consensus));
        sum.rhoWeight += yes.length;
      }
    }
  }
  return Object.fromEntries([...sums].map(([key, s]) => [key, { auc: s.hit / s.weight, rho: s.rho / s.rhoWeight, bases: pairs.length, pairs: s.count }]));
}

/** rankListsBy for one score: `score(base record, partner record)` -> { auc, rho, bases, pairs }. */
export const rankLists = (pairs, score) => rankListsBy(pairs, (a, b) => ({ score: score(a, b) })).score;

/** Where two bottles' notes stand by what perfumers put together: the 10th, 50th and 95th percentile of noteAffinity over the lists' pairs (AFFINITY_FLOOR and AFFINITY_SPAN's reach). */
export async function affinityRange(pairs = listPairs()) {
  const { noteAffinity } = await import('../src/layering.js');
  const all = pairs.flatMap(({ record, pool }) => pool.map(p => noteAffinity(record, p.record))).sort((a, b) => a - b);
  return [0.1, 0.5, 0.95].map(q => all[Math.floor(q * (all.length - 1))]);
}

/** The model's figures on the lists, and each of its parts' on its own. */
export async function report(pairs = listPairs()) {
  const { layerPair, PART } = await import('../src/layering.js');
  const { model, ...parts } = rankListsBy(pairs, (a, b) => {
    const pair = layerPair(a, b);
    return { model: pair.model, ...pair.parts };
  });
  return { model, parts, weights: PART };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const { values: args } = parseArgs({ options: { match: { type: 'boolean' }, parts: { type: 'boolean' }, json: { type: 'boolean' } } });
  if (args.match) match();
  else {
    const pairs = listPairs(), out = await report(pairs);
    const pct = x => `${(100 * x).toFixed(1)}%`;
    if (args.json) console.log(JSON.stringify(out, null, 2));
    else {
      console.log(`${out.model.bases} bases, ${out.model.pairs} listed pairs.`);
      console.log(`The model ranks a listed partner over an unlisted one ${pct(out.model.auc)} of the time, and goes with the members' consensus at rho ${out.model.rho.toFixed(3)}.`);
      if (args.parts) {
        console.log('\nEach part on its own (its weight):');
        for (const [key, r] of Object.entries(out.parts)) console.log(`  ${key.padEnd(11)} ${pct(r.auc).padStart(6)}  rho ${r.rho.toFixed(3).padStart(6)}  (${out.weights[key]})`);
        const [low, mid, high] = await affinityRange(pairs);
        console.log(`\nNotes: the average over a pair's notes runs from ${low.toFixed(3)} (a tenth of pairs under it) through ${mid.toFixed(3)} to ${high.toFixed(3)} (a twentieth over it).`);
      }
    }
  }
}
