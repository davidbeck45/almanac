// Two bottles worn together (Wear › Layer's "Wear this pair"): the window's
// wear is the one that went on first, the other rides as its `with`, and both
// count as worn wherever a bottle's wears are counted: rotation, the nudge,
// Worn's stats, a bottle's own history, Copy for Claude and the export.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  toggleWear, loadHistory, saveHistory, wornIn, wornIds, partnerOf, addPraise, praiseStats, journalStats, journalToken, journalFromToken,
  parseJournal, journalExport, readJournal, wearSettled, shiftISO, pairStats, journalCalendar,
} from '../src/history.js';
import { rank, rotationPenalty, planWindows } from '../src/engine.js';
import { readBackup } from '../src/backup.js';
import { bottleWears, wearLines, layeredLine, yourWearsHTML } from '../src/views/bottle-wears.js';
import { calendarLabel, wearsByMonth, logSheetHTML, wornHTML } from '../src/views/wardrobe.js';
import * as layer from '../src/views/wear/layer.js';
import * as wear from '../src/views/wear.js';
import { bestPairs } from '../src/blend.js';
import { state, computeToday, nowSlot, wearInfo, wornId } from '../src/app/state.js';
import { wxAt } from '../src/weather.js';
import { parseRoute } from '../src/app/router.js';
import { syntheticForecast } from './fixtures.js';

const { fragrances } = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url)));
for (const f of fragrances) f.id = String(f.id);
const named = name => fragrances.find(f => f.name === name);
const [brun, rifaaqat, terra, cedrus] = ['Liquid Brun', 'Rifaaqat', 'Terra', 'Cedrus Blanc'].map(named);
const at = (dateISO, hhmm) => Date.parse(`${dateISO}T${hhmm}:00Z`) + 4 * 3600e3;
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

let store;
beforeEach(() => {
  store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  Object.assign(state, {
    demo: { fetched: '2026-11-02', fragrances }, shared: null, active: 'demo', loc: { name: 'Here', lat: 40.7, lon: -74 }, forecast: null, wx: null,
    history: [], events: [], slot: null, occasionSlot: null, loading: false, error: null, route: null, contexts: {},
  });
});

function morning(t) {
  t.mock.timers.enable({ apis: ['Date'], now: at('2026-11-02', '09:00') });
  state.forecast = { ...syntheticForecast(7, { start: '2026-11-02' }), fetchedAt: at('2026-11-02', '08:00') };
  state.wx = wxAt(state.forecast);
  computeToday();
}

