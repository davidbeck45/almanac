import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noteFamily, noteFamilies, layerPair, layerPick, layerPicks, layerProfile, complementOf, commonNotes, noteAffinity, noteBonds, noteByNote, oftenWords, pairWhy, pairingMeans, pairingKept, warmPairing, PART } from '../src/layering.js';
import { fromFragrantica } from '../src/fragrantica.js';
import { applySkin } from '../src/skin.js';
import { heaviness } from '../src/accords.js';
import { DEFAULT_HIDDEN } from '../src/hidden.js';

const load = f => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url))).fragrances;
const wardrobe = load('collection');
const demo = wardrobe.filter(f => !DEFAULT_HIDDEN.includes(String(f.id)));
const catalog = load('catalog');

function bottle(id, accords, notes) {
  return { id, name: id, brand: 'Test', accords, notes, season: {}, dayNight: {} };
}
const GOURMAND = bottle('gourmand', { vanilla: 100, caramel: 80, sweet: 70 }, { top: ['Caramel'], base: ['Vanilla', 'Tonka Bean'] });
const GOURMAND_TWIN = bottle('twin', { vanilla: 100, sweet: 85, caramel: 75 }, { top: ['Caramel'], base: ['Vanilla', 'Tonka'] });
const WOODY = bottle('woody', { woody: 100, 'fresh spicy': 60, earthy: 45 }, { top: ['Black Pepper'], base: ['Cedar', 'Vetiver'] });
const MARINE = bottle('marine', { aquatic: 100, fresh: 80, ozonic: 60 }, { top: ['Sea Notes'], base: ['Musk'] });

const hotHumidDay = { feelsF: 92, humidity: 75, category: 'clear', date: new Date('2026-08-05T12:00:00'), lat: 40 };
const coldNight = { feelsF: 28, humidity: 60, category: 'clear', date: new Date('2027-01-15T12:00:00'), lat: 40 };
const coolNight = { feelsF: 50, humidity: 60, category: 'clear', date: new Date('2026-11-15T12:00:00'), lat: 40 };
// A dataset bottle by id (data/fragrantica/r/).
const dataset = id => fromFragrantica(String(id), JSON.parse(readFileSync(new URL(`../data/fragrantica/r/${id % 512}.json`, import.meta.url)))[id]);
const named = name => demo.find(f => f.name === name);

test('notes map to accord families, specific names first', () => {
  assert.equal(noteFamily('Tonka Bean'), 'vanilla');
  assert.equal(noteFamily('Bourbon Vanilla'), 'vanilla');
  assert.equal(noteFamily('Orange Blossom'), 'white floral');
  assert.equal(noteFamily('Grapefruit'), 'citrus');
  assert.equal(noteFamily('Kyara Incense'), 'oud');
  assert.equal(noteFamily('Ginger Flower'), 'white floral');
  assert.equal(noteFamily('Guaiac Wood'), 'woody');
  assert.equal(noteFamily('Coconut Milk'), 'coconut');
  assert.equal(noteFamily('Hazelnut'), 'nutty');
  assert.equal(noteFamily('Black Tea'), 'tea');
  assert.equal(noteFamily('Tea Rose'), 'rose');
  assert.equal(noteFamily('Fig Leaf'), 'green');
  assert.equal(noteFamily('Fig'), 'fruity');
  assert.equal(noteFamily('Rosemary'), 'herbal');
  assert.equal(noteFamily('Rosewood'), 'woody');
  assert.equal(noteFamily('Peppermint'), 'herbal');
  assert.equal(noteFamily('Salted Egg Yolk'), 'savory');
  assert.equal(noteFamily('Sea Salt'), 'aquatic');
  // Rules for notes the others miss come last, so they take nothing from them.
  assert.equal(noteFamily('Orchid'), 'floral');
  assert.equal(noteFamily('Vanilla Orchid'), 'vanilla');
  assert.equal(noteFamily('Smoke'), 'balsamic');
  assert.equal(noteFamily('Birch Smoke'), 'leather');
  assert.equal(noteFamily('Myrhh'), noteFamily('Myrrh'));
  assert.equal(noteFamily('Coumarin'), 'vanilla');
  assert.equal(noteFamily('Fruity Notes'), 'fruity');
  assert.equal(noteFamily('Grapefruit'), 'citrus');
  // The wardrobe's hidden bottles, and the originals dupes lean on, count too.
  const unmapped = [...wardrobe, ...catalog, ...load('originals')].flatMap(f => Object.values(f.notes).flat().filter(n => !noteFamily(n)).map(n => `${n} (${f.name})`));
  assert.deepEqual(unmapped, [], 'every note in the data has a family');
});

