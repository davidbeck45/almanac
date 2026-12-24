import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blendRecord, blendFor, blendSprays, canLean, describeBlend, blendPicks, rankedPairs, describePair, bestPairs, checkPair, FEELS, feelById, blendJSON, occasionFits, mixShare, bagLayers, pairLine, verdictWord, WORTH_TRYING, describeBottle, bottleFacts, wordsJSON, smellOf, scentWords } from '../src/blend.js';
import { layerPicks, layerPair, sayNote } from '../src/layering.js';
import { loadPool, fromPool, fromFragrantica } from '../src/fragrantica.js';
import { heaviness } from '../src/accords.js';
import { steadyShares, performanceLevel, comfortRange } from '../src/engine.js';
import { OCCASIONS } from '../src/occasions.js';
import { sprayGuide } from '../src/spray.js';
import { DEFAULT_HIDDEN } from '../src/hidden.js';

const load = f => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url))).fragrances;
const wardrobe = load('collection');
const demo = wardrobe.filter(f => !DEFAULT_HIDDEN.includes(String(f.id)));
const catalog = load('catalog');
const named = name => wardrobe.find(f => f.name === name) ?? assert.fail(`no ${name}`);
const hotHumidDay = { feelsF: 92, humidity: 75, category: 'clear', date: new Date('2026-08-05T12:00:00'), lat: 40 };
const coldNight = { feelsF: 28, humidity: 60, category: 'clear', date: new Date('2027-01-15T12:00:00'), lat: 40 };
const fitOf = (record, id) => occasionFits(record).find(f => f.occasion.id === id).part;
const [brun, rifaaqat, cream, cedrus, essence, gorb, atlantis, terra, sticky] = ['Liquid Brun', 'Rifaaqat', 'Cream Velvet', 'Cedrus Blanc', 'Essence de Blanc', 'Glorious Oud Royal Blanc', 'Atlantis Extrait', 'Terra', 'Sticky Fingers'].map(named);

test('two bottles worn together read as one bottle the engine can score', () => {
  const blend = blendRecord(cream, cedrus);
  // An accord both carry stays strong, one only a bottle has is halved, and the strongest reads 100 again.
  assert.equal(Math.max(...Object.values(blend.accords)), 100);
  for (const accord of Object.keys({ ...cream.accords, ...cedrus.accords })) assert.ok(blend.accords[accord] > 0, accord);
  const [lo, hi] = [heaviness(cedrus.accords), heaviness(cream.accords)];
  assert.ok(heaviness(blend.accords) > lo && heaviness(blend.accords) < hi, 'as heavy as something between the two');
  // Seasons and day or night are the two's steadied shares, mixed.
  const [a, b, mixed] = [cream, cedrus, blend].map(steadyShares);
  for (const season of ['winter', 'spring', 'summer', 'fall']) assert.ok(Math.abs(mixed.season[season] - (a.season[season] + b.season[season]) / 2) < 1e-9);
  assert.ok(Math.abs(mixed.dayNight.night - (a.dayNight.night + b.dayNight.night) / 2) < 1e-9);
  // It lasts as long as the longer-lasting one and carries about as far as the louder.
  const levels = key => [performanceLevel(brun, key), performanceLevel(gorb, key)];
  const loud = blendRecord(brun, gorb);
  assert.ok(Math.abs(performanceLevel(loud, 'longevity') - Math.max(...levels('longevity'))) < 0.02);
  const [quieter, louder] = levels('sillage').sort((x, y) => x - y);
  assert.ok(performanceLevel(loud, 'sillage') > (quieter + louder) / 2 && performanceLevel(loud, 'sillage') <= louder + 0.02);
  // Notes are the two pyramids together, each note once.
  const notes = Object.values(blend.notes).flat();
  assert.equal(new Set(notes.map(n => n.toLowerCase())).size, notes.length);
  for (const note of [...Object.values(cream.notes).flat(), ...Object.values(cedrus.notes).flat()]) assert.ok(notes.some(n => n.toLowerCase() === note.toLowerCase()), note);
  // The share moves it toward one bottle; the same pair and share is the same record.
  assert.ok(heaviness(blendRecord(cream, cedrus, 0.7).accords) > heaviness(blendRecord(cream, cedrus, 0.3).accords));
  assert.equal(blendRecord(cream, cedrus), blendRecord(cream, cedrus, 0.5));
  assert.ok(comfortRange(blend).highF > comfortRange(cream).highF, 'wearable in warmer weather than the rich one alone');
  // A hand-entered bottle (accords only) blends too.
  const plain = { id: 'my:1', name: 'Plain', accords: { woody: 100, citrus: 60 }, notes: {}, season: { winter: 0.25, spring: 0.25, summer: 0.25, fall: 0.25 }, dayNight: { day: 0.5, night: 0.5 } };
  const half = blendRecord(plain, cream);
  assert.ok(Number.isFinite(heaviness(half.accords)) && occasionFits(half).every(f => Number.isFinite(f.part)));
});

test('a blend\'s occasions sit between its two bottles\', and the words follow the engine\'s scale', () => {
  for (const [a, b] of [[brun, rifaaqat], [cream, cedrus], [essence, gorb], [sticky, atlantis]]) {
    const blend = blendRecord(a, b);
    for (const { id } of OCCASIONS) {
      const [x, y, both] = [fitOf(a, id), fitOf(b, id), fitOf(blend, id)];
      assert.ok(both <= Math.max(x, y) + 0.12 && both >= Math.min(x, y) - 0.12, `${a.name} + ${b.name} for ${id}: ${both} outside ${x}..${y}`);
    }
  }
  const rich = blendFor(blendRecord(brun, rifaaqat));
  assert.equal(rich.text, 'Made for a date or a night out, at its best on fall and winter nights.');
  assert.deepEqual([rich.strength, rich.best.map(f => f.occasion.id).sort(), rich.seasons, rich.time], ['made', ['date', 'nightout'], ['fall', 'winter'], 'night']);
  const fresh = blendFor(blendRecord(essence, gorb));
  assert.match(fresh.text, /^Made for the (office or the outdoors|outdoors or the office), at its best on spring and summer days\.$/);
  // Asked about an occasion, it leads with how the blend does there, and names a better one when it isn't for it.
  assert.equal(blendFor(blendRecord(brun, rifaaqat), { occasion: 'office' }).text, 'Not one for the office. Better for a date or a night out, at its best on fall and winter nights.');
  assert.match(blendFor(blendRecord(essence, gorb), { occasion: 'office' }).text, /^Made for the office, at its best on spring and summer days\.$/);
  // A rich pair says what it's too much for.
  assert.match(blendFor(blendRecord(brun, terra)).text, / Too much for the office\.$/);
  assert.equal(blendFor(blendRecord(brun, terra)).avoid.occasion.id, 'office');
});

