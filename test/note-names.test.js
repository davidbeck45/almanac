// Which material a note's name means (src/note-names.js): the shelves, the
// ids a note's page goes by, and the names that trip a first-match table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROUPS, MATERIALS, materialById, materialOf, materialRows, cleanName } from '../src/note-names.js';
import { ACCORDS } from '../src/accords.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test('every material stands on a shelf, under an id its page can go by', () => {
  const shelves = new Map(GROUPS.map(g => [g.id, g]));
  assert.equal(shelves.size, GROUPS.length, 'shelf ids are unique');
  for (const { id, label, accord } of GROUPS) {
    assert.ok(ACCORDS[accord], `${label} takes its color from an accord the app has: ${accord}`);
    assert.ok(MATERIALS.filter(m => m.group === id && !m.general).length >= 5, `${label} holds enough to browse`);
  }
  const ids = new Set(MATERIALS.map(m => m.id));
  assert.equal(ids.size, MATERIALS.length, 'one id a material');
  for (const m of MATERIALS) {
    assert.match(m.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${m.name}: ${m.id}`);
    assert.ok(shelves.has(m.group), `${m.name}: ${m.group}`);
    assert.equal(materialById(m.id), m);
  }
  assert.equal(materialById('wolfwood'), null);
  assert.ok(MATERIALS.filter(m => m.general).length < 25, 'only names of a kind of smell are general');
});

test('a material’s own name finds it, and no pattern is shadowed by one above it', () => {
  for (const m of MATERIALS) {
    const own = [m.name, ...m.name.split(' and ')].map(materialOf);
    assert.ok(own.includes(m), `${m.name} reads as ${own[0]?.name}`);
  }
  assert.equal(materialRows().length, MATERIALS.length);
});

test('names read whatever their case, accents and apostrophes', () => {
  assert.equal(cleanName('  Fleur  d’Oranger '), "fleur d'oranger");
  assert.equal(materialOf('Fleur d’Oranger').id, 'orange-blossom');
  assert.equal(materialOf('MATÉ').id, materialOf('mate').id);
  assert.equal(materialOf('Crème Brûlée').id, 'custard');
  for (const nothing of ['', null, undefined, 'Tennis Ball']) assert.equal(materialOf(nothing), null);
});

test('the names that hold another’s mean themselves', () => {
  const pairs = {
    'Cotton Candy': 'cotton-candy', 'Cotton Flower': 'cotton-and-linen', 'Prickly Pear': 'cactus', Pear: 'pear', 'Fig Blossom': 'fruit-blossom', 'Almond Blossom': 'fruit-blossom',
    'Rose Hip': 'rose-hip', Rosemary: 'rosemary', 'Lime Blossom': 'linden-blossom', Lime: 'lime', 'Lime (Linden) Blossom': 'linden-blossom', 'Ginger Lily': 'ginger-lily', Ginger: 'ginger',
    Muskmelon: 'melon', 'Musk Mallow': 'ambrette', 'Cotton Musk': 'white-musk', 'Woody Amber': 'amberwood', 'Grey Amber': 'ambergris', Ambrarome: 'labdanum', 'Rock Rose': 'labdanum',
    'Vanilla Orchid': 'vanilla', 'Dulce de Leche': 'caramel', 'Currant Syrup': materialOf('Currant').id, Honeydew: 'melon', Honeysuckle: 'honeysuckle', Siam: 'benzoin',
  };
  for (const [name, id] of Object.entries(pairs)) assert.equal(materialOf(name)?.id, id, name);
});

test('nearly every note the dataset’s bottles list has a material', () => {
  const pool = read('data/fragrantica/pool-notes.json');
  let slots = 0, named = 0;
  for (const row of pool.no) for (let i = 0; i < row.length; i += 2) {
    slots++;
    if (materialOf(pool.notes[row[i] >> 2])) named++;
  }
  assert.ok(named / slots >= 0.99, `${(100 * named / slots).toFixed(2)}% of the pool’s strongest notes`);
});