test('a wear keeps the bottle layered with it, and the pair toggles as one', () => {
  let log = toggleWear(brun.id, '2026-11-01', 'night', null, 'date', null, rifaaqat.id);
  assert.deepEqual(log, [{ id: brun.id, date: '2026-11-01', slot: 'night', occasion: 'date', with: rifaaqat.id }]);
  assert.deepEqual([partnerOf(log[0]), wornIds(log[0])], [rifaaqat.id, [brun.id, rifaaqat.id]]);
  assert.deepEqual(loadHistory(), log, 'stored as logged');
  // The same two again clear the wear.
  assert.deepEqual(toggleWear(brun.id, '2026-11-01', 'night', null, 'date', null, rifaaqat.id), []);
  // The bottle alone, then the pair: the wear becomes the pair, its pick and compliments kept.
  toggleWear(brun.id, '2026-11-01', 'night', { lat: 40.7, lon: -74 }, 'daily', { wx: { f: 50, d: 40, h: 60, p: 0, c: 0 }, pick: terra.id });
  addPraise(brun.id, '2026-11-01', 'night', 2);
  log = toggleWear(brun.id, '2026-11-01', 'night', { lat: 40.7, lon: -74 }, 'daily', { wx: { f: 50, d: 40, h: 60, p: 0, c: 0 }, pick: brun.id }, rifaaqat.id);
  assert.deepEqual([log.length, log[0].with, log[0].pick, log[0].praise, log[0].wx.f], [1, rifaaqat.id, terra.id, 2, 50]);
  // With another partner, it's that pair.
  assert.equal(toggleWear(brun.id, '2026-11-01', 'night', null, 'daily', null, terra.id)[0].with, terra.id);
  // The bottle logged goes on top of another: it's still worn, so its compliments stay with the pair.
  toggleWear(rifaaqat.id, '2026-10-30', 'night', null, 'daily');
  addPraise(rifaaqat.id, '2026-10-30', 'night', 1);
  log = toggleWear(brun.id, '2026-10-30', 'night', null, 'daily', null, rifaaqat.id);
  assert.deepEqual([wornIn(log, '2026-10-30', 'night').id, wornIn(log, '2026-10-30', 'night').with, wornIn(log, '2026-10-30', 'night').praise], [brun.id, rifaaqat.id, 1]);
  // Another pair altogether starts without them: a compliment is the bottle's, not the window's.
  log = toggleWear(terra.id, '2026-10-30', 'night', null, 'daily', null, cedrus.id);
  assert.equal('praise' in wornIn(log, '2026-10-30', 'night'), false);
  toggleWear(terra.id, '2026-10-30', 'night', null, 'daily', null, cedrus.id);
  // Wear this on the bottle itself is the bottle's toggle, as ever: it clears the wear, partner and all.
  assert.deepEqual(toggleWear(brun.id, '2026-11-01', 'night'), []);
  // A bottle isn't layered with itself, and a stored wear that says so reads as the bottle alone.
  assert.equal('with' in toggleWear(brun.id, '2026-11-01', 'night', null, null, null, brun.id)[0], false);
  store.set('scentcast.history', JSON.stringify([{ id: 5, date: '2026-11-01', slot: 'day', with: 5 }, { id: 5, date: '2026-10-31', slot: 'day', with: 7 }, { id: 6, date: '2026-10-30', slot: 'day', with: '' }]));
  assert.deepEqual(loadHistory().map(h => [h.id, h.with]), [['5', undefined], ['5', '7'], ['6', undefined]]);
  assert.deepEqual([partnerOf(null), partnerOf({ id: 'a' }), wornIds({ id: 3 })], [null, null, ['3']]);
});

test('a pair button drawn before another tab changed the wear finds its work done', () => {
  const shown = toggleWear(brun.id, '2026-11-01', 'night', null, 'daily', null, rifaaqat.id);
  assert.equal(wearSettled(shown, brun.id, '2026-11-01', 'night', rifaaqat.id), false, 'as drawn');
  toggleWear(brun.id, '2026-11-01', 'night', null, 'daily', null, terra.id);
  assert.equal(wearSettled(shown, brun.id, '2026-11-01', 'night', rifaaqat.id), true, 'the pair it was drawn pressed for is gone');
  assert.equal(wearSettled(shown, brun.id, '2026-11-01', 'night'), false, 'the bottle itself is still the wear');
  assert.equal(wearSettled([], brun.id, '2026-11-01', 'night', terra.id), true, 'logged since');
});