test('a pair torn between seasons claims none, and no night in is at its best by day', () => {
  // A winter gourmand over a summer aquatic: mixed, their votes come out flat, which isn't an all-rounder's.
  const torn = blendFor(blendRecord(cream, atlantis));
  assert.equal(torn.seasons, null);
  assert.doesNotMatch(torn.text, /any season|winter|summer|spring|fall/);
  // Over the wardrobe: a day lean never follows night occasions, nor a night lean day ones.
  let said = 0;
  for (const a of demo) {
    for (const b of demo) {
      if (a === b) continue;
      const purpose = blendFor(blendRecord(a, b));
      const slots = new Set(purpose.best.map(f => f.occasion.slot));
      if (purpose.time && slots.size === 1) assert.ok(slots.has(purpose.time), `${a.name} + ${b.name}: ${purpose.text}`);
      assert.match(purpose.text, /^(Made for|Good for|An everyday blend)/, purpose.text);
      assert.doesNotMatch(purpose.text, /winter and fall|\band and\b|\d/, purpose.text);
      said++;
    }
  }
  assert.ok(said > 500);
});

test('the description says what both bring when they\'re alike, and what one does to the other when they aren\'t', () => {
  const kin = describeBlend(brun, rifaaqat);
  assert.equal(kin.kindred, true);
  assert.equal(kin.smell, 'Warm, sweet and spicy. Both bring vanilla and warm spice; Rifaaqat adds olibanum and black pepper, Liquid Brun praline and orange blossom.');
  const apart = describeBlend(cream, cedrus);
  assert.equal(apart.kindred, false);
  assert.match(apart.smell, /^Sweet, .+\. Cream Velvet leads with vanilla and caramel; Cedrus Blanc grounds it with cedarwood and brightens it with orange\.$/);
  assert.deepEqual([apart.lead, apart.accent], [cream, cedrus]);
  // Against one bottle alone, what the other changes: each page reads its own.
  assert.equal(apart.change.text, 'Woodier and fresher than Cream Velvet alone, and less sweet.');
  assert.match(describeBlend(cedrus, cream).change.text, /^Sweeter and warmer than Cedrus Blanc alone/);
  // The rest is the pair's, the same from either page.
  const back = describeBlend(cedrus, cream);
  assert.deepEqual([back.smell, back.wear.text, back.for.text, back.sprays.text], [apart.smell, apart.wear.text, apart.for.text, apart.sprays.text]);
  assert.ok(Math.abs(apart.share + back.share - 1) < 1e-9);
  // It opens on the two's top notes and dries down to their base notes.
  const tops = [cream, cedrus].flatMap(f => f.notes.top ?? []).map(n => n.toLowerCase()), bases = [cream, cedrus].flatMap(f => f.notes.base ?? []).map(n => n.toLowerCase());
  assert.ok(apart.wear.opening.length && apart.wear.opening.every(n => tops.includes(n)), apart.wear.text);
  assert.ok(apart.wear.drydown.length && apart.wear.drydown.every(n => bases.includes(n)), apart.wear.text);
  assert.match(apart.wear.text, /^Opens on .+, then dries down to .+\.$/);
  // A feel takes one word a group and three at most.
  assert.ok(kin.feel.length <= 3 && !(kin.feel.includes('fresh') && kin.feel.includes('bright')));
  // How far a pair carries is said where a bottle's page would say it: two that only sit under the middle
  // aren't a skin scent together.
  assert.equal(kin.loud, 'Carries a long way');
  assert.equal(describeBlend(named('Jake'), named('Shiyaaka Sky')).loud, 'Stays close to the skin');
  assert.equal(describeBlend(named('CH Men Prive'), gorb).loud, null);
  // The whole paragraph is its parts in order.
  assert.equal(apart.text, [apart.smell, apart.change.text, apart.wear.text, apart.for.text, apart.sprays.text].join(' '));
});

test('a rich bottle beside a simple one still gets its word in', () => {
  // Hawas Elixir's many families each come out small beside Cedrus Blanc's few; it's still half of what you smell.
  const d = describeBlend(named('Cedrus Blanc'), named('Hawas Elixir'));
  assert.ok(d.feel.includes('sweet'), d.feel.join(', '));
  assert.ok(d.feel.some(word => ['fresh', 'woody', 'powdery'].includes(word)), d.feel.join(', '));
});

test('every pair in the wardrobe and the catalog reads clean', () => {
  const bad = /undefined|NaN|\d\s?°|\s{2,}|\bwith and\b|\band and\b|, \.|\.\.|with (sweetness|warm spice|fresh notes)\b| ,|;\s*\.|\b(warm spicy|fresh spicy|soft spicy|white floral|ozonic|lactonic)\b/;
  let pairs = 0;
  for (const list of [wardrobe, catalog]) {
    for (const a of list) {
      for (const b of list) {
        if (a === b) continue;
        for (const conditions of [null, coldNight]) {
          const d = describeBlend(a, b, { conditions });
          for (const text of [d.smell, d.change.text, d.wear.text, d.for.text, d.sprays.text]) {
            assert.doesNotMatch(text, bad, `${a.name} + ${b.name}: ${text}`);
            if (text) assert.match(text, /^[A-Z0-9].*\.$/s, `${a.name} + ${b.name}: ${text}`);
          }
          assert.ok(d.smell.includes(a.name) || d.smell.includes(b.name) || d.kindred, d.smell);
          assert.ok(d.share >= 0.3 && d.share <= 0.7, `${d.share}`);
          pairs++;
        }
      }
    }
  }
  assert.ok(pairs > 1400, `${pairs} descriptions`);
  // Parenthesized names read without their brackets ("Agarwood (Oud)").
  const oud = { ...terra, id: 'oud', name: 'Oud Thing', notes: { base: ['Agarwood (Oud)', 'Amber'] }, noteVotes: undefined, accords: { oud: 100, amber: 70 } };
  assert.doesNotMatch(describeBlend(cream, oud).text, /\(|\)/);
});

