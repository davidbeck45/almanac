import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadPool, fromPool } from '../src/fragrantica.js';
import { customRecord } from '../src/custom.js';
import { ACCORD_SHARE, SHORT_WORD, scentVector, similarity, centroid, sharedTraits, nearestOf, slipsTo, spellNote } from '../src/similar.js';

const dir = new URL('../data/fragrantica/', import.meta.url);
const pool = await loadPool(async path => {
  const file = new URL(path, dir);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
});
const inPool = id => fromPool(pool, pool.index.get(String(id)));
const wardrobe = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url))).fragrances;
const owned = name => wardrobe.find(f => f.name === name);

const liquidBrun = inPool(94713), althair = inPool(84109), atlantis = inPool(113595);
const cdnim = inPool(34696), aventus = inPool(9828), sauvage = inPool(31861), angel = inPool(704);

test('dupes score high, different directions low', () => {
  assert.ok(similarity(liquidBrun, althair) > 0.85, `Liquid Brun–Althaïr ${similarity(liquidBrun, althair)}`);
  assert.ok(similarity(cdnim, aventus) > 0.7, `CDNIM–Aventus ${similarity(cdnim, aventus)}`);
  assert.ok(similarity(atlantis, liquidBrun) < 0.25, `Atlantis–Liquid Brun ${similarity(atlantis, liquidBrun)}`);
  assert.ok(similarity(sauvage, angel) < 0.15, `Sauvage–Angel ${similarity(sauvage, angel)}`);
});

test('similarity is symmetric, within 0..1, and 1 for a bottle with itself', () => {
  const sample = Array.from({ length: 120 }, (_, k) => fromPool(pool, (k * 7919) % pool.count));
  for (let i = 0; i < sample.length; i++) {
    const a = sample[i], b = sample[(i * 31 + 5) % sample.length];
    const ab = similarity(a, b);
    assert.ok(ab >= 0 && ab <= 1 + 1e-9, `${a.name}–${b.name} ${ab}`);
    assert.ok(Math.abs(ab - similarity(b, a)) < 1e-12);
    assert.ok(Math.abs(similarity(a, a) - 1) < 1e-9, a.name);
  }
});

test('an owned bottle matches its own pool row: notes compare on the pool’s footing', () => {
  for (const f of wardrobe) {
    const i = pool.index.get(String(f.id));
    if (i == null) continue;
    assert.ok(similarity(f, fromPool(pool, i)) > 0.9, f.name);
  }
});

test('vectors are cached per record and pass through', () => {
  const v = scentVector(liquidBrun);
  assert.equal(scentVector(liquidBrun), v);
  assert.equal(scentVector(v), v);
  assert.ok(v.notes.size <= 8 && v.acc.size > 0);
  assert.ok(Math.abs([...v.acc.values()].reduce((s, x) => s + x * x, 0) - 1) < 1e-9, 'unit');
});

test('a bottle without notes compares on accords alone', () => {
  const mine = customRecord({ name: 'Mine', accords: ['vanilla', 'sweet', 'warm spicy', 'amber'] });
  const x = scentVector(mine), y = scentVector(liquidBrun);
  assert.equal(x.notes.size, 0);
  let acc = 0;
  for (const [k, w] of x.acc) acc += w * (y.acc.get(k) ?? 0);
  assert.ok(Math.abs(similarity(mine, liquidBrun) - acc) < 1e-12);
  assert.ok(similarity(mine, liquidBrun) > similarity(mine, atlantis));
  assert.equal(ACCORD_SHARE, 0.6);
});

test('a centroid sits between what it was made of', () => {
  const both = centroid([owned('Liquid Brun'), owned('Amber Empire')]);
  assert.ok(similarity(both, owned('Liquid Brun')) > similarity(both, atlantis));
  assert.ok(similarity(both, owned('Amber Empire')) > similarity(both, atlantis));
  assert.ok(Math.abs(similarity(centroid([liquidBrun]), liquidBrun) - 1) < 1e-9);
  // Weights pull it toward one side.
  const leaning = centroid([liquidBrun, atlantis], [3, 1]);
  assert.ok(similarity(leaning, liquidBrun) > similarity(leaning, atlantis));
});

