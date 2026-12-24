// What goes with a note, or a few put down together (src/complements.js), on
// the library's own files: answers a perfumer would nod at, the rules that
// keep the lists worth reading, and the bottles that hold the notes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WAYS, wayOf, bondsOf, bondWord, betweenThem, goesWith, pyramidOf, mixing, shareOf, bottlesWith, noteCounts, holdingAll, layersFor, MOST_NOTES,
} from '../src/complements.js';
import { loadNote, loadNoteIndex } from '../src/note-data.js';
import { MATERIALS, materialById } from '../src/note-names.js';
import { rankedPairs } from '../src/blend.js';

const load = async path => readFileSync(new URL(`../data/notes/${path}`, import.meta.url), 'utf8');
const wardrobe = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url), 'utf8')).fragrances;
const index = await loadNoteIndex(load);
const put = ids => Promise.all(ids.split('+').map(id => loadNote(id, load)));
const answer = async (ids, options) => goesWith(await put(ids), index, options);
const idsOf = rows => rows.map(row => row.id);

test('each note has one thing it does to the ones it joins', () => {
  const does = new Map(WAYS.map(way => [way.id, 0]));
  for (const { id, name } of MATERIALS) {
    const way = wayOf(id);
    assert.ok(way, `${name} does nothing`);
    does.set(way.id, does.get(way.id) + 1);
  }
  for (const [id, n] of does) assert.ok(n >= 8, `${id}: ${n} notes`);
  assert.equal(wayOf('bergamot').id, 'brighten');
  assert.equal(wayOf('coffee').id, 'darken');
  assert.equal(wayOf('coconut').id, 'soften');
  // Against its shelf, by how it smells: dried fruit is no juicier, and gin is cold.
  assert.deepEqual(['dates', 'dried-fruits', 'gin', 'champagne', 'sorbet', 'rum'].map(id => wayOf(id).id), ['sweeten', 'sweeten', 'freshen', 'brighten', 'juice', 'warm']);
  assert.equal(wayOf('wolfwood'), null);
  for (const { label, does: does_, why } of WAYS) {
    assert.match(label, /^[A-Z]/);
    assert.match(does_, /^[a-z]+s\b/, `“Rum ${does_}”`);
    assert.match(why, /\.$/);
  }
});

test('a note goes with what perfumers put beside it', async () => {
  const goes = {
    oud: ['saffron', 'rose', 'incense', 'patchouli'], vanilla: ['cinnamon', 'rum', 'coconut'], lavender: ['geranium', 'tonka-bean', 'bergamot'],
    coffee: ['tobacco', 'rum', 'cinnamon'], tobacco: ['rum', 'honey', 'whisky'], saffron: ['oud', 'rose', 'leather'], iris: ['ambrette', 'violet-leaf'], fig: ['cedar', 'salt'],
  };
  const seldom = { vanilla: 'freshen', oud: 'brighten', tobacco: 'brighten', vetiver: 'sweeten', bergamot: 'darken' };
  const rare = { oud: 'marine-notes', vanilla: 'seaweed', lavender: 'peach', saffron: 'mint' };
  for (const [id, want] of Object.entries(goes)) {
    const { best } = await answer(id);
    assert.ok(best.length === 8, `${id}: ${idsOf(best)}`);
    for (const other of want) assert.ok(idsOf(best).includes(other), `${id} with ${other}, not only ${idsOf(best)}`);
  }
  for (const [id, way] of Object.entries(seldom)) assert.ok(idsOf((await answer(id)).seldom).includes(way), `${id} is seldom asked to ${way}`);
  for (const [id, other] of Object.entries(rare)) assert.ok(idsOf((await answer(id)).rare).includes(other), `${id} rarely with ${other}`);
});

