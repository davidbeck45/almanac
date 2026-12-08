// Wear › Layer (src/views/wear/layer.js) and the bottle page's "Layer it
// with": a pair's card says what the blend smells like, how it wears, what
// it's for and how much of each to spray; the pane's choices live in the URL.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as layer from '../src/views/wear/layer.js';
import * as wear from '../src/views/wear.js';
import { bottlePageHTML, bottleModel } from '../src/views/bottle.js';
import '../src/views/sections.js';
import { pairFacts, pairBodyHTML } from '../src/ui/components.js';
import { bestPairs, blendPicks, checkPair, bagLayers, pairLine } from '../src/blend.js';
import * as trip from '../src/views/wear/trip.js';
import { packTrip } from '../src/pack.js';
import { week } from '../src/weather.js';
import { warmPairing } from '../src/layering.js';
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

beforeEach(() => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  Object.assign(state, {
    demo: { fetched: '2026-11-02', fragrances }, shared: null, active: 'demo', loc: { name: 'Here', lat: 40.7, lon: -74 }, forecast: null, wx: null,
    history: [], events: [], slot: null, occasionSlot: null, loading: false, error: null, route: null,
  });
});

// Now's windows as of a Nov 2 morning: today, then tonight.
function morning(t) {
  t.mock.timers.enable({ apis: ['Date'], now: at('2026-11-02', '09:00') });
  state.forecast = { ...syntheticForecast(7, { start: '2026-11-02' }), fetchedAt: at('2026-11-02', '08:00') };
  state.wx = wxAt(state.forecast);
  computeToday();
}

test('Layer is a Wear pane, and keeps its occasion and the two bottles tried in the URL', () => {
  assert.deepEqual(wear.wear.panes.map(p => p.id), ['now', 'week', 'occasion', 'trip', 'layer']);
  const link = '#/wear/layer?for=date&pair=94713,99060';
  assert.deepEqual(parse(link), { dest: 'wear', pane: 'layer', arg: null, query: { for: 'date', pair: '94713,99060' } });
  assert.equal(routeHash(parse(link)), link);
  assert.equal(routeHash(parse('#/wear/layer?plan=2026-11-07+formal&q=x')), '#/wear/layer', 'no other pane\'s keys');
  assert.equal(routeHash(parse('#/wear/now?for=date')), '#/wear/now');
  // What the pane reads off it, and writes back.
  assert.deepEqual(layer.layerQuery(parse(link)), { occasion: occasionById('date'), pair: ['94713', '99060'] });
  assert.deepEqual(layer.layerQuery(parse('#/wear/layer?for=brunch&pair=94713')), { occasion: null, pair: ['94713', ''] }, 'an occasion it doesn\'t know is none');
  assert.deepEqual(layer.layerQuery(parse('#/wear/layer')), { occasion: null, pair: ['', ''] });
  assert.equal(layer.layerHash({ occasion: occasionById('office'), pair: ['94713', '99060'] }), '#/wear/layer?for=office&pair=94713,99060');
  assert.equal(layer.layerHash({ occasion: null, pair: ['', ''] }), '#/wear/layer');
  assert.deepEqual(layer.layerQuery(parse(layer.layerHash({ pair: ['', '99060'] }))).pair, ['', '99060'], 'the second bottle alone');
  assert.deepEqual(layer.layerQuery(parse(layer.layerHash({ pair: ['my:a~b', '99060'] }))).pair, ['my:a~b', '99060'], 'a hand-entered bottle\'s id');
});

