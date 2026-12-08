// Finding bottles by what they are (src/find.js): Wardrobe › Owned's filter
// and the CLI's --find.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { facetsOf, foundBy, findIn } from '../src/find.js';
import * as blend from '../src/blend.js';
import { OCCASIONS } from '../src/occasions.js';

const load = f => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url))).fragrances;
const wardrobe = load('collection');
const named = name => wardrobe.find(f => f.name === name) ?? assert.fail(`no ${name}`);
const names = query => findIn(wardrobe, query).map(r => r.fragrance.name);
const why = (name, query) => foundBy(named(name), query).why;

test('a bottle is found by its name or brand as before, with nothing to explain', () => {
  assert.deepEqual(names('liam'), ['Liam']);
  assert.deepEqual(names('LATTAFA'), ['Liam', 'Vintage Radio']);
  assert.deepEqual(foundBy(named('Liam'), 'liam lattafa'), { hit: true, why: [] });
  assert.deepEqual(foundBy(named('Liam'), '  '), { hit: true, why: [] });
  assert.equal(findIn(wardrobe, '').length, wardrobe.length);
  // A name wins over what the bottle is: Glorious Oud Royal Blanc is found by "oud" whatever it smells of.
  assert.deepEqual(foundBy(named('Glorious Oud Royal Blanc'), 'oud'), { hit: true, why: [] });
});

test('and by what it is: an accord, a note, a style, a season, day or night', () => {
  assert.deepEqual(why('Cream Velvet', 'vanilla'), ['vanilla']);
  assert.deepEqual(why('Sauvage', 'bergamot'), ['Calabrian bergamot'], 'a note as its page lists it');
  assert.deepEqual(why('Sandalwood & Musk', 'skin'), ['skin scent']);
  assert.deepEqual(why('Jake', 'close'), ['wears close']);
  assert.deepEqual(why('Jake', 'intimate'), ['wears close']);
  assert.deepEqual(why('Liquid Brun', 'night'), ['night']);
  assert.deepEqual(why('Essence de Blanc', 'summer day'), ['summer', 'day']);
  assert.deepEqual(why('Cream Velvet', 'autumn'), ['fall']);
  // Typing finds it before the word is whole, from a word's start only.
  assert.deepEqual(why('Cream Velvet', 'van'), ['vanilla']);
  assert.equal(foundBy(named('Cream Velvet'), 'illa').hit, false);
  // Every word has to find something, a name counting as one.
  assert.deepEqual(why('Liam', 'liam fall'), ['fall']);
  assert.equal(foundBy(named('Liam'), 'liam summer').hit, false);
  assert.equal(foundBy(named('Cream Velvet'), 'vanilla zzz').hit, false);
  // What matched is named once, three things at most.
  assert.deepEqual(why('Liquid Brun', 'sweet sweet fall night vanilla'), ['sweet', 'fall', 'night']);
});

test('the wardrobe answers the questions people ask of it', () => {
  const vanilla = names('vanilla'), winter = names('vanilla winter');
  assert.ok(vanilla.includes('Cream Velvet') && vanilla.includes('Liquid Brun') && !vanilla.includes('Sauvage'), vanilla.join(', '));
  assert.ok(winter.length < vanilla.length && winter.every(n => vanilla.includes(n)), 'more words, fewer bottles');
  assert.ok(!winter.includes('Aristo'), 'a spring and summer bottle isn’t a winter one');
  for (const n of names('summer day')) assert.ok(!['Liquid Brun', 'Cream Velvet', 'Terra'].includes(n), n);
  assert.deepEqual(names('close'), ['Jake', 'Shiyaaka Sky']);
  assert.deepEqual(names('zzz'), []);
  // A trace of an accord isn't what a bottle is found by.
  for (const { fragrance: f, why: by } of findIn(wardrobe, 'vanilla')) {
    if (by.includes('vanilla') && f.accords.vanilla !== undefined) assert.ok(f.accords.vanilla >= 40, `${f.name} ${f.accords.vanilla}`);
  }
});

test('and by the occasions its page names, in the words a question comes in', () => {
  assert.deepEqual(why('Cedrus Blanc', 'office'), ['for the office']);
  assert.deepEqual(why('Cedrus Blanc', 'for the office'), ['for the office'], 'filler words ask nothing');
  assert.deepEqual(why('Cedrus Blanc', 'work'), ['for the office']);
  assert.deepEqual(why('Liquid Brun', 'vanilla for a date'), ['vanilla', 'for a date']);
  assert.deepEqual(why('Liquid Brun', 'date night winter'), ['for a date', 'winter']);
  assert.deepEqual(why('Cream Velvet', 'cozy vanilla'), ['for a night in', 'vanilla']);
  // The filter and the page agree: a bottle is found by an occasion exactly when its For line names it.
  const { describeBottle } = blend;
  for (const f of wardrobe) {
    const named = describeBottle(f).for.best.map(b => b.occasion.id);
    for (const [id, word] of [['office', 'office'], ['date', 'date night'], ['nightout', 'night out'], ['formal', 'formal wear'], ['cozy', 'night in'], ['outdoors', 'outdoors'], ['casual', 'casual wear']]) {
      assert.equal(foundBy(f, word).hit, named.includes(id) || `${f.name} ${f.brand}`.toLowerCase().includes(word), `${f.name}: ${word}`);
    }
  }
  // A phrase is read whole: a night in isn't any night scent, and "out" alone isn't the outdoors.
  assert.equal(foundBy(named('Liquid Brun'), 'night in').hit, false);
  assert.deepEqual(why('Liquid Brun', 'night out'), ['for a night out']);
  assert.deepEqual(names('out'), []);
  assert.ok(names('night').includes('Liquid Brun') && !names('night').includes('Cream Velvet'), 'night alone is the night scents');
  // Words that ask nothing find nothing on their own.
  assert.deepEqual(names('for the'), []);
});