test('both bottles of a layered wear rest in the days after, and neither is idle', () => {
  const history = [{ id: brun.id, date: '2026-11-01', slot: 'night', with: rifaaqat.id }];
  const alone = [{ id: brun.id, date: '2026-11-01', slot: 'night' }];
  for (const id of [brun.id, rifaaqat.id]) assert.equal(rotationPenalty(id, history, '2026-11-02', 'night').penalty, rotationPenalty(brun.id, alone, '2026-11-02', 'night').penalty, id);
  assert.deepEqual(rotationPenalty(rifaaqat.id, history, '2026-11-02', 'night'), { penalty: 0.12, daysAgo: 1, planned: false });
  assert.equal(rotationPenalty(rifaaqat.id, alone, '2026-11-02', 'night').penalty, 0);
  assert.equal(rotationPenalty(terra.id, history, '2026-11-02', 'night').penalty, 0);
  // Ranked for the next night, the partner says it was worn, as the first bottle does.
  const coldNight = { feelsF: 30, humidity: 60, dewF: 20, category: 'clear', date: new Date('2026-11-02T22:00:00'), lat: 40, dateISO: '2026-11-02', slot: 'night' };
  const ranked = rank(fragrances, coldNight, 'night', { history, todayISO: '2026-11-02' });
  for (const f of [brun, rifaaqat]) {
    const entry = ranked.find(r => r.fragrance === f);
    assert.ok(entry.parts.rotation > 0 && entry.reasons.some(r => /Worn yesterday/.test(r.text)), `${f.name}: ${JSON.stringify(entry.reasons)}`);
  }
  // The window's wear is the bottle that went on first: a plan keeps it as that window's pick.
  const win = { ...coldNight, dateISO: '2026-11-01', date: new Date('2026-11-01T22:00:00'), label: 'Last night' };
  assert.equal(planWindows(fragrances, [win], { history })[0].pick.fragrance, brun);
  // The nudge counts a layered wear as the partner's last. The night's second
  // best, unworn in seven weeks while the rest were worn eleven days ago, is
  // due a wear; layered with the best twelve days ago, it isn't.
  const [best, second] = rank(fragrances, coldNight, 'night', { history: [], todayISO: '2026-11-02' });
  const others = fragrances.filter(f => f !== second.fragrance).map(f => ({ id: f.id, date: '2026-10-22', slot: 'night' }));
  const idle = { id: second.fragrance.id, date: '2026-09-15', slot: 'night' };
  const nudged = log => rank(fragrances, coldNight, 'night', { history: log, todayISO: '2026-11-02', nudge: true }).find(r => r.nudged)?.fragrance ?? null;
  assert.equal(nudged([...others, idle]), second.fragrance, 'due a wear');
  assert.equal(nudged([{ id: best.fragrance.id, date: '2026-10-21', slot: 'night', with: second.fragrance.id }, ...others, idle]), null);
});

test('Worn counts a layered wear as one wear of two bottles, and a compliment as both\'s', () => {
  const history = [
    { id: brun.id, date: '2026-11-01', slot: 'night', with: rifaaqat.id, praise: 2 },
    { id: terra.id, date: '2026-10-30', slot: 'day' },
    { id: rifaaqat.id, date: '2026-10-28', slot: 'night', with: terra.id },
  ];
  const stats = journalStats(history, '2026-11-02');
  assert.deepEqual([stats.wears, stats.bottles], [3, 3]);
  assert.deepEqual(Object.fromEntries(stats.top), { [brun.id]: 1, [rifaaqat.id]: 2, [terra.id]: 2 });
  assert.deepEqual([stats.lastWorn.get(rifaaqat.id), stats.lastWorn.get(terra.id)], ['2026-11-01', '2026-10-30']);
  assert.deepEqual(praiseStats(history, '2026-11-02').map(r => [r.id, r.praise, r.wears]), [[brun.id, 2, 1], [rifaaqat.id, 2, 2]]);
  assert.deepEqual(wearsByMonth(history, '2026-11-02', 30).map(m => [m.month, m.wears, m.bottles]), [['2026-10', 2, 2], ['2026-11', 1, 2]]);
  // A compliment noted from the partner's page lands on the wear the two share.
  saveHistory(history);
  assert.equal(addPraise(rifaaqat.id, '2026-11-01', 'night', 1).praise, 3);
  assert.equal(wornIn(loadHistory(), '2026-11-01', 'night').praise, 3);
  assert.equal(addPraise(terra.id, '2026-11-01', 'night', 1), null, 'not one of that wear\'s bottles');
  // The calendar names both, and the log sheet's row says what it was layered with.
  const resolve = id => fragrances.find(f => f.id === id);
  const cell = { dateISO: '2026-11-01', future: false, day: null, night: history[0] };
  assert.match(calendarLabel(cell, resolve, '2026-11-02'), /: Liquid Brun with Rifaaqat at night$/);
  assert.match(calendarLabel({ ...cell, night: { ...history[0], with: 'gone' } }, resolve, '2026-11-02'), /Liquid Brun with a bottle from another list at night$/);
  const sheet = logSheetHTML({ dateISO: '2026-11-01', slot: 'night' }, { bottles: fragrances.slice(0, 3), worn: { day: null, night: { id: brun.id, f: brun, praise: 2, with: 'Rifaaqat' } }, lastWorn: new Map(), todayISO: '2026-11-02' });
  assert.match(text(sheet), /Liquid Brun Night · with Rifaaqat · 2 compliments/);
});

