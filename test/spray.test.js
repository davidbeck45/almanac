import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sprayGuide, concentrationOf, decantFor, DECANT_SIZES, ML_PER_SPRAY } from '../src/spray.js';
import { occasionById, OCCASIONS } from '../src/occasions.js';

const fragrances = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url))).fragrances
  .map(f => ({ ...f, id: String(f.id) }));
const byName = name => fragrances.find(f => f.name === name);

// Bottles described the way people talk about them.
const bottle = (name, longevity, sillage, votes, accords) => ({ id: name, name, brand: 'Test', accords, parfumo: { longevity, sillage, votes } });
const BEAST = bottle('Monster Extrait de Parfum', 9.3, 9.1, 900, { oud: 100, 'warm spicy': 85, amber: 75, leather: 60 });
const BREEZE = bottle('Breeze Eau de Cologne', 5.2, 5, 300, { citrus: 100, aromatic: 70, fresh: 60 });
const MIDDLE = bottle('Middle Eau de Parfum', 7.8, 7.4, 500, { woody: 100, aromatic: 70, citrus: 50 });
const SKIN = bottle('Second Skin', 6.6, 6.0, 400, { musky: 100, woody: 60, powdery: 50 });
const LOUD = bottle('Room Filler', 8.9, 8.8, 700, { sweet: 100, vanilla: 80, amber: 70 });

const HOT_STICKY = { feelsF: 92, humidity: 70, dewF: 74 };
const HOT_DRY = { feelsF: 96, humidity: 20, dewF: 45 };
const MILD = { feelsF: 64, humidity: 55, dewF: 48 };
const COOL = { feelsF: 52, humidity: 60, dewF: 40 };
const COLD = { feelsF: 28, humidity: 60, dewF: 18 };
const FREEZING = { feelsF: 15, humidity: 60, dewF: 5 };

// [what, record, conditions, occasion, fewest, most]: the range must sit inside [fewest, most].
const CASES = [
  ['a beast-mode extrait on a hot office day', BEAST, HOT_STICKY, 'office', 1, 1],
  ['a light cologne on a cold night out', BREEZE, COLD, 'nightout', 4, 6],
  ['an average EDP on a mild day', MIDDLE, MILD, null, 2, 3],
  ['an average EDP on a cold night out', MIDDLE, COLD, 'nightout', 4, 5],
  ['an average EDP at the office', MIDDLE, MILD, 'office', 1, 2],
  ['an average EDP in dry heat', MIDDLE, HOT_DRY, null, 1, 2],
  ['a room filler on a date', LOUD, COOL, 'date', 1, 2],
  ['a room filler on a mild day', LOUD, MILD, null, 1, 2],
  ['a room filler on a cold night out', LOUD, COLD, 'nightout', 2, 4],
  ['a skin scent at the office', SKIN, MILD, 'office', 2, 2],
  ['a skin scent on a mild day', SKIN, MILD, null, 4, 5],
  ['a skin scent at home', SKIN, COOL, 'cozy', 2, 3],
  // Heat takes little off fresh notes, which burn off (spray as usual and top
  // up), and a lot off rich ones, which turn cloying.
  ['a light cologne on a hot sticky day', BREEZE, HOT_STICKY, null, 4, 6],
  ['a room filler on a hot sticky day', LOUD, HOT_STICKY, null, 1, 1],
  ['Essence de Blanc, a fresh citrus, on a hot sticky day', byName('Essence de Blanc'), HOT_STICKY, null, 2, 3],
  ['CH Men Prive, quiet whisky and leather, on a hot sticky day', byName('CH Men Prive'), HOT_STICKY, null, 1, 2],
  ['Cream Velvet, a vanilla gourmand, in dry heat', byName('Cream Velvet'), HOT_DRY, null, 1, 2],
  ['Terra, a beast, on a hot sticky day', byName('Terra'), HOT_STICKY, null, 1, 1],
  ['Terra on a date', byName('Terra'), COOL, 'date', 1, 1],
  ['Liquid Brun on a cold night out', byName('Liquid Brun'), COLD, 'nightout', 3, 4],
  // Cold counts for the time spent outside: the coat comes off indoors.
  ['Sticky Fingers at a formal on a cold night', byName('Sticky Fingers'), COLD, 'formal', 2, 2],
  ['Cream Velvet, a vanilla gourmand, on a freezing night in', byName('Cream Velvet'), FREEZING, 'cozy', 2, 3],
  ['Sauvage on a mild day', byName('Sauvage'), MILD, null, 2, 3],
  ['Jake, a faint cologne, on a mild day', byName('Jake'), MILD, null, 4, 6],
  ['Shiyaaka Sky, a skin scent, outdoors', byName('Shiyaaka Sky'), MILD, 'outdoors', 4, 6],
  // A quiet musk 11 Parfumo voters rate as most do, which its 23 on Fragrantica
  // put under the middle for lasting: the count follows them, and no word
  // calls it a fader.
  ['Sandalwood & Musk, a quiet powdery musk, on a mild day', byName('Sandalwood & Musk'), MILD, null, 4, 5],
  // The specific occasions. Close quarters keep it to one or two whatever the bottle,
  ['an average EDP on a flight', MIDDLE, MILD, 'flight', 1, 1],
  ['a light cologne on a flight', BREEZE, HOT_DRY, 'flight', 1, 1],
  ['a room filler at an interview', LOUD, COOL, 'interview', 1, 1],
  ['an average EDP at an interview', MIDDLE, MILD, 'interview', 1, 2],
  ['an average EDP at the gym', MIDDLE, MILD, 'gym', 1, 2],
  ['Sauvage at the gym', byName('Sauvage'), MILD, 'gym', 1, 1],
  ['a skin scent at bedtime', SKIN, COOL, 'bedtime', 2, 2],
  ['a room filler at bedtime', LOUD, COOL, 'bedtime', 1, 1],
  // a wedding's seats and a holiday table to restraint,
  ['an average EDP at a wedding', MIDDLE, MILD, 'wedding', 2, 3],
  ['a light cologne at a wedding', BREEZE, MILD, 'wedding', 3, 4],
  ['a room filler at a holiday party on a cold night', LOUD, COLD, 'festive', 1, 2],
  ['a light cologne at a holiday party', BREEZE, COOL, 'festive', 3, 4],
  // and sea air takes more, unless the heat is sticky.
  ['an average EDP at the beach', MIDDLE, MILD, 'beach', 3, 4],
  ['Atlantis Extrait at the beach on a hot sticky day', byName('Atlantis Extrait'), HOT_STICKY, 'beach', 2, 2],
];

