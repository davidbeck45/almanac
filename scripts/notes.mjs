// The notes library: what 137,000 pyramids say about each of the materials
// in src/note-names.js, and which of them perfumers put together.
//
//   node scripts/notes.mjs                 what it finds, in a page
//   node scripts/notes.mjs --note oud      one note in full
//   node scripts/notes.mjs --write         writes data/notes/ and src/note-affinity.js
//   node scripts/notes.mjs --check         whether what's written is what it would write
//
// It reads data/fragrantica/ (r/ for the pyramids and votes, x/ for
// perfumers and flags) and the words we wrote about each note: a line on
// what it is and one on how it smells (src/notes.js), and the rest in
// data/notes.jsonl (where it comes from, what you're smelling, what it does
// in a blend, how to layer it, something worth knowing). It writes:
//   data/notes/index.json    a row a note, for the library's shelves
//   data/notes/<id>.json     everything a note's page and the finder show
//   src/note-affinity.js     who goes with whom among the commonest notes,
//                            for the pair model (src/layering.js)
// Rerun it after a new dataset version, a change to src/note-names.js or to
// the words. test/note-data.test.js fails until what's written matches.
//
// How two notes are said to go together: `lift`, how many bottles hold both
// over how many would by chance. By chance is worked out within bottles of
// one era and gender (a fougère's lavender and a gourmand's caramel meet
// rarely partly because one is a men's classic and the other a women's new
// release), from how many other notes each one's bottles list, so a note
// found in long pyramids isn't everyone's friend. SHRINK bottles are added
// to both sides, so a pair met five times can't read as a bond.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { MATERIALS, GROUPS, materialOf, cleanName } from '../src/note-names.js';
import { noteVotesOf, noteCase, brandCase, FLAGS } from '../src/fragrantica.js';
import { sayNote } from '../src/layering.js';
import { noteTexts } from '../src/notes.js';
import { SHRINK } from '../src/complements.js';

const root = new URL('../', import.meta.url);
const K = MATERIALS.length;
const at = new Map(MATERIALS.map((m, i) => [m.id, i]));
const LICENSE = 'CC BY-NC-SA 4.0';
const CREDIT = `${LICENSE} (https://creativecommons.org/licenses/by-nc-sa/4.0/): the counts are from Le Decanteur's Fragrantica dataset (https://www.kaggle.com/datasets/ledecanteur/fragrantica-perfumes), from Fragrantica members' votes; the words are Almanac's own`;

/** The eras a pyramid's year falls in, for the by-chance count: none given, then before each of these. */
const ERAS = [1990, 2005, 2015, 2020];
const eraOf = year => (!year ? 0 : 1 + ERAS.filter(y => year >= y).length);
/** The decades a note's use is drawn over: before each year, and since the last. */
export const DECADES = [1970, 1980, 1990, 2000, 2010, 2020];
const decadeOf = year => DECADES.filter(y => year >= y).length;

// How many rating votes a bottle needs before its note votes, seasons and
// rating count toward what's said of a note.
const VOTED = 30, RATED = 100, SEASONED = 50, TIMED = 30, PERFORMED = 20;
// A note is felt in a bottle from this share of its strongest note's votes, and leads it from this.
const FELT = 0.5, LEADS = 0.9;

const round = (x, d = 0) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const sum = xs => xs.reduce((s, x) => s + x, 0);

/** Every dataset row with notes: [{ id, row, mats: Map(material index -> { tiers, share or null }) }]. */
export function readBottles() {
  const out = [], names = new Map();
  let all = 0;
  for (const file of readdirSync(new URL('data/fragrantica/r/', root))) {
    for (const [id, row] of Object.entries(JSON.parse(readFileSync(new URL(`data/fragrantica/r/${file}`, root), 'utf8')))) {
      all++;
      if (!row.no) continue;
      const weights = {};
      for (const tier of Object.values(row.no)) Object.assign(weights, tier);
      const votes = noteVotesOf(weights), mats = new Map();
      for (const tier in row.no) {
        for (const note in row.no[tier]) {
          const m = materialOf(note);
          if (!m) continue;
          const i = at.get(m.id), share = votes ? votes[note] / 1000 : null, had = mats.get(i);
          if (!names.has(i)) names.set(i, new Map());
          const said = sayNote(noteCase(note));
          names.get(i).set(said, (names.get(i).get(said) ?? 0) + 1);
          if (!had) mats.set(i, { tiers: tier, share });
          else {
            had.tiers += tier;
            if ((share ?? 0) > (had.share ?? 0)) had.share = share;
          }
        }
      }
      if (mats.size) out.push({ id, row, mats });
    }
  }
  return { bottles: out, names, all };
}