test('each bottle of a pair takes about half what it would alone, the louder giving way', () => {
  for (const [first, second] of [[brun, gorb], [cream, cedrus], [sticky, terra], [essence, named('Jake')]]) {
    // One of each where it's worn quiet, four where people sit close, else five.
    const most = { office: 2, interview: 2, flight: 2, gym: 2, bedtime: 2, date: 4, wedding: 4, festive: 4 };
    for (const occasion of [null, 'nightout', 'beach', ...Object.keys(most)]) {
      for (const conditions of [null, hotHumidDay, coldNight]) {
        const sprays = blendSprays(first, second, conditions, occasion);
        const alone = [first, second].map(f => sprayGuide(f, conditions, occasion).sprays[1]);
        assert.ok(sprays.first.count >= 1 && sprays.second.count >= 1);
        assert.ok(sprays.first.count <= Math.max(1, alone[0]) && sprays.second.count <= Math.max(1, alone[1]), `${first.name} + ${second.name}: ${sprays.text}`);
        assert.ok(sprays.first.count + sprays.second.count <= (most[occasion] ?? 5), `${occasion}: ${sprays.text}`);
        assert.match(sprays.text, /^\d sprays? of .+ first, then \d of .+ on top\.$/);
      }
    }
  }
  assert.equal(blendSprays(brun, gorb).text, '1 spray of Liquid Brun first, then 2 of Glorious Oud Royal Blanc on top.');
  // A perfume oil goes on by the dab, and says so beside a spray.
  const oil = { ...gorb, id: 'oil', name: 'Musk Perfume Oil' };
  assert.match(blendSprays(brun, oil).text, /^1 spray of Liquid Brun first, then \d dabs? of Musk Perfume Oil on top\.$/);
  // The mix is how much of itself each one is.
  assert.equal(mixShare([1, 1]), 0.5);
  assert.deepEqual([mixShare([1, 9]), mixShare([9, 1])], [0.3, 0.7]);
});

test('partners are the bottle\'s own, each at the pair\'s own score, with what the two smell like', () => {
  for (const f of [brun, cedrus, sticky, cream, named('Liam')]) {
    // The ones layerPicks finds for it, whatever goes with everything left behind…
    const plain = layerPicks(f, wardrobe, 4), described = blendPicks(f, wardrobe, 4);
    assert.deepEqual(new Set(described.map(p => p.fragrance.id)), new Set(plain.map(p => p.fragrance.id)), f.name);
    // …listed by what each pair is worth, which is what asking about the two by name says.
    for (const p of described) {
      const asked = checkPair(p.fragrance, f, null, { collection: wardrobe });
      assert.ok(Math.abs(asked.rank - p.rank) < 1e-9, `${f.name} + ${p.fragrance.name}: listed at ${p.score}, ${asked.score} asked about`);
      assert.ok(p.blend.smell && p.blend.for.text && p.blend.sprays.text);
    }
    for (let i = 1; i < described.length; i++) assert.ok(described[i - 1].rank >= described[i].rank - 1e-9, `${f.name}: best first`);
  }
  // Drawn twice, asked once.
  const others = wardrobe.filter(f => f !== brun);
  assert.deepEqual(blendPicks(brun, others, 3, coldNight), blendPicks(brun, others, 3, coldNight));
  assert.equal(blendPicks(brun, others, 3, coldNight)[0].blend, blendPicks(brun, others, 3, coldNight)[0].blend);
  // For an occasion, the partners are the ones whose blend suits it, and the description leads with it.
  const office = blendPicks(named('Liam'), wardrobe, 3, null, { occasion: 'office' });
  const date = blendPicks(named('Liam'), wardrobe, 3, null, { occasion: 'date' });
  assert.notDeepEqual(office.map(p => p.fragrance.name), date.map(p => p.fragrance.name));
  for (const p of office) assert.ok(!p.offOccasion && p.occasionFit >= 0.6 && /^(Made|Good) for the office/.test(p.blend.for.text), `${p.fragrance.name}: ${p.blend.for.text}`);
  for (const p of date) assert.ok(!p.offOccasion && /^(Made|Good|Fair) for a date/.test(p.blend.for.text), `${p.fragrance.name}: ${p.blend.for.text}`);
  // A pair that isn't for the occasion lists after every pair that is.
  const all = blendPicks(brun, wardrobe, Infinity, null, { occasion: 'office' });
  const firstOff = all.findIndex(p => p.offOccasion);
  assert.ok(firstOff > 0 && all.slice(firstOff).every(p => p.offOccasion), all.map(p => `${p.fragrance.name}${p.offOccasion ? ' (off)' : ''}`).join(', '));
});

test('a wardrobe\'s best pairs: each pair once, no bottle in more than two, the occasion\'s when one is asked', () => {
  const rows = bestPairs(wardrobe, 8);
  assert.equal(rows.length, 8);
  const keys = rows.map(({ base, pair }) => [base.id, pair.fragrance.id].sort().join('+'));
  assert.equal(new Set(keys).size, keys.length);
  const uses = {};
  for (const { base, pair } of rows) for (const f of [base, pair.fragrance]) uses[f.name] = (uses[f.name] ?? 0) + 1;
  assert.ok(Math.max(...Object.values(uses)) <= 2, JSON.stringify(uses));
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].pair.rank >= rows[i].pair.rank - 1e-9, 'best first');
  // The pairs Parfumo's members vote for lead it.
  assert.ok(rows.slice(0, 3).every(r => r.pair.community), rows.slice(0, 3).map(r => `${r.base.name} + ${r.pair.fragrance.name}`).join('; '));
  for (const occasion of ['office', 'date']) {
    const dressed = bestPairs(wardrobe, 6, null, { occasion });
    assert.ok(dressed.length === 6 && dressed.every(r => !r.pair.offOccasion && r.pair.occasionFit >= 0.6), occasion);
  }
  assert.notDeepEqual(bestPairs(wardrobe, 6, null, { occasion: 'office' }).map(r => r.base.name), bestPairs(wardrobe, 6, null, { occasion: 'date' }).map(r => r.base.name));
  // The weather counts: a hot day's pairs are lighter than a cold night's.
  const weight = c => bestPairs(demo, 6, c).reduce((sum, r) => sum + heaviness(r.base.accords) + heaviness(r.pair.fragrance.accords), 0);
  assert.ok(weight(coldNight) > weight(hotHumidDay) + 2);
  assert.deepEqual(bestPairs([cream], 5), []);
});

test('any two bottles get a verdict, however they\'d rank', () => {
  const poor = checkPair(cream, essence, null, { collection: wardrobe });
  assert.ok(poor.score < 0.2, `${poor.score}`);
  assert.equal(layerPicks(cream, wardrobe, Infinity).some(p => p.fragrance === essence), false, 'not one of its partners');
  assert.deepEqual(poor.reasons.filter(r => r.tone === 'bad').map(r => r.text), ['They peak in different seasons']);
  assert.ok(poor.blend.smell && poor.blend.sprays.text);
  // Coconut and caramel meet often, but a beach scent and a winter gourmand are still a stretch.
  const stretch = checkPair(cream, atlantis, null, { collection: wardrobe });
  assert.ok(stretch.score < 0.4 && stretch.reasons.some(r => r.kind === 'notes' && /caramel with coconut/.test(r.text)), `${stretch.score}`);
  assert.deepEqual(stretch.reasons.filter(r => r.tone === 'bad').map(r => r.text), ['They peak in different seasons', 'Airy notes fight the caramel']);
  // One that is a partner goes on in the order its list gives.
  const good = checkPair(brun, rifaaqat, null, { collection: wardrobe });
  const listed = layerPicks(brun, wardrobe, Infinity).find(p => p.fragrance === rifaaqat);
  assert.ok(good.score >= 0.75 && good.first === listed.first);
  assert.equal(checkPair(brun, rifaaqat, null, { collection: wardrobe, occasion: 'office' }).offOccasion, true);
});