test('spray counts a fragrance enthusiast would agree with', () => {
  for (const [what, record, conditions, occasion, fewest, most] of CASES) {
    const g = sprayGuide(record, conditions, occasion && occasionById(occasion));
    const [lo, hi] = g.sprays;
    assert.ok(lo >= fewest && hi <= most && lo <= hi, `${what}: ${lo}–${hi}, wanted ${fewest}–${most}. ${g.text}`);
  }
});

test('heat and the office keep it low and under a shirt; a date by the neck; cold on fabric', () => {
  const hot = sprayGuide(MIDDLE, HOT_STICKY);
  assert.ok(!hot.where.includes('neck'), hot.where.join(', '));
  assert.match(hot.text, /under your shirt/);
  const breeze = sprayGuide(BREEZE, HOT_STICKY);
  assert.equal(breeze.where[0], 'neck', 'heat won’t make a quiet cologne loud');
  assert.doesNotMatch(breeze.text, /under your shirt/);
  const office = sprayGuide(SKIN, MILD, 'office');
  assert.deepEqual(office.where, ['chest', 'stomach']);
  assert.equal(sprayGuide(MIDDLE, COOL, 'date').where[0], 'neck');
  assert.ok(sprayGuide(MIDDLE, COLD).where.includes('collar or scarf'));
  for (const [, record, conditions, occasion] of CASES) {
    const g = sprayGuide(record, conditions, occasion);
    assert.ok(g.where.length >= 1 && g.where.length <= g.sprays[1], g.text);
  }
});