/** Perfumers and flags by bottle id, from the about data. */
function readAbout() {
  const out = new Map();
  for (const file of readdirSync(new URL('data/fragrantica/x/', root))) {
    for (const [id, x] of Object.entries(JSON.parse(readFileSync(new URL(`data/fragrantica/x/${file}`, root), 'utf8')))) {
      out.set(id, { perfumers: x.pf ?? [], flags: x.f ?? 0 });
    }
  }
  return out;
}

/**
 * Who meets whom: { count, joint, expected } over the materials, the last
 * two K × K. `expected` is how many bottles would hold both by chance.
 */
export function countPairs(bottles) {
  const count = new Float64Array(K), joint = new Float64Array(K * K), expected = new Float64Array(K * K), strata = new Map();
  for (const { row, mats } of bottles) {
    const key = `${eraOf(row.y)}${row.g ?? '-'}`;
    if (!strata.has(key)) strata.set(key, { met: new Float64Array(K), total: 0 });
    const stratum = strata.get(key), list = [...mats.keys()], others = list.length - 1;
    for (const i of list) {
      count[i]++;
      stratum.met[i] += others;
      stratum.total += others;
      for (const j of list) if (i !== j) joint[i * K + j]++;
    }
  }
  for (const { met, total } of strata.values()) {
    if (!total) continue;
    for (let i = 0; i < K; i++) if (met[i]) for (let j = 0; j < K; j++) if (i !== j) expected[i * K + j] += met[i] * met[j] / total;
  }
  return { count, joint, expected };
}
export const liftOf = ({ joint, expected }, i, j) => (joint[i * K + j] + SHRINK) / (expected[i * K + j] + SHRINK);

// How much better (in stars) rated bottles with a note stand than the others
// of their own era and gender, leaning to none where few are rated.
function ratingsOf(bottles) {
  const rated = bottles.filter(b => (b.row.r?.[1] ?? 0) >= RATED), key = b => `${eraOf(b.row.y)}${b.row.g ?? '-'}`;
  const strata = new Map();
  for (const b of rated) {
    const s = strata.get(key(b)) ?? strata.set(key(b), { total: 0, n: 0 }).get(key(b));
    s.total += b.row.r[0];
    s.n++;
  }
  const over = new Float64Array(K), of = new Float64Array(K);
  for (const b of rated) {
    const s = strata.get(key(b));
    for (const i of b.mats.keys()) {
      over[i] += b.row.r[0] - s.total / s.n;
      of[i]++;
    }
  }
  return i => over[i] / (of[i] + 50);
}

// The mean of each of `keys` over bottles, a Float64Array a note, and over all of them.
function means(bottles, read, size, felt) {
  const per = Array.from({ length: K }, () => new Float64Array(size + 1)), overall = new Float64Array(size + 1);
  for (const b of bottles) {
    const values = read(b);
    if (!values) continue;
    for (let k = 0; k < size; k++) overall[k] += values[k];
    overall[size]++;
    for (const [i, { share }] of b.mats) {
      if (!(share >= felt)) continue;
      for (let k = 0; k < size; k++) per[i][k] += values[k];
      per[i][size]++;
    }
  }
  const mean = row => (row[size] ? [...row.slice(0, size)].map(x => x / row[size]) : null);
  return { of: i => ({ values: mean(per[i]), n: per[i][size] }), overall: mean(overall) };
}

const cosineRows = (P, i, j) => {
  let dot = 0, a = 0, b = 0;
  for (let k = 0; k < K; k++) {
    if (k === i || k === j) continue;
    const x = P[i * K + k], y = P[j * K + k];
    dot += x * y;
    a += x * x;
    b += y * y;
  }
  return a && b ? dot / Math.sqrt(a * b) : 0;
};