test('nearly every note in the suggestion pool has a family too', () => {
  // A bottle added to Mine or opened from Discover layers by its notes as well. Of the pool's
  // 68,743 strongest-8 note slots, 1,010 had no family in October 2026 and 152 (0.22%) now.
  const { notes, no } = JSON.parse(readFileSync(new URL('../data/fragrantica/pool-notes.json', import.meta.url)));
  const known = notes.map(n => noteFamily(n) !== null);
  let slots = 0, missing = 0;
  for (const row of no) {
    for (let j = 0; j < row.length; j += 2, slots++) missing += known[row[j] >> 2] ? 0 : 1;
  }
  assert.ok(missing / slots < 0.003, `${missing} of ${slots} pool note slots have no family: add rules to the end of NOTE_FAMILIES`);
  // The leftovers' rules, and names Fragrantica spells its own way.
  for (const [name, want] of [['Creme Brulee', 'caramel'], ['Night blooming Cereus', 'white floral'], ['Copaiba balm', 'balsamic'],
    ['Cade oil', 'leather'], ['Shiso', 'herbal'], ['Malt', 'nutty'], ['Tequila', 'whiskey'], ['Spruce', 'woody'], ['Skin', 'musky'],
    ['Acácia', 'floral'], ['Marshamallow', 'sweet'], ['Cinammon', 'warm spicy'], ['White Tabacco', 'tobacco']]) {
    assert.equal(noteFamily(name), want, name);
  }
  // A note named for a fabric, a candle or skin it isn't, from bottles past the pool: Horse skin is a hide, Corn Silk
  // a green, Bushman Candle a resinous plant, Candlenut a nut, Timbersilk a woody molecule, Tuberolide a creamy lactone.
  for (const [name, want] of [['Horse skin', 'leather'], ['Corn Silk', 'green'], ['Bushman Candle', 'balsamic'], ['Candlenut', 'nutty'],
    ['Timbersilk™', 'woody'], ['Tuberolide', 'white floral'], ['Soapwort', 'floral'], ['Candle Wax', 'powdery'], ['Silk', 'musky']]) {
    assert.equal(noteFamily(name), want, name);
  }
});

test('notes between families count toward each, the main one most', () => {
  assert.deepEqual(noteFamilies('Labdanum').map(([f]) => f), ['balsamic', 'amber']);
  assert.deepEqual(noteFamilies('Ambroxan').map(([f]) => f), ['amber', 'woody', 'musky']);
  const [[, main], [, other]] = noteFamilies('Tonka Bean');
  assert.ok(main > other && Math.abs(main + other - 1) < 1e-9);
  assert.deepEqual(noteFamilies('Bergamot'), [['citrus', 1]]);
  assert.deepEqual(noteFamilies('Unobtainium'), []);
  // Names that only look like another family: icing is sweet, a snowdrop a
  // flower, fior di latte milk without cocoa, and dragonfruit's spelling.
  const families = name => noteFamilies(name).map(([f]) => f);
  for (const [name, want] of [['Frosting', ['sweet']], ['Frosting [Glacé]', ['sweet']], ['Snowdrops', ['floral', 'green']], ['Fior di Latte', ['lactonic']],
    ['Dragonfruit', ['tropical']], ['Dragon fruit', ['tropical']], ['Snow', ['fresh', 'ozonic']], ['Ice', ['fresh', 'ozonic']], ['Caffè Latte', ['cacao', 'lactonic']]]) {
    assert.deepEqual(families(name), want, name);
  }
  // The labdanum in a resin bottle bridges to an amber one.
  const resin = bottle('resin', { balsamic: 100 }, { base: ['Labdanum'] });
  assert.ok(layerProfile(resin).profile.amber > 0);
});

test('notes count by how strongly voters smell them', () => {
  const notes = { top: ['Bergamot'], base: ['Vanilla', 'Cedar'] };
  const plain = bottle('plain', { vanilla: 100 }, notes);
  const voted = { ...plain, noteVotes: { Vanilla: 900, Cedar: 300, Bergamot: 30 } };
  assert.ok(layerProfile(voted).profile.citrus < layerProfile(plain).profile.citrus / 2, 'bergamot barely comes through');
  assert.ok(layerProfile(voted).profile.vanilla > layerProfile(plain).profile.vanilla);
  // A note nobody smells in one bottle doesn't tie it to another.
  const partner = bottle('partner', { citrus: 100 }, { top: ['Bergamot', 'Lemon'], base: ['Cedar'] });
  const shared = b => layerPair(b, partner).reasons.find(r => r.text.startsWith('Shared'))?.text;
  assert.equal(shared(plain), 'Shared cedar and bergamot tie them together');
  assert.equal(shared(voted), 'Shared cedar ties them together');
});

test('pairing rules cover most of how real bottles meet', () => {
  // A family pair with no rule counts as neither good nor bad, which quietly
  // favors bottles whose families the table happens to know.
  const profiles = [...demo, ...catalog].map(f => layerProfile(f).profile);
  let all = 0, ruled = 0;
  const missing = {};
  for (const p of profiles) {
    for (const q of profiles) {
      if (p === q) continue;
      for (const [fa, pa] of Object.entries(p)) {
        for (const [fb, pb] of Object.entries(q)) {
          if (fa === fb) continue;
          all += pa * pb;
          if (complementOf(fa, fb) !== undefined) ruled += pa * pb;
          else missing[`${fa} + ${fb}`] = (missing[`${fa} + ${fb}`] ?? 0) + pa * pb;
        }
      }
    }
  }
  const top = Object.entries(missing).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
  assert.ok(ruled / all >= 0.8, `rules cover ${(100 * ruled / all).toFixed(0)}%; most common gaps: ${top.join(', ')}`);
});

test('a kindred partner beats a stranger and a clash, and a near-duplicate is marked down', () => {
  // What Parfumo's members layer: bottles that share families, not opposites (scripts/fit-layering.mjs).
  const kin = bottle('kin', { vanilla: 90, woody: 80, 'warm spicy': 60 }, { top: ['Cardamom'], base: ['Vanilla', 'Sandalwood'] });
  const [near, woody, twin, marine] = [kin, WOODY, GOURMAND_TWIN, MARINE].map(b => layerPair(GOURMAND, b));
  assert.ok(near.score > woody.score + 0.1, `${near.score} vs ${woody.score}`);
  assert.ok(near.score > twin.score, `${near.score} vs ${twin.score}`);
  assert.ok(woody.score > marine.score + 0.1, `${woody.score} vs ${marine.score}`);
  assert.deepEqual(twin.reasons.filter(r => r.tone === 'bad').map(r => r.text), ['So alike it adds little', 'Both run sweet, so go light on one']);
  // The clash names the two that fight, by the bottles' own notes.
  assert.deepEqual(marine.reasons.filter(r => r.tone === 'bad').map(r => r.text), ['Sea notes fight the caramel']);
});