test('and by the specific occasions, from the fit its page would call good when asked', () => {
  assert.deepEqual(why('Cedrus Blanc', 'for the gym'), ['for the gym']);
  assert.deepEqual(why('Cream Velvet', 'vanilla bedtime'), ['vanilla', 'for bedtime']);
  assert.deepEqual(why('Infini Rose', 'wedding'), ['for a wedding']);
  assert.deepEqual(why('Terra', 'holiday party'), ['for the holidays'], 'a phrase, read whole');
  assert.deepEqual(why('Sandalwood & Musk', 'job interview'), ['for an interview']);
  assert.deepEqual(why('Atlantis Extrait', 'beach'), ['for the beach']);
  assert.deepEqual(why('Cedrus Blanc', 'travel'), ['for a flight']);
  assert.deepEqual(names('wedding rose'), ['Barakkat Satin Oud', 'Infini Rose', 'Zahri Amara']);
  for (const [name, word] of [['Animal Cafe', 'interview'], ['Terra', 'gym'], ['Sauvage', 'bedtime'], ['Sticky Fingers', 'beach'], ['Essence de Blanc', 'festive'], ['Liquid Brun', 'flight'], ['CH Men Prive', 'wedding']]) {
    assert.equal(foundBy(named(name), word).hit, false, `${name}: ${word}`);
  }
  // The filter and the page agree: a bottle is found by one exactly when its page, asked about it, says Made for or Good for.
  const { describeBottle } = blend;
  for (const f of wardrobe) {
    for (const o of OCCASIONS.filter(x => x.specific)) {
      const said = describeBottle(f, { occasion: o.id }).for.text;
      assert.equal(foundBy(f, o.label.toLowerCase()).hit, /^(Made|Good) for /.test(said), `${f.name}: ${o.id}: ${said}`);
    }
  }
  // Each finds some of the wardrobe and never all of it.
  for (const o of OCCASIONS.filter(x => x.specific)) {
    const found = names(o.label.toLowerCase()).length;
    assert.ok(found >= 3 && found <= wardrobe.length * 0.6, `${o.id}: ${found}`);
  }
});

test('and by the feel its page gives it, in the page\'s own words', () => {
  const { smellOf } = blend;
  for (const f of wardrobe) for (const word of smellOf(f).feel) assert.ok(foundBy(f, word).hit, `${f.name}: ${word}`);
  assert.deepEqual(why('Sticky Fingers', 'dark'), ['dark']);
  assert.deepEqual(why('Atlantis Extrait', 'creamy summer'), ['creamy', 'summer']);
  assert.ok(names('dark').includes('Animal Cafe') && !names('dark').includes('Essence de Blanc'), names('dark').join(', '));
  // CH Men Prive, whiskey over leather, reads boozy, as Fragrantica members call it, and is found by that.
  assert.ok(names('boozy').includes('CH Men Prive'), names('boozy').join(', '));
  // A word that's both a feel and an accord is named once.
  assert.deepEqual(why('Cream Velvet', 'sweet'), ['sweet']);
});

test('a bottle with little on it is still found by what it has', () => {
  const bare = { id: 1, name: 'Liam', brand: 'Lattafa Perfumes' };
  assert.deepEqual(facetsOf(bare), []);
  assert.equal(foundBy(bare, 'lia').hit, true);
  assert.equal(foundBy(bare, 'vanilla').hit, false);
  const plain = { id: 'my:1', name: 'Plain', brand: '', accords: { woody: 100, citrus: 60, vanilla: 34 }, notes: {}, season: { winter: 0.1, spring: 0.3, summer: 0.5, fall: 0.1 }, dayNight: { day: 0.8, night: 0.2 } };
  const labels = facetsOf(plain).filter(f => f.kind === 'accord' || f.kind === 'feel').map(f => f.label);
  assert.ok(labels.includes('woody') && labels.includes('citrus') && !labels.includes('vanilla'), `${labels}: a trace of vanilla isn't what it's found by`);
  assert.equal(new Set(labels).size, labels.length, 'a feel and an accord of one name are one thing to find it by');
  assert.deepEqual(foundBy(plain, 'summer day woody').why, ['summer', 'day', 'woody']);
  assert.equal(facetsOf(plain), facetsOf(plain), 'kept per record');
});

test('a note is found by any of its names, and says the name the bottle gives it', () => {
  const bottles = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url))).fragrances.map(f => ({ ...f, id: String(f.id) }));
  const found = q => bottles.filter(f => foundBy(f, q).hit).map(f => [f.name, foundBy(f, q).why.join(', ')]);
  // Two of David's list cacao, which "cocoa" and "chocolate" both find.
  for (const q of ['cocoa', 'chocolate', 'cacao']) {
    const hits = found(q);
    assert.ok(hits.some(([name, why]) => name === 'Atlantis Extrait' && why === 'cacao'), q);
    assert.ok(hits.some(([name, why]) => name === 'Madagascar Le Baume Vanille' && why === 'cacao'), q);
  }
  // Incense finds olibanum and frankincense, each said as its bottle lists it.
  const incense = Object.fromEntries(found('incense'));
  assert.equal(incense.Rifaaqat, 'olibanum');
  assert.equal(incense.Terra, 'frankincense');
  // A page's second name for a note finds it, said by its first.
  assert.deepEqual(found('nagarmotha'), [['Pheromones', 'cypriol oil']]);
});
