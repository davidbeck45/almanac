import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rank, groupTiers, targetSeasonWeights, calendarSeason, rotationPenalty, restReason, savedReason, eventPhrase, planWindows, rankEvent, comfortRange, dewPointF, targetHeaviness, steadyShares, votedOccasionFit, scoreOf, occasionRaw, occasionPart, occasionWeights, seasonFit, timeFit, SEASONS, votedShares, performanceLevel, fadesEarly, PLAN_MARGIN, OTHER_SLOT } from '../src/engine.js';
import { occasionById } from '../src/occasions.js';
import { heaviness } from '../src/accords.js';
import { predictedShares } from '../src/custom.js';
import { summarize, week } from '../src/weather.js';
import { syntheticForecast } from './fixtures.js';

const { fragrances } = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url)));
const names = list => list.map(r => r.fragrance.name);

const AUG = new Date('2026-08-05T12:00:00');
const SEP = new Date('2026-09-28T12:00:00');
const JAN = new Date('2027-01-15T12:00:00');
const hotHumidDay = { feelsF: 92, humidity: 75, category: 'clear', date: AUG, lat: 40 };
const coldNight = { feelsF: 28, humidity: 60, category: 'clear', date: JAN, lat: 40 };
const mildFallNight = { feelsF: 58, humidity: 60, category: 'clear', date: SEP, lat: 40 };

const HEAVY = ['Liquid Brun', 'Amber Empire', 'CH Men Prive', 'Hawas Elixir', 'Rifaaqat', 'Terra'];
const FRESH = ['Shiyaaka Sky', 'Essence de Blanc', 'Jake', 'Atlantis Extrait', 'Aristo', 'Jean Lowe Summer Vibes'];

test('season weights follow temperature', () => {
  const hot = targetSeasonWeights(95, AUG, 40);
  const cold = targetSeasonWeights(20, JAN, 40);
  assert.ok(hot.summer > 0.8);
  assert.ok(cold.winter > 0.8);
});

test('calendar breaks the spring/fall tie and flips south of the equator', () => {
  const w = targetSeasonWeights(62, SEP, 40);
  assert.ok(w.fall > w.spring);
  assert.equal(calendarSeason(SEP, -33), 'spring');
  // Spring and fall weather overlap, so mid-October and mid-April mirror each other.
  const oct = targetSeasonWeights(60, new Date('2026-10-15T12:00:00'), 40);
  const apr = targetSeasonWeights(60, new Date('2026-04-15T12:00:00'), 40);
  assert.ok(oct.fall > 3 * oct.spring && apr.spring > 3 * apr.fall);
  assert.ok(Math.abs(oct.fall - apr.spring) < 1e-3);
  const sydneyOct = targetSeasonWeights(60, new Date('2026-10-15T12:00:00'), -33);
  assert.ok(sydneyOct.spring > 3 * sydneyOct.fall);
  // A 70°F day is summer weather for most voters, even in October.
  const warmOct = targetSeasonWeights(70, new Date('2026-10-15T12:00:00'), 40);
  assert.equal(Object.entries(warmOct).sort((a, b) => b[1] - a[1])[0][0], 'summer');
});

test('a cold spring night is no more \'spring\' than a cold fall one', () => {
  const apr = targetSeasonWeights(40, new Date('2026-04-15T12:00:00'), 40);
  const oct = targetSeasonWeights(40, new Date('2026-10-15T12:00:00'), 40);
  assert.ok(apr.spring < 1.3 * apr.fall, JSON.stringify(apr));
  assert.ok(Math.abs(apr.winter - oct.winter) < 0.01);
  // A 45°F April night picks much like a 45°F October one: the heavy bottles stay up.
  const night = iso => ({ feelsF: 45, humidity: 60, dewF: 35, category: 'clear', date: new Date(`${iso}T12:00:00`), lat: 40 });
  const [april, october] = ['2026-04-15', '2026-10-15'].map(iso => rank(fragrances, night(iso), 'night'));
  // Near the top, not a spring night's afterthought. Tiers go by rank, so a
  // tier read here broke with every bottle added: with 32, Amber Empire sits
  // 9th, a B, 0.001 under the 8th and 0.042 under the top.
  for (const n of ['Amber Empire', 'CH Men Prive']) {
    const r = april.find(x => x.fragrance.name === n);
    assert.ok(r.tier !== 'C' && april[0].score - r.score <= PLAN_MARGIN, `${n} is ${r.tier}, ${(april[0].score - r.score).toFixed(3)} under the top: ${r.reasons.map(x => x.text).join(' | ')}`);
  }
  // The night's top scores sit within a few hundredths, so October's top 5
  // is read against April's top third, and April's top 5 run well richer than
  // the wardrobe (a fixed window of the other month's top 8, then 10, broke
  // as bottles came in: Florilegium, voted as much for spring as for winter,
  // now leads the April night).
  const third = Math.ceil(fragrances.length / 3);
  const shared = names(october.slice(0, 5)).filter(n => names(april.slice(0, third)).includes(n));
  assert.ok(shared.length >= 3, `${names(october.slice(0, 5))} vs ${names(april.slice(0, third))}`);
  const richness = list => list.reduce((sum, f) => sum + heaviness(f.accords), 0) / list.length;
  assert.ok(richness(april.slice(0, 5).map(r => r.fragrance)) >= richness(fragrances) + 0.15, names(april.slice(0, 5)).join(', '));
});

test('the calendar eases across month boundaries and fades in the tropics', () => {
  const at = (iso, f = 40, lat = 40) => targetSeasonWeights(f, new Date(`${iso}T12:00:00`), lat);
  for (const [a, b, f] of [['2026-11-30', '2026-12-01', 40], ['2026-02-28', '2026-03-01', 40], ['2026-05-31', '2026-06-01', 72], ['2026-08-31', '2026-09-01', 72]]) {
    for (const s of ['winter', 'spring', 'summer', 'fall']) assert.ok(Math.abs(at(a, f)[s] - at(b, f)[s]) < 0.03, `${a} vs ${b}: ${s}`);
  }
  // Quito (just south of the equator) and Bogotá (just north) read the same weather the same way.
  for (const iso of ['2026-06-15', '2026-12-15']) {
    const [n, s] = [at(iso, 58, 0.2), at(iso, 58, -0.2)];
    for (const k of ['winter', 'spring', 'summer', 'fall']) assert.ok(Math.abs(n[k] - s[k]) < 1e-9, `${iso} ${k}`);
    assert.ok(Math.abs(n.spring - n.fall) < 1e-9, 'no spring or fall at the equator');
  }
});

test('mugginess follows the dew point, not relative humidity', () => {
  assert.ok(Math.abs(dewPointF(86, 50) - 65) < 1, `${dewPointF(86, 50)}`);
  assert.ok(Math.abs(dewPointF(70, 100) - 70) < 0.1);
  // 88°F at 55% is oppressive (dew ~70°F); 72°F at 85% is sticky, not oppressive (~67°F).
  assert.ok(targetHeaviness({ feelsF: 88, dewF: 71 }) < targetHeaviness({ feelsF: 88, dewF: 50 }) - 0.2);
  assert.equal(targetHeaviness({ feelsF: 100, dewF: 40 }), targetHeaviness({ feelsF: 100, dewF: 55 }), 'dry heat adds nothing');
  const top = c => rank(fragrances, { ...hotHumidDay, feelsF: 86, ...c }, 'day').slice(0, 5);
  const avgH = list => list.reduce((sum, r) => sum + heaviness(r.fragrance.accords), 0) / list.length;
  assert.ok(avgH(top({ dewF: 72 })) <= avgH(top({ dewF: 48 })), 'muggy days pick fresher');
  const amberReasons = c => rank(fragrances, { ...hotHumidDay, feelsF: 86, ...c }, 'day')
    .find(r => r.fragrance.name === 'Amber Empire').reasons.map(r => r.text);
  assert.ok(amberReasons({ dewF: 72 }).includes('Too rich for sticky heat'));
  assert.ok(amberReasons({ dewF: 48 }).includes('Heavy for this heat'));
});

test('a split from a few votes leans toward what the accords predict', () => {
  const amber = fragrances.find(f => f.name === 'Amber Empire');
  const summery = { winter: 0.1, spring: 0.2, summer: 0.6, fall: 0.1 };
  const few = { ...amber, season: summery, seasonVotes: { winter: 1, spring: 2, summer: 6, fall: 1 } };
  const many = { ...few, seasonVotes: { winter: 1000, spring: 2000, summer: 6000, fall: 1000 } };
  assert.ok(steadyShares(few).season.summer < 0.25, 'ten votes barely outweigh heavy amber accords');
  assert.ok(Math.abs(steadyShares(many).season.summer - 0.6) < 0.01, 'ten thousand votes stand');
  const shares = steadyShares(few);
  assert.ok(Math.abs(Object.values(shares.season).reduce((a, b) => a + b) - 1) < 1e-9);
  assert.ok(Math.abs(shares.dayNight.day + shares.dayNight.night - 1) < 1e-9);
  const estimated = { ...amber, seasonVotes: undefined, timeVotes: undefined };
  assert.equal(steadyShares(estimated).season, amber.season, 'unvoted records pass through');
});

