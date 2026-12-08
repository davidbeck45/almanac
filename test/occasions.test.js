import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { OCCASIONS, BROAD_OCCASIONS, OCCASION_SCALE, occasionById, findOccasion } from '../src/occasions.js';
import { fitOccasionScale } from '../scripts/fit-occasions.mjs';
import { checkOccasions, loadLabelled, labelsFor, agreement, MIN_AGAINST } from '../scripts/check-occasions.mjs';
import { ACCORDS } from '../src/accords.js';
import { occasionRaw } from '../src/engine.js';

const dir = new URL('../data/', import.meta.url);
const all = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'dupes.json')
  .flatMap(f => JSON.parse(readFileSync(new URL(f, dir))).fragrances);
const byName = name => all.find(f => f.name === name);

test('every common accord has an explicit entry in every occasion profile', () => {
  // An accord a profile leaves out counts as 0 but still dilutes the average,
  // so leaving one out should be a choice: 0 marks it considered and neutral.
  const strength = {};
  let total = 0;
  for (const f of all) for (const [a, s] of Object.entries(f.accords)) { strength[a] = (strength[a] ?? 0) + s; total += s; }
  const common = Object.keys(strength).filter(a => strength[a] / total > 0.015);
  assert.ok(common.length >= 15, common.join(', '));
  const missing = OCCASIONS.flatMap(o => common.filter(a => !(a in o.profile)).map(a => `${o.id}: ${a}`));
  assert.deepEqual(missing, []);
});

test('profiles only name accords the engine knows, within -1..1', () => {
  for (const o of OCCASIONS) {
    for (const [a, v] of Object.entries(o.profile)) {
      assert.ok(ACCORDS[a], `${o.id}: unknown accord ${a}`);
      assert.ok(v >= -1 && v <= 1, `${o.id}: ${a} ${v}`);
    }
  }
});

test('every occasion says how much of it is spent outside, a night in none of it', () => {
  // The engine's cold penalty and the spray guide's cold step both read it.
  for (const o of OCCASIONS) assert.ok(Number.isFinite(o.outside) && o.outside >= 0 && o.outside <= 1, `${o.id}: ${o.outside}`);
  assert.equal(occasionById('cozy').outside, 0);
  assert.equal(occasionById('outdoors').outside, 1);
  assert.ok(occasionById('office').outside < occasionById('date').outside && occasionById('date').outside < occasionById('nightout').outside);
});

test('an aquatic suits the office better than a boozy leather, on accords alone', () => {
  const accordsOnly = f => ({ ...f, parfumo: undefined, performance: undefined });
  const office = occasionById('office');
  assert.ok(occasionRaw(accordsOnly(byName('Atlantis Extrait')), office) > occasionRaw(accordsOnly(byName('CH Men Prive')), office));
  const cozy = occasionById('cozy');
  assert.ok(occasionRaw(accordsOnly(byName('Liquid Brun')), cozy) > occasionRaw(accordsOnly(byName('Essence de Blanc')), cozy));
});

test('the occasion scale is fitted to these profiles and this dataset', () => {
  const { scale } = fitOccasionScale();
  assert.deepEqual(OCCASION_SCALE, scale, 'run `node scripts/fit-occasions.mjs --write`');
});

test('occasions resolve by id or label, any case or spacing', () => {
  assert.equal(findOccasion('date').id, 'date');
  assert.equal(findOccasion('Date Night').id, 'date');
  assert.equal(findOccasion('night out').id, 'nightout');
  assert.equal(findOccasion('CASUAL').id, 'casual');
  assert.equal(findOccasion('Everyday').id, 'casual', 'its old name');
  assert.equal(findOccasion('evening'), null);
  // The words people say for one: its phrase in the app, a calendar's title.
  for (const [said, id] of [['night in', 'cozy'], ['workout', 'gym'], ['pool', 'beach'], ['Wedding guest', 'wedding'], ['sleep', 'bedtime'],
    ['holiday party', 'festive'], ['Christmas', 'festive'], ['job interview', 'interview'], ['road trip', 'flight'], ['travel', 'flight']]) {
    assert.equal(findOccasion(said)?.id, id, said);
  }
});