/** Everything counted, by material: what data/notes/ holds but the words. */
export function mine() {
  const { bottles, names, all } = readBottles();
  const about = readAbout();
  const pairs = countPairs(bottles), ratingOf = ratingsOf(bottles);
  const { count, joint } = pairs;
  const P = new Float64Array(K * K);
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) if (i !== j) P[i * K + j] = Math.log(liftOf(pairs, i, j));

  const voted = bottles.filter(b => (b.row.r?.[1] ?? 0) >= VOTED && [...b.mats.values()].some(m => m.share !== null));
  // Seasons and day or night, as shares of a bottle's votes; longevity and sillage as voters gave them.
  const seasons = means(voted, ({ row: { v } }) => {
    const n = v ? v[0] + v[1] + v[2] + v[3] : 0;
    return n >= SEASONED ? v.slice(0, 4).map(x => x / n) : null;
  }, 4, FELT);
  const nights = means(voted, ({ row: { v } }) => (v && v[4] + v[5] >= TIMED ? [v[5] / (v[4] + v[5])] : null), 1, FELT);
  const lasting = means(voted, ({ row: { l, si } }) => (l && si && Math.min(l[1], si[1]) >= PERFORMED ? [l[0], si[0]] : null), 2, FELT);

  // Accord strengths where a note is felt, against every voted bottle's.
  const accordAll = new Map(), accordOf = Array.from({ length: K }, () => new Map()), feltIn = new Float64Array(K), leadsIn = new Float64Array(K), votedIn = new Float64Array(K), shareIn = new Float64Array(K);
  for (const { row, mats } of voted) {
    for (const a in row.a) accordAll.set(a, (accordAll.get(a) ?? 0) + row.a[a]);
    for (const [i, { share }] of mats) {
      if (share === null) continue;
      votedIn[i]++;
      shareIn[i] += share;
      if (share >= LEADS) leadsIn[i]++;
      if (share < FELT) continue;
      feltIn[i]++;
      const of = accordOf[i];
      for (const a in row.a) of.set(a, (of.get(a) ?? 0) + row.a[a]);
    }
  }

  // Marketing gender and decade: every bottle's, then a note's.
  const GENDERS = ['f', 'u', 'm'];
  const genderAll = [0, 0, 0], genderOf = Array.from({ length: K }, () => [0, 0, 0]);
  const decadeAll = new Array(DECADES.length + 1).fill(0), decadesOf = Array.from({ length: K }, () => new Array(DECADES.length + 1).fill(0));
  const tierOf = Array.from({ length: K }, () => [0, 0, 0]);
  const houses = new Map(), houseOf = Array.from({ length: K }, () => new Map());
  const noses = new Map(), noseOf = Array.from({ length: K }, () => new Map());
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const { id, row, mats } of bottles) {
    const g = GENDERS.indexOf(row.g), d = row.y ? decadeOf(row.y) : -1, brand = brandCase(row.b), perfumers = about.get(id)?.perfumers ?? [];
    if (g >= 0) genderAll[g]++;
    if (d >= 0) decadeAll[d]++;
    bump(houses, brand);
    for (const p of perfumers) bump(noses, p);
    for (const [i, { tiers }] of mats) {
      if (g >= 0) genderOf[i][g]++;
      if (d >= 0) decadesOf[i][d]++;
      bump(houseOf[i], brand);
      for (const p of perfumers) bump(noseOf[i], p);
      // A note listed twice counts in both layers; a flat list ('f') says nothing of when.
      for (const t of new Set(tiers)) if (t !== 'f') tierOf[i]['tmb'.indexOf(t)]++;
    }
  }

  // Who reaches for a note more than others do: their share of bottles with
  // it, against everyone's, `least` of them at least, the surest first.
  const reach = (mine, totals, i, { least, size }) => {
    const base = count[i] / bottles.length;
    return [...mine].filter(([name, n]) => n >= least && totals.get(name) >= size)
      .map(([name, n]) => ({ name, n, of: totals.get(name), over: (n + 6 * base) / (totals.get(name) + 6) / base }))
      .filter(x => x.over >= 1.5)
      .sort((x, y) => (y.over - 1) * Math.sqrt(y.n) - (x.over - 1) * Math.sqrt(x.n))
      .slice(0, 6).map(({ name, n, of }) => [name, n, of]);
  };

  // Bottles to know a note by.
  const bad = FLAGS.reduce((bits, flag, k) => (['brigaded', 'mist'].includes(flag) ? bits | (1 << k) : bits), 0);
  const shown = ({ id, row, mats }, i) => [Number(id), row.n, brandCase(row.b), row.y ?? null, round(row.r[0], 2), row.r[1], round(mats.get(i).share, 2)];
  const lists = Array.from({ length: K }, () => []);
  for (const b of voted) for (const [i, m] of b.mats) if (m.share >= FELT) lists[i].push(b);
  const known = i => lists[i].filter(b => b.mats.get(i).share >= LEADS).sort((x, y) => y.row.r[1] - x.row.r[1]);
  const mean = sum(voted.map(b => b.row.r[0])) / voted.length;
  const loved = i => lists[i].filter(b => b.mats.get(i).share >= 0.7 && !((about.get(b.id)?.flags ?? 0) & bad) && b.row.r[1] >= RATED)
    .map(b => ({ b, r: (b.row.r[0] * b.row.r[1] + mean * 400) / (b.row.r[1] + 400) }))
    .sort((x, y) => y.r - x.r).map(x => x.b);
  /** The ten best known and the ten best loved: none of the second where they'd only be the first again. */
  const toKnow = i => {
    const [first, second] = [known(i), loved(i)].map(list => list.slice(0, 10));
    return { known: first.map(b => shown(b, i)), loved: second.every(b => first.includes(b)) ? [] : second.map(b => shown(b, i)) };
  };

  const order = [...MATERIALS.keys()].sort((i, j) => count[j] - count[i]);
  const ranks = new Map(order.map((i, r) => [i, r + 1]));

  const notes = MATERIALS.map((m, i) => {
    const partners = [...MATERIALS.keys()].filter(j => j !== i && joint[i * K + j] >= 1);
    const accords = [...accordOf[i]].map(([a, s]) => ({ a, mean: s / Math.max(1, feltIn[i]), all: accordAll.get(a) / voted.length }))
      .filter(x => x.mean >= 12 && x.mean >= 1.25 * x.all)
      .sort((x, y) => (y.mean - y.all) - (x.mean - x.all)).slice(0, 6).map(({ a, mean }) => [a, round(mean)]);
    const s = seasons.of(i), nt = nights.of(i), p = lasting.of(i);
    const variety = [...names.get(i) ?? []].sort((x, y) => y[1] - x[1]);
    return {
      id: m.id, name: m.name, group: m.group, ...(m.general && { general: true }),
      n: count[i], rank: ranks.get(i),
      tiers: tierOf[i], gender: genderOf[i], decades: decadesOf[i],
      voted: votedIn[i], felt: feltIn[i], leads: leadsIn[i], share: votedIn[i] ? round(shareIn[i] / votedIn[i], 3) : null,
      ...(s.n >= 25 && { season: s.values.map(x => round(x, 3)) }),
      ...(nt.n >= 25 && { night: round(nt.values[0], 3) }),
      ...(p.n >= 25 && { lasting: p.values.map(x => round(x, 2)) }),
      rating: round(ratingOf(i), 3),
      accords,
      kinds: variety.filter(([, n]) => n >= 2).slice(0, 16),
      kindCount: variety.length,
      ...toKnow(i),
      houses: reach(houseOf[i], houses, i, { least: 4, size: 12 }),
      noses: reach(noseOf[i], noses, i, { least: 4, size: 12 }),
      with: partners.sort((x, y) => joint[i * K + y] - joint[i * K + x]).map(j => [MATERIALS[j].id, joint[i * K + j], round(100 * liftOf(pairs, i, j))]),
      near: [...MATERIALS.keys()].filter(j => j !== i && !MATERIALS[j].general && count[j] >= 100)
        .map(j => ({ j, c: cosineRows(P, i, j) })).sort((x, y) => y.c - x.c).slice(0, 8).map(({ j, c }) => [MATERIALS[j].id, round(c, 2)]),
    };
  });
  return {
    notes, pairs, order, all,
    totals: {
      bottles: bottles.length, gender: genderAll, decades: decadeAll, voted: voted.length,
      // How many notes a perfume of each decade lists: the ones of the 1970s to
      // 1990s list a quarter more, so any note is in more of them.
      listed: decadeAll.map((n, d) => round(sum(decadesOf.map(row => row[d])) / n, 2)),
      season: seasons.overall.map(x => round(x, 3)), night: round(nights.overall[0], 3), lasting: lasting.overall.map(x => round(x, 2)),
    },
  };
}