test('flat votes read as none: the prediction decides, and reasons don’t call it voted', () => {
  // A Louis Vuitton page's pattern: one count on every season and both slots.
  const amber = fragrances.find(f => f.name === 'Amber Empire');
  const flat = { ...amber, seasonVotes: { winter: 765, spring: 765, summer: 765, fall: 765 }, timeVotes: { day: 765, night: 765 },
    season: { winter: 0.25, spring: 0.25, summer: 0.25, fall: 0.25 }, dayNight: { day: 0.5, night: 0.5 }, ratingVotes: 1481, original: undefined };
  assert.deepEqual(votedShares(flat), { season: false, time: false });
  const est = predictedShares(flat.accords, flat.like);
  for (const s of SEASONS) assert.ok(Math.abs(steadyShares(flat).season[s] - est.season[s]) < 1e-9, s);
  assert.ok(Math.abs(steadyShares(flat).dayNight.night - est.night) < 1e-9);
  const reasons = rank([flat], coldNight, 'night')[0].reasons.map(r => r.text);
  assert.ok(reasons.includes('A winter scent') && !reasons.some(t => t.startsWith('Voted') || t === 'Versatile across seasons'), reasons.join(' | '));
  // Even day and night votes stand while the seasons say something: half the raters ticking both is a bottle worn either way.
  const even = { ...amber, timeVotes: { day: 2400, night: 2400 }, dayNight: { day: 0.5, night: 0.5 } };
  assert.deepEqual(votedShares(even), { season: true, time: true });
  assert.ok(Math.abs(steadyShares(even).dayNight.night - 0.5) < 0.02);
});

test('a split from a few votes leans toward what voters say it smells like', () => {
  const amber = fragrances.find(f => f.name === 'Amber Empire');
  const few = { ...amber, seasonVotes: { winter: 3, spring: 2, summer: 2, fall: 3 }, timeVotes: { day: 5, night: 5 }, original: undefined };
  const beachy = { season: { winter: 0.05, spring: 0.25, summer: 0.6, fall: 0.1 }, night: 0.1 };
  const plain = steadyShares({ ...few, like: undefined }), liked = steadyShares({ ...few, like: beachy });
  assert.ok(liked.season.summer > plain.season.summer + 0.1, `${liked.season.summer} vs ${plain.season.summer}`);
  assert.ok(liked.dayNight.night < plain.dayNight.night - 0.1);
});

test("a dupe with few votes leans toward its original's", () => {
  const atlantis = fragrances.find(f => f.name === 'Atlantis Extrait');
  assert.equal(atlantis.original.name, 'Wavechild');
  const fallish = { winter: 0.2, spring: 0.2, summer: 0.2, fall: 0.4 };
  const few = { ...atlantis, season: fallish, seasonVotes: { winter: 4, spring: 4, summer: 4, fall: 8 }, dayNight: { day: 0.3, night: 0.7 }, timeVotes: { day: 3, night: 7 } };
  const alone = { ...few, original: undefined, like: undefined };
  assert.ok(steadyShares(few).season.summer > steadyShares(alone).season.summer + 0.1, 'Wavechild is a summer scent');
  assert.ok(steadyShares(few).dayNight.day > 0.7, 'and a day one');
  // Well-voted dupes keep their own split.
  const own = steadyShares(atlantis).season.summer;
  assert.ok(Math.abs(own - atlantis.season.summer) < 0.03, `${own} vs ${atlantis.season.summer}`);
});