test('the lists lead with notes from other shelves, two a shelf at most and never two of a kind', async () => {
  for (const { id, general } of MATERIALS) {
    if (general) continue;
    const [note] = await put(id), { best, ways, all, own, rare } = goesWith([note], index), shelf = materialById(id).group;
    const shelves = new Map();
    for (const row of best) {
      assert.notEqual(row.group, shelf, `${id}: ${row.id} is its own shelf’s`);
      assert.ok(!row.general && row.id !== id);
      assert.ok(row.joint >= 0.01 * note.n, `${id} with ${row.id}: only ${row.joint} bottles`);
      shelves.set(row.group, (shelves.get(row.group) ?? 0) + 1);
    }
    assert.ok([...shelves.values()].every(n => n <= 2), `${id}: ${idsOf(best)}`);
    assert.ok(!(idsOf(best).includes('incense') && idsOf(best).includes('frankincense')), id);
    assert.deepEqual(all.map(r => r.strength), all.map(r => r.strength).sort((a, b) => b - a), 'strongest first');
    for (const row of all) assert.ok(row.joint >= 5 && row.times >= 1.1, `${id} with ${row.id}`);
    for (const row of own) assert.equal(row.group, shelf);
    for (const row of rare) assert.ok(row.most <= 0.8, `${id} meets ${row.id} at ${row.most}`);
    for (const way of ways) for (const row of way.picks) assert.equal(wayOf(row.id).id, way.id);
    // What its shelf does it does already: nobody "seldom brightens" a lemon.
    const already = { citrus: 'brighten', fruit: 'juice', white: 'bloom', flower: 'bloom', spice: 'spice', sweet: 'sweeten', wood: 'ground', resin: 'warm', dark: 'darken' }[shelf];
    assert.ok(!idsOf(goesWith([note], index).seldom).includes(already), `perfumers seldom ${already} ${id}`);
  }
});

test('a few notes together ask for what goes with every one of them', async () => {
  const both = await answer('oud+rose');
  assert.ok(idsOf(both.best).slice(0, 3).includes('saffron'), idsOf(both.best).join());
  for (const row of [...both.best, ...both.ways.flatMap(w => w.picks)]) {
    assert.deepEqual(row.bonds.map(b => b.name), ['Oud', 'Rose']);
    assert.ok(row.least >= 0.8, `${row.id} seldom meets one of them (${row.least})`);
  }
  assert.ok(idsOf(both.seldom).includes('brighten'), idsOf(both.seldom).join());
  assert.ok(idsOf(both.ways.find(way => way.id === 'sweeten').picks).includes('dates'), 'what sweetens oud and rose is dates');
  // Three warm notes ask for a fourth; the order they're put down in says nothing.
  const three = await answer('vanilla+rum+tobacco'), turned = await answer('tobacco+vanilla+rum');
  assert.ok(['chocolate', 'coffee', 'cognac'].some(id => idsOf(three.best).slice(0, 4).includes(id)), idsOf(three.best).join());
  assert.deepEqual(idsOf(three.best), idsOf(turned.best));
  assert.equal(MOST_NOTES, 4);
  const four = await answer('vanilla+rum+tobacco+oud');
  assert.ok(four.best.length > 0, 'four still have company');
  assert.deepEqual(goesWith([], index), { best: [], ways: [], seldom: [], all: [], own: [], rare: [] });
});

test('two notes put down say how they get along', async () => {
  const chosen = await put('oud+rose+marine-notes');
  const between = betweenThem(chosen, index);
  assert.equal(between.length, 3);
  assert.deepEqual([between[0].a.name, between[0].b.name, between[0].word], ['Oud', 'Rose', 'Good friends']);
  assert.ok(between[0].joint > 5000);
  assert.equal(between.at(-1).word, 'Rarely together');
  assert.ok(between[0].times > between[1].times);
  // Two that no perfume lists together: apart where chance would have them meet, and no telling where it wouldn't.
  const [apart] = betweenThem(await put('iris+pumpkin'), index), [rare] = betweenThem(await put('boronia+gentian'), index);
  assert.deepEqual([apart.joint, apart.word, Math.round(apart.chance)], [0, 'Rarely together', 16]);
  assert.deepEqual([rare.joint, rare.word], [0, 'Too rare to say']);
  assert.ok(rare.chance < 1 && !('chance' in between[0]));
  assert.ok(idsOf((await answer('pumpkin')).rare).includes('iris'), 'and a note it never meets is one it’s rarely with');
  assert.deepEqual([3, 1.6, 1.2, 1, 0.7, 0.4].map(bondWord), ['Made for each other', 'Good friends', 'They get along', 'Neither here nor there', 'Seldom together', 'Rarely together']);
});