test('a pair\'s verdict is its own: the same whichever bottle is named first, and what the list of best pairs says', () => {
  const side = (a, b, conditions = null) => layerPicks(a, wardrobe, Infinity, conditions, { all: true }).find(p => p.fragrance === b);
  // From one side, a list takes the partner's all-round pairing off its rank, so the two sides differ:
  // Amber Empire goes with most of the wardrobe, Animal Cafe with little of it.
  const [animal, amber] = [named('Animal Cafe'), named('Amber Empire')];
  assert.ok(side(amber, animal).rank - side(animal, amber).rank > 0.1, 'the two lists rank the pair apart');
  // Asked of the two, neither is the partner: each counts half, in any weather, in a window and for an occasion.
  let differing = 0;
  for (let i = 0; i < wardrobe.length; i++) {
    for (let j = i + 1; j < wardrobe.length; j++) {
      const [a, b] = [wardrobe[i], wardrobe[j]];
      const [ab, ba] = [checkPair(a, b, null, { collection: wardrobe }), checkPair(b, a, null, { collection: wardrobe })];
      assert.ok(Math.abs(ab.rank - ba.rank) < 1e-9 && ab.score === ba.score, `${a.name} + ${b.name}: ${ab.score} and ${ba.score}`);
      assert.ok(ab.first === ba.first && ab.tooAlike === ba.tooAlike && ab.offWeather === ba.offWeather, `${a.name} + ${b.name}`);
      const [here, there] = [side(a, b).rank, side(b, a).rank];
      assert.ok(ab.rank >= Math.min(here, there) - 1e-9 && ab.rank <= Math.max(here, there) + 1e-9, `${a.name} + ${b.name}: between its two sides`);
      if (Math.abs(here - there) > 0.05) differing++;
      // The description still reads from the bottle asked about: what the other changes in it.
      assert.equal(ab.blend.smell, ba.blend.smell);
    }
  }
  assert.ok(differing > 100, `${differing} pairs whose two sides sit 5 points apart or more`);
  for (const [a, b] of [[animal, amber], [named('Pheromones'), named('Florilegium')], [cream, atlantis], [brun, rifaaqat], [essence, gorb]]) {
    for (const conditions of [coldNight, hotHumidDay]) {
      for (const occasion of [null, 'date', 'office', 'gym']) {
        const [ab, ba] = [checkPair(a, b, conditions, { collection: wardrobe, occasion }), checkPair(b, a, conditions, { collection: wardrobe, occasion })];
        assert.ok(Math.abs(ab.rank - ba.rank) < 1e-9 && ab.score === ba.score && ab.offOccasion === ba.offOccasion, `${a.name} + ${b.name} for ${occasion}: ${ab.score} and ${ba.score}`);
        assert.equal(ab.blend.for.text, ba.blend.for.text);
      }
    }
  }
  // And the list of a wardrobe's best pairs gives each the score asking about the two gives.
  for (const [conditions, occasion] of [[null, null], [coldNight, null], [coldNight, 'date'], [hotHumidDay, 'office']]) {
    for (const { base, pair } of bestPairs(wardrobe, 10, conditions, { occasion })) {
      const asked = checkPair(pair.fragrance, base, conditions, { collection: wardrobe, occasion });
      assert.ok(Math.abs(asked.rank - pair.rank) < 1e-9, `${base.name} + ${pair.fragrance.name}: listed at ${pair.score}, ${asked.score} asked about`);
    }
  }
});

test('ranking a wardrobe\'s pairs leaves the words for the ones that get shown', () => {
  const rows = rankedPairs(demo, coldNight);
  assert.ok(rows.length > 200 && rows.every(({ pair }) => pair.reasons === null && pair.blend === undefined), `${rows.length}`);
  assert.equal(new Set(rows.map(({ base, pair }) => [base.id, pair.fragrance.id].sort().join('+'))).size, rows.length, 'each pair once');
  // Told, a row says what the two's own verdict says.
  for (const row of [rows[0], rows[40], rows.at(-1)]) {
    const { base, pair } = describePair(row, coldNight), asked = checkPair(base, pair.fragrance, coldNight, { collection: demo });
    assert.ok(Math.abs(asked.rank - pair.rank) < 1e-9 && Math.abs(asked.score - pair.score) < 1e-9, `${base.name} + ${pair.fragrance.name}`);
    assert.deepEqual(pair.reasons, asked.reasons, `${base.name} + ${pair.fragrance.name}`);
    assert.equal(pair.blend.text, asked.blend.text);
  }
  // The best of them are the first of these, however few are asked for.
  const [first] = bestPairs(demo, 1, coldNight);
  assert.deepEqual([first.base.id, first.pair.fragrance.id, first.pair.score], [rows[0].base.id, rows[0].pair.fragrance.id, rows[0].pair.score]);
});

test('two that are nearly one scent twice are no combination: never among the best pairs, last of a bottle\'s partners', () => {
  const twins = rankedPairs(demo).filter(({ pair }) => pair.tooAlike);
  assert.ok(twins.length >= 2, `${twins.length} near-duplicates in the wardrobe`);
  for (const conditions of [null, coldNight, hotHumidDay]) {
    assert.ok(bestPairs(demo, 30, conditions).every(({ pair }) => !pair.tooAlike));
    for (const { base, pair } of twins) for (const [a, b] of [[base, pair.fragrance], [pair.fragrance, base]]) {
      const listed = blendPicks(a, demo, Infinity, conditions), at = listed.findIndex(p => p.fragrance.id === b.id);
      assert.ok(at > 0 && listed.slice(at + 1).every(p => p.offWeather > listed[at].offWeather || p.tooAlike), `${b.name} after what adds something to ${a.name}`);
      assert.ok(blendPicks(a, demo, 3, conditions).every(p => !p.tooAlike), `${a.name}'s three`);
    }
  }
  // Asked about by name, they still get their verdict: they'd blend, and add little.
  const [{ base, pair }] = twins;
  assert.equal(verdictWord(checkPair(base, pair.fragrance, null, { collection: demo })), 'Too alike to add much');
});