test('the pairs card: each pair with the bottle sprayed first before the plus, its score and the blend in words', t => {
  morning(t);
  const win = nowSlot().win;
  const rows = bestPairs(fragrances, layer.PAIRS_SHOWN, win);
  const html = clean(layer.pairsHTML(rows, { win, hour: 9, count: fragrances.length }));
  assert.equal(html.match(/<li class="pair">/g).length, rows.length);
  assert.match(html, /<h2 id="layer-title">.*<span>Pairs for today<\/span><\/h2>/s);
  assert.match(html, /Two of your 32 bottles worn together/);
  rows.forEach(({ base, pair }, i) => {
    const card = html.split('<li class="pair">')[i + 1];
    const [first, second] = pair.first.id === base.id ? [base, pair.fragrance] : [pair.fragrance, base];
    const ids = [...card.matchAll(/data-action="open" data-ctx="day" data-id="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(ids, [first.id, second.id], `${base.name} + ${pair.fragrance.name}`);
    assert.ok(card.includes(`<b>${Math.round(pair.score * 100)}%</b>`));
    assert.deepEqual([...card.matchAll(/<dt>([^<]+)<\/dt>/g)].map(m => m[1]), pairFacts(pair).map(([label]) => label));
    assert.ok(text(card).includes(esc(`${pair.blend.sprays.first.count} ${pair.blend.sprays.first.count === 1 ? 'spray' : 'sprays'} of ${first.name} first`)), text(card));
    // What one does to the other is the Smells line's to say, not a reason's.
    for (const r of pair.reasons) assert.equal(card.includes(`>${esc(r.text)}<`), r.kind !== 'complement', r.text);
  });
  // The occasion's name leads the heading, and the select shows it.
  const office = layer.pairsHTML(bestPairs(fragrances, 3, win, { occasion: 'office' }), { win, occasion: occasionById('office'), hour: 9, count: 27 });
  assert.match(office, /<span>Pairs for the office today<\/span>/);
  assert.match(office, /<option value="office" selected>Office<\/option>/);
  assert.match(layer.pairsHTML(rows, { win, count: 27 }), /<option value="" selected>Any occasion<\/option>/);
});

test('the pairs card before the forecast, while a long list is worked out, and with nothing to pair', t => {
  morning(t);
  const win = nowSlot().win;
  assert.equal(layer.pairsTitle(null, null), 'Pairs for any weather');
  assert.equal(layer.pairsTitle(null, occasionById('date')), 'Pairs for a date');
  assert.equal(layer.pairsTitle({ ...win, label: 'Tonight' }, occasionById('date')), 'Pairs for a date tonight');
  assert.equal(layer.pairsTitle({ ...win, label: 'Tomorrow' }, null), 'Pairs for tomorrow');
  const blind = clean(layer.pairsHTML(bestPairs(fragrances, 2), { count: 27 }));
  assert.match(blind, /No forecast yet, so these are for any weather\./);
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
  assert.match(text(none), /Any two of your bottles, whether or not they’d make the list above\./);
  const half = layer.tryHTML(byName, [brun.id, ''], null);
  assert.deepEqual(options(half, 'layer-a').filter(([, on]) => on), [[brun.id, true]]);
  assert.ok(!options(half, 'layer-b').some(([id]) => id === brun.id), 'not itself');
  assert.match(text(half), /Pick the other bottle to see what the two make\./);
  // A natural pair, a poor one, and one that isn't for the occasion asked.
  const verdict = (a, b, occasion = null, conditions = null) => ({ row: { base: a, pair: checkPair(a, b, conditions, { occasion, collection: fragrances }) }, occasion: occasionById(occasion) ?? null });
  const good = clean(layer.tryHTML(byName, [brun.id, rifaaqat.id], verdict(brun, rifaaqat)));
  assert.match(good, /<small>A natural pair<\/small>/);
  assert.match(good, /<div id="layer-live" class="visually-hidden" role="status">A natural pair: Liquid Brun and Rifaaqat, 100%\.<\/div>/);
  assert.match(layer.tryHTML(byName, [cream.id, atlantis.id], verdict(cream, atlantis)), /<small>Not a natural pair<\/small>/);
  assert.match(layer.tryHTML(byName, [brun.id, rifaaqat.id], verdict(brun, rifaaqat, 'office')), /<small>Not one for the office<\/small>/);
  const hot = { feelsF: 92, humidity: 75, category: 'clear', date: new Date('2026-08-05T12:00:00'), lat: 40 };
  assert.match(layer.tryHTML(byName, [brun.id, rifaaqat.id], verdict(brun, rifaaqat, null, hot)), /<small>Not for this weather<\/small>/);
  assert.deepEqual([0.9, 0.6, 0.45, 0.2].map(score => layer.verdictWord({ score })), ['A natural pair', 'Worth trying', 'A stretch', 'Not a natural pair']);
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
  const tried = layer.renderLayer(null, route('#/wear/layer?pair=94713,99060'));
  assert.match(tried, /role="status">[^<]+: Liquid Brun and Rifaaqat, \d+%\.</);
  assert.match(layer.renderLayer(null, route('#/wear/layer?pair=94713,nope')), /Pick the other bottle to see what the two make\./);
  assert.doesNotMatch(layer.renderLayer(null, route('#/wear/layer?pair=94713,94713')), /role="status">[^<]/, 'a bottle isn\'t layered with itself');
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
  state.route = parse('#/wear/layer');
  const pick = (field, value) => layer.changes[field]({ value, dataset: { field } }, app);
  pick('layer-for', 'date');
  assert.deepEqual(went.at(-1), ['replace', 'http://x.test/#/wear/layer?for=date']);
  assert.deepEqual(state.route.query, { for: 'date' });
  pick('layer-a', '94713');
  pick('layer-b', '99060');
  assert.deepEqual(went.at(-1), ['replace', 'http://x.test/#/wear/layer?for=date&pair=94713,99060']);
  assert.deepEqual(state.route.query, { for: 'date', pair: '94713,99060' });
  pick('layer-for', '');
  assert.deepEqual(state.route.query, { pair: '94713,99060' });
  assert.deepEqual(drawn.slice(0, 2), [['layer-for', '#app'], 'page']);
  assert.ok(went.every(([how]) => how === 'replace'), 'Back leaves the pane, not a choice');
  // On another page (a late event) nothing moves.
  state.route = parse('#/wear/now');
  const before = went.length;
  pick('layer-for', 'office');
  assert.equal(went.length, before);
});

test('the bottle page\'s Layer it with: the blend in words, "this" for the page\'s bottle, and a way to try another', async t => {
  morning(t);
  const brun = named('Liquid Brun');
  // A list this long works its pairings out after the page draws: here, before.
  await warmPairing(fragrances.filter(f => f !== brun), brun, { pause: async () => {} });
  const section = html => html.slice(html.indexOf('data-section="layering"'), html.indexOf('data-section="', html.indexOf('data-section="layering"') + 10));
  const page = clean(section(bottlePageHTML(bottleModel({ dest: 'bottle', arg: brun.id, query: { ctx: 'day' } }))));
  assert.match(page, /<h3>Layer it with<\/h3>/);
  assert.equal(page.match(/<li class="pairing">/g).length, 3);
  const win = nowSlot().win;
  const picks = blendPicks(brun, fragrances.filter(f => f !== brun), 3, win);
  picks.forEach((p, i) => {
    const card = page.split('<li class="pairing">')[i + 1];
    assert.ok(card.includes(`data-id="${p.fragrance.id}"`));
    assert.deepEqual([...card.matchAll(/<dt>([^<]+)<\/dt>/g)].map(m => m[1]), ['Smells', 'Wears', 'For', 'Spray']);
    // The page's bottle is "this" in how to spray; the blend's own sentence names it.
    assert.match(text(card), p.first === brun ? /\d sprays? of this first, then \d of / : / first, then \d of this on top\./);
    assert.ok(text(card).includes(esc(p.blend.smell)) && text(card).includes(esc(p.blend.for.text)), text(card));
    assert.ok(!p.reasons.some(r => r.kind === 'complement' && card.includes(r.text)));
  });
  assert.match(page, /<a class="link-btn" href="#\/wear\/layer\?pair=94713," data-focus="bp-layer-more">Try it with any other bottle<\/a>/);
  // From a list ranked for an occasion, the partners are the occasion's, and the heading says so.
  const model = bottleModel({ dest: 'bottle', arg: brun.id, query: { ctx: 'day' } });
  const date = occasionById('date');
  const dressed = section(bottlePageHTML({ ...model, occasion: date, partners: blendPicks(brun, fragrances.filter(f => f !== brun), 3, win, { occasion: date }) }));
  assert.match(dressed, /<h3>Layer it with <span class="h3-aside">for a date<\/span><\/h3>/);
  assert.match(text(dressed), /(Made|Good|Fair) for a date/);
  assert.match(dressed, /href="#\/wear\/layer\?for=date&amp;pair=94713,"/);
  // A bottle you don't own lists partners, with no pane to try it in; an empty list says so.
  assert.doesNotMatch(section(bottlePageHTML({ ...model, active: false })), /Try it with any other bottle/);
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
  t.after(() => { globalThis.document = realDoc; trip.forgetTrip(); state.route = null; });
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
  state.route = parse('#/wear/layer?pair=a0,a2');
  const first = clean(layer.renderLayer(app, state.route));
  assert.match(first, /<ol class="pairs" aria-busy="true"><span class="visually-hidden">Finding your best pairs<\/span>/);
  assert.match(first, /<p class="muted pairs-none" aria-busy="true">Working out what the two make…<\/p>/);
  assert.doesNotMatch(first, /role="status">[^<]/, 'no verdict yet');
  assert.equal(drawn, 0);
  await settle();
  assert.equal(drawn, 1, 'drawn again once the pairs are in');
  const then = clean(layer.renderLayer(app, state.route));
  assert.equal(then.match(/<li class="pair">/g).length, layer.PAIRS_SHOWN + 1, 'the pairs, and the two tried');
  assert.match(then, /role="status">[^<]+: Cream Velvet and Rifaaqat, \d+%\.</);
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
  state.route = parse('#/wear/trip');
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
  assert.equal(layer.verdictWord(twins), 'Too alike to add much');
  assert.equal(checkPair(named('Cream Velvet'), named('Liam'), null, { collection: fragrances }).tooAlike, false);
  const list = trip.packingText(packed, saved, { layers }).split('\n');
  const at = list.indexOf('Layer from the bag:');
  assert.ok(at > 0 && list[at - 1] === '' && list[at + 1] === pairLine(layers[0]) && list[at + 2] === '', list.join('|'));
  assert.ok(!trip.packingText(packed, saved).includes('Layer from the bag'));
});