test('a missing part of the pyramid gets the notes that go best there', async () => {
  const chosen = await put('oud+rose'), parts = pyramidOf(chosen, goesWith(chosen, index), index);
  assert.deepEqual(parts.map(p => p.at), ['top', 'heart', 'base']);
  assert.deepEqual(parts.map(p => idsOf(p.notes)), [[], ['rose'], ['oud']]);
  assert.equal(parts[0].add.length, 2);
  assert.ok(parts[0].add.every(row => row.at === 'top'));
  assert.deepEqual(parts.slice(1).map(p => p.add), [[], []], 'nothing for a part that has one');
});

test('some notes go with anything, some keep to their favorites', async () => {
  const says = async id => mixing((await put(id))[0], index);
  for (const id of ['sandalwood', 'musk', 'cedar', 'bergamot']) assert.equal(await says(id), 'easy', id);
  for (const id of ['oud', 'saffron', 'tobacco', 'coconut', 'cream']) assert.equal(await says(id), 'choosy', id);
  assert.equal(await says('vanilla'), null, 'one in between says neither');
  assert.equal(await says('truffle'), null, 'nor does a rare one');
  assert.equal(await says('woods'), null, 'nor a general one');
});

test('a note’s bonds read the same from both sides, and a strong rare one gives way to a sure one', async () => {
  const [vanilla, rum] = await put('vanilla+rum');
  const there = bondsOf(vanilla, index).get('rum'), back = bondsOf(rum, index).get('vanilla');
  assert.deepEqual([there.joint, there.times, there.strength], [back.joint, back.times, back.strength]);
  const amaretto = [...bondsOf(vanilla, index).values()].filter(b => b.joint < 100 && Math.abs(b.times - there.times) < 0.1);
  assert.ok(amaretto.length && amaretto.every(b => b.strength < there.strength), 'the same times on fewer bottles says less');
  assert.equal(bondsOf(vanilla, index), bondsOf(vanilla, index), 'worked out once');
});

test('the bottles that hold a note, or all of them, the ones they lead first', () => {
  const vanilla = bottlesWith(wardrobe, 'vanilla');
  assert.ok(vanilla.length >= 12);
  assert.deepEqual(vanilla.map(b => b.share), vanilla.map(b => b.share).sort((a, b) => b - a));
  assert.ok(vanilla.every(b => /vanil/i.test(b.note)), vanilla.map(b => b.note).join());
  assert.equal(noteCounts(wardrobe).get('vanilla'), vanilla.length);
  assert.equal(shareOf(vanilla[0].frag, 'vanilla'), vanilla[0].share);
  assert.equal(shareOf(vanilla[0].frag, 'wolfwood'), 0);
  const both = holdingAll(wardrobe, ['oud', 'rose']);
  assert.ok(both.length && both.every(b => shareOf(b.frag, 'oud') >= 0.25 && shareOf(b.frag, 'rose') >= 0.25));
  assert.deepEqual(holdingAll(wardrobe, ['oud', 'marine-notes', 'rice']), []);
  assert.deepEqual(bottlesWith([], 'oud'), []);
});

test('bottles are layered for the notes: two that bring them between them', async () => {
  const pairs = rankedPairs(wardrobe);
  const one = await put('coffee'), layers = layersFor(one, goesWith(one, index), pairs);
  assert.ok(layers.length >= 2, 'Animal Cafe is the one bottle where voters pick out coffee, so it’s in every pair');
  for (const { base, pair, brings } of layers) {
    assert.equal(brings[0].id, 'coffee');
    assert.ok(shareOf(brings[0].frag, 'coffee') >= 0.25);
    assert.deepEqual(new Set(brings.map(b => b.frag.id)), new Set([base.id, pair.fragrance.id]), 'each bottle brings one');
    assert.ok(pair.score >= 0.45 && !pair.tooAlike);
  }
  const two = await put('vanilla+rum'), for2 = layersFor(two, goesWith(two, index), pairs);
  for (const { brings } of for2) {
    assert.deepEqual(brings.map(b => b.id), ['vanilla', 'rum']);
    assert.notEqual(brings[0].frag, brings[1].frag, 'neither has both to itself');
  }
  const used = new Map();
  for (const { base, pair } of layers) for (const id of [base.id, pair.fragrance.id]) used.set(id, (used.get(id) ?? 0) + 1);
  assert.ok([...used.values()].every(n => n <= 2), 'no bottle in more than two');
  assert.deepEqual(layersFor(one, goesWith(one, index), []), []);
});