test('a pair\'s score is its parts by their weights, less a clash and a near-duplicate\'s cost', () => {
  assert.ok(Math.abs(Object.values(PART).reduce((a, b) => a + b, 0) - 1) < 1e-9, 'the weights add up to 1');
  for (const other of [WOODY, GOURMAND_TWIN, MARINE]) {
    const pair = layerPair(GOURMAND, other);
    assert.deepEqual(Object.keys(pair.parts).sort(), Object.keys(PART).sort());
    for (const part of Object.values(pair.parts)) assert.ok(part >= 0 && part <= 1, JSON.stringify(pair.parts));
    const whole = Object.keys(PART).reduce((sum, key) => sum + PART[key] * pair.parts[key], 0);
    assert.ok(pair.model <= whole + 1e-9 && pair.model === pair.fair, 'costs only take off; no weather, no weather cost');
  }
  assert.ok(Math.abs(layerPair(GOURMAND, WOODY).model - Object.keys(PART).reduce((sum, key) => sum + PART[key] * layerPair(GOURMAND, WOODY).parts[key], 0)) < 1e-9);
  // Every reason says what it speaks of, so a page that describes the blend can leave out what it says itself.
  const kinds = new Set(['votes', 'bridge', 'notes', 'complement', 'when', 'base', 'weather', 'caution']);
  for (const f of demo) for (const p of layerPicks(f, demo, 5, coldNight)) for (const r of p.reasons) assert.ok(kinds.has(r.kind), `${r.text}: ${r.kind}`);
});

test('two bottles worn at the same time of day and year pair better, and say when', () => {
  const at = (id, season, night) => ({ ...bottle(id, { woody: 100, citrus: 60, musky: 50 }, { top: ['Bergamot'], base: ['Cedar', 'Musk'] }), season, dayNight: { day: 1 - night, night } });
  const winter = { winter: 0.45, spring: 0.1, summer: 0.05, fall: 0.4 }, summer = { winter: 0.05, spring: 0.3, summer: 0.55, fall: 0.1 };
  const [night, night2, day, sunny] = [at('n', winter, 0.75), at('n2', winter, 0.7), at('d', winter, 0.25), at('s', summer, 0.7)];
  const same = layerPair(night, night2), split = layerPair(night, day), seasons = layerPair(night, sunny);
  assert.ok(same.score > split.score + 0.15 && same.score > seasons.score + 0.05, `${same.score} ${split.score} ${seasons.score}`);
  assert.ok(same.reasons.some(r => r.kind === 'when' && r.text === 'Both wear best on fall and winter nights'), JSON.stringify(same.reasons));
  assert.deepEqual(split.reasons.filter(r => r.kind === 'when'), [{ text: 'One is a day scent, the other a night one', tone: 'bad', kind: 'when' }]);
  assert.deepEqual(seasons.reasons.filter(r => r.kind === 'when'), [{ text: 'They peak in different seasons', tone: 'bad', kind: 'when' }]);
  // With the weather given, the seasons are the weather reasons' to say.
  assert.ok(layerPair(night, night2, coldNight).reasons.some(r => r.text === 'Both night scents'));
  assert.ok(!layerPair(night, sunny, coldNight).reasons.some(r => /seasons/.test(r.text)));
  // Over the wardrobe, nothing says "winter and fall", and no reason holds a temperature.
  for (const f of wardrobe) {
    for (const p of layerPicks(f, wardrobe, 5)) {
      for (const r of p.reasons) assert.doesNotMatch(r.text, /winter and fall|summer and spring|\d°|\bundefined\b|NaN/, `${f.name} + ${p.fragrance.name}`);
    }
  }
});

test('a pair counts what perfumers put together, note by note', () => {
  // Rum and coffee, incense and oud: the notes Animal Cafe and Florilegium bring to each other.
  const [animal, floril] = [named('Animal Cafe'), named('Florilegium')];
  const { meet, rub } = noteBonds(animal, floril);
  assert.deepEqual([meet[0].mine.name, meet[0].theirs.name], ['Coffee', 'Rum']);
  assert.ok(meet[0].times > 2 && meet[0].times < 3.2, `${meet[0].times}`);
  for (const list of [meet, rub]) {
    assert.ok(list.length <= 3 && list.every((b, i) => i === 0 || Math.abs(list[i - 1].weight) >= Math.abs(b.weight)), 'strongest first');
    for (const side of ['mine', 'theirs']) assert.equal(new Set(list.map(b => b[side].id)).size, list.length, 'each note once');
  }
  assert.ok(meet.every(b => b.times > 1) && rub.every(b => b.times < 1));
  assert.deepEqual(noteBonds(floril, animal).meet.map(b => [b.theirs.id, b.mine.id]), meet.map(b => [b.mine.id, b.theirs.id]), 'the same from either side');
  assert.ok(Math.abs(noteAffinity(animal, floril) - noteAffinity(floril, animal)) < 1e-12);
  const why = layerPair(animal, floril).reasons.find(r => r.kind === 'notes').text;
  assert.match(why, /^Perfumers put coffee with rum \d\.\d times as often as chance$/);
  // Vague notes ("Woods", "Citrus") name no pair, and two of them are little to go by.
  const jake = wardrobe.find(f => f.name === 'Jake');
  for (const f of wardrobe) if (f !== jake) assert.deepEqual(noteBonds(jake, f), { meet: [], rub: [] }, f.name);
  assert.ok(Math.max(...wardrobe.filter(f => f !== jake).map(f => noteAffinity(jake, f))) < 0.1);
  // A bottle listed without notes has nothing to say either way.
  const bare = bottle('bare', { vanilla: 100 }, {});
  assert.equal(noteAffinity(bare, animal), 0);
  assert.deepEqual(noteBonds(bare, animal).meet, []);
  assert.deepEqual([0.2, 0.5, 0.8, 1.05, 1.62, 2.04, 2.5, 2.94, 5.1].map(oftenWords), [
    'less than half as often as chance', 'half as often as chance', 'less often than chance', 'about as often as chance', '1.6 times as often as chance',
    'twice as often as chance', '2.5 times as often as chance', 'three times as often as chance', 'five times as often as chance']);
});