test('seasonFit, written out season by season, scores as the loop it replaced', () => {
  const loop = (frag, weights) => {
    const { season } = steadyShares(frag);
    const peak = Math.max(...SEASONS.map(s => season[s])) || 1;
    const relative = SEASONS.reduce((sum, s) => sum + weights[s] * (season[s] / peak), 0);
    const lift = SEASONS.reduce((sum, s) => sum + weights[s] * season[s], 0) / 0.25;
    return 0.5 * relative + 0.5 * Math.min(1, Math.max(0, lift / 1.6));
  };
  const unvoted = fragrances.map(f => ({ ...f, seasonVotes: undefined, timeVotes: undefined }));
  let worst = 0, checked = 0;
  for (const month of ['01', '04', '07', '10']) {
    for (let feelsF = 0; feelsF <= 105; feelsF += 5) {
      for (const lat of [40, -33, 5]) {
        const weights = targetSeasonWeights(feelsF, new Date(`2026-${month}-15T12:00:00`), lat);
        for (const f of [...fragrances, ...unvoted]) {
          worst = Math.max(worst, Math.abs(seasonFit(f, weights) - loop(f, weights)));
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 10000);
  assert.ok(worst < 1e-12, `largest difference ${worst}`);
});

test('hot humid day: fresh scents on top, heavy ones at the bottom', () => {
  const tiers = groupTiers(rank(fragrances, hotHumidDay, 'day'));
  for (const n of names(tiers.S)) assert.ok(FRESH.includes(n), `${n} should not be S on a hot day`);
  for (const n of HEAVY) assert.ok(names(tiers.C).includes(n), `${n} should be C on a hot day`);
});

test('cold night: heavy scents on top, fresh ones at the bottom', () => {
  const ranked = rank(fragrances, coldNight, 'night'), tiers = groupTiers(ranked);
  // Tiers are by rank, and the wardrobe holds more rich bottles than S and A
  // have slots (Terra is 9th, behind Les Extraits Absolus Shadow), so each
  // heavy one is held to the top ten, within 0.02 of the best.
  const best = ranked[0].score;
  for (const n of HEAVY) {
    const at = ranked.findIndex(r => r.fragrance.name === n);
    assert.ok(at < 10 && best - ranked[at].score < 0.02, `${n} should be near the top on a cold night (${at + 1})`);
  }
  for (const n of FRESH) assert.ok(names(tiers.C).includes(n), `${n} should be C on a cold night`);
});

test('a cold day forgives a rich bottle its night votes, and stops calling it a night scent', () => {
  const coldDay = { ...coldNight, feelsF: 10 }, mildDay = { ...mildFallNight, feelsF: 58 };
  const byName = name => fragrances.find(f => f.name === name);
  const nightLean = r => r.reasons.some(x => x.text === 'More of a night scent');
  const prive = byName('CH Men Prive');
  assert.ok(timeFit(prive, 'day', coldDay) >= timeFit(prive, 'day') + 0.3, 'most of its shortfall goes by day in the cold');
  assert.ok(timeFit(prive, 'day', mildDay) < timeFit(prive, 'day') + 0.1, 'little of it on a mild day');
  assert.equal(timeFit(prive, 'day', hotHumidDay), timeFit(prive, 'day'), 'none in the heat');
  assert.equal(timeFit(prive, 'night', coldNight), timeFit(prive, 'night'), 'nights stay as voted');
  for (const name of FRESH) assert.equal(timeFit(byName(name), 'day', coldDay), timeFit(byName(name), 'day'), `${name} is no richer for the cold`);
  // The rich bottles share the cold day's top with Cream Velvet, with no reason against them by day
  // (counted by heaviness: Madagascar Le Baume Vanille and Animal Cafe, richer than any of HEAVY, sit 2nd and 3rd).
  const cold = rank(fragrances, coldDay, 'day');
  assert.ok(cold.slice(1, 6).filter(r => heaviness(r.fragrance.accords) >= 0.4).length >= 3, names(cold.slice(0, 6)).join(', '));
  assert.ok(cold.every(r => !nightLean(r)), cold.filter(nightLean).map(r => r.fragrance.name).join(', '));
  assert.ok(nightLean(rank(fragrances, mildDay, 'day').find(r => r.fragrance === prive)), 'a mild day still says so');
});

test('comfort range: heavy scents open toward the cold, fresh ones toward the heat', () => {
  const byName = name => comfortRange(fragrances.find(f => f.name === name));
  const amber = byName('Amber Empire');
  assert.equal(amber.lowF, null);
  // Collectors wear rich ambers into cool fall evenings, not only in the frost.
  assert.ok(amber.highF >= 45 && amber.highF <= 58, `Amber Empire tops out at ${amber.highF}°F`);
  assert.equal(amber.bestF, null, 'no single best for an open range');
  const fresh = byName('Essence de Blanc');
  assert.equal(fresh.highF, null);
  assert.ok(fresh.lowF >= 64 && fresh.lowF <= 70, `Essence de Blanc starts at ${fresh.lowF}°F`);
  // Read in the season each suits: fall-voted rich bottles reach the cool fall days they're picked on, and
  // spring-voted fresh ones the mild spring days (read as an even split, CH Men Prive ended at 47°F).
  for (const name of HEAVY) assert.ok(byName(name).highF >= 54 && byName(name).highF <= 60, `${name} tops out at ${byName(name).highF}°F`);
  for (const name of FRESH) assert.ok(byName(name).lowF >= 55 && byName(name).lowF <= 68, `${name} starts at ${byName(name).lowF}°F`);
  const allRounder = byName('Sauvage');
  assert.ok(allRounder.lowF < 60 && allRounder.highF > 80, JSON.stringify(allRounder));
  assert.ok(allRounder.bestF > allRounder.lowF && allRounder.bestF < allRounder.highF);
  // A range wide enough for that still closes on both ends for bottles with a best weather, not "any heat".
  for (const name of ["Supremacy Collector's Edition Pour Homme", 'Sandalwood & Musk', 'Zahri Amara']) {
    assert.notEqual(byName(name).bestF, null, `${name}: ${JSON.stringify(byName(name))}`);
  }
  for (const f of fragrances) {
    const { lowF, highF } = comfortRange(f);
    assert.ok(lowF === null || highF === null || lowF < highF, f.name);
  }
});

test('tiers are 3 / 5 / 6 / rest', () => {
  const tiers = groupTiers(rank(fragrances, mildFallNight, 'night'));
  assert.deepEqual([tiers.S.length, tiers.A.length, tiers.B.length, tiers.C.length], [3, 5, 6, fragrances.length - 14]);
});

test('a bad fit isn\'t S just because the collection is small', () => {
  const heavy = fragrances.filter(f => HEAVY.includes(f.name)).slice(0, 4);
  const ranked = rank(heavy, hotHumidDay, 'day');
  assert.ok(ranked.every(r => r.tier !== 'S'), ranked.map(r => `${r.fragrance.name} ${r.tier} ${r.score.toFixed(2)}`).join(', '));
  assert.ok(ranked.every((r, i) => i === 0 || 'SABC'.indexOf(r.tier) >= 'SABC'.indexOf(ranked[i - 1].tier)), 'tiers still run in order');
});

test('a record without a rating ranks with a neutral quality, not NaN', () => {
  const stub = { ...fragrances[0], id: 'stub', rating: undefined, ratingVotes: undefined };
  const ranked = rank([stub, fragrances[1]], mildFallNight, 'night');
  assert.ok(ranked.every(r => Number.isFinite(r.score)));
  assert.equal(ranked.find(r => r.fragrance === stub).parts.quality, 0.5);
});

test('office avoids gourmands, date night prefers them', () => {
  const office = groupTiers(rank(fragrances, { ...mildFallNight, feelsF: 68 }, 'day', { occasion: occasionById('office') }));
  const date = groupTiers(rank(fragrances, mildFallNight, 'night', { occasion: occasionById('date') }));
  for (const n of ['Cream Velvet', 'Liquid Brun']) assert.ok(names(office.C).includes(n), `${n} should be C for office`);
  assert.ok(names(date.S).some(n => ['Amber Empire', 'Cream Velvet', 'Liquid Brun'].includes(n)));
});

test('office wants a quiet bottle and a night out a loud one', () => {
  const base = fragrances.find(f => f.name === 'Vintage Radio');
  const quiet = { ...base, id: 'quiet', parfumo: { ...base.parfumo, sillage: 6.2, votes: 500 } };
  const loud = { ...base, id: 'loud', parfumo: { ...base.parfumo, sillage: 8.6, votes: 500 } };
  const rest = fragrances.filter(f => f !== base);
  const place = (occasion, f) => rank([...rest, quiet, loud], mildFallNight, 'night', { occasion: occasionById(occasion) }).findIndex(r => r.fragrance === f);
  assert.ok(place('office', quiet) < place('office', loud));
  assert.ok(place('nightout', loud) < place('nightout', quiet));
  const reasons = (occasion, f) => rank([...rest, f], mildFallNight, 'night', { occasion: occasionById(occasion) })
    .find(r => r.fragrance === f).reasons.map(r => r.text);
  assert.ok(reasons('office', quiet).includes('Stays close to the skin'));
  assert.ok(reasons('office', loud).includes('Projects a lot for the office'));
  assert.ok(reasons('nightout', loud).includes('Projects across a room'));
  // Without Parfumo ratings a bottle sits in the middle.
  const unrated = { ...base, id: 'unrated', parfumo: undefined };
  assert.ok(!reasons('office', unrated).some(t => /skin|Projects/.test(t)));
});

test('office wants moderate projection that lasts the day, not a whisper that fades', () => {
  const office = occasionById('office');
  const base = fragrances.find(f => f.name === 'Cedrus Blanc');
  // Parfumo's 0–10: 6.2 sillage and 6.6 longevity read -1, 7.04 sillage -0.3, 7.8 longevity the middle.
  const at = (sillage, longevity, occasion = office) => occasionRaw({ ...base, parfumo: { sillage, longevity, votes: 1000 }, performance: undefined }, occasion);
  const moderate = at(7.04, 7.8);
  assert.ok(moderate > at(6.2, 6.6) + 0.1, 'a body mist gone by lunch');
  assert.ok(moderate > at(8.6, 7.8), 'a loud one');
  assert.ok(moderate > at(6.2, 7.8) && at(6.2, 7.8) > at(8.6, 7.8), 'quieter than enough earns nothing more, and still beats loud');
  assert.ok(at(7.04, 8.8) > moderate, 'lasting longer helps');
  // Lasting the working day is enough: past it a beast earns nothing more, where Formal still counts it.
  assert.equal(at(7.04, 8.8), at(7.04, 9.6));
  assert.ok(at(7.04, 9.6, occasionById('formal')) > at(7.04, 8.8, occasionById('formal')));
  // The reason still says what it does, of a bottle a page would say it of: one voters put under 6.2 of 10
  // for longevity fades early, one a 0.7 of a level under the middle stays close to the skin.
  const said = (sillage, longevity) => rank([{ ...base, parfumo: { sillage, longevity, votes: 1000 }, performance: undefined }], mildFallNight, 'day', { occasion: office })[0].reasons.map(r => r.text);
  const reasons = said(6.2, 6.0);
  assert.ok(reasons.includes('Stays close to the skin') && reasons.includes('Fades early'), reasons.join(' | '));
  // One that only sits under the wardrobe's middle isn't: from 6.6 for longevity Fragrantica members praise a
  // bottle's longevity about as often as they fault it, and at 6.9 for sillage they call one bottle in five
  // weak and one in seven loud. It keeps what that does to its fit (above), without the word.
  assert.ok(fadesEarly({ ...base, parfumo: { longevity: 6.0, sillage: 7, votes: 1000 }, performance: undefined }));
  for (const longevity of [6.6, 7.2]) {
    assert.ok(!fadesEarly({ ...base, parfumo: { longevity, sillage: 7, votes: 1000 }, performance: undefined }), `${longevity}`);
    assert.ok(!said(6.2, longevity).includes('Fades early'), said(6.2, longevity).join(' | '));
  }
  assert.ok(!said(6.9, 7.8).includes('Stays close to the skin'), said(6.9, 7.8).join(' | '));
  assert.ok(at(6.9, 7.8) > at(8.6, 7.8), 'still better for the office than a loud one');
  // Too few votes to say: 29 can't call a bottle a fader.
  assert.ok(!fadesEarly({ ...base, parfumo: { longevity: 5, sillage: 7, votes: 29 }, performance: undefined }));
  // In David's wardrobe, nothing a fifth of a level louder than the middle (Sauvage and up) makes the office's
  // top 3, day or night, nor Jake, which fades by lunch.
  const loud = new Set(fragrances.filter(f => performanceLevel(f, 'sillage') >= 0.2).map(f => f.name));
  assert.ok(loud.has('Sauvage') && loud.size >= 5, [...loud].join(', '));
  for (const month of ['01', '04', '07', '10']) {
    for (const feelsF of [25, 45, 65, 85, 95]) {
      for (const slot of ['day', 'night']) {
        const dateISO = `2026-${month}-15`;
        const c = { feelsF, humidity: 60, dewF: Math.min(feelsF - 8, 72), category: 'clear', date: new Date(`${dateISO}T12:00:00`), dateISO, lat: 40 };
        const top = rank(fragrances, c, slot, { occasion: office }).slice(0, 3).map(r => r.fragrance.name);
        assert.ok(!top.some(n => loud.has(n) || n === 'Jake'), `${dateISO} ${slot} ${feelsF}: ${top.join(', ')}`);
      }
    }
  }
});

test('an interview and a flight keep to quiet bottles, whatever the weather', () => {
  // Their wish for less is the office's, the most there is: in David's
  // wardrobe nothing a fifth of a level louder than the middle (Sauvage and
  // up) makes either's top 3, day or night, and the gym's pick is never one.
  const loud = new Set(fragrances.filter(f => performanceLevel(f, 'sillage') >= 0.2).map(f => f.name));
  for (const month of ['01', '04', '07', '10']) {
    for (const feelsF of [25, 45, 65, 85, 95]) {
      for (const slot of ['day', 'night']) {
        const dateISO = `2026-${month}-15`;
        const c = { feelsF, humidity: 60, dewF: Math.min(feelsF - 8, 72), category: 'clear', date: new Date(`${dateISO}T12:00:00`), dateISO, lat: 40 };
        for (const id of ['interview', 'flight']) {
          const top = rank(fragrances, c, slot, { occasion: occasionById(id) }).slice(0, 3).map(r => r.fragrance.name);
          assert.ok(!top.some(n => loud.has(n)), `${id} ${dateISO} ${slot} ${feelsF}: ${top.join(', ')}`);
        }
        const gym = rank(fragrances, c, slot, { occasion: occasionById('gym') })[0].fragrance.name;
        assert.ok(!loud.has(gym), `gym ${dateISO} ${slot} ${feelsF}: ${gym}`);
      }
    }
  }
});

test('the gym and a flight are worn in their own air: the season outside counts for less', () => {
  const W = id => occasionWeights(occasionById(id));
  const sum = w => w.occasion + w.season + w.time + w.weather + w.quality;
  for (const id of ['gym', 'flight']) {
    assert.ok(Math.abs(sum(W(id)) - 1) < 1e-9, `${id}: ${sum(W(id))}`);
    // The season and the weather at two fifths of the office's, the fit taking what they give up.
    assert.ok(Math.abs(W(id).season - 0.4 * W('office').season) < 1e-9 && Math.abs(W(id).weather - 0.4 * W('office').weather) < 1e-9, id);
    assert.ok(W(id).occasion > 0.6 && W(id).cold === 0, id);
  }
  // Home follows the season: a night in and bedtime weigh as the others do.
  for (const id of ['cozy', 'bedtime', 'interview']) assert.deepEqual([W(id).occasion, W(id).season, W(id).weather], [W('office').occasion, W('office').season, W('office').weather], id);
  // A freezing night and a sweltering day both put fresh bottles on top for the gym,
  // none of them with the cold or the season held against it.
  const fresh = new Set(['Cedrus Blanc', 'Jake', 'Essence de Blanc', 'Jean Lowe Summer Vibes', 'Shiyaaka Sky']);
  for (const [feelsF, month, slot] of [[15, '01', 'night'], [25, '01', 'day'], [45, '11', 'night'], [95, '07', 'day']]) {
    const dateISO = `2026-${month}-15`;
    const c = { feelsF, humidity: 60, dewF: Math.min(feelsF - 8, 72), category: 'clear', date: new Date(`${dateISO}T12:00:00`), dateISO, lat: 40 };
    const gym = rank(fragrances, c, slot, { occasion: occasionById('gym') });
    assert.ok(gym.slice(0, 3).every(r => fresh.has(r.fragrance.name)), `gym ${feelsF} ${slot}: ${names(gym.slice(0, 3)).join(', ')}`);
    for (const id of ['gym', 'flight']) {
      const said = rank(fragrances, c, slot, { occasion: occasionById(id) }).flatMap(r => r.reasons.map(x => x.text));
      assert.ok(!said.some(t => /in the cold|for the cold|, not (winter|fall|a (day|night) this)|than (winter|fall)/.test(t)), `${id} ${feelsF}: ${said.filter(t => /cold|not /.test(t)).join(' | ')}`);
    }
    // Asked as the outdoors, the same freezing day still wants a bottle that carries.
    if (feelsF <= 25) assert.ok(!fresh.has(rank(fragrances, c, slot, { occasion: occasionById('outdoors') })[0].fragrance.name));
  }
  // A flight in January leads with a quiet clean bottle, not a sweet one.
  const jan = { feelsF: 25, humidity: 60, dewF: 17, category: 'clear', date: new Date('2026-01-15T12:00:00'), dateISO: '2026-01-15', lat: 40 };
  const flight = rank(fragrances, jan, 'day', { occasion: occasionById('flight') }).slice(0, 3);
  assert.ok(flight.every(r => occasionPart(occasionRaw(r.fragrance, occasionById('flight'), 'day'), occasionById('flight')) >= 0.9), names(flight).join(', '));
});

test('longevity and sillage read both crowds, each by its votes', () => {
  const base = { id: 'x', accords: { woody: 100 } };
  // Fragrantica's 3.0 of 5 and 2.0 of 4 put on Parfumo's scale: about 6.7 and 6.6, both under the middle.
  const fragrantica = { longevity: 3, sillage: 2, votes: 500 };
  const level = (parfumo, key) => performanceLevel({ ...base, parfumo, performance: fragrantica }, key);
  const alone = key => performanceLevel({ ...base, performance: fragrantica }, key);
  const few = { longevity: 8.4, sillage: 8.2, votes: 11 }, many = { ...few, votes: 5000 };
  for (const key of ['longevity', 'sillage']) {
    assert.ok(level(few, key) < 0 && level(few, key) - alone(key) < 0.4, `${key}: 11 Parfumo votes don't outweigh 500 on Fragrantica`);
    assert.ok(Math.abs(level(many, key) - performanceLevel({ ...base, parfumo: many }, key)) < 0.05, `${key}: 5,000 barely move`);
  }
  // Sandalwood & Musk: 11 Parfumo votes said it lasts nearly as long as most; its 23 on Fragrantica, that it fades.
  const sm = fragrances.find(f => f.name === 'Sandalwood & Musk');
  assert.ok(performanceLevel(sm, 'longevity') < performanceLevel({ ...sm, performance: undefined }, 'longevity') - 0.2);
  assert.ok(performanceLevel(sm, 'longevity') < -0.5, `${performanceLevel(sm, 'longevity')}`);
  // Sauvage's thousands on both agree, and Parfumo's lead.
  const sauvage = fragrances.find(f => f.name === 'Sauvage');
  assert.ok(Math.abs(performanceLevel(sauvage, 'sillage') - performanceLevel({ ...sauvage, performance: undefined }, 'sillage')) < 0.02);
});

test('Parfumo occasion votes nudge a bottle toward what voters wear it for', () => {
  const base = fragrances.find(f => f.name === 'Liquid Brun');
  const night = occasionById('nightout'), office = occasionById('office');
  const vote = (occasion, n) => ({ ...base, parfumo: { ...base.parfumo, occasion, occasionVotes: n } });
  const clubbing = vote({ 'Night Out': 0.45, Evening: 0.3, Leisure: 0.15, Daily: 0.1 }, 1000);
  const deskbound = vote({ Business: 0.35, Daily: 0.35, Leisure: 0.2, 'Night Out': 0.1 }, 1000);
  assert.ok(votedOccasionFit(clubbing, night) > 0.1 && votedOccasionFit(deskbound, night) < -0.05);
  assert.ok(votedOccasionFit(deskbound, office) > 0.1);
  assert.ok(Math.abs(votedOccasionFit(vote(clubbing.parfumo.occasion, 3), night)) < 0.03, 'three votes barely count');
  assert.equal(votedOccasionFit(clubbing, occasionById('cozy')), 0, 'no Parfumo category for staying in');
  const [entry] = rank([clubbing], { feelsF: 60, humidity: 50, category: 'clear', date: new Date('2026-10-11T20:00:00'), lat: 40 }, 'night', { occasion: night });
  assert.ok(entry.reasons.some(r => r.text === 'Parfumo voters wear it for nights out'), entry.reasons.map(r => r.text).join(' | '));
});

test('the occasion fit reads on one scale, whatever the collection', () => {
  const office = occasionById('office');
  const part = (list, name) => rank(list, mildFallNight, 'day', { occasion: office }).find(r => r.fragrance.name === name).parts.occasion;
  const pair = fragrances.filter(f => ['Détour Noir', 'Supremacy Collector\'s Edition Pour Homme'].includes(f.name));
  // Two bottles used to read as 0 and 1, and one alone as 0.5.
  assert.equal(part(pair, 'Détour Noir'), part(fragrances, 'Détour Noir'));
  assert.ok(part(pair, 'Détour Noir') > 0 && part(pair, 'Détour Noir') < 1);
  assert.equal(part([pair[0]], pair[0].name), part(fragrances, pair[0].name));
  // Outdoors on a cold day is still about the weather: no summer citrus on top.
  const cold = { ...coldNight, feelsF: 30, dewF: 18 };
  const outdoors = rank(fragrances, cold, 'day', { occasion: occasionById('outdoors') });
  assert.ok(!['Essence de Blanc', 'Shiyaaka Sky', 'Jake'].includes(outdoors[0].fragrance.name), outdoors[0].fragrance.name);
});

test('bottles past the scale\'s top keep their order instead of tying at a perfect fit', () => {
  const office = occasionById('office');
  const xs = Array.from({ length: 81 }, (_, i) => -0.6 + i * 0.025); // raw fits well past both ends
  const parts = xs.map(x => occasionPart(x, office));
  for (let i = 1; i < parts.length; i++) assert.ok(parts[i] > parts[i - 1], `rises at ${xs[i]}`);
  assert.ok(parts[0] > 0 && parts.at(-1) < 1);
  // Parfumo's occasion votes carry several owned bottles past the dataset's
  // 98th percentile; at most two per occasion should read as near-perfect
  // (Outdoors' Essence de Blanc and Jean Lowe Summer Vibes, both fresh citrus,
  // 0.007 apart), and only a few as above 0.9 (Office's wish to last, which
  // few of the dataset's fresh bottles do, once pressed eight of David's past
  // it; seven do since Summer Vibes, a quiet neroli at 0.93 on its accords alone).
  // Above 0.9, a quarter of the list at most (7 of his 31). Date Night is the
  // exception: a third of his bottles are rich night ones, and each he buys
  // lands there (12 since Animal Cafe, Barakkat Satin Oud, Florilegium,
  // Pheromones and Madagascar Le Baume Vanille; 7 before), so it's held to
  // its near-perfect count and no ties.
  for (const id of ['casual', 'office', 'date', 'nightout', 'formal', 'outdoors', 'cozy']) {
    const occasion = occasionById(id);
    const parts = fragrances.filter(f => String(f.id) !== '4310').map(f => occasionPart(occasionRaw(f, occasion), occasion));
    assert.ok(parts.filter(p => p >= 0.99).length <= 2, `${id}: ${parts.filter(p => p >= 0.99).length} near-perfect`);
    if (id !== 'date') assert.ok(parts.filter(p => p > 0.9).length <= Math.floor(parts.length / 4), `${id}: ${parts.filter(p => p > 0.9).length} above 0.9`);
    const top = parts.filter(p => p > 0.9);
    assert.equal(new Set(top).size, top.length, `${id}: no ties`);
  }
  // Amber Empire's date fit (accords and votes) beats Terra's; a hard cap tied them.
  const date = occasionById('date');
  const part = name => occasionPart(occasionRaw(fragrances.find(f => f.name === name), date), date);
  assert.ok(part('Amber Empire') > part('Terra'));
});

test('scoreOf is the score rank() orders by', () => {
  for (const occasion of [null, occasionById('date')]) {
    for (const r of rank(fragrances, mildFallNight, 'night', { occasion, history: [{ id: fragrances[0].id, date: '2026-09-27', slot: 'night' }], todayISO: '2026-09-28' })) {
      assert.equal(scoreOf(r.parts, occasion), r.score);
    }
  }
  const date = occasionById('date');
  assert.equal(occasionPart(occasionRaw(fragrances[0], date, 'night', mildFallNight), date), rank([fragrances[0]], mildFallNight, 'night', { occasion: date })[0].parts.occasion);
});

test('Date Night and Night Out count night votes on a cold night, not on a hot one, and Formal never', () => {
  // Members call CH Men Prive and Hawas Elixir date and party bottles; the accords alone left them well under the top.
  const cold = { feelsF: 30, humidity: 60, dewF: 20, category: 'clear', date: JAN, dateISO: '2027-01-15', lat: 41.9 };
  const hot = { feelsF: 85, humidity: 60, dewF: 70, category: 'clear', date: AUG, dateISO: '2026-08-05', lat: 41.9 };
  const behind = (ranked, name) => ranked[2].score - ranked.find(s => s.fragrance.name === name).score;
  for (const id of ['date', 'nightout']) {
    const on = occasionById(id), off = { ...on, night: 0 };
    const [lit, plain] = [on, off].map(occasion => rank(fragrances, cold, 'night', { occasion }));
    for (const name of ['CH Men Prive', 'Hawas Elixir']) assert.ok(behind(lit, name) < behind(plain, name) - 0.005, `${id} ${name}`);
    const scores = occasion => rank(fragrances, hot, 'night', { occasion }).map(s => [s.fragrance.id, s.score]);
    assert.deepEqual(scores(on), scores(off), `${id} on a hot night`);
  }
  assert.ok(!occasionById('formal').night);
});

test('formal favors iris and powder', () => {
  const formal = groupTiers(rank(fragrances, mildFallNight, 'night', { occasion: occasionById('formal') }));
  assert.ok(names(formal.S).includes('Meant To Be Seen'));
});

test('a sweltering night keeps winter bottles out of a date’s and a night out’s top tiers, not out of a night in', () => {
  // 90°F at a dew point of 70: the date's love of vanilla and amber once put
  // Liquid Brun third and five of these A, each "Too rich for sticky heat".
  const RICH = [...HEAVY, 'Cream Velvet', 'Sticky Fingers'];
  const sweltering = { feelsF: 90, humidity: 75, dewF: 70, category: 'clear', date: AUG, dateISO: '2026-08-05', lat: 40 };
  for (const id of ['date', 'nightout']) {
    const ranked = rank(fragrances, sweltering, 'night', { occasion: occasionById(id) });
    const top = names(ranked.slice(0, 3));
    for (const n of top) assert.ok(!RICH.includes(n), `${id}: ${top.join(', ')}`);
    for (const r of ranked.filter(r => RICH.includes(r.fragrance.name))) assert.ok(r.tier === 'B' || r.tier === 'C', `${id}: ${r.fragrance.name} is ${r.tier}`);
  }
  // A night in is spent indoors: Cream Velvet still makes its top 3.
  assert.ok(names(rank(fragrances, sweltering, 'night', { occasion: occasionById('cozy') }).slice(0, 3)).includes('Cream Velvet'));
  // Daily picks pay nothing extra: the penalty is an occasion's.
  const daily = rank(fragrances, sweltering, 'night');
  assert.ok(daily.every(r => r.parts.heat === null) && daily.every(r => r.score === scoreOf(r.parts)));
});

test('a freezing day outdoors wants a bottle that carries in cold air, not a thin citrus; a hot one and a night in don’t move', () => {
  // 25°F in mid-January: Outdoors' love of citrus once put Cedrus Blanc first
  // on every cold day, over Sauvage by 0.024, "thin in the cold".
  const outdoors = occasionById('outdoors'), cozy = occasionById('cozy');
  const freezing = { feelsF: 25, humidity: 60, dewF: 17, category: 'clear', date: JAN, dateISO: '2027-01-15', lat: 41.9 };
  const ranked = rank(fragrances, freezing, 'day', { occasion: outdoors });
  const top = ranked[0].fragrance;
  assert.ok(!FRESH.includes(top.name) && heaviness(top.accords) >= -0.15, `${top.name}: ${names(ranked.slice(0, 5)).join(', ')}`);
  // What carries in cold air: fresh spice and aromatics over woods (Sauvage,
  // Vintage Radio's lavender woods), or a little warmth (Détour Noir) and more.
  const CARRIES = ['Sauvage', 'Vintage Radio', 'Détour Noir', ...HEAVY];
  assert.ok(names(ranked.slice(0, 3)).some(n => CARRIES.includes(n)), names(ranked.slice(0, 3)).join(', '));
  // A thin bottle says why, in the occasion's words and in place of the weather's, never both.
  const texts = r => r.reasons.map(x => x.text);
  assert.ok(texts(ranked.find(r => r.fragrance.name === 'Cedrus Blanc')).includes('Thin for the outdoors in the cold'));
  assert.ok(texts(ranked.find(r => r.fragrance.name === 'Jake')).includes('Thin for the outdoors in the cold'));
  for (const r of ranked) assert.ok(!(texts(r).includes('Thin in the cold') && texts(r).some(t => t.startsWith('Thin for'))), r.fragrance.name);
  // A bottle near neutral pays a little but isn't called thin (Supremacy, -0.13).
  const supremacy = ranked.find(r => r.fragrance.name.startsWith('Supremacy'));
  assert.ok(heaviness(supremacy.fragrance.accords) > -0.15 && supremacy.parts.cold > 0);
  assert.ok(!texts(supremacy).some(t => t.startsWith('Thin')), texts(supremacy).join(' | '));
  // An occasion spent mostly inside keeps the weather's words, however much the cold costs:
  // a date is out 0.3 of the time, a night out half of it.
  const thinnest = { ...fragrances.find(f => f.name === 'Essence de Blanc'), id: 'thin', accords: { citrus: 100, aquatic: 95, ozonic: 90, fresh: 85, marine: 80 } };
  const coldText = id => texts(rank([thinnest], freezing, occasionById(id).slot, { occasion: occasionById(id) })[0]).filter(t => t.startsWith('Thin'));
  assert.deepEqual(coldText('office'), ['Thin in the cold']);
  assert.deepEqual(coldText('date'), ['Thin in the cold']);
  assert.deepEqual(coldText('nightout'), ['Thin for a night out in the cold']);
  assert.ok(ranked.every(r => scoreOf(r.parts, outdoors) === r.score));
  // Daily picks keep the weather's own words and pay nothing extra.
  const daily = rank(fragrances, freezing, 'day');
  assert.ok(daily.every(r => r.parts.cold === null) && texts(daily.find(r => r.fragrance.name === 'Jake')).includes('Thin in the cold'));
  // A hot day costs no bottle anything for the cold: the fresh ones still lead.
  const hot = rank(fragrances, { ...hotHumidDay, dateISO: '2026-08-05' }, 'day', { occasion: outdoors });
  assert.ok(hot.every(r => r.parts.cold === 0));
  for (const n of names(hot.slice(0, 3))) assert.ok(FRESH.includes(n), names(hot.slice(0, 3)).join(', '));
  // A night in is spent indoors: the cold costs nothing there, and nothing says it does.
  const cold = { ...freezing, feelsF: 20 };
  const night = rank(fragrances, cold, 'night', { occasion: cozy });
  assert.equal(occasionWeights(cozy).cold, 0);
  assert.ok(night.every(r => !texts(r).some(t => t.startsWith('Thin for'))));
  assert.deepEqual(names(night.slice(0, 2)).sort(), ['Amber Empire', 'Cream Velvet']);
  // The office, out a little of the time, pays for that share: its cold-day best stays the same.
  const office = occasionById('office');
  assert.ok(Math.abs(occasionWeights(office).cold - office.outside * occasionWeights(outdoors).cold) < 1e-12);
  assert.equal(rank(fragrances, freezing, 'day', { occasion: office })[0].fragrance.name, 'Meant To Be Seen');
});

test('casual reads like daily picks with a tilt: winter bottles on a cold day, nothing fresh', () => {
  const casual = occasionById('casual');
  const cold = { feelsF: 20, humidity: 60, dewF: 12, category: 'clear', date: JAN, dateISO: '2027-01-15', lat: 40 };
  for (const slot of ['day', 'night']) {
    // Casual's leader is among the day's best 5, or tied with its fifth. It
    // was the best 3 until Animal Cafe, a civet and coffee scent, came in 2nd
    // by day and 1st by night: Casual's easy-going lean passes it over (its
    // casual fit, 0.22, is the wardrobe's lowest), and the leader sits 4th or 5th.
    const ranked = rank(fragrances, cold, slot), top = names(rank(fragrances, cold, slot, { occasion: casual }).slice(0, 5));
    const daily = names(ranked.filter(r => r.score >= ranked[4].score - 0.001));
    assert.ok(daily.includes(top[0]), `${slot}: ${top[0]} leads Casual, the day's best are ${daily.join(', ')}`);
    for (const n of top) assert.ok(!FRESH.includes(n), `${slot}: ${top.join(', ')}`);
  }
  // Its mild profile once read on a 0..1 stretch like Formal's and outweighed
  // the weather: a near-fresh woody led every cold day and Cream Velvet sat
  // 21st. Now its pick is nearly always one daily picks would offer too.
  let within = 0, n = 0;
  for (const month of ['01', '04', '07', '10']) {
    for (const feelsF of [5, 20, 35, 50, 65, 80, 95]) {
      for (const slot of ['day', 'night']) {
        const dateISO = `2026-${month}-15`;
        const c = { feelsF, humidity: 60, dewF: Math.min(feelsF - 8, 72), category: 'clear', date: new Date(`${dateISO}T12:00:00`), dateISO, lat: 40 };
        const daily = rank(fragrances, c, slot), pick = rank(fragrances, c, slot, { occasion: casual })[0];
        const best = daily[0].score, as = daily.find(r => r.fragrance.id === pick.fragrance.id).score;
        n++;
        if (best - as <= PLAN_MARGIN) within++;
      }
    }
  }
  assert.ok(within >= 0.9 * n, `${within} of ${n} within PLAN_MARGIN of the day's best`);
});

test('wearing something yesterday pushes it down today', () => {
  const base = rank(fragrances, mildFallNight, 'night');
  const top = base[0].fragrance;
  const history = [{ id: top.id, date: '2026-09-27', slot: 'night' }];
  const after = rank(fragrances, mildFallNight, 'night', { history, todayISO: '2026-09-28' });
  const moved = after.find(r => r.fragrance.id === top.id);
  assert.ok(moved.score < base[0].score);
  assert.ok(moved.reasons.some(r => r.text === 'Worn yesterday'));
});

// Wear every Today pick for 28 days of steady weather from the 1st of a
// month (Date.UTC's year and month), [feelsF, dewF] by day and at night.
// -> how often each bottle was worn, in all and by day.
function wearMonth(year, month, [dayF, dayDew], [nightF, nightDew]) {
  let history = [];
  const worn = new Map(), byDay = new Map();
  const add = (map, name) => map.set(name, (map.get(name) ?? 0) + 1);
  for (let i = 0; i < 28; i++) {
    const dateISO = new Date(Date.UTC(year, month, 1 + i)).toISOString().slice(0, 10);
    const date = new Date(`${dateISO}T12:00:00`);
    const windows = [
      { ...mildFallNight, feelsF: dayF, dewF: dayDew, date, dateISO, slot: 'day' },
      { ...mildFallNight, feelsF: nightF, dewF: nightDew, date, dateISO, slot: 'night' },
    ];
    for (const { win, pick } of planWindows(fragrances, windows, { history })) {
      history = [{ id: pick.fragrance.id, date: dateISO, slot: win.slot }, ...history];
      add(worn, pick.fragrance.name);
      if (win.slot === 'day') add(byDay, pick.fragrance.name);
    }
  }
  return { worn, byDay };
}

test('a month of steady weather rotates through the wardrobe', () => {
  // October at 62°F by day and 54°F at night.
  const { worn } = wearMonth(2026, 9, [62, 50], [54, 46]);
  assert.ok(worn.size >= 12, `only ${worn.size} bottles in 56 wears: ${[...worn].join(', ')}`);
  assert.ok(Math.max(...worn.values()) <= 10, 'no bottle takes over');
});

test('a winter month shares its days among the rich bottles', () => {
  // Voters call most rich bottles night scents, which a cold day forgives:
  // held against them, Cream Velvet (voted half by day) took 14 of 56 wears.
  for (const [day, night] of [[[22, 14], [15, 7]], [[35, 27], [28, 20]]]) {
    const { worn, byDay } = wearMonth(2027, 0, day, night);
    const list = [...worn].map(([name, n]) => `${name} ${n}`).join(', ');
    assert.ok(Math.max(...worn.values()) <= 11, `no bottle takes over at ${day[0]}°F: ${list}`);
    assert.ok(!FRESH.some(name => worn.has(name)), `nothing fresh at ${day[0]}°F: ${list}`);
    if (day[0] < 30) assert.ok(HEAVY.filter(name => byDay.has(name)).length >= 3, `rich bottles take cold days: ${[...byDay.keys()].join(', ')}`);
  }
});

test('a wear lingers in the ranking for ten days, fading', () => {
  const top = rank(fragrances, mildFallNight, 'night')[0].fragrance;
  const after = days => rank(fragrances, mildFallNight, 'night', { history: [{ id: top.id, date: '2026-09-28', slot: 'night' }], todayISO: new Date(Date.UTC(2026, 8, 28 + days)).toISOString().slice(0, 10) })
    .find(r => r.fragrance === top);
  assert.ok(after(5).reasons.some(r => r.text === 'Worn 5 days ago'));
  assert.ok(after(1).parts.rotation > after(5).parts.rotation && after(5).parts.rotation > after(9).parts.rotation);
  assert.equal(after(10).parts.rotation, 0);
});

test('the pick you log for a slot is not penalized in that slot', () => {
  const history = [{ id: 1, date: '2026-09-28', slot: 'day' }];
  assert.equal(rotationPenalty(1, history, '2026-09-28', 'day').penalty, 0);
  assert.equal(rotationPenalty(1, history, '2026-09-28', 'night').penalty, 0.2);
  // An earlier day's other slot counts less; a wear without a slot counts in full.
  assert.equal(rotationPenalty(1, history, '2026-09-29', 'night').penalty, 0.12 * OTHER_SLOT);
  assert.equal(rotationPenalty(1, history, '2026-09-29', 'day').penalty, 0.12);
  assert.equal(rotationPenalty(1, [{ id: 1, date: '2026-09-28' }], '2026-09-29', 'night').penalty, 0.12);
  // Worn last night and by day two days back: the older wear weighs more, but the reason names last night's.
  const both = rotationPenalty(1, [{ id: 1, date: '2027-01-14', slot: 'night' }, { id: 1, date: '2027-01-13', slot: 'day' }], '2027-01-15', 'day');
  assert.equal(both.penalty, 0.08);
  assert.equal(both.daysAgo, 1);
  assert.equal(restReason(both, 'day'), 'Worn yesterday');
});

test('summarize splits the forecast into day and night windows in local time', () => {
  const hours = [];
  for (const day of ['2026-09-28', '2026-09-29']) {
    for (let h = 0; h < 24; h++) hours.push(`${day}T${String(h).padStart(2, '0')}:00`);
  }
  const forecast = {
    latitude: 40,
    utc_offset_seconds: -4 * 3600,
    current: { temperature_2m: 70, apparent_temperature: 71, relative_humidity_2m: 50, weather_code: 0, cloud_cover: 5 },
    hourly: {
      time: hours,
      temperature_2m: hours.map(t => (+t.slice(11, 13) >= 19 ? 55 : 75)),
      apparent_temperature: hours.map(t => (+t.slice(11, 13) >= 19 ? 54 : 77)),
      relative_humidity_2m: hours.map(() => 50),
      weather_code: hours.map(t => (+t.slice(11, 13) >= 19 ? 61 : 1)),
      precipitation_probability: hours.map(t => (+t.slice(11, 13) >= 19 ? 70 : 5)),
    },
    daily: {
      time: ['2026-09-28', '2026-09-29'],
      sunrise: ['2026-09-28T06:50', '2026-09-29T06:51'],
      sunset: ['2026-09-28T18:45', '2026-09-29T18:43'],
      temperature_2m_max: [76, 74],
      temperature_2m_min: [54, 53],
    },
    fetchedAt: 0,
  };
  // 12:00 local (16:00 UTC)
  const wx = summarize(forecast, Date.parse('2026-09-28T16:00:00Z'));
  assert.equal(wx.todayISO, '2026-09-28');
  assert.equal(wx.day.label, 'Today');
  assert.equal(wx.day.feelsF, 77);
  assert.ok(Math.abs(wx.day.dewF - dewPointF(75, 50)) < 0.01, 'windows carry the dew point');
  assert.equal(wx.night.label, 'Tonight');
  assert.equal(wx.night.category, 'rain');
  assert.equal(wx.now.phase, 'day');

  // 20:00 local: daytime rolls to tomorrow, night is still tonight
  const evening = summarize(forecast, Date.parse('2026-09-29T00:00:00Z'));
  assert.equal(evening.day.label, 'Tomorrow');
  assert.equal(evening.day.dateISO, '2026-09-29');
  assert.equal(evening.night.label, 'Tonight');
  assert.equal(evening.now.phase, 'night');
});

test('week drops windows that have already ended today', () => {
  const forecast = syntheticForecast(7);
  // 20:00 local on the 28th: today's daytime is over, tonight is still ahead
  const days = week(forecast, Date.parse('2026-09-29T00:00:00Z'));
  assert.equal(days.length, 7);
  assert.equal(days[0].name, 'Today');
  assert.equal(days[0].day, null);
  assert.equal(days[0].night.label, 'Tonight');
  assert.equal(days[1].name, 'Tomorrow');
  assert.equal(days[1].night.label, 'Tomorrow night');
  assert.equal(days[2].day.label, 'Wednesday');
  assert.equal(days[6].dateISO, '2026-10-04');

  // Past 23:00 today has nothing left, so the week starts tomorrow.
  assert.equal(week(forecast, Date.parse('2026-09-29T03:30:00Z'))[0].name, 'Tomorrow');
});

test('week windows follow each day\'s weather', () => {
  const forecast = syntheticForecast(7, { hot: d => d === '2026-10-01' });
  const days = week(forecast, Date.parse('2026-09-28T13:00:00Z'));
  const hot = days.find(d => d.dateISO === '2026-10-01');
  assert.equal(hot.day.feelsF, 90);
  assert.equal(hot.hiF, 92);
  const plan = planWindows(fragrances, [hot.day], {});
  assert.ok(FRESH.includes(plan[0].pick.fragrance.name), `${plan[0].pick.fragrance.name} should be fresh on a hot day`);
});

test('a week plan rotates instead of repeating one bottle', () => {
  const windows = [];
  for (let i = 0; i < 7; i++) {
    const dateISO = `2026-10-${String(i + 1).padStart(2, '0')}`;
    const date = new Date(`${dateISO}T12:00:00`);
    windows.push({ ...mildFallNight, feelsF: 66, date, dateISO, slot: 'day' });
    windows.push({ ...mildFallNight, date, dateISO, slot: 'night' });
  }
  const plan = planWindows(fragrances, windows);
  const ids = plan.map(p => p.pick.fragrance.id);
  assert.ok(new Set(ids).size >= 10, `only ${new Set(ids).size} different bottles in 14 slots`);
  for (let i = 0; i < ids.length; i += 2) assert.notEqual(ids[i], ids[i + 1], 'same bottle day and night');
  for (const p of plan) assert.ok(p.pick.tier === 'S' || p.pick.tier === 'A', `${p.pick.fragrance.name} is only ${p.pick.tier}`);
  const night = plan[1].ranked.find(r => r.fragrance.id === ids[0]);
  assert.ok(night.reasons.some(r => r.text === 'Already picked for daytime'), 'planned picks are not reported as worn');
});

test('the only bottle, or one nothing else comes near, keeps its match on a repeat', () => {
  const dateISO = '2026-10-01', date = new Date(`${dateISO}T12:00:00`);
  const windows = [{ ...mildFallNight, feelsF: 66, date, dateISO, slot: 'day' }, { ...mildFallNight, date, dateISO, slot: 'night' }];
  const one = [fragrances.find(f => f.name === 'Sauvage')];
  const [, night] = planWindows(one, windows);
  assert.ok(!night.pick.reasons.some(r => /Already picked|Picked/.test(r.text)), night.pick.reasons.map(r => r.text).join('; '));
  assert.equal(night.pick.score, rank(one, windows[1], 'night', { todayISO: dateISO })[0].score);
  // With others close, the plan still turns to them, and a repeat further down says so.
  const plan = planWindows(fragrances, windows);
  assert.notEqual(plan[0].pick.fragrance.id, plan[1].pick.fragrance.id);
  assert.ok(plan[1].ranked.find(r => r.fragrance.id === plan[0].pick.fragrance.id).reasons.some(r => r.text === 'Already picked for daytime'));
  // A pick for the same date is the other slot's, named so: "that day" meant nothing on Now or Compare.
  assert.equal(restReason({ daysAgo: 0, planned: true }, 'day'), 'Already picked for nighttime');
  assert.equal(restReason({ daysAgo: 2, planned: true }, 'night'), 'Picked 2 days before');
  assert.equal(restReason({ daysAgo: 1, planned: false }, 'night'), 'Worn yesterday');
  assert.equal(restReason({ daysAgo: null, planned: false }, 'night'), null);
});

test('a logged wear stays the pick for its window', () => {
  const dateISO = '2026-09-28';
  const win = { ...mildFallNight, dateISO, slot: 'night' };
  const last = rank(fragrances, win, 'night').at(-1).fragrance;
  const [p] = planWindows(fragrances, [win], { history: [{ id: last.id, date: dateISO, slot: 'night' }] });
  assert.equal(p.pick.fragrance.id, last.id);
});

// A week of mild fall weather, Thursday Oct 1 to Wednesday Oct 7, with a
// formal Saturday night (Oct 3) when `formal` is set.
function eventWeek(events = {}) {
  const windows = [];
  for (let i = 0; i < 7; i++) {
    const dateISO = `2026-10-${String(i + 1).padStart(2, '0')}`;
    const date = new Date(`${dateISO}T12:00:00`);
    for (const slot of ['day', 'night']) {
      const occasion = events[`${dateISO} ${slot}`];
      windows.push({ ...mildFallNight, ...(slot === 'day' && { feelsF: 66 }), date, dateISO, slot, ...(occasion && { occasion: occasionById(occasion) }) });
    }
  }
  return windows;
}

test('an event takes the occasion’s best, and the plan around it barely moves', () => {
  const plain = planWindows(fragrances, eventWeek());
  const windows = eventWeek({ '2026-10-03 night': 'formal' });
  const at = windows.findIndex(w => w.occasion);
  const plan = planWindows(fragrances, windows);
  const best = rank(fragrances, windows[at], 'night', { occasion: occasionById('formal'), todayISO: '2026-10-03' })[0];
  assert.equal(plan[at].pick.fragrance.id, best.fragrance.id, 'rank()’s formal top');
  assert.equal(plan[at].pick.score, best.score, 'scored as rank() scores it');
  // About 0.02 here; 0.014 to 0.045 over the backtest's weeks.
  assert.ok(plan[at].pick.score > plain[at].pick.score + 0.015, `the event gains: ${plan[at].pick.score} against ${plain[at].pick.score}`);
  // Elsewhere the plan stays as good as it was, and every pick within reach of its window's top.
  const others = plan.map((p, i) => i).filter(i => i !== at);
  const drift = others.reduce((sum, i) => sum + plan[i].pick.score - plain[i].pick.score, 0) / others.length;
  assert.ok(Math.abs(drift) <= 0.005, `the other windows moved ${drift.toFixed(4)} a window`);
  for (const i of others) assert.ok(plan[i].ranked[0].score - plan[i].pick.score <= PLAN_MARGIN);
  // Its bottle sits out the windows before it, saying why as on the plan's
  // first day, and counts as planned after it.
  const id = best.fragrance.id;
  for (const p of plan.slice(0, at)) {
    assert.notEqual(p.pick.fragrance.id, id, `${p.win.dateISO} ${p.win.slot}`);
    const entry = p.ranked.find(r => r.fragrance.id === id);
    assert.ok(entry.reasons.some(r => r.text === 'Saved for formal wear on Saturday night'), entry.reasons.map(r => r.text).join('; '));
  }
  // Planned from the Friday, every window says it from there, Saturday's day included.
  const fromFriday = planWindows(fragrances, windows.slice(2), { nowISO: '2026-10-02' });
  for (const p of fromFriday.slice(0, at - 2)) assert.ok(p.ranked.find(r => r.fragrance.id === id).reasons.some(r => r.text === 'Saved for formal wear tomorrow night'), `${p.win.dateISO} ${p.win.slot}`);
  // On the event's own day it's saved, not already picked: it keeps its score and says so once.
  const sameDay = plan[at - 1].ranked.find(r => r.fragrance.id === id);
  const alone = rank(fragrances, windows[at - 1], 'day', { todayISO: '2026-10-03' }).find(r => r.fragrance.id === id);
  assert.equal(sameDay.parts.rotation, 0);
  assert.equal(sameDay.score, alone.score);
  assert.deepEqual(sameDay.reasons.filter(r => /^(Saved|Already|Picked)/.test(r.text)).map(r => r.text), ['Saved for formal wear on Saturday night']);
  assert.ok(plan[at + 1].ranked.find(r => r.fragrance.id === id).reasons.some(r => r.text === 'Picked the day before'));
  assert.ok(plan.slice(at + 1).every(p => !p.ranked.some(r => r.parts.saved)), 'nothing saved once it’s past');
  // Without an event nothing is saved.
  assert.ok(plain.every(p => p.ranked.every(r => !r.parts.saved)));
});

test('an event wants the best bottle: wears before it don’t count there, its own logged wear does', () => {
  const windows = eventWeek({ '2026-10-03 night': 'formal' });
  const at = windows.findIndex(w => w.occasion);
  const best = planWindows(fragrances, windows)[at].pick.fragrance;
  // Worn the night before: the day after still rotates it out; the event keeps it.
  const history = [{ id: best.id, date: '2026-10-02', slot: 'night' }];
  const plan = planWindows(fragrances, windows, { history, nudge: true });
  assert.equal(plan[at].pick.fragrance.id, best.id);
  assert.equal(plan[at].pick.parts.rotation, 0);
  assert.ok(!plan[at].ranked.some(r => r.nudged), 'never nudged');
  const other = fragrances.find(f => f.id !== best.id && f.name === 'Amber Empire');
  const logged = planWindows(fragrances, windows, { history: [{ id: other.id, date: '2026-10-03', slot: 'night' }] });
  assert.equal(logged[at].pick.fragrance.id, other.id, 'what he wore stays the pick');
  // A pick that's worn anyway, with nothing new close, doesn't say it's saved.
  const one = [best];
  const lone = planWindows(one, windows);
  assert.ok(lone.every(p => p.pick.fragrance.id === best.id && !p.pick.reasons.some(r => /^Saved/.test(r.text))));
  // Two events can share their best bottle.
  const two = planWindows(fragrances, eventWeek({ '2026-10-02 night': 'formal', '2026-10-03 night': 'formal' }));
  assert.equal(two[3].pick.fragrance.id, best.id);
  assert.equal(two[5].pick.fragrance.id, best.id);
});

test('by fit alone (`rotate: false`) every window takes its own best, worn the night before or not', () => {
  const windows = eventWeek();
  const best = windows.map(w => rank(fragrances, w, w.slot, { todayISO: w.dateISO })[0]);
  // The first window's best, worn the night before; and a bottle idle long enough to be nudged.
  const history = [{ id: best[0].fragrance.id, date: '2026-09-30', slot: 'night' }, { id: best[1].fragrance.id, date: '2026-07-01', slot: 'day' }];
  const turns = planWindows(fragrances, windows, { history, nudge: true });
  assert.notEqual(turns[0].pick.fragrance.id, best[0].fragrance.id, 'taking turns, it sits out');
  const plan = planWindows(fragrances, windows, { history, nudge: true, rotate: false });
  plan.forEach((p, i) => {
    const at = `${p.win.dateISO} ${p.win.slot}`;
    assert.deepEqual(Object.keys(p), ['win', 'ranked', 'pick'], 'the shape every plan has');
    assert.equal(p.pick.fragrance.id, best[i].fragrance.id, at);
    assert.equal(p.pick.score, best[i].score, `${at}: scored as rank() scores it`);
    assert.deepEqual(p.ranked, rankEvent(fragrances, windows[i]), `${at}: ranked as an event is`);
    assert.ok(p.ranked.every(r => r.parts.rotation === 0 && !r.nudged && !r.parts.saved), at);
    assert.ok(!p.ranked.some(r => r.reasons.some(x => /^(Worn|Picked|Already|Not worn|Saved)/.test(x.text))), at);
  });
  // The weather repeats, so its best does: a bottle for the days, one for the nights.
  const worn = list => new Set(list.map(p => p.pick.fragrance.id)).size;
  assert.ok(worn(plan) <= 2, `${worn(plan)} bottles by fit alone`);
  assert.ok(worn(turns) >= 6, `${worn(turns)} taking turns`);
  // Day and night share a bottle when it's the best for both.
  const same = ['day', 'night'].map(slot => ({ ...hotHumidDay, dateISO: '2026-08-05', slot }));
  const only = fragrances.filter(f => ['Essence de Blanc', 'Cream Velvet', 'Terra'].includes(f.name));
  assert.deepEqual(names(planWindows(only, same, { rotate: false }).map(p => p.pick)), ['Essence de Blanc', 'Essence de Blanc']);
});

test('by fit alone, what he wore stays its window’s pick, an event takes its own best and his stars still count', () => {
  const windows = eventWeek({ '2026-10-03 night': 'formal' });
  const at = windows.findIndex(w => w.occasion);
  const formal = rankEvent(fragrances, windows[at]);
  const plan = planWindows(fragrances, windows, { rotate: false });
  assert.equal(plan[at].pick.fragrance.id, formal[0].fragrance.id);
  assert.deepEqual(plan[at].ranked, formal);
  // Its bottle isn't held back for it: the windows before rank it where its fit puts it.
  for (const p of plan.slice(0, at)) assert.deepEqual(p.ranked, rankEvent(fragrances, p.win, null), `${p.win.dateISO} ${p.win.slot}`);
  // A wear logged in the plan is that window's pick and sets nothing back after it.
  const other = plan[0].ranked.at(-1).fragrance;
  const logged = planWindows(fragrances, windows, { history: [{ id: other.id, date: '2026-10-01', slot: 'day' }], rotate: false });
  assert.equal(logged[0].pick.fragrance.id, other.id);
  assert.deepEqual(logged[0].ranked, plan[0].ranked, 'the ranking stays what fits');
  assert.deepEqual(logged.slice(1), plan.slice(1));
  // An occasion for the whole plan goes on every window without its own.
  const office = planWindows(fragrances, windows, { occasion: occasionById('office'), rotate: false });
  assert.deepEqual(office[0].ranked, rankEvent(fragrances, windows[0], occasionById('office')));
  assert.equal(office[at].pick.fragrance.id, formal[0].fragrance.id, 'the event keeps its own');
  // Rated 1★, the best fit there is still isn't the pick.
  const loathed = fragrances.map(f => (f.id === plan[0].pick.fragrance.id ? { ...f, personal: { rating: 1, longevity: 0, sillage: 0 } } : f));
  assert.notEqual(planWindows(loathed, windows, { rotate: false })[0].pick.fragrance.id, plan[0].pick.fragrance.id);
});

test('a saved bottle is said in plain words, no temperature', () => {
  const formal = occasionById('formal'), date = occasionById('date'), office = occasionById('office');
  assert.equal(savedReason({ dateISO: '2026-10-03', slot: 'night', occasion: date }, '2026-10-03'), 'Saved for a date tonight');
  assert.equal(savedReason({ dateISO: '2026-10-04', slot: 'day', occasion: office }, '2026-10-03'), 'Saved for the office tomorrow');
  assert.equal(savedReason({ dateISO: '2026-10-03', slot: 'night', occasion: formal }, '2026-09-29'), 'Saved for formal wear on Saturday night');
  assert.equal(eventPhrase({ dateISO: '2026-10-05', slot: 'day', occasion: office }, '2026-10-01'), 'the office on Monday');
  assert.equal(eventPhrase({ dateISO: '2026-12-12', slot: 'night', occasion: formal }, '2026-10-01'), 'formal wear on the night of Dec 12');
});
