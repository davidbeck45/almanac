// The layering model against what Parfumo's members layer (data/layering.jsonl,
// scripts/fit-layering.mjs): the figures it has to keep, and the lookup that
// finds the lists' partners in the dataset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { datasetRows, readLists, parfumoName, partnerFinder, listPairs, rankLists, report, affinityRange, auc, spearman } from '../scripts/fit-layering.mjs';
import { layerPair, PART } from '../src/layering.js';

const lines = name => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const rows = datasetRows();

test('the lists are whole: every base has a page, every entry a named partner, nearly all found in the dataset', () => {
  const { bases, partners } = readLists();
  assert.ok(bases.length >= 100 && bases.filter(b => b.layer.length).length >= 80, `${bases.length} bases`);
  assert.equal(new Set(bases.map(b => b.id)).size, bases.length);
  let entries = 0, placed = 0;
  for (const b of bases) {
    assert.ok(Number.isInteger(b.id) && Number.isInteger(b.pid) && /^\/Perfumes\/[^/]+\/[^/]+$/.test(b.path), JSON.stringify(b).slice(0, 80));
    assert.ok(b.layer.length <= 30);
    for (const [pid, consensus] of b.layer) {
      const partner = partners.get(pid);
      assert.ok(partner && partner.name && partner.brand, `${b.path}: no name for ${pid}`);
      assert.ok(consensus >= 0 && consensus <= 100);
      entries++;
      if (partner.id != null) {
        placed++;
        assert.ok(rows.has(String(partner.id)), `${partner.name}: ${partner.id} isn't in the dataset`);
      }
    }
  }
  assert.ok(entries >= 1400 && placed / entries >= 0.95, `${placed} of ${entries} entries found`);
  // The bottles with a line of their own (data/parfumo.jsonl) carry the same lists, so the app's "Parfumo voters layer" follows.
  const byId = new Map(bases.map(b => [b.id, b]));
  for (const line of lines('parfumo.jsonl')) assert.deepEqual(line.layer, byId.get(line.id)?.layer, line.path);
});

test('Parfumo\'s names read as the dataset writes them', () => {
  assert.deepEqual(parfumoName('Ombré Leather (2018) (Eau de Parfum)'), { names: ['Ombré Leather'], year: '2018', strength: 'eau de parfum' });
  assert.deepEqual(parfumoName('Gris Dior / Gris Montaigne (Eau de Parfum)').names, ['Gris Dior', 'Gris Montaigne']);
  assert.deepEqual(parfumoName('Gentle Fluidity (Silver)').names, ['Gentle Fluidity Silver'], 'a bracket that names the bottle stays');
  assert.deepEqual(parfumoName('Into the Night (Fragrance Mist)').names, ['Into the Night'], 'one that says how it comes goes');
  assert.deepEqual(parfumoName('Black Phantom - Memento Mori').names, ['Black Phantom - Memento Mori', 'Black Phantom', 'Memento Mori']);

  const fake = new Map(Object.entries({
    1: { n: 'Sauvage', b: 'Dior', r: [4, 9000] }, 2: { n: 'Sauvage Eau de Parfum', b: 'Dior', r: [4, 5000] }, 3: { n: 'Sauvage Elixir', b: 'Dior', r: [4, 7000] },
    4: { n: "Prada L'Homme", b: 'Prada', r: [4, 3000] }, 5: { n: 'Club de Nuit Intense Man', b: 'Armaf', r: [4, 8000] }, 6: { n: 'Club de Nuit Woman', b: 'Armaf', r: [4, 2000] },
    7: { n: 'Chloé Eau de Parfum', b: 'Chloé', r: [4, 6000] }, 8: { n: 'Gucci Guilty Absolute', b: 'Gucci', r: [4, 1000] }, 9: { n: '9pm', b: 'Afnan', r: [4, 4000] },
    10: { n: 'Chanel No 5 Eau de Parfum', b: 'Chanel', r: [4, 9000] }, 11: { n: 'Layton Exclusif', b: 'Parfums de Marly', r: [4, 3000] }, 12: { n: 'XJ 1861 Naxos', b: 'Xerjoff', r: [4, 9000] },
  }));
  const find = partnerFinder(fake);
  const hit = (name, brand) => find({ name, brand });
  // Parfumo's EDT is the dataset's plain name where it names the EDP.
  assert.deepEqual(hit('Sauvage (Eau de Toilette)', 'Dior'), { id: '1', how: 'exact' });
  assert.deepEqual(hit('Sauvage (Eau de Parfum)', 'Dior'), { id: '2', how: 'exact' });
  assert.deepEqual(hit('Sauvage Elixir', 'Dior'), { id: '3', how: 'exact' });
  // The dataset files some under their brand's name, and brands go by more than one.
  assert.deepEqual(hit("L'Homme", 'Prada'), { id: '4', how: 'exact' });
  assert.deepEqual(hit('9pm', 'Afnan Perfumes'), { id: '9', how: 'exact' });
  assert.deepEqual(hit('Chloé (2007) (Eau de Parfum)', 'Chloé'), { id: '7', how: 'exact' }, 'a bottle named for its house');
  assert.deepEqual(hit('N°5 (Eau de Parfum)', 'Chanel'), { id: '10', how: 'exact' });
  // A name that differs by "pour Homme" is near; "Woman" is never "Man", and a flanker isn't its line.
  assert.deepEqual(hit('Guilty Absolute pour Homme', 'Gucci'), { id: '8', how: 'near' });
  assert.equal(hit('Club de Nuit Intense Woman', 'Armaf'), null);
  assert.equal(hit('Layton', 'Parfums de Marly'), null);
  assert.equal(hit('Sauvage', 'Chanel'), null, 'another house');
  // The ones no rule finds are named by hand.
  assert.equal(partnerFinder(rows)({ name: 'Naxos', brand: 'Xerjoff' }).id, '30529');
});