test('laid side by side, two bottles show what both have, what goes together and what\'s seldom put together', () => {
  const side = ({ note, tier }) => `${tier}/${note}`;
  let shares = 0, meets = 0, rubs = 0, pairs = 0;
  for (let i = 0; i < wardrobe.length; i++) {
    for (let j = i + 1; j < wardrobe.length; j++) {
      const [a, b] = [wardrobe[i], wardrobe[j]], said = `${a.name} + ${b.name}`, { both, meet, rub } = noteByNote(a, b);
      pairs++;
      shares += both.length > 0;
      meets += meet.length > 0;
      rubs += rub.length > 0;
      assert.ok(meet.length <= 4 && rub.length <= 2, said);
      assert.ok(meet.every(m => m.times >= 1.15) && rub.every(m => m.times <= 0.7), `${said}: only where perfumers clearly do or don't`);
      // Each is a note the bottle lists, where it lists it.
      for (const [f, notes] of [[a, [...both, ...meet, ...rub].map(m => m.mine)], [b, [...both, ...meet, ...rub].map(m => m.theirs)]]) {
        for (const { note, tier } of notes) assert.ok(f.notes[tier].includes(note), `${f.name}: ${note} in ${tier}`);
      }
      assert.ok([...meet, ...rub].every(m => m.mine.id !== m.theirs.id), said);
      assert.ok(![...both, ...meet.flatMap(m => [m.mine, m.theirs])].some(m => /notes?$/i.test(m.name)), `${said}: no vague note`);
      // The same from the other bottle's page, its sides swapped.
      const back = noteByNote(b, a);
      assert.deepEqual(back.both.map(m => [m.id, side(m.theirs), side(m.mine)]).sort(), both.map(m => [m.id, side(m.mine), side(m.theirs)]).sort(), said);
      for (const key of ['meet', 'rub']) {
        assert.deepEqual(new Set(({ meet, rub })[key].map(m => `${m.mine.id}|${m.theirs.id}`)), new Set(back[key].map(m => `${m.theirs.id}|${m.mine.id}`)), `${said}: ${key}`);
      }
    }
  }
  assert.ok(meets > 0.9 * pairs && shares > 0.6 * pairs && rubs > 0.7 * pairs, `${shares}, ${meets} and ${rubs} of ${pairs}`);
  // What Cream Velvet and Liam have in common, and what one's caramel does with the other's vanilla.
  const { both, meet } = noteByNote(named('Cream Velvet'), named('Liam'));
  assert.deepEqual(both.map(m => m.name), ['Vanilla', 'Tonka bean']);
  assert.ok(meet.some(m => m.mine.id === 'caramel' && m.times > 1.5), JSON.stringify(meet));
  assert.equal(noteByNote(named('Cream Velvet'), named('Liam'), 1).meet.length, 1);
  assert.deepEqual(noteByNote(bottle('bare', { vanilla: 100 }, {}), named('Liam')), { both: [], meet: [], rub: [] });
});

test('what makes a pair\'s score accounts for all of it, whatever moved it', () => {
  const seen = new Set();
  let cases = 0;
  const check = (pair, said, occasion = null) => {
    const { parts, moved } = pairWhy(pair, { occasion });
    // Its parts by their weights and the points that moved it from there come to its score, to the rounding.
    const sum = parts.reduce((total, p) => total + p.weight * p.pct, 0) + moved.reduce((total, m) => total + m.points, 0);
    assert.ok(Math.abs(sum - 100 * pair.rank) < 5, `${said}: ${sum.toFixed(1)} against ${(100 * pair.rank).toFixed(1)}`);
    assert.deepEqual(parts.map(p => p.weight), [...parts.map(p => p.weight)].sort((x, y) => y - x), 'heaviest first');
    assert.equal(parts.some(p => p.key === 'base'), pair.parts.base > 0, `${said}: the skin scent's part only where one of them is one`);
    for (const { key, points, text } of moved) {
      seen.add(`${key}${points > 0 ? '+' : '-'}`);
      assert.ok(Math.abs(points) >= 2 && Number.isInteger(points), said);
      assert.match(text, new RegExp(`\\b${Math.abs(points)} points\\b`), `${said}: ${text}`);
      assert.doesNotMatch(text, /\d°|undefined|NaN|-\d/, said);
    }
    cases++;
  };
  for (const conditions of [null, coldNight, hotHumidDay]) {
    for (const f of wardrobe) for (const p of layerPicks(f, wardrobe, Infinity, conditions, { all: true })) check(p, `${f.name} + ${p.fragrance.name}`);
  }
  assert.ok(cases > 3000);
  for (const key of ['clash-', 'alike-', 'weather-', 'votes+', 'ease+', 'ease-']) assert.ok(seen.has(key), `${key} never came up: ${[...seen].join(' ')}`);
  // For an occasion, what the blend's fit there moves it by (src/blend.js) is said too.
  const pair = layerPicks(named('Cream Velvet'), wardrobe, 1)[0], phrase = 'a date';
  for (const pull of [0.12, -0.12]) {
    const { moved } = pairWhy({ ...pair, rank: pair.rank + pull, pull }, { occasion: { phrase } });
    assert.equal(moved.at(-1).text, `For a date it ${pull > 0 ? 'gains' : 'loses'} 12 points.`);
  }
});