test('a bottle\'s own history takes in the wears it was layered in, and says so', () => {
  const history = [
    { id: brun.id, date: '2026-11-01', slot: 'night', with: rifaaqat.id, pick: brun.id, occasion: 'date' },
    { id: rifaaqat.id, date: '2026-10-28', slot: 'night', pick: terra.id, occasion: 'daily' },
    { id: terra.id, date: '2026-10-20', slot: 'night', with: rifaaqat.id },
    { id: cedrus.id, date: '2026-10-10', slot: 'day', with: rifaaqat.id },
  ];
  const nameOf = id => fragrances.find(f => f.id === id)?.name ?? null;
  const w = bottleWears(history, rifaaqat.id, '2026-11-02');
  assert.deepEqual([w.count, w.day, w.night], [4, 1, 3]);
  assert.deepEqual(w.layered, { wears: 3, with: [{ id: brun.id, wears: 1 }, { id: terra.id, wears: 1 }, { id: cedrus.id, wears: 1 }] });
  assert.equal(layeredLine(w, nameOf), '3 of them layered, most often with Liquid Brun.');
  assert.ok(wearLines(w, '2026-11-02', nameOf).includes('3 of them layered, most often with Liquid Brun.'));
  // Its newest wear is the layered one, which a compliment from its page goes to.
  assert.deepEqual(w.last, { date: '2026-11-01', slot: 'night', praise: 0 });
  // The first bottle's reads the same wear from its side.
  const b = bottleWears(history, brun.id, '2026-11-02');
  assert.deepEqual(b.layered, { wears: 1, with: [{ id: rifaaqat.id, wears: 1 }] });
  const once = text(yourWearsHTML({ owned: true, todayISO: '2026-11-02' }, b, nameOf));
  assert.match(once, /Worn once, yesterday at night, for a date, layered with Rifaaqat\.|Worn once, last night, for a date, layered with Rifaaqat\./);
  // Always the same partner, and a partner from another list goes unnamed.
  const always = bottleWears([history[0], { ...history[0], date: '2026-10-25' }], brun.id, '2026-11-02');
  assert.equal(layeredLine(always, nameOf), 'Always layered with Rifaaqat.');
  assert.equal(layeredLine(always, () => null), 'Always layered.');
  assert.equal(layeredLine(w, () => null), '3 of them layered.');
  assert.equal(layeredLine(bottleWears([history[1]], rifaaqat.id, '2026-11-02')), '');
  assert.equal(bottleWears(history, named('Jake').id, '2026-11-02'), null);
});

test('Copy for Claude and the export carry the partner, and old readers still read the wear', () => {
  const today = '2026-11-02';
  const history = [
    { id: brun.id, date: '2026-11-01', slot: 'night', with: rifaaqat.id },
    { id: terra.id, date: '2026-10-30', slot: 'day', occasion: 'office', with: cedrus.id },
    { id: named('Jake').id, date: '2026-09-01', slot: 'day', occasion: 'daily', with: named('Liam').id },
    { id: named('Sauvage').id, date: '2026-08-01', slot: 'day' },
  ];
  const token = journalToken(history, [], {}, { todayISO: today });
  const back = parseJournal(journalFromToken(token));
  assert.deepEqual(back.history.map(h => [h.id, h.date, h.slot, h.occasion, h.with]), [
    [brun.id, '2026-11-01', 'night', undefined, rifaaqat.id], [terra.id, '2026-10-30', 'day', 'office', cedrus.id],
    [named('Jake').id, '2026-09-01', 'day', 'daily', named('Liam').id], [named('Sauvage').id, '2026-08-01', 'day', undefined, undefined],
  ]);
  // A wear logged without a use stays one, partner or not; a plan reads the same rotation from the token as from the log.
  assert.equal(rotationPenalty(rifaaqat.id, back.history, today, 'night').penalty, rotationPenalty(rifaaqat.id, history, today, 'night').penalty);
  // Readers from before layered wears take a wear's first four fields: the bottle, when, and its use.
  const body = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  assert.deepEqual(body.w.map(e => e.length), [5, 5, 5, 4]);
  assert.deepEqual(body.w[0].slice(0, 4), [0, 1, 1, 0], 'no use: 0, before the partner');
  assert.equal(body.w[2][3], 'daily');
  // An older bottle's only wear was a layered one: the token keeps it, for both.
  const kept = parseJournal(journalFromToken(journalToken([...Array.from({ length: 12 }, (_, i) => ({ id: brun.id, date: shiftISO(today, -i), slot: 'day' })), { id: terra.id, date: '2026-09-01', slot: 'night', with: cedrus.id }], [], {}, { todayISO: today })));
  assert.ok(kept.history.some(h => h.id === terra.id && h.with === cedrus.id));
  // The export file, read as a journal and as a backup.
  const file = JSON.stringify(journalExport(history, null, []));
  assert.deepEqual(readJournal(file).history.map(h => h.with), [rifaaqat.id, cedrus.id, named('Liam').id, undefined]);
  const backup = readBackup(JSON.stringify({ ...JSON.parse(file), version: 2, history: [...history, { id: '7', date: '2026-07-01', slot: 'day', with: '7' }] }));
  assert.deepEqual(backup.history.map(h => h.with), [rifaaqat.id, cedrus.id, named('Liam').id, undefined, undefined]);
});