/**
 * src/note-affinity.js: the TABLE_NOTES commonest materials, who goes with
 * whom among them, one character a pair. test/note-data.test.js reads it back.
 */
export const TABLE_NOTES = 120;
export function affinityModule({ order, pairs }) {
  const list = order.slice(0, TABLE_NOTES);
  let table = '';
  for (let a = 1; a < list.length; a++) {
    for (let b = 0; b < a; b++) {
      const level = Math.max(-LEVELS, Math.min(LEVELS, Math.round(Math.log(liftOf(pairs, list[a], list[b])) / STEP))) + LEVELS;
      const code = FIRST + level;
      table += String.fromCharCode(code >= 92 ? code + 1 : code);
    }
  }
  const wrap = (text, width) => text.match(new RegExp(`.{1,${width}}`, 'g'));
  const ids = list.map(i => MATERIALS[i].id).join(' ').match(/.{1,110}(?: |$)/g).map(line => line.trimEnd());
  return `// Generated by scripts/notes.mjs from data/fragrantica/. ${LICENSE}, like the
// dataset it's counted from (Le Decanteur's, on Kaggle).
//
// Which of the ${TABLE_NOTES} commonest notes perfumers put together: for each pair, how
// many of the dataset's bottles hold both over how many would by chance
// (scripts/notes.mjs says how chance is worked out). The pair model reads
// it (src/layering.js); a note's page and the finder read the whole of it
// (data/notes/), with the counts.

/** The notes, by their id in src/note-names.js, commonest first. */
export const AFFINITY_NOTES = \`
  ${ids.join('\n  ')}\`.trim().split(/\\s+/);

// Each pair once: note a's row holds the notes before it. A character is
// ln(lift) in steps of ${STEP}, from ${(-LEVELS * STEP).toFixed(1)} ("#") to ${(LEVELS * STEP).toFixed(1)} ("~"); "\\\\" is skipped.
const TABLE = [
${wrap(table, 120).map(line => `  "${line}",`).join('\n')}
].join('');

const at = new Map(AFFINITY_NOTES.map((id, i) => [id, i]));
const N = AFFINITY_NOTES.length;
const LN = new Float32Array(N * N);
for (let a = 1, k = 0; a < N; a++) {
  for (let b = 0; b < a; b++, k++) {
    const code = TABLE.charCodeAt(k);
    LN[a * N + b] = LN[b * N + a] = ((code > 92 ? code - 1 : code) - ${FIRST + LEVELS}) * ${STEP};
  }
}

/** A note's place in the table, or -1 for one too rare to be in it. */
export const affinityIndex = id => at.get(id) ?? -1;
/** ln of how many times as often as chance two of them meet (0: as often), by their places in the table. */
export const affinityAt = (a, b) => (a < 0 || b < 0 ? 0 : LN[a * N + b]);
`;
}
const STEP = 0.04, LEVELS = 45, FIRST = 35;

