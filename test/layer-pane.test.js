// Wear › Layer (src/views/wear/layer.js) and the bottle page's "Layer it
// with": a pair's card says what the blend smells like, how it wears, what
// it's for and how much of each to spray, with the two note by note folded
// under it (src/views/pair-depth.js); the pane's choices live in the URL.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as layer from '../src/views/wear/layer.js';
import * as wear from '../src/views/wear.js';
import { bottlePageHTML, bottleModel } from '../src/views/bottle.js';
import '../src/views/sections.js';
import { pairFacts, pairBodyHTML } from '../src/ui/components.js';
import { bestPairs, blendPicks, checkPair, bagLayers, pairLine, verdictWord, FEELS, feelById } from '../src/blend.js';
import { pairDepthHTML } from '../src/views/pair-depth.js';
import * as trip from '../src/views/wear/trip.js';
import { packTrip } from '../src/pack.js';
import { week } from '../src/weather.js';
import { warmPairing, noteByNote, pairWhy } from '../src/layering.js';
import { parseRoute, routeHash } from '../src/app/router.js';
import { state, computeToday, nowSlot } from '../src/app/state.js';
import { occasionById } from '../src/occasions.js';
import { esc } from '../src/ui.js';
import { wxAt } from '../src/weather.js';
import { syntheticForecast } from './fixtures.js';

const { fragrances } = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url)));
for (const f of fragrances) f.id = String(f.id);
const named = name => fragrances.find(f => f.name === name);
const EVIL = '<img src=x onerror="alert(1)">Rose & Oud\'s';
const PANES = { wear: wear.wear.panes.map(p => p.id), wardrobe: ['owned'], discover: [] };
const parse = hash => parseRoute(hash, PANES);
const at = (dateISO, hhmm) => Date.parse(`${dateISO}T${hhmm}:00Z`) + 4 * 3600e3;
const clean = html => {
  assert.doesNotMatch(html, /\bundefined\b|\bNaN\b|\[object Object\]/);
  return html;
};
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
// The pane's two cards, each alone: Try any two stands over the list for a pair a link named, else under it.
const card = (html, name) => html.split('<section class="card ').find(part => part.startsWith(name)) ?? '';
const tryCard = html => card(html, 'pairs-try');

beforeEach(() => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  Object.assign(state, {
    demo: { fetched: '2026-11-02', fragrances }, shared: null, active: 'demo', loc: { name: 'Here', lat: 40.7, lon: -74 }, forecast: null, wx: null,
    history: [], events: [], slot: null, occasionSlot: null, loading: false, error: null, route: null, base: null,
  });
});

// Now's windows as of a Nov 2 morning: today, then tonight.
function morning(t) {
  t.mock.timers.enable({ apis: ['Date'], now: at('2026-11-02', '09:00') });
  state.forecast = { ...syntheticForecast(7, { start: '2026-11-02' }), fetchedAt: at('2026-11-02', '08:00') };
  state.wx = wxAt(state.forecast);
  computeToday();
}

test('Layer is a Wear pane, and keeps what was chosen in the URL', () => {
  assert.deepEqual(wear.wear.panes.map(p => p.id), ['now', 'week', 'occasion', 'trip', 'layer']);
  const link = '#/wear/layer?for=date&pair=94713,99060';
  assert.deepEqual(parse(link), { dest: 'wear', pane: 'layer', arg: null, query: { for: 'date', pair: '94713,99060' } });
  assert.equal(routeHash(parse(link)), link);
  assert.equal(routeHash(parse('#/wear/layer?plan=2026-11-07+formal&q=x')), '#/wear/layer', 'no other pane\'s keys');
  assert.equal(routeHash(parse('#/wear/now?for=date')), '#/wear/now');
  // What the pane reads off it, and writes back.
  const none = { base: '', occasion: null, feel: null, pair: ['', ''], named: false, more: '' };
  assert.deepEqual(layer.layerQuery(parse(link)), { ...none, occasion: occasionById('date'), pair: ['94713', '99060'], named: true });
  assert.deepEqual(layer.layerQuery(parse('#/wear/layer?for=brunch&feel=loud&pair=94713')), { ...none, pair: ['94713', ''], named: true }, 'an occasion or a feel it doesn\'t know is none');
  assert.deepEqual(layer.layerQuery(parse('#/wear/layer')), none);
  assert.deepEqual(layer.layerQuery(null), none);
  const all = { base: '102358', occasion: occasionById('date'), feel: feelById('fresh'), pair: ['102358', '85097'], named: true, more: '85097' };
  const full = '#/wear/layer?with=102358&for=date&feel=fresh&pair=102358,85097&more=85097';
  // Two picked on the pane, not named by a link, go by a key of their own.
  for (const [hash, asked] of [[full, all], [full.replace('pair=', 'try='), { ...all, named: false }]]) {
    assert.equal(layer.layerHash(asked), hash);
    assert.equal(routeHash(parse(hash)), hash);
    assert.deepEqual(layer.layerQuery(parse(hash)), asked);
  }
  assert.deepEqual(layer.layerQuery(parse('#/wear/layer?try=1,2&pair=94713,99060')).pair, ['94713', '99060'], 'a link\'s two over what was picked');
  assert.equal(layer.layerHash({ occasion: occasionById('office'), pair: ['94713', '99060'] }), '#/wear/layer?for=office&pair=94713,99060');
  assert.equal(layer.layerHash({ occasion: null, pair: ['', ''] }), '#/wear/layer');
  assert.equal(layer.layerHash(), '#/wear/layer');
  assert.deepEqual(layer.layerQuery(parse(layer.layerHash({ pair: ['', '99060'] }))).pair, ['', '99060'], 'the second bottle alone');
  assert.deepEqual(layer.layerQuery(parse(layer.layerHash({ pair: ['my:a~b', '99060'] }))).pair, ['my:a~b', '99060'], 'a hand-entered bottle\'s id');
});