test('the yardsticks: AUC and Spearman', () => {
  assert.equal(auc([3, 4], [1, 2]), 1);
  assert.equal(auc([1, 2], [3, 4]), 0);
  assert.equal(auc([1, 1], [1, 1]), 0.5);
  assert.equal(auc([2], [1, 2, 3]), 0.5);
  assert.ok(Number.isNaN(auc([], [1])));
  assert.equal(spearman([1, 2, 3], [10, 20, 30]), 1);
  assert.equal(spearman([1, 2, 3], [30, 20, 10]), -1);
  assert.equal(spearman([1, 1, 1], [1, 2, 3]), 0);
});

test('the model ranks what members layer over what they don\'t, and goes with their consensus', async () => {
  const pairs = listPairs({ rows });
  assert.ok(pairs.length >= 70 && pairs.every(p => p.listed.size >= 3 && p.pool.length > 600), `${pairs.length} bases`);
  const out = await report(pairs);
  // Fitted at 72.4% and rho 0.12 (late December 2026, with what perfumers put together, src/note-affinity.js);
  // 70.3% and 0.11 with a table of families in the notes' place, 41% and -0.01 for the model before that.
  assert.ok(out.model.auc >= 0.71, `a listed partner over an unlisted one ${(100 * out.model.auc).toFixed(1)}% of the time`);
  assert.ok(out.model.rho >= 0.1, `rho ${out.model.rho.toFixed(3)} against the consensus`);
  assert.ok(out.model.pairs >= 1300);
  // What each part says alone: the notes most, then alike and the two "when" parts; base goes with the consensus.
  for (const key of ['alike', 'time', 'season']) assert.ok(out.parts[key].auc >= 0.62, `${key}: ${out.parts[key].auc}`);
  assert.ok(out.parts.notes.auc >= 0.68 && out.parts.notes.auc > out.parts.alike.auc, `notes: ${out.parts.notes.auc}`);
  assert.ok(out.parts.notes.rho > 0.07 && out.parts.base.rho > 0.07, `notes ${out.parts.notes.rho}, base ${out.parts.base.rho}`);
  assert.deepEqual(Object.keys(out.parts), Object.keys(PART));
  // The notes' part reads from about a tenth of the lists' pairs up to all but a twentieth (AFFINITY_FLOOR, AFFINITY_SPAN).
  const [low, , high] = await affinityRange(pairs);
  assert.ok(Math.abs(low - -0.06) < 0.015 && Math.abs(high - 0.1) < 0.015, `${low} to ${high}`);
  // The old model's idea of one heavy bottle with one light: opposites in weight don't attract.
  const { heaviness } = await import('../src/accords.js');
  const contrast = rankLists(pairs, (a, b) => Math.abs(heaviness(a.accords) - heaviness(b.accords)));
  assert.ok(contrast.auc < 0.42, `one heavy with one light: ${contrast.auc}`);
  // A score that knows nothing ranks at chance.
  assert.ok(Math.abs(rankLists(pairs, () => 0).auc - 0.5) < 1e-9);
});

test('the wardrobe\'s own voted pairs rank well above its unvoted ones', () => {
  // The bottles with a list of their own: a vote between two of them was possible. The model before
  // this one ranked them at chance (0.47 in October 2026, 0.40 on these lists). 0.69 on 46 voted pairs
  // until Ombre Nomade's list (December 2026) added Ombre Nomade + Imagination, an oud-leather with a
  // citrus tea the model scores 0.19: 0.678 on 48, and 0.707 once the notes count by what perfumers
  // put together.
  const records = new Map(['collection', 'catalog', 'originals'].flatMap(stem => JSON.parse(readFileSync(new URL(`../data/${stem}.json`, import.meta.url), 'utf8')).fragrances).map(f => [String(f.id), f]));
  const listed = lines('parfumo.jsonl').filter(l => l.layer.length && records.has(String(l.id)));
  const byPid = new Map(listed.map(l => [l.pid, l]));
  const voted = new Set(listed.flatMap(l => l.layer.filter(([pid]) => byPid.has(pid)).map(([pid]) => [l.id, byPid.get(pid).id].sort((a, b) => a - b).join('+'))));
  const pos = [], neg = [];
  for (let i = 0; i < listed.length; i++) {
    for (let j = i + 1; j < listed.length; j++) {
      const key = [listed[i].id, listed[j].id].sort((a, b) => a - b).join('+');
      (voted.has(key) ? pos : neg).push(layerPair(records.get(String(listed[i].id)), records.get(String(listed[j].id))).model);
    }
  }
  assert.ok(pos.length >= 35 && neg.length >= 400, `${pos.length} voted, ${neg.length} not`);
  assert.ok(auc(pos, neg) >= 0.69, `${pos.length} voted, ${neg.length} not, AUC ${auc(pos, neg).toFixed(3)}`);
});