test('the specific occasions say where and why: under a shirt in close quarters, on the chest for bed, on clothes by the sea', () => {
  for (const id of ['flight', 'interview', 'gym']) {
    for (const c of [HOT_STICKY, MILD, COLD]) {
      const g = sprayGuide(MIDDLE, c, id);
      assert.match(g.text, /under your shirt/, `${id}: ${g.text}`);
      assert.ok(g.sprays[1] <= 2 && !g.where.includes('neck') && !g.where.includes('collar or scarf'), `${id}: ${g.text}`);
    }
  }
  assert.deepEqual(sprayGuide(BEAST, COLD, 'flight').sprays, [1, 1], 'one on a flight, whatever the bottle');
  assert.match(sprayGuide(MIDDLE, MILD, 'flight').text, /^1 spray, on the chest, under your shirt\. Close seats for hours: one is plenty\.$/);
  assert.match(sprayGuide(MIDDLE, MILD, 'interview').text, /An interview wants it barely there\.$/);
  assert.match(sprayGuide(MIDDLE, MILD, 'gym').text, /A workout warms it up\.$/);
  const bed = sprayGuide(SKIN, COLD, 'bedtime');
  assert.deepEqual(bed.where, ['chest', 'wrists']);
  assert.doesNotMatch(bed.text, /under your shirt|cold air/, bed.text);
  const sea = sprayGuide(MIDDLE, MILD, 'beach');
  assert.deepEqual(sea.where, ['neck', 'chest', 'clothes']);
  assert.match(sea.text, /Sea air thins it out\.$/);
  // A wedding and a holiday party never take more than four, and say why when that's what held it.
  for (const id of ['wedding', 'festive']) {
    for (const f of [BREEZE, SKIN, MIDDLE, LOUD, BEAST]) for (const c of [HOT_STICKY, MILD, COLD]) assert.ok(sprayGuide(f, c, id).sprays[1] <= 4, `${id} ${f.name}`);
  }
  assert.match(sprayGuide(MIDDLE, MILD, 'festive').text, /A full room wants restraint\.$/);
  assert.equal(sprayGuide(BREEZE, MILD, 'festive').why[0], 'A full room wants restraint', 'the cap is the occasion’s doing');
  // A perfume oil in close quarters is one dab.
  const oil = { ...MIDDLE, name: 'Amber Perfume Oil' };
  for (const id of ['flight', 'interview', 'gym', 'bedtime']) assert.deepEqual(sprayGuide(oil, MILD, id).sprays, [1, 1], id);
  assert.deepEqual(sprayGuide(oil, MILD, 'wedding').sprays, [1, 2]);
});

test('cold counts for the time spent outside: indoors the coat comes off', () => {
  const mid = g => (g.sprays[0] + g.sprays[1]) / 2;
  // A night in: the weather outside adds nothing, and nothing goes on a collar or scarf.
  for (const f of [byName('Cream Velvet'), byName('Amber Empire'), byName('Sticky Fingers'), SKIN, MIDDLE, LOUD]) {
    const mild = sprayGuide(f, MILD, 'cozy');
    for (const c of [COLD, FREEZING]) {
      const g = sprayGuide(f, c, 'cozy');
      assert.ok(!g.where.includes('collar or scarf'), `${f.name}: ${g.text}`);
      assert.ok(mid(g) <= mid(mild), `${f.name}: ${g.text}, against ${mild.text}`);
      assert.doesNotMatch(g.text, /cold air/, g.text);
    }
  }
  // A formal or a night out checks the coat, but a night out still has the queue and the walk
  // home: never fewer than on a mild night.
  for (const f of [byName('Liquid Brun'), byName('Sticky Fingers'), byName('Cream Velvet'), MIDDLE, LOUD, BREEZE]) {
    for (const c of [COLD, FREEZING]) {
      for (const occasion of ['formal', 'nightout']) {
        const g = sprayGuide(f, c, occasion);
        assert.ok(!g.where.includes('collar or scarf'), `${f.name} ${occasion}: ${g.text}`);
      }
      const out = sprayGuide(f, c, 'nightout'), mild = sprayGuide(f, MILD, 'nightout');
      assert.ok(mid(out) >= mid(mild), `${f.name}: ${out.text}, against ${mild.text}`);
    }
  }
  // The office: the commute's chill isn't worth a word.
  for (const c of [COLD, FREEZING]) {
    const office = sprayGuide(byName('Meant To Be Seen'), c, 'office');
    assert.doesNotMatch(office.text, /cold air mutes it/, office.text);
  }
  // Out in it, or with no occasion, the cold counts whole and fabric holds it.
  for (const occasion of [null, 'casual', 'outdoors']) {
    const g = sprayGuide(MIDDLE, COLD, occasion);
    assert.ok(g.where.includes('collar or scarf') && g.why.includes('Cold air mutes it'), `${occasion}: ${g.text}`);
  }
});