test('a feel is asked for by its word or how much more of it, in any case', () => {
  assert.deepEqual(FEELS.map(f => f.id), ['fresh', 'bright', 'aromatic', 'floral', 'fruity', 'powdery', 'sweet', 'creamy', 'warm', 'spicy', 'woody', 'dark'], 'light to rich');
  for (const feel of FEELS) assert.ok(feelById(feel.id) === feel && feelById(feel.more) === feel && feelById(` ${feel.more.toUpperCase()} `) === feel, feel.id);
  assert.deepEqual(['fresher', 'more floral', 'Darker'].map(text => feelById(text).id), ['fresh', 'floral', 'dark']);
  for (const text of ['', null, undefined, 'quieter', 'office']) assert.equal(feelById(text), null);
});

test('asked for a feel, a bottle\'s partners are the ones that take it that way, at the score they have anyway', () => {
  let asked = 0;
  for (const f of demo) {
    const listed = blendPicks(f, demo, Infinity), scoreOf = new Map(listed.map(p => [p.fragrance.id, p.score]));
    const moves = new Set();
    for (const { id, more } of FEELS) {
      const picks = blendPicks(f, demo, Infinity, null, { feel: id });
      asked += picks.length;
      for (const p of picks) {
        // Their words lead with what was asked, whatever else the pair does more of.
        assert.equal(p.blend.change.more[0], more, `${f.name} + ${p.fragrance.name}: ${p.blend.change.text}`);
        assert.equal(p.score, scoreOf.get(p.fragrance.id), 'how well two bottles go together doesn\'t hang on what was asked');
        moves.add(p.fragrance.id);
      }
      // The ones that do most for it move up, though not past every better pair.
      for (let i = 1; i < picks.length; i++) assert.ok(picks[i - 1].rank + picks[i - 1].feelBy >= picks[i].rank + picks[i].feelBy - 1e-9, `${f.name}, ${id}`);
      // And nobody is left out who'd do it: every other partner's words say nothing of the kind.
      const kept = new Set(picks.map(p => p.fragrance.id));
      for (const p of listed) if (!kept.has(p.fragrance.id)) assert.ok(!p.blend.change.more.includes(more), `${f.name} + ${p.fragrance.name} reads ${more}, and was left out`);
    }
    // A partner that changes the bottle in some way is found by asking for it.
    for (const p of listed) if (p.blend.change.more.some(word => feelById(word))) assert.ok(moves.has(p.fragrance.id), `${f.name} + ${p.fragrance.name}`);
  }
  assert.ok(asked > 800, `${asked} over the wardrobe`);
  // Cream Velvet, a gourmand: fresh bottles lift it, the dark ones deepen it, and nothing makes it sweeter.
  const toward = (feel, limit = 5) => blendPicks(cream, demo, limit, null, { feel }).map(p => p.fragrance.name);
  assert.equal(toward('fresh')[0], 'Hawas Elixir');
  assert.ok(['Aristo', 'Legacy'].every(name => toward('fresh').includes(name)), toward('fresh').join(', '));
  assert.ok(['Florilegium', 'Animal Cafe'].every(name => toward('dark').includes(name)), toward('dark').join(', '));
  assert.deepEqual(toward('sweet'), []);
  assert.equal(toward('fresh', 2).length, 2);
  // For an occasion too: the ones that suit it first, and still only the ones that do what was asked.
  const dressed = blendPicks(cream, demo, Infinity, coldNight, { feel: 'fresh', occasion: 'date' });
  assert.ok(dressed.length && dressed.every(p => p.blend.change.more[0] === 'fresher' && Number.isFinite(p.occasionFit)));
  const off = dressed.findIndex(p => p.offOccasion);
  assert.ok(off < 0 || dressed.slice(off).every(p => p.offOccasion || p.offWeather));
});

test('asked for a feel, a wardrobe\'s best pairs are the ones whose words say it', () => {
  const scoreOf = new Map(rankedPairs(demo).map(({ base, pair }) => [[base.id, pair.fragrance.id].sort().join('+'), pair.score]));
  for (const { id } of FEELS) {
    const rows = bestPairs(demo, 6, null, { feel: id }), uses = {};
    for (const { base, pair } of rows) {
      assert.ok(pair.blend.feel.includes(id), `${base.name} + ${pair.fragrance.name}, asked for ${id}: ${pair.blend.feel}`);
      assert.equal(pair.score, scoreOf.get([base.id, pair.fragrance.id].sort().join('+')));
      for (const f of [base, pair.fragrance]) uses[f.name] = (uses[f.name] ?? 0) + 1;
    }
    assert.ok(rows.length && Math.max(...Object.values(uses)) <= 2, `${id}: ${JSON.stringify(uses)}`);
  }
  const names = feel => bestPairs(demo, 6, null, { feel }).map(r => [r.base.name, r.pair.fragrance.name].sort().join(' + '));
  assert.ok(names('dark').includes('Animal Cafe + Florilegium') && names('fresh').includes('Essence de Blanc + Glorious Oud Royal Blanc'));
  assert.ok(!names('fresh').some(name => names('dark').includes(name)));
});