test('one partner asked about by itself stands where the list has it, and a bare list ranks as a told one', () => {
  for (const conditions of [null, coldNight]) {
    for (const f of [named('Cream Velvet'), named('Cedrus Blanc'), named('Animal Cafe')]) {
      const all = layerPicks(f, wardrobe, Infinity, conditions, { all: true });
      assert.equal(all.length, wardrobe.length - 1);
      for (const p of all) {
        const one = layerPick(f, p.fragrance, wardrobe, conditions);
        assert.deepEqual([one.rank, one.score, one.pairs, one.reasons], [p.rank, p.score, p.pairs, p.reasons], `${f.name} + ${p.fragrance.name}`);
      }
      assert.deepEqual(all.filter(p => p.pairs).map(p => p.fragrance.id), layerPicks(f, wardrobe, Infinity, conditions).map(p => p.fragrance.id), 'the ones worth listing');
      // Without its reasons, a pick keeps the notes they'd need, and everything else about it.
      const bare = layerPicks(f, wardrobe, Infinity, conditions, { all: true, bare: true });
      assert.deepEqual(bare.map(p => [p.fragrance.id, p.rank, p.score, p.offWeather, p.first.id]), all.map(p => [p.fragrance.id, p.rank, p.score, p.offWeather, p.first.id]));
      for (const [i, p] of bare.entries()) {
        assert.ok(p.reasons === null && p.common instanceof Set);
        assert.deepEqual(layerPair(f, p.fragrance, conditions, { common: p.common }).reasons, all[i].reasons);
      }
    }
  }
});

test('a skin scent is an easy base for anything', () => {
  // Molecule 01 is in 51 of the 85 lists the model was fitted on.
  const molecule = dataset(845);
  assert.equal(molecule.name, 'Molecule 01');
  for (const f of [named('Liquid Brun'), named('Essence de Blanc'), named('Sticky Fingers')]) {
    const pair = layerPair(f, molecule);
    assert.ok(pair.parts.base > 0.9, `${f.name}: ${pair.parts.base}`);
    assert.ok(pair.reasons.some(r => r.kind === 'base' && r.text === 'Molecule 01 is a skin scent, an easy base for anything'), JSON.stringify(pair.reasons));
  }
  assert.equal(layerPair(named('Liquid Brun'), named('Terra')).parts.base, 0);
});

test('reasons name the notes behind the pairing, with the heavier bottle first', () => {
  const pair = layerPair(GOURMAND, WOODY);
  const does = p => p.reasons.find(r => r.kind === 'complement').text;
  assert.match(does(pair), /^(Cedar|Vetiver|Black pepper) \w+/);
  assert.equal(pair.first, GOURMAND);
  assert.match(does(layerPair(GOURMAND, bottle('citrus', { citrus: 100 }, { top: ['Citruses'] }))), /^Citruses brighten /);
  // A family with no note of the bottle's reads as a noun, never as the family's raw name.
  assert.equal(does(layerPair(bottle('plain', { vanilla: 100 }, {}), bottle('spice', { 'warm spicy': 100 }, {}))), 'Warm spice spices up the vanilla');
  // Of two of about one weight, the longer-lasting goes on first, whichever page asks.
  const lasting = { ...WOODY, id: 'lasting', parfumo: { longevity: 9, sillage: 7.4, votes: 200 } }, fleeting = { ...WOODY, id: 'fleeting', parfumo: { longevity: 6.5, sillage: 7.4, votes: 200 } };
  assert.equal(layerPair(lasting, fleeting).first, lasting);
  assert.equal(layerPair(fleeting, lasting).first, lasting);
  const [a, b] = [{ ...WOODY, id: 'a' }, { ...WOODY, id: 'b' }];
  assert.equal(layerPair(a, b).first, layerPair(b, a).first, 'a tie breaks one way from either page');
});

test('picks come from the rest of the collection, capped and above the bar', () => {
  const picks = layerPicks(catalog[0], catalog);
  assert.ok(picks.length > 0 && picks.length <= 3);
  assert.ok(picks.every(p => p.fragrance.id !== catalog[0].id && p.score >= 0.4));
  assert.ok(picks.every((p, i) => i === 0 || picks[i - 1].score >= p.score));
  assert.ok(picks.every(p => p.reasons.some(r => r.tone === 'good')));
});