test('shared traits name what two bottles have in common, strongest first', () => {
  const shared = sharedTraits(liquidBrun, althair);
  assert.ok(shared.length <= 4 && shared.length >= 3);
  assert.ok(shared.some(t => t.includes('vanilla')), shared.join(', '));
  assert.deepEqual(sharedTraits(liquidBrun, althair, 2), shared.slice(0, 2));
  assert.ok(!sharedTraits(sauvage, angel).includes('vanilla'));
});

test('shared traits keep different things apart and leave out repeats', () => {
  // Notes fold into the accord they name; kinds of notes and the spicy accords stay apart.
  const a = { accords: { 'warm spicy': 80, 'fresh spicy': 80, vanilla: 70 }, notes: { base: ['Bourbon Vanilla', 'Green Notes', 'Sea Notes', 'Violet Leaf'] } };
  const traits = sharedTraits(a, { ...a }, 10);
  assert.deepEqual([...traits].sort(), ['bourbon vanilla', 'crisp spice', 'green notes', 'sea notes', 'violet leaf', 'warm spice']);
  // Accords read as the engine's nouns, and fold with their own note: aldehydic with aldehydes, musky with musk.
  const soft = { accords: { aldehydic: 90, musky: 80, woody: 60 }, notes: { base: ['Aldehydes', 'White Musk', 'Cedar'] } };
  assert.deepEqual(sharedTraits(soft, { ...soft }, 10).sort(), ['aldehydes', 'cedar', 'white musk', 'woods']);
  assert.deepEqual(sharedTraits({ accords: { fresh: 90, 'fresh spicy': 80, woody: 70 }, notes: { base: ['Woody Notes'] } },
    { accords: { fresh: 90, 'fresh spicy': 80, woody: 70 }, notes: { base: ['Woody Notes'] } }), ['woody notes', 'fresh notes']);
  // Across David's bottles and their nearest neighbours, no name repeats another.
  const words = name => new Set(name.split(/[^a-z0-9]+/).filter(w => w && w !== 'notes').map(w => w.replace(/[eys]+$/, '')));
  const within = (x, y) => [...x].every(w => y.has(w));
  const sample = Array.from({ length: 1500 }, (_, k) => fromPool(pool, (k * 7) % pool.count));
  for (const f of wardrobe) {
    const near = sample.map(r => [r, similarity(f, r)]).sort((p, q) => q[1] - p[1]).slice(0, 5);
    for (const [r] of near) {
      const shown = sharedTraits(f, r).map(words);
      assert.ok(shown.every((x, i) => shown.every((y, j) => i === j || !within(x, y))), `${f.name} / ${r.name}: ${sharedTraits(f, r)}`);
    }
  }
});

test('nearestOf finds the closest of a list', () => {
  const list = wardrobe.map(f => scentVector(f));
  const { index, sim } = nearestOf(althair, list);
  assert.equal(wardrobe[index].name, 'Liquid Brun');
  assert.ok(sim > 0.85);
  assert.deepEqual(nearestOf(althair, []), { index: -1, sim: 0 });
});

test('a misspelling is a slip or two from what it means, by how long the word is', () => {
  for (const [word, name, slips] of [
    ['lavender', 'lavender', 0], ['lavendar', 'lavender', 1], ['sandlewood', 'sandalwood', 2], ['frankinsence', 'frankincense', 2], ['peppr', 'pepper', 1], ['tobaco', 'tobacco', 1],
    ['irsi', 'iris', 1], ['muks', 'musk', 1], // two neighbours swapped
    ['irus', 'iris', Infinity], ['rosa', 'rose', Infinity], // any other slip turns too many four-letter words into a note
    ['oud', 'odu', Infinity], ['figs', 'fig', Infinity], ['lemom', 'melon', Infinity], ['cedarwood', 'sandalwood', Infinity],
  ]) assert.equal(slipsTo(word, name), slips, `${word} for ${name}`);
  assert.equal(SHORT_WORD, 4);
  // The root of a word counts by the letters typed: "irises" is six, though its root is four.
  assert.equal(slipsTo('irus', 'iris', 6), 1);
});

test('a note’s name is said the same every time it’s asked', () => {
  for (const name of ['Vanille', 'Cypriol Oil or Nagarmotha', 'Lime (Linden) Blossom', 'Myrhh']) assert.equal(spellNote(name), spellNote(name));
  assert.equal(spellNote('Myrhh'), 'myrrh');
});