test('going heavier on one bottle moves the sprays, the words and what the pair is for, never how well it goes', () => {
  const liam = named('Liam');
  const counts = (a, b, conditions, occasion, more) => { const s = blendSprays(a, b, conditions, occasion, { more }); return [s.first.count, s.second.count]; };
  assert.deepEqual([null, cream.id, liam.id].map(more => counts(cream, liam, coldNight, null, more)), [[2, 2], [3, 1], [1, 3]]);
  assert.deepEqual(counts(cream, liam, coldNight, 'date', String(liam.id)), [1, 3], 'an id as the URL has it');
  assert.deepEqual(counts(cream, liam, coldNight, null, 'no-such-id'), [2, 2]);
  // Where one of each is all there's room for, there's nothing to lean.
  const quiet = ['office', 'interview', 'flight', 'gym', 'bedtime'];
  for (const { id } of OCCASIONS) assert.equal(canLean(id), !quiet.includes(id), id);
  assert.ok(canLean(null) && canLean(OCCASIONS.find(o => o.id === 'date')) && !canLean(OCCASIONS.find(o => o.id === 'office')));
  for (const id of quiet) assert.deepEqual(counts(cream, liam, coldNight, id, cream.id), counts(cream, liam, coldNight, id, null), id);
  let moved = 0;
  for (const [a, b] of [[cream, liam], [brun, rifaaqat], [essence, gorb], [cream, atlantis], [named('Animal Cafe'), named('Florilegium')], [cedrus, sticky], [terra, named('Amber Empire')]]) {
    for (const conditions of [null, coldNight, hotHumidDay]) {
      for (const occasion of [null, 'date', 'nightout', 'office']) {
        const opts = { collection: wardrobe, occasion }, said = `${a.name} + ${b.name} for ${occasion}`;
        const [even, toA, toB] = [null, a.id, b.id].map(more => checkPair(a, b, conditions, { ...opts, more }));
        for (const [pair, leaned] of [[toA, a], [toB, b]]) {
          const { first, second } = pair.blend.sprays, own = first.fragrance === leaned ? first : second, rest = own === first ? second : first;
          const plain = even.blend.sprays, was = plain.first.fragrance === leaned ? plain.first : plain.second, other = was === plain.first ? plain.second : plain.first;
          // Never less of the one leaned on nor more of the other, always some of both, and never past what the occasion takes.
          assert.ok(own.count >= was.count && rest.count <= other.count && rest.count >= 1, said);
          assert.ok(own.count + rest.count <= (occasion === 'office' ? 2 : occasion === 'date' ? 4 : 5), `${said}: ${own.count} + ${rest.count}`);
          if (own.count > was.count || rest.count < other.count) moved++;
          // The two go together as they did; only what the pair is for reads the mix.
          assert.ok(pair.model === even.model && Math.abs((pair.rank - (pair.pull ?? 0)) - (even.rank - (even.pull ?? 0))) < 1e-9, said);
          if (!occasion) assert.equal(pair.score, even.score, said);
        }
        assert.ok(toA.blend.share >= even.blend.share && toB.blend.share <= even.blend.share, `${said}: more of a bottle is more of it in the mix`);
      }
    }
  }
  assert.ok(moved > 60, `${moved} leans that changed the sprays`);
  // Three to one, a pair reads more like the three, and the words lead with it.
  const [creamier, woodier] = [cream.id, liam.id].map(more => checkPair(cream, liam, coldNight, { collection: wardrobe, more }).blend);
  assert.ok(creamier.record.accords.caramel > woodier.record.accords.caramel && creamier.record.accords.woody < woodier.record.accords.woody);
  assert.match(creamier.smell, /Cream Velvet leads with vanilla/);
  assert.match(woodier.smell, /Liam leads with .*; Cream Velvet sweetens it with caramel/);
});

test('a description travels as plain data', () => {
  const [pick] = blendPicks(brun, wardrobe, 1, coldNight, { occasion: 'date' });
  const json = blendJSON(pick.blend);
  assert.deepEqual(JSON.parse(JSON.stringify(json)), json);
  assert.deepEqual(Object.keys(json).filter(k => !['change', 'projection'].includes(k)), ['feel', 'smell', 'wear', 'for', 'sprays']);
  assert.equal(json.for.occasions.length, OCCASIONS.length);
  assert.deepEqual(Object.keys(json.sprays.first), ['name', 'count', 'unit']);
  assert.ok(json.for.best.every(f => f.id && f.label && f.fit <= 1));
});

test('a trip\'s bag says which two of its bottles are worth layering, and only those', () => {
  // The packer packs for different windows, so most bags hold no natural pair.
  assert.deepEqual(bagLayers([named("Supremacy Collector's Edition Pour Homme"), named('CH Men Prive'), cream], wardrobe), []);
  const [row] = bagLayers([cream, named('Liam')], wardrobe);
  assert.ok(row.pair.score >= WORTH_TRYING && row.pair.blend.smell);
  assert.equal(pairLine(row), `Cream Velvet + Liam: ${row.pair.blend.smell} ${row.pair.blend.for.text} 2 sprays of Cream Velvet first, then 2 of Liam on top.`);
  // The bottle that goes on first is named first, whichever way the bag lists them.
  assert.equal(pairLine(bagLayers([named('Liam'), cream], wardrobe)[0]), pairLine(row));
  // Best first, two at most; judged as Try any two judges them, within the whole wardrobe.
  const fresh = bagLayers([essence, gorb, named('Jake'), named('Legacy')], wardrobe);
  assert.equal(fresh.length, 2);
  assert.ok(fresh[0].pair.rank >= fresh[1].pair.rank);
  for (const { base, pair } of fresh) assert.ok(Math.abs(pair.score - checkPair(base, pair.fragrance, null, { collection: wardrobe }).score) < 1e-9);
  assert.equal(bagLayers([essence, gorb, named('Jake'), named('Legacy')], wardrobe, { limit: 1 }).length, 1);
  assert.deepEqual(bagLayers([cream], wardrobe), []);
});

// ---------- One bottle, in the same words ----------

const BAD_WORDS = /undefined|NaN|\d\s?°|\s{2,}|\bwith and\b|\band and\b|, \.|\.\.| ,|;\s*\.|\b(warm spicy|fresh spicy|soft spicy|white floral|ozonic|lactonic)\b/;

test('one bottle reads in the words a pair does: what it smells like, how it wears, what it\'s for', () => {
  const said = describeBottle(cream);
  assert.equal(said.smell, 'Sweet, creamy and warm. Leads with vanilla and caramel, backed by butter and honey.');
  assert.equal(said.wear.text, 'Opens on caramel and butter, then dries down to vanilla, musk and amber.');
  assert.equal(said.for.text, 'Made for a night in or a date, at its best in fall and winter.');
  assert.equal(said.text, [said.smell, said.wear.text, said.for.text].join(' '));
  assert.deepEqual(bottleFacts(said).map(([label]) => label), ['Smells', 'Wears', 'For']);
  // Dressed for an occasion, the For line leads with how it does there.
  assert.equal(describeBottle(cream, { occasion: 'office' }).for.text, 'Not one for the office. Better for a night in or a date, at its best in fall and winter.');
  assert.match(describeBottle(cream, { occasion: 'cozy' }).for.text, /^Made for a night in/);
  // An all-rounder is a scent, never "a blend".
  for (const f of [...wardrobe, ...catalog]) assert.doesNotMatch(describeBottle(f).text, /\bblend\b/, f.name);
  // How far it carries and how long it lasts, only where the votes are clear.
  assert.match(describeBottle(brun).text, /Carries a long way and lasts for hours\./);
  assert.match(describeBottle(named('Jake')).text, /Stays close to the skin and fades early\./);
  assert.doesNotMatch(describeBottle(named('Liam')).text, /Carries|Stays close|Fades|Lasts/);
  // It lasts for hours from a fifth of a level over the middle (Rifaaqat, a third over): Fragrantica members
  // praise a bottle's longevity as often there as anywhere above it. A tenth over says nothing yet, and a
  // bottle under the middle fades early only by its own votes (CH Men Prive, most of a level under, doesn't).
  assert.match(describeBottle(rifaaqat).text, /Carries a long way and lasts for hours\./);
  const lasts = longevity => describeBottle({ ...cream, parfumo: { longevity, sillage: 7.4, votes: 1000 }, performance: undefined }).lasts;
  assert.deepEqual([7.95, 8.1, 9].map(lasts), [null, 'Lasts for hours', 'Lasts for hours']);
  assert.deepEqual([6.0, 6.6, 7.2].map(lasts), ['Fades early', null, null]);
  assert.doesNotMatch(describeBottle(named('CH Men Prive')).text, /Carries|Stays close|Fades|Lasts/);
  // His own skin's word wins over the crowd's.
  const onHim = describeBottle({ ...brun, personal: { rating: null, longevity: -1, sillage: 0 } });
  assert.match(onHim.text, /Carries a long way, though it fades faster on you\./);
  assert.equal(describeBottle({ ...named('Liam'), personal: { rating: 4, longevity: 1, sillage: 1 } }).carries, 'Projects more on you and lasts longer on you.');
});