test('what the name claims counts, and counts less once voters have rated it', () => {
  const plain = { id: 'x', accords: { woody: 100, citrus: 60 } };
  const mid = g => (g.sprays[0] + g.sprays[1]) / 2;
  const extrait = sprayGuide({ ...plain, name: 'Woods Extrait de Parfum' }, MILD);
  const edt = sprayGuide({ ...plain, name: 'Woods Eau de Toilette' }, MILD);
  const cologne = sprayGuide({ ...plain, name: 'Woods Cologne' }, MILD);
  assert.ok(mid(edt) - mid(extrait) >= 1, `${extrait.sprays} vs ${edt.sprays}`);
  assert.ok(mid(cologne) >= mid(edt));
  assert.equal(concentrationOf('Bleu de Chanel Parfum').why, 'Parfum strength');
  assert.equal(concentrationOf('Bleu de Chanel Eau de Parfum'), null, 'EDP is the baseline');
  assert.equal(concentrationOf('Hawas Elixir').why, 'A stronger version');
  assert.equal(concentrationOf('Essence de Blanc'), null);
  assert.ok(extrait.why.includes('Extrait strength'));
});

test('your skin nudges move the count', () => {
  const mid = g => (g.sprays[0] + g.sprays[1]) / 2;
  const base = sprayGuide(MIDDLE, MILD);
  const louder = sprayGuide(MIDDLE, MILD, null, { sillage: 1 });
  const quieter = sprayGuide({ ...MIDDLE, personal: { sillage: -1 } }, MILD);
  assert.ok(mid(louder) < mid(base) && mid(quieter) > mid(base), `${louder.sprays} ${base.sprays} ${quieter.sprays}`);
  assert.ok(louder.why.includes('Projects more on you'));
  const fades = sprayGuide(MIDDLE, MILD, null, { longevity: -1 });
  assert.ok(fades.why.includes('Fades faster on you'));
  assert.match(fades.note, /top up/);
});

test('heat takes more off a rich bottle than a fresh one, and says why', () => {
  const drop = (f, c) => sprayGuide(f, MILD).sprays[0] - sprayGuide(f, c).sprays[0];
  assert.ok(drop(LOUD, HOT_DRY) >= 0 && drop(MIDDLE, HOT_STICKY) > drop(BREEZE, HOT_STICKY), 'a middling bottle loses more than a cologne');
  const rich = sprayGuide(byName('CH Men Prive'), HOT_STICKY);
  const fresh = sprayGuide(byName('Essence de Blanc'), HOT_STICKY);
  assert.ok(rich.sprays[1] <= fresh.sprays[0], `${rich.sprays} vs ${fresh.sprays}`);
  assert.ok(rich.why.includes('Sticky heat makes rich notes cloying'), rich.why.join(' | '));
  assert.equal(fresh.note, 'Fresh notes burn off fast in heat; take it along to top up.');
});

test('notes: top up what fades, by the crowd or on you; close-wearing only when it is', () => {
  // Jake fades early by the crowd's votes: top up beats "wears close", in any weather.
  for (const c of [HOT_STICKY, MILD, COLD]) {
    const jake = sprayGuide(byName('Jake'), c, 'nightout');
    assert.match(jake.note, /top up/, jake.text);
    assert.doesNotMatch(`${jake.text} ${jake.note}`, /fades early.*fades early/, 'says it once');
  }
  // A close-wearing bottle that projects more on you says neither "wears close" nor contradicts you.
  const sky = sprayGuide(byName('Shiyaaka Sky'), MILD, null, { sillage: 1, longevity: 1 });
  assert.ok(sky.why.includes('Projects more on you'));
  assert.doesNotMatch(sky.note ?? '', /wears close/);
  // When it does wear close and lasts, the note says the count won't crowd anyone.
  const close = sprayGuide({ ...SKIN, parfumo: { ...SKIN.parfumo, longevity: 8.6, sillage: 5.6 } }, MILD);
  assert.equal(close.note, 'It wears close, so this many won’t crowd anyone.', close.text);
});