test('pairs Parfumo voters layer rank higher, named by the bottles they voted on', () => {
  const backed = { ...WOODY, id: 'backed' }, plain = { ...WOODY, id: 'plain' };
  const base = { ...GOURMAND, layeredWith: [{ id: 'backed', consensus: 80, via: ['Original A', 'Original B'] }] };
  const [top, next] = layerPicks(base, [base, plain, backed], 3, null, { all: true });
  assert.equal(top.fragrance, backed);
  assert.equal(top.reasons[0].text, 'Parfumo voters layer their originals, Original A and Original B');
  assert.ok(top.score > next.score && next.community === null);
  // Either record carries the pair; from the other side the names swap.
  assert.deepEqual(layerPair(backed, base).community.via, ['Original B', 'Original A']);
});

test('Parfumo votes on originals reach their dupes, less so in the wrong weather', () => {
  // Hawas Elixir and Détour Noir have few votes of their own; Le Mâle Elixir and Layton do.
  const pick = layerPicks(named('Hawas Elixir'), demo).find(p => p.fragrance === named('Détour Noir'));
  assert.ok(pick, 'Détour Noir is among Hawas Elixir\'s partners');
  assert.equal(pick.reasons[0].text, 'Parfumo voters layer their originals, Le Male Elixir and Layton');
  // Voters vouch for the pair, not the weather: two fresh bottles gain less on a cold night.
  const fresh = [named('Essence de Blanc'), named('Aristo')];
  assert.ok(layerPair(...fresh, coldNight).community.boost < layerPair(...fresh).community.boost);
});

test('no single partner takes over every list', () => {
  for (const list of [demo, catalog]) {
    const counts = {};
    for (const f of list) for (const p of layerPicks(f, list)) counts[p.fragrance.id] = (counts[p.fragrance.id] ?? 0) + 1;
    assert.ok(Math.max(...Object.values(counts)) <= 0.6 * list.length, JSON.stringify(counts));
  }
});

test('tea dries out vanilla, iris takes oud, and two aquatics are no worse for it', () => {
  const withNote = note => bottle(note, { green: 100, citrus: 60, woody: 40 }, { top: ['Bergamot'], mid: [note], base: ['Cedar'] });
  assert.ok(layerPair(GOURMAND, withNote('Black Tea')).score > layerPair(GOURMAND, withNote('Basil')).score);
  const iris = bottle('iris', { iris: 100, powdery: 70, musky: 50 }, { mid: ['Orris Root'], base: ['Musk'] });
  const oud = bottle('oud', { oud: 100, woody: 70, amber: 50 }, { base: ['Agarwood (Oud)', 'Amber'] });
  assert.match(layerPair(iris, oud).reasons.find(r => r.kind === 'complement').text, /oud\) deepens the orris root/);
  // Members layer one aquatic with another (Acqua di Gio's list is mostly marine); the model no longer marks them down.
  const marine2 = bottle('marine2', { aquatic: 90, fresh: 80, woody: 60 }, { top: ['Calone', 'Sea Notes'], base: ['Cedar'] });
  const twoMarine = layerPair(MARINE, marine2);
  assert.deepEqual(twoMarine.reasons.filter(r => r.tone === 'bad'), []);
  assert.ok(twoMarine.score > layerPair(GOURMAND, marine2).score + 0.2);
});

test('"Both lean" names a family each bottle leans toward, not a trace of one', () => {
  // Liquid Brun and Vintage Radio "both leaned citrus", 6% and 7% of their profiles, seventh in each.
  const top3 = (f, family) => Object.entries(layerProfile(f).profile).sort((x, y) => y[1] - x[1]).slice(0, 3).some(([k]) => k === family);
  let said = 0;
  for (const list of [wardrobe, catalog]) {
    for (const f of list) {
      for (const p of layerPicks(f, list, 5)) {
        const lean = p.reasons.find(r => r.text.startsWith('Both lean '))?.text.slice('Both lean '.length);
        if (!lean) continue;
        said++;
        assert.ok(top3(f, lean) && top3(p.fragrance, lean), `${f.name} + ${p.fragrance.name}: Both lean ${lean}`);
      }
    }
  }
  assert.ok(said >= 10, `said ${said} times`);
});

test('two heavy scents pair as well as any without the weather, and the heat marks them down', () => {
  // Members layer rich with rich (Layton with Althaïr, at 84%): no flat penalty, the weather decides.
  const winter = { winter: 0.5, spring: 0.1, summer: 0.05, fall: 0.35 };
  const heavy = (id, accords) => ({ ...bottle(id, accords, { base: ['Vanilla'] }), season: winter, dayNight: { day: 0.3, night: 0.7 } });
  const a = heavy('a', { vanilla: 100, tobacco: 80, 'warm spicy': 70 }), b = heavy('b', { leather: 100, oud: 80, amber: 70 });
  const flat = layerPair(a, b), cold = layerPair(a, b, coldNight), hot = layerPair(a, b, hotHumidDay);
  assert.ok(!flat.reasons.some(r => /heavy/.test(r.text)), JSON.stringify(flat.reasons));
  assert.equal(cold.score, flat.score);
  assert.ok(hot.score < flat.score - 0.2 && hot.offWeather && hot.fair === flat.model, `${hot.score} vs ${flat.score}`);
});

