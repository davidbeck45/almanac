// --describe and --find in the terminal (scripts/recommend.mjs): a bottle in
// words, and the bottles owned that are everything asked. Each run is a
// process of its own, which reads the clock as it starts though no answer
// here takes anything from it, so the date matrix runs this file in its
// first cell only (test/dates.mjs HEAVY).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { OCCASIONS } from '../src/occasions.js';

const script = fileURLToPath(new URL('../scripts/recommend.mjs', import.meta.url));
const mock = fileURLToPath(new URL('./mock-fetch.mjs', import.meta.url));
// The CLI against the synthetic forecast, no network.
const cli = (...args) => spawnSync(process.execPath, ['--import', mock, script, ...args], { encoding: 'utf8' });

test('--describe says what a bottle smells like, how it wears and what it\'s for', () => {
  const run = cli('--describe', 'cream velvet');
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, [
    'Cream Velvet (Khadlaj Perfumes)',
    '  Smells  Sweet, creamy and warm. Leads with vanilla and caramel, backed by butter and honey.',
    '  Wears   Opens on caramel and butter, then dries down to vanilla, musk and amber.',
    '  For     Made for a night in or a date, at its best in fall and winter.',
    '',
  ].join('\n'));
  // For an occasion, how it does there leads; a label reads as its id.
  const office = cli('--describe', 'cream velvet', '--occasion', 'Office');
  assert.match(office.stdout, /^Cream Velvet \(Khadlaj Perfumes\) · for the office\n/);
  assert.match(office.stdout, /\n {2}For {5}Not one for the office\. Better for a night in or a date/);
  assert.match(cli('--describe', 'liam', '--occasion', 'brunch').stderr, /Unknown occasion "brunch"/);
  // As data, with every occasion's fit on the engine's scale.
  const json = JSON.parse(cli('--describe', 'liquid brun', '--json').stdout);
  assert.deepEqual([json.name, json.source, json.feel], ['Liquid Brun', 'collection', ['warm', 'spicy', 'sweet']]);
  assert.equal(json.carries, 'Carries a long way and lasts for hours.');
  assert.deepEqual(json.for.best.map(f => f.id), ['date', 'nightout']);
  assert.equal(json.for.occasions.length, OCCASIONS.length);
  assert.doesNotMatch(JSON.stringify(json), /\d\s?°/);
  // A bottle outside the wardrobe comes from the dataset, and says so.
  const aventus = cli('--describe', 'Aventus');
  assert.match(aventus.stdout, /^Aventus \(Creed\), from the Fragrantica dataset\n {2}Smells {2}Smoky, fruity and sweet\./);
  assert.doesNotMatch(aventus.stdout, /Fades early/, 'the middle is the wardrobe\'s, high for the pool: a famous performer isn\'t a fader');
  // Every pick carries the same sentence, so an answer can say what it smells like.
  const picks = JSON.parse(cli('--loc', '40.7,-74', '--json').stdout).slots.map(s => s.pick);
  assert.ok(picks.length >= 1);
  for (const pick of picks) {
    assert.equal(pick.smells, JSON.parse(cli('--describe', pick.name, '--json').stdout).smell, pick.name);
    assert.match(pick.smells, /^[A-Z].*\.$/);
  }
  // In words too, under the pick: what it smells like, then how much to spray.
  assert.match(cli('--loc', '40.7,-74', '--slot', 'night').stdout, /\n {2}→ [^\n]+\n {4}Smells: [A-Z][^\n]+\.\n {4}Spray: /);
  // The whole wardrobe at once, a block a bottle.
  const all = cli('--describe', 'all', '--exclude', 'sauvage');
  assert.equal(all.stdout.split('\n\n').length, 31);
  assert.doesNotMatch(all.stdout, /^Sauvage/m);
  assert.equal(JSON.parse(cli('--describe', 'all', '--json').stdout).bottles.length, 32);
  assert.match(cli('--describe', 'no such bottle anywhere').stderr, /No bottle matches/);
});

test('--find lists the bottles owned that are everything asked, each with what it was found by', () => {
  const run = cli('--find', 'vanilla winter');
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^\d+ of 32 bottles match "vanilla winter":\n/);
  assert.match(run.stdout, /\n {2}Cream Velvet \(Khadlaj Perfumes\): vanilla, winter\n/);
  assert.doesNotMatch(run.stdout, /Aristo|Essence de Blanc/);
  assert.equal(cli('--find', 'lattafa').stdout, '2 of 32 bottles match "lattafa":\n  Liam (Lattafa Perfumes)\n  Vintage Radio (Lattafa Perfumes)\n');
  assert.equal(cli('--find', 'zzz').stdout, 'None of the 32 bottles match "zzz".\n');
  // A bottle switched off is still owned, and says so.
  assert.match(cli('--find', 'close', '--exclude', 'jake').stdout, /Jake \(Hollister\): wears close · switched off\n/);
  const json = JSON.parse(cli('--find', 'skin scent', '--json').stdout);
  assert.deepEqual(json, { query: 'skin scent', count: 1, of: 32, matches: [{ name: 'Sandalwood & Musk', brand: 'Banana Republic', why: ['skin scent'] }] });
});