test('quiet words are said of the bottles members say them of, and the count moves with or without the word', () => {
  const quiet = g => g.why.filter(w => /close to the skin|less than most|Fades early/.test(w));
  // Jake is the wardrobe's one fader by the votes, and one of the two that wear close.
  const jake = sprayGuide(byName('Jake'), MILD);
  assert.deepEqual(quiet(jake), ['Stays close to the skin', 'Fades early']);
  assert.equal(jake.note, 'Take it along to top up.');
  // CH Men Prive sits under the wardrobe's middle on both, as most bottles do: quieter than most, neither a skin
  // scent nor a fader (Fragrantica members praise the longevity of bottles rated as it is more often than they
  // fault it). It keeps the sprays its votes ask for.
  const prive = sprayGuide(byName('CH Men Prive'), MILD);
  assert.deepEqual(prive.sprays, [4, 5]);
  assert.deepEqual(quiet(prive), ['Projects less than most']);
  assert.doesNotMatch(`${prive.text} ${prive.note ?? ''}`, /fades|top up/i);
  // A shade quieter than the middle is where half of all bottles sit: no word for it.
  assert.deepEqual(quiet(sprayGuide(byName('Cream Velvet'), MILD)), []);
  assert.deepEqual(quiet(sprayGuide({ ...SKIN, parfumo: { ...SKIN.parfumo, sillage: 6.9 } }, MILD)), ['Projects less than most']);
  // One bottle, a fader or not by its votes: the same count, the word and the top-up note only for the fader.
  const [lasting, fader] = [6.6, 6.0].map(longevity => sprayGuide({ ...SKIN, parfumo: { ...SKIN.parfumo, longevity } }, MILD));
  assert.deepEqual(lasting.sprays, fader.sprays);
  assert.deepEqual(quiet(lasting), ['Stays close to the skin']);
  assert.equal(lasting.note, 'It wears close, so this many won’t crowd anyone.');
  assert.deepEqual(quiet(fader), ['Stays close to the skin', 'Fades early']);
  assert.equal(fader.note, 'Take it along to top up.');
  // On his skin it's his word, whatever the votes.
  assert.ok(sprayGuide(SKIN, MILD, null, { longevity: -1 }).why.includes('Fades faster on you'));
});

test('plain sentences, never a temperature', () => {
  const situations = [HOT_STICKY, HOT_DRY, MILD, COOL, COLD];
  for (const f of [...fragrances, BEAST, BREEZE, MIDDLE, SKIN, LOUD]) {
    for (const conditions of situations) {
      for (const occasion of [null, ...OCCASIONS]) {
        const g = sprayGuide(f, conditions, occasion);
        const all = [g.text, g.note ?? '', ...g.why].join(' ');
        assert.doesNotMatch(all, /°|\d+\s*F\b|degrees/, all);
        // The only numbers are the spray counts.
        for (const n of all.match(/\d+/g) ?? []) assert.ok(g.sprays.includes(Number(n)), `${n} in "${g.text}"`);
        assert.ok(g.text.split(/(?<=\.)\s/).length <= 2, g.text);
        assert.match(g.text, /^\d/);
        assert.ok(g.sprays[0] >= 1 && g.sprays[1] <= 6 && g.sprays[0] <= g.sprays[1]);
      }
    }
  }
});

test('why reads the way the count went: a reason pushing against it says "though", never "and"', () => {
  // Clauses that add sprays; the rest take them off.
  const RAISES = /^(it stays close to the skin|it projects less than most|it sits closer on you|it fades early|it fades faster on you|cold air mutes it|a night out can take more|open air thins it out|sea air thins it out|it’s (cologne strength|an eau de toilette|a light body mist))$/;
  const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url))).fragrances;
  let though = 0;
  for (const f of [...fragrances, ...catalog, BEAST, BREEZE, MIDDLE, SKIN, LOUD]) {
    for (const conditions of [HOT_STICKY, HOT_DRY, MILD, COOL, COLD]) {
      for (const occasion of [null, ...OCCASIONS]) {
        const g = sprayGuide(f, conditions, occasion);
        const why = g.text.split(/(?<=\.)\s/)[1];
        if (!why) continue;
        const [along, against] = why.replace(/\.$/, '').split(', though ');
        const clauses = along.split(' and ').map(c => c.charAt(0).toLowerCase() + c.slice(1));
        const ups = clauses.map(c => RAISES.test(c));
        assert.ok(ups.every(u => u === ups[0]), `${f.name}: ${g.text}`);
        if (against) {
          though++;
          assert.notEqual(RAISES.test(against), ups[0], `${f.name}: ${g.text}`);
        }
        // The lead goes the way the count went; at the base count nothing moved it, so a reason
        // comes only with its counterweight.
        const mid = (g.sprays[0] + g.sprays[1]) / 2;
        if (mid === 3) assert.ok(against, `${f.name} ${occasion?.id}: ${g.text}`);
        else assert.equal(ups[0], mid > 3, `${f.name} ${occasion?.id}: ${g.text}`);
      }
    }
  }
  assert.ok(though > 20, 'some reasons push the other way');
  const mooncake = sprayGuide(catalog.find(f => f.name === 'Mooncake'), HOT_STICKY, 'office');
  assert.match(mooncake.text, /^1 spray, on the chest, under your shirt\. Sticky heat makes rich notes cloying, though it stays close to the skin\.$/);
  assert.match(sprayGuide(byName('Jake'), MILD, 'office').text, /The office wants it quiet, though it stays close to the skin\.$/, 'the office caps it');
});