test('the weather lifts rich pairs on cold nights and fresh ones on hot days', () => {
  // The two heaviest bottles in the demo, whichever they are after a refit.
  const [rich, richer] = [...demo].sort((x, y) => heaviness(y.accords) - heaviness(x.accords));
  const cold = layerPair(rich, richer, coldNight), hot = layerPair(rich, richer, hotHumidDay);
  assert.ok(cold.score > hot.score + 0.2, `${cold.score} vs ${hot.score}`);
  assert.ok(hot.reasons.some(r => r.tone === 'bad' && /heat/.test(r.text)));
  assert.ok(!cold.reasons.some(r => r.tone === 'bad'), JSON.stringify(cold.reasons));

  // A light bottle's partners lean richer on a cool night than in the heat: the two meet in the middle.
  const light = named('Essence de Blanc');
  const partnerHeaviness = c => {
    const picks = layerPicks(light, demo, 3, c);
    return picks.reduce((s, p) => s + heaviness(p.fragrance.accords), 0) / picks.length;
  };
  assert.ok(partnerHeaviness(coolNight) > partnerHeaviness(hotHumidDay) + 0.1, `${partnerHeaviness(coolNight)} vs ${partnerHeaviness(hotHumidDay)}`);
  for (const p of layerPicks(light, demo, 3, hotHumidDay)) assert.ok(!p.reasons.some(r => r.tone === 'bad' && /heat/.test(r.text)));
  // On a freezing night nothing makes it wearable: it still lists its own partners, each saying so.
  const frozen = layerPicks(light, demo, 3, coldNight), anyDay = layerPicks(light, demo, 3);
  assert.equal(frozen.length, 3);
  for (const p of frozen) {
    assert.ok(p.offWeather && p.reasons.some(r => r.text === 'Too light for the cold'), `${p.fragrance.name}: ${JSON.stringify(p.reasons)}`);
    assert.ok(p.score < anyDay[0].score - 0.3);
  }
});

test('a pair that suits the weather comes before any that doesn\'t, Parfumo votes or not', () => {
  for (const c of [hotHumidDay, coldNight]) {
    for (const f of demo) {
      const picks = layerPicks(f, demo, Infinity, c);
      const firstOff = picks.findIndex(p => p.offWeather);
      if (firstOff >= 0) assert.ok(picks.slice(firstOff).every(p => p.offWeather), `${f.name}: ${picks.map(p => `${p.fragrance.name}${p.offWeather ? ' (off)' : ''}`).join(', ')}`);
      for (const p of picks) assert.equal(p.offWeather, p.reasons.some(r => r.tone === 'bad' && /^Too (rich|light)/.test(r.text)), `${f.name} + ${p.fragrance.name}`);
    }
  }
  // Glorious Oud Royal Blanc's voted partner Liquid Brun is too rich for a muggy 95°F day.
  const gorb = layerPicks(named('Glorious Oud Royal Blanc'), demo, 3, { ...hotHumidDay, feelsF: 95 });
  assert.ok(!gorb.some(p => p.fragrance === named('Liquid Brun')), gorb.map(p => p.fragrance.name).join(', '));
  const brun = layerPair(named('Glorious Oud Royal Blanc'), named('Liquid Brun'), { ...hotHumidDay, feelsF: 95 });
  assert.ok(brun.community.boost < 0.1, `boost ${brun.community.boost}`);
});

test('a note most of the collection shares doesn\'t tie a pair together', () => {
  const common = commonNotes(demo);
  assert.ok(common.has('bergamot'), [...common].join(', '));
  assert.ok(!common.has('cardamom'));
  let ties = 0;
  for (const f of demo) {
    for (const p of layerPicks(f, demo)) {
      if (p.reasons.some(r => /^Shared .*\bbergamot\b/.test(r.text))) ties++;
    }
  }
  assert.equal(ties, 0);
  // Without a collection to judge by, a shared bergamot still counts.
  const partner = bottle('partner', { citrus: 100 }, { top: ['Bergamot', 'Lemon'], base: ['Cedar'] });
  const plain = bottle('plain', { vanilla: 100 }, { top: ['Bergamot'], base: ['Vanilla', 'Cedar'] });
  assert.equal(layerPair(plain, partner).reasons.find(r => r.text.startsWith('Shared')).text, 'Shared cedar and bergamot tie them together');
  assert.equal(layerPair(plain, partner, null, { common: new Set(['bergamot']) }).reasons.find(r => r.text.startsWith('Shared')).text, 'Shared cedar ties them together');
});

test('the bottle page\'s partner averages match a fresh pass, whichever bottle opens', () => {
  // Each partner's average model score over the rest of the list it's given.
  const fresh = list => new Map(list.map(f => [f.id,
    list.filter(g => g !== f).reduce((s, g) => s + layerPair(f, g).model, 0) / Math.max(1, list.length - 1)]));
  const all = [...demo, ...catalog];
  const outside = load('originals')[0];
  // Owned bottles open with the rest of the list, one from outside with all of it,
  // then a smaller list (bottles switched off) and a fresh one.
  const opens = [
    [all[0], all.slice(1)], [all[5], all.filter(f => f !== all[5])], [outside, all],
    [all[3], all.filter(f => f !== all[3])], [all[2], all.slice(4)], [all[0], all.slice(0, 6)], [all[1], all.slice(0, 6)],
  ];
  for (const [frag, list] of opens) {
    const { means, overall, common } = pairingMeans(list, frag);
    const want = fresh(list);
    assert.equal(means.size, want.size);
    for (const [id, m] of want) assert.ok(Math.abs(means.get(id) - m) < 1e-12, `${frag.name}: ${id} ${means.get(id)} vs ${m}`);
    assert.ok(Math.abs(overall - [...want.values()].reduce((a, b) => a + b, 0) / want.size) < 1e-12);
    assert.deepEqual([...common].sort(), [...commonNotes(list)].sort());
  }
  // The page draws twice: the second draw gets the same picks.
  const others = demo.slice(1);
  assert.deepEqual(layerPicks(demo[0], [...others], 3, coldNight), layerPicks(demo[0], [...others], 3, coldNight));
});