test('a bottle\'s own words name the broad occasions; a specific one when asked, or when it\'s made for one and no broad one suits', async () => {
  const specific = new Set(OCCASIONS.filter(o => o.specific).map(o => o.id));
  // Never a specific occasion beside its broad twin ("Made for the office or an interview").
  for (const f of [...wardrobe, ...catalog, ...load('originals')]) {
    const said = describeBottle(f).for;
    assert.equal(said.fits.length, OCCASIONS.length, 'every occasion is fitted');
    assert.ok(!said.best.some(b => specific.has(b.occasion.id)), `${f.name}: ${said.text}`);
  }
  // Asked about one, the page answers for it.
  assert.equal(describeBottle(cedrus, { occasion: 'flight' }).for.text, 'Made for a flight, at its best on spring and summer days.');
  assert.match(describeBottle(named('Animal Cafe'), { occasion: 'interview' }).for.text, /^Not one for an interview\. Better for a date or a night out/);
  assert.match(describeBottle(cream, { occasion: 'bedtime' }).for.text, /^Made for bedtime/);
  assert.match(describeBottle(terra, { occasion: 'festive' }).for.text, /^Made for the holidays/);
  assert.match(describeBottle(terra, { occasion: 'gym' }).for.text, /^Not one for the gym\. Better for /);
  assert.match(describeBottle(named('Infini Rose'), { occasion: 'wedding' }).for.text, /^Made for a wedding/);
  // In the pool, a white floral no broad occasion suits is made for a wedding, a spiced amber for the
  // holidays; an all-rounder a specific occasion merely suits stays an everyday scent.
  const file = async path => readFileSync(new URL(`../data/fragrantica/${path}`, import.meta.url), 'utf8');
  const pool = await loadPool(file);
  const said = id => describeBottle(fromPool(pool, pool.index.get(id))).for;
  assert.equal(said('6501').text, 'Made for a wedding, at its best on spring and summer days.', 'Do Son');
  assert.equal(said('2056').text, 'Made for the holidays, at its best on fall and winter nights.', 'The One for Men');
  // Voted 0.38–0.42 by night: worn either way, so no time of day.
  assert.equal(said('9828').text, 'An everyday scent, not made for one occasion, at its best in spring and summer.', 'Aventus');
  let named_ = 0;
  for (let i = 0; i < pool.count; i += 2) {
    const d = describeBottle(fromPool(pool, i)).for;
    if (!d.best.some(b => specific.has(b.occasion.id))) continue;
    named_++;
    assert.equal(d.strength, 'made', d.text);
    assert.ok(d.fits.filter(x => !specific.has(x.occasion.id)).every(x => x.part < 0.6) && d.best.every(b => b.part >= 0.75), d.text);
  }
  assert.ok(named_ > 20 && named_ < pool.count / 2 * 0.05, `${named_} of ${pool.count / 2} are named by a specific occasion`);
});

test('one bottle\'s feel is sized on what members call a bottle, and a blend\'s stays as it was', () => {
  const feel = name => smellOf(named(name)).feel;
  // Creamy and boozy are said from a smaller share of a bottle than warm or woody: members use them so.
  assert.deepEqual(feel('Cream Velvet'), ['sweet', 'creamy', 'warm']);
  assert.deepEqual(feel('CH Men Prive'), ['boozy', 'warm', 'aromatic']);
  // Powdery and musky share no family, so neither keeps the other out.
  assert.deepEqual(feel('Sandalwood & Musk'), ['powdery', 'fresh', 'musky']);
  // Patchouli alone doesn't make a bottle woody.
  assert.ok(!feel('Meant To Be Seen').includes('woody'), `${feel('Meant To Be Seen')}`);
  // Still three words at most, none twice, and one of each two whose rows share families.
  for (const f of [...wardrobe, ...catalog]) {
    const words = smellOf(f).feel;
    assert.ok(words.length <= 3 && new Set(words).size === words.length, `${f.name}: ${words}`);
    for (const [x, y] of [['fresh', 'bright'], ['dark', 'smoky'], ['green', 'aromatic']]) assert.ok(!(words.includes(x) && words.includes(y)), `${f.name}: ${words}`);
  }
  // A blend reads the rows as they stand: these two aren't creamy together, and whiskey under Cream Velvet isn't boozy.
  assert.deepEqual(describeBlend(named('Hawas Elixir'), named('Détour Noir')).feel, ['sweet', 'fresh', 'spicy']);
  assert.deepEqual(describeBlend(named('CH Men Prive'), cream).feel, ['sweet', 'warm']);
});

test('a bottle is the day\'s or the night\'s where members call it so', () => {
  // The band where it's neither sits under an even split (NIGHT_LEAN): the
  // night's from 0.54 of its steadied votes, the day's to 0.38. The time is
  // left out for the occasions a line names, never said inside the band.
  let nights = 0;
  for (const f of [...wardrobe, ...catalog]) {
    const { night } = steadyShares(f).dayNight, { time, text } = describeBottle(f).for;
    if (night > 0.38 && night < 0.54) assert.equal(time, null, `${f.name} (${night.toFixed(2)}): ${text}`);
    if (time === 'night') assert.ok(night >= 0.54, `${f.name}: ${night}`);
    if (time === 'day') assert.ok(night <= 0.38, `${f.name}: ${night}`);
    if (time === 'night' && night < 0.58) nights++;
  }
  // Infini Rose, Guidance 46 and Pheromones, voted 54–56% by night.
  assert.ok(nights >= 1, 'a bottle voted just over half by night reads as the night\'s');
});