test('Wear this pair: the Layer pane logs both, shows it pressed, and Now says what it\'s layered with', t => {
  morning(t);
  const win = nowSlot().win;
  const route = parseRoute('#/wear/layer', { wear: wear.wear.panes.map(p => p.id) });
  state.base = state.route = route;
  const page = layer.renderLayer(null, route);
  const buttons = [...page.matchAll(/data-action="layer-wear" data-first="([^"]+)" data-second="([^"]+)"\s+data-date="([^"]+)" data-slot="([^"]+)" aria-pressed="(true|false)"/g)];
  assert.equal(buttons.length, layer.PAIRS_SHOWN);
  assert.ok(buttons.every(m => m[3] === win.dateISO && m[4] === win.slot && m[5] === 'false'));
  const [, first, second] = buttons[0];
  const said = [], drawn = [];
  const app = { keepingFocus(el, scope, draw) { draw(); }, render() { drawn.push('render'); }, announce(s) { said.push(s); } };
  const press = (data = {}) => layer.actions['layer-wear']({ dataset: { first, second, date: win.dateISO, slot: win.slot, ...data } }, app);
  press();
  const logged = wornIn(state.history, win.dateISO, win.slot);
  assert.deepEqual([logged.id, logged.with, logged.occasion, logged.pick], [first, second, 'daily', state.contexts[win.slot].pick.fragrance.id]);
  assert.ok(Number.isFinite(logged.wx.f), 'stamped with the window\'s weather');
  const name = id => fragrances.find(f => f.id === id).name;
  assert.equal(said.at(-1), `Wearing ${name(first)} with ${name(second)} today.`);
  assert.ok(layer.wearingPair(logged, second, first), 'whichever way round it\'s asked');
  // Drawn again, its button is pressed, and only its.
  computeToday();
  const after = layer.renderLayer(null, route);
  const pressed = [...after.matchAll(/data-first="([^"]+)" data-second="([^"]+)"\s+data-date="[^"]+" data-slot="[^"]+" aria-pressed="true"/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(pressed, [[first, second]]);
  assert.match(after, /aria-pressed="true">.*?<span>Wearing<span class="visually-hidden">: /s);
  // The window's wear is the bottle that went on first, and its partner counts as worn too.
  assert.equal(wornId(win), first);
  assert.deepEqual([wearInfo(first).last, wearInfo(second).last], [win.dateISO, win.dateISO]);
  // Now's card is the worn bottle's, and names the one layered with it.
  const now = wear.wear.panes.find(p => p.id === 'now').render({ }, parseRoute('#/wear/now', { wear: ['now'] }));
  assert.match(now, new RegExp(`<p class="pick-layered">.*Layered with <button class="link-btn" data-action="open" data-ctx="${win.slot}" data-id="${second}">[^<]+</button>: \\d sprays? of this first, then \\d of it on top</span>`, 's'));
  assert.doesNotMatch(now, /class="spray-hint"/, 'the card\'s own count is for the bottle alone');
  // The same two again clear it; a button for a window that has ended logs nothing.
  press();
  assert.equal(wornIn(state.history, win.dateISO, win.slot), null);
  assert.equal(said.at(-1), 'Nothing logged for today now.');
  press({ date: '2026-11-01' });
  assert.equal(loadHistory().length, 0);
  // With an occasion chosen, the wear is logged for it.
  state.base = state.route = parseRoute('#/wear/layer?for=office', { wear: wear.wear.panes.map(p => p.id) });
  press();
  assert.equal(wornIn(state.history, win.dateISO, win.slot).occasion, 'office');
  // A window that can't take a wear draws no button (a pair for any weather, before the forecast).
  assert.doesNotMatch(layer.pairsHTML(bestPairs(fragrances, 2), { count: 27 }), /layer-wear/);
});

test('a pair worn in a window planned for an occasion is logged for it, as Wear this logs it', t => {
  morning(t);
  const win = nowSlot().win;
  const panes = { wear: wear.wear.panes.map(p => p.id) };
  state.base = state.route = parseRoute('#/wear/layer', panes);
  const app = { keepingFocus(el, scope, draw) { draw(); }, render() {}, announce() {} };
  const press = () => {
    const [, first, second] = layer.renderLayer(null, state.route).match(/data-action="layer-wear" data-first="([^"]+)" data-second="([^"]+)"/);
    layer.actions['layer-wear']({ dataset: { first, second, date: win.dateISO, slot: win.slot } }, app);
    return wornIn(state.history, win.dateISO, win.slot);
  };
  // Today is planned for the office: a pair worn then was worn for it.
  state.events = [{ dateISO: win.dateISO, slot: win.slot, occasion: 'office' }];
  computeToday();
  assert.equal(nowSlot().win.occasion.id, 'office');
  assert.equal(press().occasion, 'office');
  press();
  assert.equal(wornIn(state.history, win.dateISO, win.slot), null, 'the same two again clear it');
  // Dressing for something else says so itself.
  state.base = state.route = parseRoute('#/wear/layer?for=outdoors', panes);
  assert.equal(press().occasion, 'outdoors');
});

test('Worn lists the pairs worn together, most worn first, each opening the Layer pane on its two', () => {
  const history = [
    { id: brun.id, date: '2026-11-01', slot: 'night', with: rifaaqat.id },
    { id: rifaaqat.id, date: '2026-10-25', slot: 'night', with: brun.id },
    { id: brun.id, date: '2026-10-20', slot: 'night', with: rifaaqat.id },
    { id: terra.id, date: '2026-10-30', slot: 'day', with: cedrus.id },
    { id: cedrus.id, date: '2026-10-29', slot: 'day' },
    { id: terra.id, date: '2026-08-01', slot: 'day', with: 'gone' },
  ];
  // The same two are one pair whichever went on first, named by the one that usually did.
  assert.deepEqual(pairStats(history, '2026-11-02', 30), [
    { ids: [brun.id, rifaaqat.id], wears: 3, latest: '2026-11-01' }, { ids: [terra.id, cedrus.id], wears: 1, latest: '2026-10-30' },
  ]);
  assert.equal(pairStats(history, '2026-11-02').length, 3, 'the whole log');
  assert.deepEqual(pairStats(history.filter(h => !h.with), '2026-11-02'), []);
  const resolve = id => fragrances.find(f => f.id === id);
  const today = '2026-11-02';
  const data = { stats: journalStats(history, today), calendar: journalCalendar(history, today, 5), dusty: [], todayISO: today, pairs: pairStats(history, today) };
  const html = wornHTML(data, resolve);
  const section = html.slice(html.indexOf('worn-pairs-title'), html.indexOf('Gathering dust'));
  assert.match(section, /<h3 id="worn-pairs-title">Worn together<\/h3>/);
  // A pair with a bottle from another list isn't listed.
  assert.deepEqual([...section.matchAll(/<a href="([^"]+)">/g)].map(m => m[1]), [`#/wear/layer?pair=${brun.id},${rifaaqat.id}`, `#/wear/layer?pair=${terra.id},${cedrus.id}`]);
  assert.match(text(section), /Liquid Brun \+ Rifaaqat Last yesterday 3× worn together/);
  assert.doesNotMatch(wornHTML({ ...data, pairs: [] }, resolve), /worn-pairs-title/);
});