test('partners rank the same with the bottle in the list or not, as the CLI and the bottle page ask', () => {
  for (const list of [demo, catalog]) {
    for (const f of list) {
      const names = picks => picks.map(p => `${p.fragrance.name} ${p.rank.toFixed(12)}`);
      const without = list.filter(g => g !== f);
      assert.deepEqual(names(layerPicks(f, list, 5)), names(layerPicks(f, without, 5)), f.name);
      assert.deepEqual(names(layerPicks(f, list, 5, coldNight)), names(layerPicks(f, without, 5, coldNight)), f.name);
    }
  }
});

test('the n² pass can run in slices before a page needs it, and your stars don’t undo it', async () => {
  const list = [...demo, ...catalog], frag = list[0], others = list.slice(1);
  pairingMeans(catalog.slice(0, 5));
  assert.equal(pairingKept(others), false);
  let pauses = 0;
  await warmPairing(others, frag, { pause: async () => { pauses++; }, slice: 0 });
  assert.ok(pauses >= others.length, 'a pause after every row');
  assert.equal(pairingKept(others), true);
  // A rating makes new records with the same scent: the kept pairs still answer.
  const rated = applySkin(others, { [others[3].id]: { rating: 5 } });
  assert.notEqual(rated[3], others[3]);
  assert.equal(pairingKept(rated), true);
  const want = new Map(others.map(f => [f.id, others.filter(g => g !== f).reduce((s, g) => s + layerPair(f, g).model, 0) / (others.length - 1)]));
  for (const [id, m] of pairingMeans(rated, frag).means) assert.ok(Math.abs(m - want.get(id)) < 1e-12, id);
});

test('a note goes into words as English spells it, and one material is said once', async () => {
  const { sayNote, sameMaterial } = await import('../src/layering.js');
  const { spellNote } = await import('../src/similar.js');
  // Fragrantica's own spellings, trade marks, and the first of two names for one thing.
  assert.equal(sayNote('Vanille'), 'vanilla');
  assert.equal(sayNote('Madagascar Vanille'), 'Madagascar vanilla');
  assert.equal(sayNote('Myrhh'), 'myrrh');
  assert.equal(sayNote('Sandalowood'), 'sandalwood');
  assert.equal(sayNote('Ambrofix™'), 'ambrofix');
  assert.equal(sayNote('Cypriol Oil or Nagarmotha'), 'cypriol oil');
  assert.equal(sayNote('Lime (Linden) Blossom'), 'linden blossom', 'the linden tree’s flower, not the citrus');
  assert.equal(sayNote('Calabrian bergamot'), 'Calabrian bergamot');
  assert.equal(spellNote('Vanille'), spellNote('vanilla'));
  // The same material under two names merges; a material of its own doesn't.
  for (const [a, b] of [['orange', 'mandarin orange'], ['tonka', 'tonka bean'], ['sandalwood', 'white sandalwood'], ['vanilla', 'vanilla bean'], ['cedar', 'Virginia cedar']]) {
    assert.ok(sameMaterial(a, b), `${a} / ${b}`);
  }
  for (const [a, b] of [['pepper', 'pink pepper'], ['orange', 'orange blossom'], ['violet', 'violet leaf'], ['milk', 'coconut milk'], ['lily', 'water lily'], ['tonka bean', 'vanilla bean']]) {
    assert.ok(!sameMaterial(a, b), `${a} / ${b}`);
  }
});

test('no description of a wardrobe bottle or pair names one material twice in a list', async () => {
  const { describeBottle, describeBlend } = await import('../src/blend.js');
  const { sameMaterial } = await import('../src/layering.js');
  const bottles = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url))).fragrances.map(f => ({ ...f, id: String(f.id) }));
  // Each list the words say on its own: what it leads with, what backs it,
  // what it opens on and what it dries down to.
  const bad = [];
  const check = (who, ...lists) => {
    for (const names of lists.filter(Boolean)) {
      names.forEach((x, i) => names.slice(i + 1).forEach(y => { if (sameMaterial(x, y)) bad.push(`${who}: ${x} / ${y}`); }));
    }
  };
  for (const f of bottles) {
    const d = describeBottle(f);
    check(f.name, d.leads, d.backed, d.wear?.opening, d.wear?.drydown);
  }
  for (let i = 0; i < bottles.length; i++) {
    for (let j = i + 1; j < bottles.length; j++) {
      const { wear } = describeBlend(bottles[i], bottles[j]);
      check(`${bottles[i].name} + ${bottles[j].name}`, wear?.opening, wear?.drydown);
    }
  }
  assert.deepEqual(bad, []);
});

test('the votes line says which bottle an original stands for', async () => {
  const { votesLine } = await import('../src/layering.js');
  const a = { name: 'Détour Noir' }, b = { name: 'Rifaaqat' };
  assert.equal(votesLine(a, b, null), 'Parfumo voters layer these two');
  assert.equal(votesLine(a, b, ['Layton', 'Rifaaqat']), 'Parfumo voters layer Rifaaqat with Layton, Détour Noir’s original');
  assert.equal(votesLine(a, b, ['Détour Noir', 'Oud X']), 'Parfumo voters layer Détour Noir with Oud X, Rifaaqat’s original');
  assert.equal(votesLine(a, b, ['Détour Noir', 'Rifaaqat']), 'Parfumo voters layer Détour Noir with Rifaaqat');
});
