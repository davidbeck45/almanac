// The notes library's files (data/notes/, src/note-affinity.js) and the
// module that loads them (src/note-data.js): what's written is what
// scripts/notes.mjs makes of the dataset today, every note says enough about
// itself, and a file is asked for once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { mine, libraryFiles, affinityModule, readWords, TABLE_NOTES } from '../scripts/notes.mjs';
import { MATERIALS, materialById, materialOf } from '../src/note-names.js';
import { AFFINITY_NOTES, affinityAt, affinityIndex } from '../src/note-affinity.js';
import { PLACES, loadNoteIndex, loadNote, noteIndexNow, noteNow } from '../src/note-data.js';

const root = new URL('../', import.meta.url);
const text = path => readFileSync(new URL(path, root), 'utf8');
const note = id => JSON.parse(text(`data/notes/${id}.json`));
const index = JSON.parse(text('data/notes/index.json'));

test('data/notes/ and the pair table are what the dataset says today', () => {
  const mined = mine(), files = libraryFiles(mined);
  assert.deepEqual(readdirSync(new URL('data/notes/', root)).sort(), [...files.keys()].sort(), 'a file a note and the index (node scripts/notes.mjs --write)');
  const stale = [...files].filter(([name, body]) => text(`data/notes/${name}`) !== body).map(([name]) => name);
  assert.deepEqual(stale, [], 'out of date: run node scripts/notes.mjs --write');
  assert.equal(text('src/note-affinity.js'), affinityModule(mined), 'out of date: run node scripts/notes.mjs --write');
});

test('every note says what it is, where it comes from, what it does and how to layer it', () => {
  const words = readWords(), ids = new Set(MATERIALS.map(m => m.id));
  assert.deepEqual([...words.keys()].filter(id => !ids.has(id)), [], 'no line for a note there isn’t');
  for (const { id, name } of MATERIALS) {
    const said = words.get(id);
    assert.ok(said, `${name} has no line in data/notes.jsonl`);
    for (const key of ['source', 'role', 'layer']) assert.ok(said[key], `${name}: ${key}`);
    for (const [key, line] of Object.entries(said)) {
      assert.ok(['source', 'molecules', 'role', 'layer', 'know'].includes(key), `${name}: ${key}`);
      assert.ok(line.length <= 280, `${name}, ${key}: ${line.length} characters`);
      assert.match(line, /[.!?”]$/, `${name}, ${key} ends as a sentence`);
      assert.ok(!/['"—–]/.test(line), `${name}, ${key}: curly quotes and no dashes: ${line}`);
      assert.ok(!/\d\s*°|degrees/.test(line), `${name}, ${key} names no temperature`);
    }
  }
  assert.ok([...words.values()].filter(w => w.know).length >= 120, 'a good share have something worth knowing');
});

test('a note’s file holds its page: words, counts, bottles and who it meets', () => {
  assert.match(index.license, /CC BY-NC-SA 4\.0/);
  assert.equal(index.notes.length, MATERIALS.length);
  assert.deepEqual(index.notes.map(n => n.n), index.notes.map(n => n.n).sort((a, b) => b - a), 'most used first');
  for (const { id, n, at, season, smell } of index.notes) {
    const file = note(id);
    assert.equal(file.license, 'CC BY-NC-SA 4.0', id);
    assert.equal(file.n, n, id);
    assert.equal(file.smell, smell, id);
    assert.ok(file.tiers[at] === Math.max(...file.tiers), `${id} mostly sits in the ${PLACES[at]}`);
    if (season) assert.ok(Math.abs(season.reduce((s, x) => s + x, 0) - 100) <= 2, `${id}: seasons ${season}`);
    for (const [other, joint, lift] of file.with) {
      assert.ok(materialById(other) && other !== id, `${id} with ${other}`);
      assert.ok(joint >= 1 && lift > 0, `${id} with ${other}`);
    }
    for (const list of [file.known, file.loved]) for (const [bottle, name, brand, , rating, votes, share] of list) {
      assert.ok(Number.isInteger(bottle) && name && brand && rating > 0 && votes >= 30 && share >= 0.5, `${id}: ${name}`);
    }
    const known = new Set(file.known.map(([bottle]) => bottle));
    assert.ok(!file.loved.length || file.loved.some(([bottle]) => !known.has(bottle)), `${id}: its best loved are its best known again`);
  }
  const oud = note('oud'), saffron = note('saffron');
  assert.ok(oud.n > 10_000 && oud.known.length === 10 && oud.loved.length === 10);
  const [, joint, lift] = oud.with.find(([id]) => id === 'saffron');
  assert.ok(joint > 3000 && lift > 250, 'oud and saffron, the surest bond there is');
  assert.deepEqual(saffron.with.find(([id]) => id === 'oud').slice(1, 3), [joint, lift], 'said the same from both sides');
});

test('the pair model’s table holds the commonest notes’ bonds, the same as their files', () => {
  assert.equal(AFFINITY_NOTES.length, TABLE_NOTES);
  assert.deepEqual(AFFINITY_NOTES, index.notes.slice(0, TABLE_NOTES).map(n => n.id));
  for (const [a, b] of [['oud', 'saffron'], ['vanilla', 'caramel'], ['lavender', 'peach'], ['rose', 'musk']]) {
    const lift = note(a).with.find(([id]) => id === b)[2] / 100;
    assert.ok(Math.abs(affinityAt(affinityIndex(a), affinityIndex(b)) - Math.log(lift)) <= 0.03, `${a} with ${b}`);
  }
  assert.equal(affinityIndex('wolfwood'), -1);
  assert.equal(affinityAt(-1, 3), 0, 'a note too rare for the table says nothing');
});

test('the other names a note goes by lead back to it', () => {
  for (const { id, also = [] } of index.notes) for (const name of also) assert.equal(materialOf(name)?.id, id, `${name} for ${id}`);
  assert.ok(index.notes.filter(n => n.also).length > 40);
});

test('a file is fetched once, kept, and asked for again after a failure', async () => {
  const asked = [];
  let broken = true;
  const load = async path => {
    asked.push(path);
    if (broken) throw new Error('Can’t reach the notes library.');
    return path === 'cumin.json' ? null : text(`data/notes/${path}`);
  };
  assert.equal(noteIndexNow(load), undefined);
  await assert.rejects(loadNoteIndex(load), /Can’t reach/);
  assert.equal(noteIndexNow(load), undefined, 'a failure isn’t kept');
  broken = false;
  const [lib, again] = await Promise.all([loadNoteIndex(load), loadNoteIndex(load)]);
  assert.equal(lib, again);
  assert.equal(noteIndexNow(load), lib);
  assert.deepEqual(asked, ['index.json', 'index.json'], 'once for the failure, once for the two that asked together');
  const oud = lib.byId.get('oud');
  assert.deepEqual([oud.name, oud.group, oud.general, oud.at], ['Oud', 'dark', false, 'base']);
  assert.equal(oud.rank, lib.notes.indexOf(oud) + 1);
  assert.ok(Array.isArray(oud.also) && Array.isArray(oud.season));

  assert.equal(noteNow('oud', load), undefined);
  assert.equal((await loadNote('oud', load)).name, 'Oud');
  assert.equal(noteNow('oud', load).id, 'oud');
  assert.equal(await loadNote('cumin', load), null, 'a file that isn’t there');
  assert.equal(await loadNote('wolfwood', load), null, 'an id that isn’t a note’s is never asked for');
  assert.ok(!asked.includes('wolfwood.json'));
});