test('a body mist reads as one by its flag, and a perfume oil gets dabs', () => {
  const beach = { id: 'b', name: 'At the Beach', brand: 'Bath & Body Works', accords: { aquatic: 100, citrus: 70, musky: 50 }, extras: { flags: ['mist'] } };
  const mist = sprayGuide(beach, MILD);
  assert.ok(mist.why.includes('A light body mist'), mist.text);
  assert.ok(mist.sprays[0] > sprayGuide({ ...beach, extras: { flags: [] } }, MILD).sprays[0], 'lighter than a perfume, so more of it');
  for (const name of ['Madagascar Vanilla Perfume Oil', 'Amber Fragrance Oil', 'Musk Attar']) {
    const oil = sprayGuide({ id: 'o', name, brand: 'Test', accords: { vanilla: 100, amber: 60 } }, MILD);
    assert.equal(oil.unit, 'dab', name);
    assert.match(oil.text, /^A dab or two, on the wrists and the neck\. A perfume oil goes on by touch/);
    assert.doesNotMatch(oil.text, /spray/);
  }
  assert.equal(sprayGuide({ id: 'o', name: 'Oil Fiction', brand: 'Test', accords: { musky: 100 } }, MILD).unit, 'spray', 'a spray named for oil is a spray');
  assert.equal(sprayGuide(MIDDLE, MILD).unit, 'spray');
});

test('a trip’s decant: the sprays its wears take, in the smallest vial that holds them with some to spare', () => {
  const guide = (lo, hi) => ({ sprays: [lo, hi], unit: 'spray' });
  // The generous end of each wear's guide, summed.
  assert.deepEqual(decantFor([guide(2, 3), guide(2, 3), guide(1, 1)]), { sprays: 7, ml: 1, text: 'Decant 1 ml, about 7 sprays' });
  assert.equal(decantFor([guide(1, 1)]).text, 'Decant 1 ml, about 1 spray');
  // Ten days of a cold-weather bottle at 3–4 sprays: 4 ml of spray, and with a priming and a top-up past what a 5 ml atomizer holds.
  assert.deepEqual(decantFor(Array.from({ length: 10 }, () => guide(3, 4))), { sprays: 40, ml: 8, text: 'Decant 8 ml, about 40 sprays' });
  assert.equal(decantFor(Array.from({ length: 8 }, () => guide(3, 4))).ml, 5);
  // Every size is reachable, in order, and each holds what it's given with headroom.
  let last = 0;
  for (let n = 1; n <= 80; n++) {
    const d = decantFor(Array.from({ length: n }, () => guide(1, 1)));
    if (d.ml === null) { assert.ok(n * ML_PER_SPRAY * 1.3 > DECANT_SIZES.at(-1)); continue; }
    assert.ok(DECANT_SIZES.includes(d.ml) && d.ml >= last && d.ml >= n * ML_PER_SPRAY * 1.3 - 1e-9, `${n} sprays: ${d.ml} ml`);
    last = d.ml;
  }
  assert.equal(last, DECANT_SIZES.at(-1));
  // A month of wearing it day and night is more than a travel atomizer holds.
  assert.deepEqual(decantFor(Array.from({ length: 62 }, () => guide(2, 3))), { sprays: 186, ml: null, text: 'Take the bottle: about 186 sprays' });
  // Nothing to decant: a spare, or an oil, which goes on by touch.
  assert.equal(decantFor([]), null);
  assert.equal(decantFor(undefined), null);
  assert.equal(decantFor([{ sprays: [1, 2], unit: 'dab' }]), null);
  // From real guides: a loud extrait for five cold nights against a light cologne for five hot days.
  const few = decantFor(Array.from({ length: 5 }, () => sprayGuide(BEAST, { feelsF: 30, dewF: 20 }, occasionById('date'))));
  const many = decantFor(Array.from({ length: 5 }, () => sprayGuide(BREEZE, { feelsF: 88, dewF: 60 })));
  assert.ok(few.sprays < many.sprays && few.ml <= many.ml, `${few.text} | ${many.text}`);
  assert.doesNotMatch(`${few.text}${many.text}`, /°|\d ?F\b/);
});