test('a bottle with few notes, or none, still reads', () => {
  // Notes too generic to name ("Woods", "Citrus"): its families as nouns.
  assert.match(describeBottle(named('Jake')).smell, /^Fresh and woody\. Leads with woods and citrus/);
  // Entered by hand: accords only, so no opening or drydown.
  const plain = { id: 'my:1', name: 'Plain', brand: '', accords: { woody: 100, citrus: 60, vanilla: 40 }, notes: {}, season: { winter: 0.25, spring: 0.25, summer: 0.25, fall: 0.25 }, dayNight: { day: 0.5, night: 0.5 } };
  const said = describeBottle(plain);
  assert.match(said.smell, /^Woody.*\. Leads with woods and citrus/);
  assert.equal(said.wear.text, '');
  assert.deepEqual(bottleFacts(said).map(([label]) => label), ['Smells', 'For']);
  assert.match(said.for.text, /\.$/);
  // No accords and no notes: nothing to smell, and it says so by saying nothing.
  assert.equal(describeBottle({ ...plain, id: 'my:2', name: 'Blank', accords: {} }).smell, '');
});

test('a note keeps the places and names in it when a sentence says it', () => {
  assert.equal(sayNote('Calabrian Bergamot'), 'Calabrian bergamot');
  assert.equal(sayNote('MADAGASCAR VANILLA'), 'Madagascar vanilla');
  assert.equal(sayNote('Earl Grey Tea'), 'Earl Grey tea');
  assert.equal(sayNote('Iso E Super'), 'Iso E Super');
  assert.equal(sayNote('Tonka  Bean'), 'tonka bean');
  assert.match(describeBottle(named('Sauvage')).smell, /Calabrian bergamot/);
  assert.match(describeBottle(named('Infini Rose')).text, /Turkish rose.*Madagascar vanilla/);
  // A pair's reasons say them the same way.
  const rose = { ...named('Infini Rose') }, twin = { ...named('Infini Rose'), id: 'twin', name: 'Twin' };
  const shared = layerPair(rose, twin).reasons.map(r => r.text).join(' | ');
  assert.doesNotMatch(shared, /turkish|madagascar/);
});

test('every bottle in the wardrobe, the catalog and the pool reads clean, and the pool isn\'t all faders', async () => {
  const file = async path => readFileSync(new URL(`../data/fragrantica/${path}`, import.meta.url), 'utf8');
  const pool = await loadPool(file);
  const sample = Array.from({ length: pool.count }, (_, i) => i).filter(i => i % 3 === 0).map(i => fromPool(pool, i));
  const said = { 'Fades early': 0, 'Lasts for hours': 0, 'Carries a long way': 0, 'Stays close to the skin': 0 };
  let everyday = 0;
  for (const f of [...wardrobe, ...catalog, ...load('originals'), ...sample]) {
    for (const occasion of [null, 'office']) {
      const d = describeBottle(f, { occasion });
      for (const text of [d.smell, d.wear.text, d.carries, d.for.text]) {
        assert.doesNotMatch(text, BAD_WORDS, `${f.name}: ${text}`);
        if (text) assert.match(text, /^[A-Z0-9#“"'(¡].*\.$/s, `${f.name}: ${text}`);
      }
      assert.ok(d.for.text, f.name);
      assert.doesNotMatch(d.text, /\(|\)/, `${f.name}: ${d.text}`);
    }
    const d = describeBottle(f);
    if (sample.includes(f)) {
      for (const phrase of [d.loud, d.lasts]) if (phrase) said[phrase]++;
      if (d.for.strength === 'everyday') everyday++;
    }
  }
  // The level's middle is the wardrobe's, a third of a level over half the
  // pool for longevity, so the words keep to the pool's ends: a tenth fades
  // early and a sixth lasts for hours (an eighth, and a band of 5–15%, until
  // the line moved from a level of 0.35 to 0.2, where Fragrantica members
  // praise a bottle's longevity as often as anywhere above it).
  const share = phrase => said[phrase] / sample.length;
  assert.ok(share('Fades early') > 0.05 && share('Fades early') < 0.15, `fades ${share('Fades early')}`);
  assert.ok(share('Lasts for hours') > 0.1 && share('Lasts for hours') < 0.2, `lasts ${share('Lasts for hours')}`);
  assert.ok(share('Stays close to the skin') > 0.08 && share('Stays close to the skin') < 0.2, `close ${share('Stays close to the skin')}`);
  assert.ok(share('Carries a long way') > 0.1 && share('Carries a long way') < 0.25, `carries ${share('Carries a long way')}`);
  assert.ok(everyday / sample.length < 0.35, `${everyday} of ${sample.length} are made for nothing`);
});

test('a suggestion\'s card and its page say the same thing: the pool\'s row and the whole record read alike', async () => {
  const file = async path => readFileSync(new URL(`../data/fragrantica/${path}`, import.meta.url), 'utf8');
  const pool = await loadPool(file);
  const rows = Object.assign({}, ...Array.from({ length: 16 }, (_, n) => JSON.parse(readFileSync(new URL(`../data/fragrantica/r/${n}.json`, import.meta.url), 'utf8'))));
  let n = 0, same = 0, feel = 0, leads = 0;
  for (let i = 0; i < pool.count; i++) {
    const id = pool.cols.id[i];
    if (id % 512 >= 16) continue;
    const card = smellOf(fromPool(pool, i)), page = smellOf(fromFragrantica(id, rows[id]));
    n++;
    if (card.smell === page.smell) same++;
    if (card.feel.join() === page.feel.join()) feel++;
    if (card.leads.join() === page.leads.join()) leads++;
  }
  assert.ok(n > 250, `${n} bottles`);
  // The feel goes by the accords, which both carry whole; the notes by the
  // eight most voted, which the pool keeps (read off every note of the
  // pyramid they agreed on 61% of bottles).
  assert.equal(feel, n);
  assert.ok(leads / n > 0.98, `leads ${leads} of ${n}`);
  assert.ok(same / n > 0.97, `${same} of ${n} the same`);
  assert.equal(scentWords(cream), 'sweet, creamy and warm');
  assert.equal(scentWords({ id: 'x', name: 'Blank', accords: {} }), '');
});

test('a bottle\'s description travels as plain data', () => {
  const json = wordsJSON(describeBottle(brun, { occasion: 'date' }));
  assert.deepEqual(JSON.parse(JSON.stringify(json)), json);
  assert.deepEqual(Object.keys(json), ['feel', 'smell', 'wear', 'carries', 'for', 'text']);
  assert.equal(json.for.occasions.length, OCCASIONS.length);
  assert.ok(json.for.best.every(f => f.id && f.label && f.fit <= 1));
  assert.match(json.for.text, /^Made for a date/);
});