/** The words on each note from data/notes.jsonl: Map(id -> { source, molecules?, role, layer, know? }). */
export const readWords = () => new Map(readFileSync(new URL('data/notes.jsonl', root), 'utf8').split('\n').filter(Boolean)
  .map(line => JSON.parse(line)).map(({ id, ...words }) => [id, words]));

// A partner met by chance alone, a handful of times, tells nobody anything.
const TELLS = ([, joint, lift]) => joint >= 5 || Math.abs(lift - 100) > 15;
// Notes used in the same kind of scents as this one: from this close.
const LIKE = 0.5;
// The names a note also goes by, for the library's search: not its own with a word added.
const ALSO_LEAST = 10, ALSO_MOST = 8;
const alsoOf = ({ name, kinds }) => {
  const root = cleanName(name).replace(/(?:s| notes| bean| wood)$/, '');
  return kinds.filter(([kind, n]) => n >= ALSO_LEAST && !cleanName(kind).includes(root)).slice(0, ALSO_MOST).map(([kind]) => kind);
};

/** What data/notes/ holds, by file name: Map('oud.json' -> its text). */
export function libraryFiles({ notes, order, totals }, words = readWords()) {
  const files = new Map(), row = value => JSON.stringify(value);
  // A key a line, so a rerun's changes read in a diff.
  const text = value => `{\n${Object.entries(value).map(([key, v]) => ` ${row(key)}: ${Array.isArray(v) && v.length > 20 && Array.isArray(v[0]) ? `[\n  ${v.map(row).join(',\n  ')}\n ]` : row(v)}`).join(',\n')}\n}\n`;
  for (const note of notes) {
    const { kind, what, smell } = noteTexts(note.id), { id, name, group, general, near, with: partners, ...counts } = note;
    files.set(`${id}.json`, text({
      license: LICENSE, id, name, group, ...(general && { general }), kind, what, smell, ...words.get(id), ...counts,
      near: near.filter(([, c]) => c >= LIKE).slice(0, 6), with: partners.filter(TELLS),
    }));
  }
  // `at`: where it mostly sits, 0 top, 1 heart, 2 base; `season`: its votes in
  // whole percents, winter first, where enough bottles say.
  const rows = order.map(i => notes[i]).map(note => {
    const also = alsoOf(note), { tiers, season } = note;
    return {
      id: note.id, n: note.n, at: tiers.indexOf(Math.max(...tiers)), ...(season && { season: season.map(x => Math.round(100 * x)) }),
      smell: noteTexts(note.id).smell, ...(also.length && { also }),
    };
  });
  files.set('index.json', `{\n "license": ${row(CREDIT)},\n "totals": ${row(totals)},\n "notes": [\n  ${rows.map(row).join(',\n  ')}\n ]\n}\n`);
  return files;
}