test('the pairs card: each pair with the bottle sprayed first before the plus, its score and the blend in words', t => {
  morning(t);
  const win = nowSlot().win;
  const rows = bestPairs(fragrances, layer.PAIRS_SHOWN, win);
  const html = clean(layer.pairsHTML(rows, { win, hour: 9, count: fragrances.length, bottles: fragrances }));
  assert.equal(html.match(/<li class="pair">/g).length, rows.length);
  assert.match(html, /<h2 id="layer-title">.*<span>Pairs for today<\/span><\/h2>/s);
  assert.match(html, /Two of your 34 bottles worn together/);
  rows.forEach(({ base, pair }, i) => {
    const card = html.split('<li class="pair">')[i + 1];
    const [first, second] = pair.first.id === base.id ? [base, pair.fragrance] : [pair.fragrance, base];
    const ids = [...card.matchAll(/data-action="open" data-ctx="day" data-id="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(ids, [first.id, second.id], `${base.name} + ${pair.fragrance.name}`);
    assert.ok(card.includes(`<b>${Math.round(pair.score * 100)}%</b>`));
    assert.doesNotMatch(card, /<small>(A natural pair|Worth trying)</, 'the best pairs need no verdict');
    assert.match(card, new RegExp(`<details class="fold pair-depth" data-keep-open="pair-${first.id}-${second.id}">`), 'its notes folded under it');
    assert.deepEqual([...card.matchAll(/<dt>([^<]+)<\/dt>/g)].map(m => m[1]), pairFacts(pair).map(([label]) => label));
    assert.ok(text(card).includes(esc(`${pair.blend.sprays.first.count} ${pair.blend.sprays.first.count === 1 ? 'spray' : 'sprays'} of ${first.name} first`)), text(card));
    // What one does to the other is the Smells line's to say, not a reason's.
    for (const r of pair.reasons) assert.equal(card.includes(`>${esc(r.text)}<`), r.kind !== 'complement', r.text);
  });
  // The occasion's name leads the heading, and the select shows it.
  const office = layer.pairsHTML(bestPairs(fragrances, 3, win, { occasion: 'office' }), { win, occasion: occasionById('office'), hour: 9, count: 27 });
  assert.match(office, /<span>Pairs for the office today<\/span>/);
  assert.match(office, /<option value="office" selected>Office<\/option>/);
  // Nothing chosen, every select says so.
  for (const any of ['Any bottle', 'Any occasion', 'Any feel']) assert.ok(html.includes(`<option value="" selected>${any}</option>`), any);
  assert.deepEqual([...html.matchAll(/<select data-field="([^"]+)"/g)].map(m => m[1]), ['layer-with', 'layer-for', 'layer-feel']);
  assert.match(html, /<option value="fresh">Fresh<\/option>/, 'a pair of any two smells fresh');
});

test('a small collection: the line over its pairs counts it as people do, and a pair that falls short says how', t => {
  morning(t);
  const two = ['Cream Velvet', 'Liquid Brun'].map(named), mild = nowSlot().win, hot = { ...mild, feelsF: 90, tempF: 90, humidity: 65, dewF: 72 };
  const drawn = (win, more = {}) => clean(layer.pairsHTML(bestPairs(two, layer.PAIRS_SHOWN, win), { win, hour: 9, count: 2, bottles: two, ...more }));
  assert.match(text(drawn(null)), /Your two bottles worn together: the one that goes on first, then the one on top\./);
  assert.match(text(drawn(null, { base: two[0] })), /Your two bottles worn together/, 'not "your other 1 bottle"');
  // A natural pair needs no word beside its score; one too rich for the day says so, best of the list or not.
  assert.doesNotMatch(drawn(null), /<b>\d+%<\/b><span class="visually-hidden"> as a pair<\/span><small>/);
  assert.match(drawn(hot), /<b>\d+%<\/b><span class="visually-hidden"> as a pair<\/span><small>Not for this weather<\/small>/);
  assert.match(text(clean(layer.pairsHTML([], { win: mild, hour: 9, count: 1 }))), /Layering takes two bottles: add another to see what goes with it\./);
});

test('started from a bottle, or asked for a feel: the heading, the choices and the cards say so', t => {
  morning(t);
  const win = nowSlot().win, cream = named('Cream Velvet'), date = occasionById('date'), fresh = feelById('fresher');
  assert.equal(layer.pairsTitle(null, null, { base: cream }), 'What goes with Cream Velvet');
  assert.equal(layer.pairsTitle(win, null, { base: cream }), 'What goes with Cream Velvet today');
  assert.equal(layer.pairsTitle({ ...win, label: 'Tonight' }, date, { base: cream, feel: fresh }), 'What makes Cream Velvet fresher for a date tonight');
  assert.equal(layer.pairsTitle(null, null, { feel: feelById('dark') }), 'Dark pairs for any weather');
  assert.equal(layer.pairsTitle(win, date, { feel: fresh }), 'Fresh pairs for a date today');
  // The pane, from its URL: partners of the one bottle, moved toward the feel.
  const page = clean(layer.renderLayer(null, parse(`#/wear/layer?with=${cream.id}&feel=fresh`)));
  const card = page.slice(page.indexOf('pairs-card'), page.indexOf('pairs-try'));
  assert.match(card, /<span>What makes Cream Velvet fresher today<\/span>/);
  assert.match(card, new RegExp(`<option value="${cream.id}" selected>Cream Velvet</option>`));
  assert.match(card, /<span>Make it<\/span>/);
  assert.match(card, /<option value="fresh" selected>Fresher<\/option>/);
  assert.match(text(card), /Your other 32 bottles, by how well they go with it and how much fresher they make it\. The one named first goes on first\./);
  const cards = card.split('<li class="pair">').slice(1);
  const others = fragrances.filter(f => f.name !== 'Jake');
  const picks = blendPicks(cream, others, layer.PAIRS_SHOWN, win, { feel: 'fresh' });
  assert.ok(picks.length >= 3 && cards.length === picks.length, `${cards.length} cards`);
  picks.forEach((pick, i) => {
    assert.ok(cards[i].includes(`data-id="${pick.fragrance.id}"`), pick.fragrance.name);
    assert.ok(cards[i].includes(`<small>${verdictWord(pick)}</small>`), 'how good a pair it is, as partners run further down');
    assert.match(pick.blend.change.text, /^Fresher/, 'and the words back what was asked');
    assert.ok(text(cards[i]).includes(pick.blend.change.text), pick.blend.change.text);
  });
  // The bottle started with is the first of the two to try.
  assert.match(page.slice(page.indexOf('data-field="layer-a"')), new RegExp(`^data-field="layer-a">\\s*<option value="">First bottle</option>[^]*?<option value="${cream.id}" selected>`));
  // A bottle the list lacks (an old link) starts from any.
  assert.match(layer.renderLayer(null, parse('#/wear/layer?with=nope')), /<span>Pairs for today<\/span>/);
  assert.equal(layer.layerHeading(parse(`#/wear/layer?with=${cream.id}&for=date`)), 'What goes with Cream Velvet for a date tonight');
});

test('with nothing to list, the pane says what was asked and why it came up empty', t => {
  morning(t);
  const win = nowSlot().win, cream = named('Cream Velvet'), cedrus = named('Cedrus Blanc');
  const none = asked => text(layer.pairsHTML([], { win, count: 33, bottles: fragrances, ...asked })).replace(/^.*Any feel.*?Dark(er)? /, '');
  assert.match(none({ base: cream }), /Nothing else of yours layers well with Cream Velvet today\.$/);
  assert.match(none({ base: cream, feel: feelById('sweet') }), /Cream Velvet is sweet already, and nothing that goes with it takes it further today\.$/);
  assert.match(none({ base: cedrus, feel: feelById('sweet') }), /Nothing of yours that goes with Cedrus Blanc makes it sweeter today\.$/);
  assert.match(none({ base: cedrus, feel: feelById('sweet'), occasion: occasionById('office') }), /makes it sweeter for the office today\.$/);
  assert.match(none({ feel: feelById('powdery') }), /No two of your bottles that go together come out powdery today\.$/);
  assert.match(none({}), /No two of your bottles layer well today\.$/);
  // No line on how the list is ordered when there's no list.
  assert.doesNotMatch(none({ base: cream }), /goes on first/);
});

test('a pair note by note: what both have, what perfumers put together, and what its score is made of', () => {
  const [cream, liam] = ['Cream Velvet', 'Liam'].map(named);
  const pair = checkPair(cream, liam, null, { collection: fragrances });
  const html = clean(pairDepthHTML(cream, liam, pair)), said = text(html);
  assert.match(html, new RegExp(`^<details class="fold pair-depth" data-keep-open="pair-${cream.id}-${liam.id}">`));
  assert.match(pairDepthHTML(cream, liam, pair, { open: true }), /^<details [^>]+ open>/);
  assert.match(said, /^Note by note : Cream Velvet with Liam /, 'one summary among many says whose');
  // Each note leads to its page in the library, its mark lit where the bottle lists it.
  const { both, meet, rub } = noteByNote(cream, liam);
  assert.deepEqual(both.map(n => n.name), ['Vanilla', 'Tonka bean']);
  assert.match(html, /<a class="nt-chip" href="#\/note\/vanilla">.*?<span>Vanilla<span class="visually-hidden">, in the base in both<\/span><\/span><\/a>/s);
  assert.match(html, /Tonka bean<span class="visually-hidden">, in the heart in Cream Velvet, in the base in Liam<\/span>/);
  assert.match(html, /<caption class="pd-label">Notes perfumers put together<\/caption>/);
  assert.match(html, /<th scope="col">Cream Velvet<\/th><th scope="col"><span class="visually-hidden">Times as often as chance<\/span><\/th><th scope="col">Liam<\/th>/);
  assert.equal(html.match(/<td class="pd-times">/g).length, meet.length);
  assert.match(html, /href="#\/note\/caramel".*?<span>Caramel<span class="visually-hidden">, up top<\/span>.*?<td class="pd-times">1\.9×<\/td>.*?href="#\/note\/vanilla"/s);
  assert.ok(rub.length && said.includes(`Seldom put together: `) && said.includes('1× is as often as chance would have it.'));
  // The score laid open: pairWhy's parts as bars, then what moved it.
  const { parts, moved } = pairWhy(pair);
  assert.match(said, new RegExp(`What makes it ${Math.round(pair.score * 100)}%`));
  for (const { label, pct } of parts) assert.ok(said.includes(`${label} ${pct}%`), label);
  for (const { text: line } of moved) assert.ok(said.includes(line), line);
  assert.match(said, /Parfumo’s votes add \d+ points\./);
  // Two bottles with no note the library knows still say what makes their score.
  const plain = f => ({ ...f, id: `${f.id}x`, notes: {}, noteVotes: undefined });
  const bare = text(clean(pairDepthHTML(plain(cream), plain(liam), checkPair(plain(cream), plain(liam), null, { collection: fragrances }))));
  assert.match(bare, /What makes it \d+%/);
  assert.doesNotMatch(bare, /Both have|perfumers put together|as chance would have it/);
  // A hostile name stays text.
  const evil = { ...liam, id: 'my:1"><b>', name: EVIL };
  const bad = clean(pairDepthHTML(cream, evil, checkPair(cream, evil, null, { collection: fragrances })));
  assert.ok(!bad.includes(EVIL) && !bad.includes('my:1"><b>'));
});

test('the pairs card before the forecast, while a long list is worked out, and with nothing to pair', t => {
  morning(t);
  const win = nowSlot().win;
  assert.equal(layer.pairsTitle(null, null), 'Pairs for any weather');
  assert.equal(layer.pairsTitle(null, occasionById('date')), 'Pairs for a date');
  assert.equal(layer.pairsTitle({ ...win, label: 'Tonight' }, occasionById('date')), 'Pairs for a date tonight');
  assert.equal(layer.pairsTitle({ ...win, label: 'Tomorrow' }, null), 'Pairs for tomorrow');
  const blind = clean(layer.pairsHTML(bestPairs(fragrances, 2), { count: 27 }));
  assert.match(text(blind), /No forecast yet, so these are for any weather\./);
  assert.doesNotMatch(blind, /slot-time/);
  const busy = layer.pairsHTML(undefined, { win, count: 120 });
  assert.match(busy, /<ol class="pairs" aria-busy="true"><span class="visually-hidden">Finding your best pairs<\/span>/);
  assert.match(text(layer.pairsHTML([], { win, count: 1 })), /Layering takes two bottles: add another to see what goes with it\.$/);
  assert.match(text(layer.pairsHTML([], { win, occasion: occasionById('formal'), count: 5 })), /No two of your bottles layer well for formal wear today\.$/);
  // A hostile name stays text.
  const evil = { ...named('Rifaaqat'), id: 'my:1"><b>', name: EVIL, brand: EVIL };
  const row = { base: named('Liquid Brun'), pair: checkPair(named('Liquid Brun'), evil, win, { collection: fragrances }) };
  const card = clean(layer.pairCardHTML(row, 'day'));
  assert.ok(!card.includes(EVIL) && !card.includes('onerror="alert') && !card.includes('my:1"><b>'));
});

test('try any two: each select leaves out the other\'s bottle, and the verdict says what holds a pair back', t => {
  morning(t);
  const win = nowSlot().win, [brun, rifaaqat, cream, atlantis] = ['Liquid Brun', 'Rifaaqat', 'Cream Velvet', 'Atlantis Extrait'].map(named);
  const byName = [...fragrances].sort((a, b) => a.name.localeCompare(b.name));
  const options = (html, field) => [...html.split(`data-field="${field}"`)[1].split('</select>')[0].matchAll(/<option value="([^"]*)"( selected)?>/g)].map(m => [m[1], Boolean(m[2])]);
  const none = clean(layer.tryHTML(byName, ['', ''], null));
  assert.equal(options(none, 'layer-a').length, fragrances.length + 1);
  assert.match(text(none), /Any two of your bottles, whether or not they’d make the list\./);
  assert.match(none, /<p>What would these make together\?<\/p>/);
  assert.match(layer.tryHTML(byName, ['', ''], null, '', null, { asked: 'for a date tonight' }), /<p>What would these make together for a date tonight\?<\/p>/);
  const half = layer.tryHTML(byName, [brun.id, ''], null);
  assert.deepEqual(options(half, 'layer-a').filter(([, on]) => on), [[brun.id, true]]);
  assert.ok(!options(half, 'layer-b').some(([id]) => id === brun.id), 'not itself');
  assert.match(text(half), /Pick the other bottle to see what the two make\./);
  // A natural pair, a poor one, and one that isn't for the occasion asked.
  const verdict = (a, b, occasion = null, conditions = null) => ({ row: { base: a, pair: checkPair(a, b, conditions, { occasion, collection: fragrances }) }, occasion: occasionById(occasion) ?? null });
  const good = clean(layer.tryHTML(byName, [brun.id, rifaaqat.id], verdict(brun, rifaaqat)));
  assert.match(good, /<small>A natural pair<\/small>/);
  assert.equal(layer.triedSaid([brun.id, rifaaqat.id], verdict(brun, rifaaqat)), 'A natural pair: Liquid Brun and Rifaaqat, 100%.');
  assert.equal(layer.triedSaid([brun.id, ''], null), 'Pick the other bottle to see what the two make.');
  assert.match(layer.tryHTML(byName, [cream.id, atlantis.id], verdict(cream, atlantis)), /<small>Not a natural pair<\/small>/);
  assert.match(layer.tryHTML(byName, [brun.id, rifaaqat.id], verdict(brun, rifaaqat, 'office')), /<small>Not one for the office<\/small>/);
  const hot = { feelsF: 92, humidity: 75, category: 'clear', date: new Date('2026-08-05T12:00:00'), lat: 40 };
  assert.match(layer.tryHTML(byName, [brun.id, rifaaqat.id], verdict(brun, rifaaqat, null, hot)), /<small>Not for this weather<\/small>/);
  assert.deepEqual([0.9, 0.6, 0.45, 0.2].map(score => verdictWord({ score })), ['A natural pair', 'Worth trying', 'A stretch', 'Not a natural pair']);
  assert.match(good, /<details class="fold pair-depth" data-keep-open="[^"]+" open>/, 'the one pair asked about shows its notes');
});

test('try any two with more of one: the blend follows it, how well they go together doesn\'t', t => {
  morning(t);
  state.wx = null;
  state.forecast = null;
  const [cream, liam] = ['Cream Velvet', 'Liam'].map(named);
  const tried = (more, extra = '') => tryCard(clean(layer.renderLayer(null, parse(`#/wear/layer?pair=${cream.id},${liam.id}${more ? `&more=${more}` : ''}${extra}`))));
  const even = tried(''), sweeter = tried(cream.id), woodier = tried(liam.id);
  const options = html => [...html.split('data-field="layer-more"')[1].split('</select>')[0].matchAll(/<option value="([^"]*)"( selected)?>([^<]+)</g)].map(m => [m[3], Boolean(m[2])]);
  assert.deepEqual(options(even), [['As suggested', true], ['More Cream Velvet', false], ['More Liam', false]]);
  assert.deepEqual(options(woodier), [['As suggested', false], ['More Cream Velvet', false], ['More Liam', true]]);
  assert.match(text(even), /2 sprays of Cream Velvet first, then 2 of Liam on top\./);
  assert.match(text(sweeter), /3 sprays of Cream Velvet first, then 1 of Liam on top\./);
  assert.match(text(woodier), /1 spray of Cream Velvet first, then 3 of Liam on top\./);
  const line = more => layer.triedSaid([cream.id, liam.id], { row: { base: cream, pair: checkPair(cream, liam, null, { collection: fragrances, more: more || null }) }, occasion: null }, { more });
  assert.match(line(''), /^A natural pair: Cream Velvet and Liam, \d+%\.$/);
  assert.match(line(liam.id), /^A natural pair: Cream Velvet and Liam, \d+%\. 1 spray of Cream Velvet first, then 3 of Liam on top\.$/, 'the choice made is said');
  assert.equal(line(liam.id).match(/\d+%/)[0], line('').match(/\d+%/)[0]);
  // Liam leads when there's more of it.
  assert.match(text(sweeter), /Cream Velvet leads with vanilla/);
  assert.match(text(woodier), /Liam leads with/);
  // One spray of each is all the office takes: nothing to lean, and an old link's choice is dropped.
  assert.doesNotMatch(tried(liam.id, '&for=office'), /layer-more/);
  // More of a bottle that isn't one of the two is no choice.
  assert.deepEqual(options(tried(named('Rifaaqat').id)), options(even));
});

test('the pane: tonight\'s pairs, an occasion\'s own window, any weather before the forecast, and the two tried', t => {
  const route = hash => parse(hash);
  // Before the forecast: pairs for any weather, bottles all the same.
  const blind = clean(layer.renderLayer(null, route('#/wear/layer')));
  assert.match(blind, /<span>Pairs for any weather<\/span>/);
  assert.equal(blind.match(/<li class="pair">/g).length, layer.PAIRS_SHOWN);
  assert.equal(layer.layerHeading(route('#/wear/layer')), 'Pairs for any weather');
  morning(t);
  const page = clean(layer.renderLayer(null, route('#/wear/layer')));
  assert.match(page, /<span>Pairs for today<\/span>/);
  assert.match(page, /id="layer-try-title"/);
  // A night occasion reads tonight's window, though Now shows the day.
  assert.equal(nowSlot().win.slot, 'day');
  assert.match(layer.renderLayer(null, route('#/wear/layer?for=date')), /<span>Pairs for a date tonight<\/span>/);
  assert.equal(layer.layerHeading(route('#/wear/layer?for=date')), 'Pairs for a date tonight');
  assert.match(layer.renderLayer(null, route('#/wear/layer?for=office')), /<span>Pairs for the office today<\/span>/);
  // Two bottles in the URL get their verdict; one it doesn't know is no choice.
  const trying = hash => tryCard(layer.renderLayer(null, route(hash)));
  assert.match(trying('#/wear/layer?pair=94713,99060'), /class="pair-head"/);
  assert.match(layer.renderLayer(null, route('#/wear/layer?pair=94713,nope')), /Pick the other bottle to see what the two make\./);
  assert.doesNotMatch(trying('#/wear/layer?pair=94713,94713'), /class="pair-head"/, 'a bottle isn\'t layered with itself');
  // One bottle leaves nothing to try.
  state.demo = { fragrances: [fragrances[0]] };
  assert.doesNotMatch(layer.renderLayer(null, route('#/wear/layer')), /layer-try-title/);
});

test('a choice goes into the URL in place and the pane draws again with focus kept', t => {
  morning(t);
  const went = [];
  globalThis.location = { href: 'http://x.test/#/wear/layer' };
  globalThis.history = { state: null, replaceState: (s, _, url) => went.push(['replace', String(url)]), pushState: (s, _, url) => went.push(['push', String(url)]) };
  t.after(() => { delete globalThis.location; delete globalThis.history; });
  const drawn = [];
  const app = { keepingFocus(el, scope, draw) { drawn.push([el.dataset.field, scope]); draw(); }, renderPage() { drawn.push('page'); } };
  const open = hash => { state.base = state.route = parse(hash); };
  open('#/wear/layer');
  const pick = (field, value) => layer.changes[field]({ value, dataset: { field } }, app);
  pick('layer-for', 'date');
  assert.deepEqual(went.at(-1), ['replace', 'http://x.test/#/wear/layer?for=date']);
  assert.deepEqual(state.route.query, { for: 'date' });
  pick('layer-a', '94713');
  pick('layer-b', '99060');
  assert.deepEqual(went.at(-1), ['replace', 'http://x.test/#/wear/layer?for=date&try=94713,99060']);
  assert.deepEqual(state.route.query, { for: 'date', try: '94713,99060' });
  pick('layer-for', '');
  assert.deepEqual(state.route.query, { try: '94713,99060' });
  assert.deepEqual(drawn.slice(0, 2), [['layer-for', '#app'], 'page']);
  // More of one of the two, until one of them changes.
  pick('layer-more', '99060');
  assert.deepEqual(state.route.query, { try: '94713,99060', more: '99060' });
  pick('layer-a', '85097');
  assert.deepEqual(state.route.query, { try: '85097,99060', more: '99060' }, 'still one of the two');
  pick('layer-b', '94713');
  assert.deepEqual(state.route.query, { try: '85097,94713' });
  // A bottle to start with, and a feel; it stands in for the first of the two to try.
  open('#/wear/layer');
  pick('layer-with', '102358');
  pick('layer-feel', 'fresh');
  assert.deepEqual(state.route.query, { with: '102358', feel: 'fresh' });
  pick('layer-b', '85097');
  assert.deepEqual(state.route.query, { with: '102358', feel: 'fresh', try: '102358,85097' });
  pick('layer-with', '');
  assert.deepEqual(state.route.query, { feel: 'fresh', try: '102358,85097' }, 'the two tried stay');
  assert.ok(went.every(([how]) => how === 'replace'), 'Back leaves the pane, not a choice');
  // Beside a docked bottle page the pane changes and draws, while the URL is still the bottle's.
  const beside = went.length, drew = drawn.length;
  state.route = parse('#/bottle/102358?ctx=night');
  pick('layer-feel', 'dark');
  assert.deepEqual(state.base.query, { feel: 'dark', try: '102358,85097' });
  assert.deepEqual([went.length, drawn.at(-1), drawn.length], [beside, 'page', drew + 2]);
  // On another page (a late event) nothing moves.
  open('#/wear/now');
  const before = went.length;
  pick('layer-for', 'office');
  assert.equal(went.length, before);
  assert.deepEqual(state.base.query, {});
});

test('two a link names stand first, as what was asked for, and stay there while they\'re changed; two picked on the pane stay under the list', t => {
  morning(t);
  globalThis.location = { href: 'http://x.test/#/wear/layer' };
  globalThis.history = { state: null, replaceState() {}, pushState() {} };
  t.after(() => { delete globalThis.location; delete globalThis.history; state.base = state.route = null; });
  const app = { keepingFocus: (el, scope, draw) => draw(), renderPage() {} };
  const open = hash => { state.base = state.route = parse(hash); };
  const pick = (field, value) => layer.changes[field]({ value, dataset: { field } }, app);
  const cards = () => [...clean(layer.renderLayer(null, state.base)).matchAll(/<h2 id="(layer-title|layer-try-title)"/g)].map(m => m[1]);
  const heading = () => layer.layerHeading(state.base);
  const LIST = 'layer-title', TRY = 'layer-try-title';
  // A note's page, Compare and Worn link a pair by name.
  open(layer.layerHash({ pair: ['94713', '99060'] }));
  assert.deepEqual(cards(), [TRY, LIST]);
  assert.equal(heading(), 'Layering Liquid Brun and Rifaaqat today');
  assert.match(tryCard(layer.renderLayer(null, state.base)), /<p>What would these make together today\?<\/p>/);
  pick('layer-for', 'date');
  assert.equal(heading(), 'Layering Liquid Brun and Rifaaqat for a date tonight');
  assert.deepEqual(cards(), [TRY, LIST]);
  // Another bottle, one taken off, then both: the card doesn't leave from under the finger.
  pick('layer-b', '85097');
  assert.deepEqual(state.base.query, { for: 'date', pair: '94713,85097' });
  pick('layer-a', '');
  assert.deepEqual([state.base.query.pair, cards(), heading()], [',85097', [TRY, LIST], 'Pairs for a date tonight']);
  pick('layer-b', '');
  assert.deepEqual([state.base.query.pair, cards()], [',', [TRY, LIST]]);
  assert.deepEqual(parse(routeHash(state.base)).query, { for: 'date', pair: ',' }, 'a reload too');
  // Picked on the pane, under the list; nothing picked, the same.
  open('#/wear/layer');
  assert.deepEqual(cards(), [LIST, TRY]);
  pick('layer-a', '94713');
  pick('layer-b', '99060');
  assert.deepEqual([state.base.query, cards(), heading()], [{ try: '94713,99060' }, [LIST, TRY], 'Pairs for today']);
  // A bottle the list lacks (a shared list's) leaves the pairs' own heading, and the card still first.
  open('#/wear/layer?pair=94713,nope');
  assert.deepEqual([cards(), heading()], [[TRY, LIST], 'Pairs for today']);
  open('#/wear/layer?pair=94713,94713');
  assert.equal(heading(), 'Pairs for today');
});

test('a choice says what it did: the list it made, or the verdict on the two tried, once a long list has them', async t => {
  morning(t);
  globalThis.location = { href: 'http://x.test/#/wear/layer' };
  globalThis.history = { state: null, replaceState() {}, pushState() {} };
  t.after(() => { delete globalThis.location; delete globalThis.history; state.base = state.route = null; });
  const said = [];
  let page = '';
  const app = { keepingFocus: (el, scope, draw) => draw(), renderPage() { page = clean(layer.renderLayer(app, state.base)); }, announce(line) { said.push(line); } };
  const open = hash => { state.base = state.route = parse(hash); app.renderPage(); };
  const pick = (field, value) => { layer.changes[field]({ value, dataset: { field } }, app); return said.at(-1); };
  open('#/wear/layer');
  assert.deepEqual(said, [], 'opening the pane says nothing of its own');
  const firstOf = () => text(page.split('<li class="pair">')[1].split('class="pair-score"')[0]);
  const line = pick('layer-with', '102358'), [, best] = line.match(/^What goes with Cream Velvet today: 6, (.+) first\.$/);
  assert.ok(firstOf().includes(best) && best !== 'Cream Velvet', `${best} heads the list`);
  assert.match(pick('layer-feel', 'fresh'), /^What makes Cream Velvet fresher today: (\d+, .+ first|only .+)\.$/);
  assert.equal(pick('layer-feel', 'sweet'), 'Cream Velvet is sweet already, and nothing that goes with it takes it further today.');
  pick('layer-feel', '');
  assert.match(pick('layer-with', ''), /^Pairs for today: 6, .+ with .+ first\.$/);
  assert.match(pick('layer-for', 'date'), /^Pairs for a date tonight: 6, .+ with .+ first\.$/);
  pick('layer-for', '');
  assert.equal(pick('layer-a', '94713'), 'Pick the other bottle to see what the two make.');
  assert.match(pick('layer-b', '99060'), /: Liquid Brun and Rifaaqat, \d+%\.$/);
  assert.match(pick('layer-more', '99060'), /: Liquid Brun and Rifaaqat, \d+%\. \d+ sprays? of .+ first, then \d+ of .+ on top\.$/);
  // A long list's pairs come a moment after the choice, and so does the line about them.
  const kinds = ['Cream Velvet', 'Liam', 'Rifaaqat', 'Liquid Brun'].map(named);
  state.demo = { fetched: '2026-11-02', fragrances: Array.from({ length: 44 }, (_, i) => ({ ...kinds[i % 4], id: `s${i}`, name: i < 4 ? kinds[i].name : `${kinds[i % 4].name} ${Math.floor(i / 4) + 1}` })) };
  computeToday();
  open('#/wear/layer');
  const before = said.length;
  assert.equal(pick('layer-with', 's0'), 'Finding your best pairs.');
  for (let i = 0; i < 600 && said.length < before + 2; i++) await new Promise(resolve => setTimeout(resolve, 5));
  while (said.at(-1) === 'Finding your best pairs.' && said.length < before + 6) await new Promise(resolve => setTimeout(resolve, 5));
  assert.match(said.at(-1), /^What goes with Cream Velvet today: 6, .+ first\.$/);
  const after = said.length;
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(said.length, after, 'once');
});

test('the bottle page\'s Layer it with: the blend in words, "this" for the page\'s bottle, and a way to try another', async t => {
  morning(t);
  const brun = named('Liquid Brun');
  // A list this long works its pairings out after the page draws: here, before.
  const others = fragrances.filter(f => f !== brun && f.name !== 'Jake'); // the demo's switched-off bottle
  await warmPairing(others, brun, { pause: async () => {} });
  const section = html => html.slice(html.indexOf('data-section="layering"'), html.indexOf('data-section="', html.indexOf('data-section="layering"') + 10));
  const page = clean(section(bottlePageHTML(bottleModel({ dest: 'bottle', arg: brun.id, query: { ctx: 'day' } }))));
  assert.match(page, /<h3>Layer it with<\/h3>/);
  assert.equal(page.match(/<li class="pairing">/g).length, 3);
  const win = nowSlot().win;
  const picks = blendPicks(brun, others, 3, win);
  picks.forEach((p, i) => {
    const card = page.split('<li class="pairing">')[i + 1];
    assert.ok(card.includes(`data-id="${p.fragrance.id}"`));
    assert.deepEqual([...card.matchAll(/<dt>([^<]+)<\/dt>/g)].map(m => m[1]), ['Smells', 'Wears', 'For', 'Spray']);
    // The page's bottle is "this" in how to spray; the blend's own sentence names it.
    assert.match(text(card), p.first === brun ? /\d sprays? of this first, then \d of / : / first, then \d of this on top\./);
    assert.ok(text(card).includes(esc(p.blend.smell)) && text(card).includes(esc(p.blend.for.text)), text(card));
    assert.ok(!p.reasons.some(r => r.kind === 'complement' && card.includes(r.text)));
    // How well they go together, as the pane has it, and the two note by note.
    assert.ok(card.includes(`<span class="pairing-score">${Math.round(p.score * 100)}%<span class="visually-hidden"> as a pair</span></span>`));
    const [first, second] = p.first === brun ? [brun, p.fragrance] : [p.fragrance, brun];
    assert.ok(card.includes(`<details class="fold pair-depth" data-keep-open="pair-${first.id}-${second.id}">`));
  });
  assert.match(page, /<a class="link-btn" href="#\/wear\/layer\?with=94713" data-focus="bp-layer-more">More to layer it with<\/a>/);
  // From a list ranked for an occasion, the partners are the occasion's, and the heading says so.
  const model = bottleModel({ dest: 'bottle', arg: brun.id, query: { ctx: 'day' } });
  const date = occasionById('date');
  const dressed = section(bottlePageHTML({ ...model, occasion: date, partners: blendPicks(brun, others, 3, win, { occasion: date }) }));
  assert.match(dressed, /<h3>Layer it with <span class="h3-aside">for a date<\/span><\/h3>/);
  assert.match(text(dressed), /(Made|Good|Fair) for a date/);
  assert.match(dressed, /href="#\/wear\/layer\?with=94713&amp;for=date"/);
  assert.match(dressed, /For a date it (gains|loses) \d+ points\./);
  // A bottle you don't own lists partners, with no pane to go on in; an empty list says so.
  assert.doesNotMatch(section(bottlePageHTML({ ...model, active: false })), /More to layer it with/);
  assert.match(text(section(bottlePageHTML({ ...model, partners: [], occasion: date }))), /Nothing else in this collection layers well with it for a date\./);
  assert.match(section(bottlePageHTML({ ...model, partners: undefined })), /aria-busy="true"><h3>Layer it with<\/h3>/);
  // The facts as plain rows, for any page that lists a pair.
  assert.deepEqual(pairFacts(picks[0]).map(([label]) => label), ['Smells', 'Wears', 'For', 'Spray']);
  assert.match(pairBodyHTML(picks[0]), /^<dl class="pairing-facts"><div><dt>Smells<\/dt><dd>/);
});

test('a long list works its pairs out after the pane paints: Try any two waits for them, and a trip\'s pack gains its layers once they\'re in', async t => {
  morning(t);
  const realDoc = globalThis.document;
  globalThis.document = { activeElement: null, querySelector: () => null, getElementById: () => null };
  t.after(() => { globalThis.document = realDoc; trip.forgetTrip(); state.base = state.route = null; });
  // Past the lists worked out inline: 44 bottles, copies of four that layer.
  const kinds = ['Cream Velvet', 'Liam', 'Rifaaqat', 'Liquid Brun'].map(named);
  const copies = tag => Array.from({ length: 44 }, (_, i) => ({ ...kinds[i % 4], id: `${tag}${i}`, name: i < 4 ? kinds[i].name : `${kinds[i % 4].name} ${Math.floor(i / 4) + 1}` }));
  let drawn = 0;
  const app = { renderPage() { drawn++; }, inSight: () => false, refocus: () => false };
  // Until the pane is drawn again (the work runs in slices at idle; a busy machine takes longer).
  const settle = async () => { for (let i = 0; i < 600 && !drawn; i++) await new Promise(resolve => setTimeout(resolve, 5)); };

  // Wear › Layer: the list and the verdict for the two in the URL both wait.
  state.demo = { fetched: '2026-11-02', fragrances: copies('a') };
  computeToday();
  state.base = state.route = parse('#/wear/layer?pair=a0,a2');
  const first = clean(layer.renderLayer(app, state.route));
  assert.match(first, /<ol class="pairs" aria-busy="true"><span class="visually-hidden">Finding your best pairs<\/span>/);
  assert.match(first, /<p class="muted pairs-none" aria-busy="true">Working out what the two make…<\/p>/);
  assert.doesNotMatch(first, /class="pair-head"/, 'no verdict yet');
  assert.equal(drawn, 0);
  await settle();
  assert.equal(drawn, 1, 'drawn again once the pairs are in');
  const then = clean(layer.renderLayer(app, state.route));
  assert.equal(then.match(/<li class="pair">/g).length, layer.PAIRS_SHOWN + 1, 'the pairs, and the two tried');
  assert.match(text(tryCard(then).split('class="pair-head"')[1]), /Cream Velvet.*Rifaaqat.*\d+%/);
  assert.equal(drawn, 1, 'and no more work queued');

  // Wear › Trip, on another long list (the four, and forty copies of fresher
  // bottles, one of which the mild days call for and layers with Liam, the
  // nights' pick): the pack draws at once, its layers join it after.
  const fresh = ['Aristo', 'Cedrus Blanc', 'Jake', 'Legacy'].map(named);
  const list = [...kinds.map((f, i) => ({ ...f, id: `b${i}` })), ...Array.from({ length: 40 }, (_, i) => ({ ...fresh[i % 4], id: `bf${i}`, name: `${fresh[i % 4].name} ${Math.floor(i / 4) + 1}` }))];
  state.demo = { fetched: '2026-11-02', fragrances: list };
  computeToday();
  const windows = week(state.forecast, state.wx.at).flatMap(d => [d.day, d.night].filter(Boolean)).slice(0, 6);
  trip.saveTrip({ place: { name: 'Lisbon', region: '', lat: 38.7, lon: -9.1 }, fromISO: windows[0].dateISO, toISO: windows.at(-1).dateISO, events: [], max: 3, windows, fetchedAt: Date.now() });
  trip.actions['trip-cancel'](null, { renderPage() {}, inSight: () => false, keepingFocus(el, scope, f) { f(); } });
  state.base = state.route = parse('#/wear/trip');
  drawn = 0;
  const packed = packTrip(list, windows, { max: 3 });
  const expected = bagLayers(packed.bottles.map(b => b.record), list);
  assert.ok(expected.length > 0, `the bag holds a pair worth layering: ${packed.bottles.map(b => b.record.name).join(', ')}`);
  // (bagLayers above read the same list, so forget its pairs: another list's take their place.)
  bestPairs(copies('c'), 1);
  const before = trip.renderTrip(app);
  assert.match(before, /id="trip-pack-title"/);
  assert.doesNotMatch(before, /trip-layers/, 'not worked out inline');
  assert.equal(drawn, 0);
  await settle();
  assert.equal(drawn, 1, 'the pane draws again once they\'re in');
  const after = clean(trip.renderTrip(app));
  assert.match(after, /<h3 id="trip-layers-title">.*Layer from the bag<\/h3>/s);
  assert.ok(text(after).includes(esc(expected[0].pair.blend.smell)));
  // Copying the list is asked for, so it's worked out there and then (already in here).
  assert.equal(drawn, 1);
});

test('a trip\'s pack lists the pairs worth layering from the bag, and its packing list carries them', t => {
  morning(t);
  const windows = week(state.forecast, state.wx.at).flatMap(d => [d.day, d.night].filter(Boolean)).slice(0, 6);
  const saved = { place: { name: 'Lisbon', lat: 38.7, lon: -9.1 }, fromISO: windows[0].dateISO, toISO: windows.at(-1).dateISO, events: [], max: 3, windows, fetchedAt: 0 };
  const packed = packTrip(fragrances, windows, { max: 3 });
  // Whatever it packed, two bottles that layer say so.
  const layers = bagLayers([named('Cream Velvet'), named('Liam')], fragrances);
  assert.equal(layers.length, 1);
  const html = clean(trip.tripPackHTML(packed, saved, { layers }));
  assert.match(html, /<h3 id="trip-layers-title">.*Layer from the bag<\/h3>/s);
  assert.ok(text(html).includes(`Cream Velvet + Liam ${esc(layers[0].pair.blend.smell)} ${esc(layers[0].pair.blend.for.text)} 2 sprays of Cream Velvet first, then 2 of Liam on top.`), text(html));
  assert.doesNotMatch(trip.tripPackHTML(packed, saved), /trip-layers/, 'nothing worth layering, nothing said');
  // Two that are nearly one scent twice score as a pair, but aren't one more scent from the bag.
  const twins = checkPair(named('Rifaaqat'), named('Terra'), null, { collection: fragrances });
  assert.ok(twins.tooAlike && twins.score >= 0.55, `${twins.score}`);
  assert.deepEqual(bagLayers([named('Rifaaqat'), named('Terra')], fragrances), []);
  assert.equal(verdictWord(twins), 'Too alike to add much');
  assert.equal(checkPair(named('Cream Velvet'), named('Liam'), null, { collection: fragrances }).tooAlike, false);
  const list = trip.packingText(packed, saved, { layers }).split('\n');
  const at = list.indexOf('Layer from the bag:');
  assert.ok(at > 0 && list[at - 1] === '' && list[at + 1] === pairLine(layers[0]) && list[at + 2] === '', list.join('|'));
  assert.ok(!trip.packingText(packed, saved).includes('Layer from the bag'));
});