test('no two occasions answer to one name, and each is broad or specific', () => {
  const squash = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const names = OCCASIONS.flatMap(o => [o.id, o.label, ...(o.aliases ?? [])].map(n => [squash(n), o.id]));
  for (const [name, id] of names) assert.deepEqual([...new Set(names.filter(n => n[0] === name).map(n => n[1]))], [id], name);
  // The broad seven are the ones a bottle's own words and the gap finder's uses name.
  assert.deepEqual(BROAD_OCCASIONS.map(o => o.id), ['casual', 'office', 'date', 'nightout', 'formal', 'outdoors', 'cozy']);
  assert.deepEqual(OCCASIONS.filter(o => o.specific).map(o => o.id), ['gym', 'beach', 'wedding', 'bedtime', 'festive', 'interview', 'flight']);
  for (const o of OCCASIONS) {
    assert.ok(o.icon && o.blurb && o.phrase && ['day', 'night'].includes(o.slot), o.id);
    assert.ok(o.id in OCCASION_SCALE, `${o.id}: run \`node scripts/fit-occasions.mjs --write\``);
  }
});

// ---------- Against what members say a bottle is for ----------

// data/fragrantica/occasion-labels.json (python3 scripts/decant.py labels),
// read once: the bottles Fragrantica members' summaries call good or wrong
// for each occasion.
let labelled, checked;
const labels = () => (labelled ??= loadLabelled());
const check = () => (checked ??= Object.fromEntries(checkOccasions(OCCASIONS, labels()).map(r => [r.id, r])));

// How often each occasion's fit has to rank a bottle members call good for it
// over another: [over the other bottles with a summary, over the ones they
// call wrong for it]. A point or so under what `node
// scripts/check-occasions.mjs` printed in December 2026, so a dataset refresh
// passes and a profile that drifts from what people wear doesn't.
const FLOORS = {
  casual: [0.675, 0.855], office: [0.69, 0.825], date: [0.69], nightout: [0.72], formal: [0.7, 0.855], outdoors: [0.695], cozy: [0.73],
  gym: [0.805], beach: [0.85], wedding: [0.805], bedtime: [0.775], festive: [0.76], interview: [0.65, 0.805], flight: [0.64, 0.78],
};

test('every occasion ranks the bottles members call good for it over the rest', () => {
  assert.deepEqual(Object.keys(FLOORS).sort(), OCCASIONS.map(o => o.id).sort(), 'a floor for every occasion');
  for (const o of OCCASIONS) {
    const row = check()[o.id], [rest, con] = FLOORS[o.id];
    assert.ok(row.pro >= 100, `${o.id}: only ${row.pro} bottles called good for it`);
    assert.ok(row.fit.rest >= rest, `${o.id}: ${row.fit.rest.toFixed(3)} against the rest, under ${rest}`);
    if (con != null) {
      assert.ok(row.con >= MIN_AGAINST, `${o.id}: only ${row.con} bottles called wrong for it`);
      assert.ok(row.fit.con >= con, `${o.id}: ${row.fit.con.toFixed(3)} against the bottles called wrong for it, under ${con}`);
    }
  }
});

test('a specific occasion reads its own labels better than the broad one it would have been asked as', () => {
  // What each was asked as before it had a preset, and by how much its own
  // fit has to beat that one's on its labels. The gym's labels are the
  // outdoors' (fresh, light, sporty): what its preset adds is where it's
  // worn, indoors and close to others, so it only has to do as well.
  const BEFORE = { gym: ['outdoors', -0.01], beach: ['outdoors', 0.12], wedding: ['formal', 0.25], bedtime: ['cozy', 0.08], festive: ['cozy', 0.08], interview: ['office', 0.035], flight: ['office', 0.035] };
  assert.deepEqual(Object.keys(BEFORE), OCCASIONS.filter(o => o.specific).map(o => o.id));
  for (const [id, [broad, margin]] of Object.entries(BEFORE)) {
    const own = check()[id].fit, was = agreement(occasionById(broad), labelsFor(id, labels()), labels());
    assert.ok(own.rest - was.rest >= margin, `${id}: ${own.rest.toFixed(3)} against ${broad}'s ${was.rest.toFixed(3)}`);
    if (own.con != null) assert.ok(own.con - was.con >= margin, `${id}: ${own.con.toFixed(3)} against ${broad}'s ${was.con.toFixed(3)}, over the bottles called wrong for it`);
  }
  // And none is a broad one under another name: the best broad fit for a
  // wedding's, a beach's, a bedtime's or the holidays' bottles is far behind.
  for (const id of ['beach', 'wedding', 'bedtime', 'festive']) assert.ok(check()[id].fit.rest - check()[id].broad.rest >= 0.08, id);
});

test('a bottle called both good and wrong for an occasion counts as neither', () => {
  for (const o of OCCASIONS) {
    const { pro, con, rest } = labelsFor(o.id, labels());
    const seen = new Set([...pro, ...con, ...rest]);
    assert.equal(seen.size, pro.length + con.length + rest.length, `${o.id}: a bottle on two sides`);
    assert.ok(seen.size <= labels().records.size && seen.size > labels().records.size * 0.99, `${o.id}: ${labels().records.size - seen.size} bottles called both`);
  }
});