const args = process.argv.slice(2), flag = name => args.includes(name), value = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
if (import.meta.main) {
  const started = performance.now();
  const mined = mine();
  const { notes, totals } = mined;
  const folder = new URL('data/notes/', root), written = existsSync(folder) ? readdirSync(folder) : [];
  if (flag('--write') || flag('--check')) {
    const files = libraryFiles(mined), module = affinityModule(mined);
    const stale = written.filter(name => !files.has(name));
    const read = url => (existsSync(url) ? readFileSync(url, 'utf8') : null);
    const changed = [...files].filter(([name, text]) => read(new URL(name, folder)) !== text);
    const moved = read(new URL('src/note-affinity.js', root)) !== module;
    if (flag('--write')) {
      mkdirSync(folder, { recursive: true });
      for (const name of stale) rmSync(new URL(name, folder));
      for (const [name, text] of changed) writeFileSync(new URL(name, folder), text);
      if (moved) writeFileSync(new URL('src/note-affinity.js', root), module);
      const size = [...files.values()].reduce((s, text) => s + text.length, 0);
      console.log(`data/notes/: ${files.size} files (${(size / 1e6).toFixed(1)} MB), ${changed.length} written, ${stale.length} removed; src/note-affinity.js ${moved ? 'written' : 'as it was'}`);
    } else {
      const off = [...changed.map(([name]) => `data/notes/${name}`), ...stale.map(name => `data/notes/${name} (left over)`), ...(moved ? ['src/note-affinity.js'] : [])];
      if (off.length) {
        console.error(`Out of date, run node scripts/notes.mjs --write:\n${off.slice(0, 12).join('\n')}${off.length > 12 ? `\nand ${off.length - 12} more` : ''}`);
        process.exitCode = 1;
      } else console.log('data/notes/ and src/note-affinity.js are up to date.');
    }
  }
  if (value('--note')) {
    const m = materialOf(value('--note')) ?? { id: cleanName(value('--note')) };
    const note = notes.find(n => n.id === m.id);
    if (!note) throw new Error(`No note called ${value('--note')}.`);
    console.log(JSON.stringify({ ...note, with: note.with.length }, null, 1));
  } else {
    console.log(`${totals.bottles} bottles, ${notes.length} notes, ${GROUPS.length} groups; ${(performance.now() - started).toFixed(0)} ms`);
    console.log(JSON.stringify(totals));
  }
}
