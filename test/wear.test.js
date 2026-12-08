import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packTrip, withEvents } from '../src/pack.js';
import { rank, PLAN_MARGIN, eventPhrase } from '../src/engine.js';
import { OCCASIONS, occasionById } from '../src/occasions.js';
import { sprayGuide } from '../src/spray.js';
import { setSkin, loadSkin, loadAsked, markAsked } from '../src/skin.js';
import { planTies, rankedTies, whenOf, TIE_OCCASIONS, TIE_POINTS } from '../src/contrast.js';
import { summarize, week, windowOn, wxAt } from '../src/weather.js';
import { renderScene } from '../src/scene.js';
import { shiftISO, toggleWear, wornIn, loadHistory, wearStamp } from '../src/history.js';
import * as wear from '../src/views/wear.js';
import * as wardrobe from '../src/views/wardrobe.js';
import * as trip from '../src/views/wear/trip.js';
import * as when from '../src/views/wear/when.js';
import { placeSheetHTML, datePillHTML } from '../src/views/wear/pickers.js';
import { wxIconFor } from '../src/ui/components.js';
import { esc, cap, shortDate, matchPct } from '../src/ui.js';
import * as app from '../src/app/state.js';
import { bottleModel } from '../src/views/bottle.js';
import { syntheticForecast } from './fixtures.js';

// A stand-in for the browser's localStorage, fresh for each test.
let store;
beforeEach(() => {
  store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
});

const { fragrances } = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url)));
for (const f of fragrances) f.id = String(f.id);
// A bottle whose name and brand try to break out of the markup.
const EVIL = '<img src=x onerror="alert(1)">Rose & Oud\'s';
const evil = { ...fragrances[0], id: 'my:1"><b>', name: EVIL, brand: EVIL };
const bottles = [evil, ...fragrances.slice(1)];

const forecast = syntheticForecast(7);
const nowMs = Date.parse('2026-09-28T16:00:00Z'); // noon, local
const wx = summarize(forecast, nowMs);
const today = wx.todayISO;

function clean(html, what) {
  assert.ok(!/\bundefined\b|\bNaN\b|\[object Object\]/.test(html), `${what} renders undefined, NaN or an object`);
  assert.ok(!html.includes(EVIL) && !html.includes('onerror="alert'), `${what} lets a bottle name through unescaped`);
  return html;
}

// Ten days in a place called EVIL, the last six past the forecast, with a
// formal night on the third.
const windows = week(forecast, nowMs).flatMap(d => [d.day, d.night].filter(Boolean));
const extra = Array.from({ length: 6 }, (_, i) => shiftISO(windows.at(-1).dateISO, i + 1))
  .flatMap(d => ['day', 'night'].map(slot => ({ ...windows.find(w => w.slot === slot), dateISO: d, date: new Date(`${d}T12:00:00`), label: d, typical: true, samples: 21 })));
const tripWindows = [...windows, ...extra];
const third = shiftISO(today, 2);
const saved = {
  place: { name: EVIL, region: EVIL, lat: 51.5, lon: -0.13 },
  fromISO: tripWindows[0].dateISO,
  toISO: tripWindows.at(-1).dateISO,
  events: [{ dateISO: third, slot: 'night', occasion: 'formal' }],
  max: 3,
  windows: tripWindows,
  fetchedAt: nowMs,
};
const packed = packTrip(bottles, withEvents(tripWindows, [{ dateISO: third, slot: 'night', occasion: occasionById('formal') }]), { max: 3 });

test('the trip, event and pick templates render clean: no undefined or NaN, names escaped', () => {
  const ranked = rank(bottles, wx.day, 'day', { history: [], todayISO: today });
  const entry = { ...ranked.find(r => r.fragrance === evil), nudged: true };
  entry.parts = { ...entry.parts, idle: 34 };
  const plan = (p, slot) => p && { ...p, pick: { ...entry, tier: 'S' }, ctx: `w:${p.dateISO}:${slot}`, worn: slot === 'night' };
  const renders = {
    form: trip.tripFormHTML({ place: saved.place, fromISO: saved.fromISO, toISO: saved.toISO, events: saved.events, max: 3 }, { today, error: EVIL, adding: { dateISO: third, slot: 'night', occasion: 'date' }, editing: true, packed: true }),
    formEmpty: trip.tripFormHTML({ place: null, fromISO: '', toISO: '', events: [], max: 3 }, { today, busy: true }),
    summary: trip.tripSummaryHTML(saved, { today, note: EVIL, updating: true }),
    pack: trip.tripPackHTML(packed, saved, { canShare: true }),
    plan: trip.tripPlanHTML(packed, { today }),
    place: placeSheetHTML({ for: 'trip', query: EVIL, error: EVIL, results: [{ name: EVIL, region: EVIL }] }, [{ name: EVIL, region: EVIL }], { name: EVIL }),
    placeRecent: placeSheetHTML({ for: 'occ' }, [{ name: EVIL, region: EVIL }], null),
    date: datePillHTML({ field: 'x', value: today, min: today, max: today, text: EVIL, label: EVIL }),
    whenBar: when.whenBarHTML({ dateISO: third, place: saved.place, home: { name: EVIL }, today, slot: 'night', wx }),
    whenBarToday: when.whenBarHTML({ home: { name: EVIL }, today, slot: 'day', wx }),
    pick: wear.pickHTML(entry, 'day', null, { spray: sprayGuide(evil, wx.day) }),
    pickFull: wear.pickHTML(entry, 'occ', null, { full: true, kicker: 'Best for formal wear' }),
    nextWindow: wear.nextWindowHTML({ win: wx.night, pick: entry }, null, 12),
    week: wear.weekHTML(week(forecast, nowMs).map(d => ({ ...d, day: plan(d.day, 'day'), night: plan(d.night, 'night') }))),
    slotHead: wear.slotHeadHTML({ ...wx.night, typical: true }, -1, { id: 'x', thumb: true, title: when.occasionTitle(occasionById('formal'), wx.night, { today, place: saved.place }) }),
  };
  for (const [what, html] of Object.entries(renders)) clean(html, what);
  assert.match(renders.pick, /<p class="nudge">.*Not worn in 34 days/s, 'a nudged pick says why in its own line');
  // Wearing the pick: a compliment on the wear is one tap, with its count and Undo once it has one.
  const worn = { id: evil.id, date: today, slot: 'day' };
  const asking = clean(wear.pickPraiseHTML(evil, worn), 'a compliment to note');
  assert.match(asking, new RegExp(`data-action="praise" data-id="[^"]+" data-date="${today}" data-slot="day" data-by="1">Got a compliment\\?<span class="visually-hidden"> on `));
  assert.ok(!asking.includes('data-by="-1"') && !/\d compliment/.test(asking));
  const noted = clean(wear.pickPraiseHTML(evil, { ...worn, praise: 2 }), 'compliments noted');
  assert.match(noted, /<span>2 compliments<\/span>\s*<button class="link-btn"[^>]*data-by="1">Add another<span/);
  assert.match(noted, /data-by="-1">Undo<span class="visually-hidden"> a compliment on /);
  assert.match(wear.pickPraiseHTML(evil, { ...worn, praise: 9 }), /data-by="1" disabled>/);
  const wearing = wear.pickHTML(entry, 'day', evil.id, { praise: asking, ask: '<p class="ask">?</p>' });
  assert.ok(wearing.indexOf('class="pick-actions"') < wearing.indexOf('class="pick-praise"') && wearing.indexOf('class="pick-praise"') < wearing.indexOf('class="ask"'), 'under Wearing, over a question');
  assert.ok(!renders.pick.includes('pick-praise'), 'nothing until he’s wearing it');
  assert.equal((renders.pick.match(/Not worn in 34 days/g) ?? []).length, 1, 'not again among the reasons');
  assert.match(renders.pick, /data-action="spray-open"[^>]*>.*\d spray/s, 'the spray line opens the spray section');
  assert.match(renders.week, /wk-nudge/, 'the week marks a nudged pick');
  assert.match(renders.week, /class="wk-short">34 days</, 'in a word or two on the board');
  assert.match(renders.week, /class="wk-legend"/, 'and the note says what the clock means');
  assert.ok(!wear.weekHTML(week(forecast, nowMs).map(d => ({ ...d, day: null, night: null }))).includes('wk-legend'), 'only when a pick has it');
  assert.match(renders.slotHead, /Typical weather/);
  assert.match(renders.plan, /≈/, 'typical weather is marked in the plan');
  assert.match(renders.plan, /Open a bottle to see why\./, 'not Tap: a mouse opens it too');
  assert.ok(!/\bTap\b/.test(renders.plan + renders.week));
  assert.match(renders.pack, /data-action="trip-copy"/);
  assert.match(renders.pack, /data-action="trip-share"/);
  // Each bottle worn says how much to decant for its windows, under what it's worn for.
  for (const b of packed.bottles) {
    const decant = trip.decantOf(b.record, packed.plan);
    assert.ok(decant?.sprays >= packed.plan.filter(p => p.pick === b.record).length, b.record.name);
    assert.ok(renders.pack.includes(`<span>${decant.text}</span></p>`), decant.text);
  }
  assert.equal((renders.pack.match(/<p class="trip-decant">/g) ?? []).length, packed.bottles.length, 'one line a bag, so the bags keep their rows');
  assert.match(trip.tripPackHTML({ ...packed, plan: [] }, saved), /<p class="trip-decant"><\/p>/, 'empty for a spare');
  assert.equal(trip.decantOf(packed.bottles[0].record, []), null);
  assert.ok(!trip.tripPackHTML(packed, saved).includes('data-action="trip-share"'), 'Share only where the browser can');
});

test('a bottle worn on every window of the trip is named by the slot packTrip says, as its text does', () => {
  const [a, b] = fragrances;
  const notice = slot => trip.tripPackHTML({ ...packed, variety: { add: b, everyDay: [a], slot } }, saved);
  assert.match(notice('night'), /is worn every night\. Pack <b>[^<]+<\/b> too and each gets a night off/);
  assert.match(notice('day'), /is worn every day\. Pack .* a day off/);
  assert.match(notice(null), /every day, by day or night\. .* a break/);
});

test('a window nothing packed suits names the bottle packTrip does, and says when you rate it low', () => {
  const [a, b] = fragrances, [w] = tripWindows;
  const notice = best => trip.tripPackHTML({ ...packed, uncovered: [{ window: w, occasion: null, best, score: 0.8 }] }, saved);
  const named = f => esc(f.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(notice(a), new RegExp(`Not quite covered\\.</b> [^<]+: <b>${named(a)}</b> would suit it better\\.</p>`));
  assert.match(notice({ ...b, personal: { rating: 1 } }), new RegExp(`<b>${named(b)}</b> would suit it better, though you rate it\u00a01★\\.</p>`));
  assert.match(notice({ ...b, personal: { rating: 3 } }), new RegExp(`<b>${named(b)}</b> would suit it better\\.</p>`));
});

test('the empty trip explains itself in one sentence, and never promises a count packTrip doesn’t keep', () => {
  const html = trip.tripFormHTML({ place: null, fromISO: today, toISO: shiftISO(today, 3), events: [], max: 3 }, { today });
  assert.match(html, /<p>Pick a place and dates, and get the fewest bottles that cover every day and night there\.<\/p>/);
  assert.ok(!/two to four/.test(html));
  assert.match(html, /data-action="trip-max" data-value="3" aria-pressed="true"/, 'three by default, as packTrip');
  assert.match(html, /type="date"[^>]*data-field="trip-from"[^>]*min="2026-09-28"/, 'the trip starts today or later');
});

test('a trip is kept on the device and read back whole', () => {
  assert.equal(trip.loadTrip(), null, 'none yet');
  trip.saveTrip(saved);
  const back = trip.loadTrip();
  assert.equal(back.place.name, EVIL);
  assert.equal(back.windows.length, tripWindows.length);
  assert.ok(back.windows.every(w => w.date instanceof Date && !Number.isNaN(+w.date)), 'each window’s date comes back a Date');
  assert.deepEqual(back.events, saved.events);
  assert.ok(back.windows.some(w => w.typical));
  // It packs again from what was saved, as the pane does after a reload.
  const again = packTrip(bottles, withEvents(back.windows, back.events.map(e => ({ ...e, occasion: occasionById(e.occasion) }))), { max: back.max });
  assert.deepEqual(again.bottles.map(b => b.record.id), packed.bottles.map(b => b.record.id));
  // Damaged or foreign data reads as no trip, and stray events drop out.
  localStorage.setItem('scentcast.trip', '{not json');
  assert.equal(trip.loadTrip(), null);
  localStorage.setItem('scentcast.trip', JSON.stringify({ ...saved, place: { name: 'x' } }));
  assert.equal(trip.loadTrip(), null);
  localStorage.setItem('scentcast.trip', JSON.stringify({ ...saved, max: 9, events: [...saved.events, { dateISO: third, slot: 'noon', occasion: 'formal' }, { dateISO: third, slot: 'day', occasion: 'gala' }] }));
  assert.equal(trip.loadTrip().max, 3);
  assert.equal(trip.loadTrip().events.length, 1);
  // A window packTrip can't rank drops out, so the pane never crashes on it;
  // with none left, or no time it was fetched, there's no trip.
  const noon = { dateISO: third, feelsF: 60, slot: 'noon' };
  localStorage.setItem('scentcast.trip', JSON.stringify({ ...saved, windows: [...tripWindows, noon] }));
  const kept = trip.loadTrip();
  assert.equal(kept.windows.length, tripWindows.length);
  assert.doesNotThrow(() => packTrip(bottles, kept.windows, { max: kept.max }));
  for (const bad of [{ windows: [noon] }, { windows: [] }, { fetchedAt: 0 }, { fetchedAt: 'x' }]) {
    localStorage.setItem('scentcast.trip', JSON.stringify({ ...saved, ...bad }));
    assert.equal(trip.loadTrip(), null, JSON.stringify(bad));
  }
});

test('a trip whose weather couldn’t refresh says the day it was saved on this device, not in UTC', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    // 8:30 pm in New York, already the next day in UTC.
    assert.match(trip.staleNote(Date.parse('2026-10-14T20:30:00-04:00')), /uses what was saved Oct 14\.$/);
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});

test('a trip’s dates are checked in plain words', () => {
  const ok = { place: saved.place, fromISO: today, toISO: shiftISO(today, 4) };
  assert.equal(trip.checkTrip(ok, today), '');
  assert.match(trip.checkTrip({ ...ok, place: null }, today), /Choose where/);
  assert.match(trip.checkTrip({ ...ok, fromISO: shiftISO(today, -1) }, today), /passed/);
  assert.match(trip.checkTrip({ ...ok, toISO: shiftISO(today, -1), fromISO: today }, today), /ends before it starts/);
  assert.match(trip.checkTrip({ ...ok, toISO: shiftISO(today, trip.MAX_TRIP_DAYS) }, today), /up to 31 days/);
  assert.match(trip.checkTrip({ ...ok, fromISO: shiftISO(today, 360), toISO: shiftISO(today, 370) }, today), /within a year/);
});

test('the packing list says what to pack and what to wear each day', () => {
  const text = trip.packingText(packed, saved);
  const lines = text.split('\n');
  assert.equal(lines[0], `Packing for ${EVIL}, ${trip.datesText(saved.fromISO, saved.toISO)}`);
  // Each bottle's line says its feel after its brand, to tell the decants apart by.
  for (const b of packed.bottles) assert.match(text, new RegExp(`^${b.record.name.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&')} \\(${b.record.brand.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&')}(, [a-z ,]+)?\\): `, 'm'), b.record.name);
  assert.match(text, /\(.*, (sweet|warm|fresh|woody|spicy|bright|floral|fruity|dark|musky|powdery|creamy|green|aromatic)[a-z ,]*\): /, 'a feel is said');
  // …and how much of each to decant: "…: every day; decant 5 ml, about 30 sprays".
  for (const b of packed.bottles) assert.match(lines.find(l => l.startsWith(`${b.record.name} (`)), /; (decant \d+ ml, about \d+ sprays?|take the bottle: about \d+ sprays?)$/, b.record.name);
  assert.equal(lines.filter(l => /^\w{3}, \w{3} \d+: /.test(l)).length, new Set(tripWindows.map(w => w.dateISO)).size, 'a line a day');
  const formal = packed.plan.find(p => p.occasion);
  assert.ok(lines.includes(`${trip.windowName(third, 'day').split(',')[0]}, ${trip.datesText(third, third)}: ${packed.plan.find(p => p.window.dateISO === third && p.window.slot === 'day').pick.name} by day; formal at night: ${formal.pick.name}`), 'the event names itself, then its bottle');
  assert.match(text, /formal wear on [A-Z][a-z]{2}\b/, 'weekdays keep their capitals');
  assert.ok(!/\(formal\)|\bon (mon|tue|wed|thu|fri|sat|sun)\b/.test(text), text);
  assert.match(text, /Typical weather from/, 'and where the forecast ends');
  // Roles read as words.
  const roles = packed.bottles.map(b => trip.roleOf(b.record, packed.plan));
  assert.ok(roles.every(r => /^(Every|\d|A spare|Formal)/.test(r) && !/undefined/.test(r)), roles.join(' / '));
  assert.ok(roles.some(r => /formal wear on \w{3}/.test(r)), roles.join(' / '));
  assert.equal(trip.datesText('2026-10-16', '2026-10-19'), 'Oct 16–19');
  assert.equal(trip.datesText('2026-10-30', '2026-11-02'), 'Oct 30 – Nov 2');
});

test('a trip under way keeps its start: events and the end can still change', () => {
  const started = { ...saved, fromISO: shiftISO(today, -2), toISO: shiftISO(today, 3) };
  const draft = { place: started.place, fromISO: started.fromISO, toISO: started.toISO, events: [], max: 3 };
  assert.equal(trip.checkTrip(draft, today, started), '', 'its own start has passed, and that’s fine');
  assert.equal(trip.checkTrip({ ...draft, toISO: shiftISO(today, 6) }, today, started), '', 'a longer stay');
  assert.match(trip.checkTrip({ ...draft, fromISO: shiftISO(today, -1) }, today, started), /starts on a date that has passed/, 'a new start can’t be in the past');
  assert.match(trip.checkTrip({ ...draft, toISO: shiftISO(today, -1) }, today, started), /ends on a date that has passed/);
  // The form: the start may stay where it was; events go on days to come.
  const html = trip.tripFormHTML(draft, { today, adding: { dateISO: today, slot: 'night', occasion: 'date' }, editing: true, packed: true, startedOn: started.fromISO });
  assert.match(html, new RegExp(`data-field="trip-from"[^>]*min="${started.fromISO}"`));
  assert.match(html, new RegExp(`data-field="trip-to"[^>]*min="${today}"`));
  const days = [...html.matchAll(/<option value="(\d{4}-\d{2}-\d{2})"/g)].map(m => m[1]);
  assert.deepEqual(days, Array.from({ length: 4 }, (_, i) => shiftISO(today, i)), 'the event’s day: today on');
  // Whose weather: the days gone by don't count, and typical weather starts
  // after the last forecast window.
  const w = (dateISO, typical = false) => ({ dateISO, slot: 'day', typical });
  const past = [w(shiftISO(today, -2), true), w(shiftISO(today, -1), true), w(today), w(shiftISO(today, 1)), w(shiftISO(today, 2), true)];
  assert.deepEqual(trip.weatherOf(past, today), { all: false, some: true, from: shiftISO(today, 2) });
  assert.deepEqual(trip.weatherOf(past.slice(0, 4), today), { all: false, some: false, from: null });
  assert.deepEqual(trip.weatherOf([w(today, true), w(shiftISO(today, 1)), w(shiftISO(today, 2))], today), { all: false, some: false, from: null }, 'today’s daytime gone from the forecast isn’t “typical from today”');
  assert.equal(trip.weatherOf([w(today, true), w(shiftISO(today, 1), true)], today).all, true);
  const summary = trip.tripSummaryHTML({ ...started, windows: past }, { today });
  assert.match(summary, new RegExp(`typical weather from ${trip.datesText(shiftISO(today, 2), shiftISO(today, 2))}\\.`));
});

test('a trip under way updates from the form: the open event is added, the days gone keep their weather, and a date changed mid-fetch isn’t saved', async t => {
  // The pane's handlers with no page: the shell's calls do nothing, and the
  // weather comes from the synthetic forecast a moment later. Noon there, so
  // tonight can still be worn.
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  const { state } = app;
  const live = syntheticForecast(10, { start: new Date(Date.now() - 4 * 3600e3 - 86_400_000).toISOString().slice(0, 10) });
  state.forecast = live;
  state.wx = summarize(live);
  const today = state.wx.todayISO;
  state.demo = { fetched: today, fragrances };
  Object.assign(state, { shared: null, active: 'demo', route: { dest: 'wear', pane: 'trip' } });
  const realFetch = globalThis.fetch, realDoc = globalThis.document;
  const asked = [];
  globalThis.fetch = async url => {
    const u = new URL(String(url));
    asked.push(u);
    await new Promise(r => setTimeout(r, 20));
    const body = u.hostname.startsWith('archive')
      ? syntheticForecast(Math.round((Date.parse(u.searchParams.get('end_date')) - Date.parse(u.searchParams.get('start_date'))) / 864e5) + 1, { start: u.searchParams.get('start_date') })
      : live;
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  };
  globalThis.document = { querySelector: () => null, getElementById: () => null, activeElement: null };
  const ui = { renderPage() {}, refocus() { return false; }, inSight() { return true; }, keepingFocus(el, scope, f) { f(); } };
  try {
    // Started two days ago; those days' weather is marked to tell it apart.
    const past = [-2, -1].flatMap(d => ['day', 'night'].map(slot => ({ ...wx[slot], slot, dateISO: shiftISO(today, d), label: 'x', feelsF: 40 })));
    trip.saveTrip({ place: { name: 'Lisbon', region: '', lat: 38.7, lon: -9.1 }, fromISO: shiftISO(today, -2), toISO: shiftISO(today, 2), events: [], max: 3, windows: [...past, ...windows.filter(w => w.dateISO >= today).slice(0, 6)], fetchedAt: Date.now() });
    trip.actions['trip-edit'](null, ui);
    trip.actions['trip-ev-add'](null, ui); // filled in (formal, the first night to come) but never Added
    trip.changes['trip-to']({ value: shiftISO(today, 4) }, ui);
    const packing = trip.forms['trip-pack'](null, ui);
    trip.changes['trip-to']({ value: shiftISO(today, 9) }, ui); // while the weather loads
    await packing;
    const back = trip.loadTrip();
    assert.equal(back.fromISO, shiftISO(today, -2), 'the start stays');
    assert.equal(back.toISO, shiftISO(today, 4), 'the dates asked for, not the ones picked meanwhile');
    assert.equal(back.windows.at(-1).dateISO, shiftISO(today, 4), 'and weather for those dates');
    assert.deepEqual(back.events, [{ dateISO: today, slot: 'night', occasion: 'formal' }], 'the open event, on the first night still to come');
    assert.deepEqual(back.windows.filter(w => w.dateISO < today).map(w => w.feelsF), [40, 40, 40, 40], 'the days gone keep the weather saved for them');
    assert.ok(asked.every(u => !u.hostname.startsWith('archive') || u.searchParams.get('start_date') >= today), 'nothing fetched for them');
    // An event on the same trip: no fetch at all.
    asked.length = 0;
    trip.actions['trip-edit'](null, ui);
    trip.actions['trip-ev-add'](null, ui);
    trip.changes['trip-ev-date']({ value: shiftISO(today, 1) });
    trip.changes['trip-ev-occ']({ value: 'date' }, ui);
    await trip.forms['trip-pack'](null, ui);
    assert.equal(asked.length, 0);
    assert.deepEqual(trip.loadTrip().events.map(e => `${e.dateISO} ${e.slot} ${e.occasion}`), [`${today} night formal`, `${shiftISO(today, 1)} night date`]);
    // Its plan's lists are in Lisbon: a wear logged from tonight's is Lisbon's.
    trip.renderTrip();
    const tonight = state.contexts[`trip:${today}:night`];
    assert.equal(tonight.place.name, 'Lisbon');
    state.history = [];
    wear.actions.wear({ dataset: { ctx: `trip:${today}:night`, id: tonight.ranked[0].fragrance.id } }, { keepingFocus() {} });
    assert.deepEqual([state.history[0].lat, state.history[0].lon, state.history[0].occasion], [38.7, -9.1, 'formal']);
    // A new event's Day or Night follows the occasion picked (an interview by
    // day), until he picks one himself, and never onto a window that's taken.
    const said = [];
    const app = { ...ui, announce: text => said.push(text) };
    const shown = () => /data-action="trip-ev-slot" data-value="(day|night)" aria-pressed="true"/.exec(trip.renderTrip())?.[1];
    const after = shiftISO(today, 2);
    trip.actions['trip-edit'](null, app);
    trip.actions['trip-ev-add'](null, app);
    trip.changes['trip-ev-date']({ value: after });
    assert.equal(shown(), 'night', 'a new event starts on formal wear, at night');
    trip.changes['trip-ev-occ']({ value: 'interview' }, app);
    assert.equal(shown(), 'day');
    assert.deepEqual(said, ['Day chosen, the usual for an interview.']);
    trip.changes['trip-ev-occ']({ value: 'bedtime' }, app);
    assert.equal(shown(), 'night', 'and back for a night occasion');
    trip.changes['trip-ev-occ']({ value: 'date' }, app);
    assert.equal(said.length, 2, 'nothing to say when the slot stands');
    trip.actions['trip-ev-slot']({ dataset: { value: 'day' } }, app);
    trip.changes['trip-ev-occ']({ value: 'nightout' }, app);
    assert.equal(shown(), 'day', 'a slot he picked himself stays');
    trip.changes['trip-ev-occ']({ value: 'interview' }, app);
    trip.actions['trip-ev-save'](null, app);
    trip.actions['trip-ev-add'](null, app);
    trip.changes['trip-ev-date']({ value: after });
    trip.changes['trip-ev-occ']({ value: 'gym' }, app);
    assert.equal(shown(), 'night', 'the day there holds the interview, which adding would replace');
    assert.equal(said.length, 2);
    trip.actions['trip-ev-cancel'](null, app);
    await trip.forms['trip-pack'](null, app);
    assert.deepEqual(trip.loadTrip().events.map(e => `${e.dateISO} ${e.slot} ${e.occasion}`), [`${today} night formal`, `${shiftISO(today, 1)} night date`, `${after} day interview`]);
  } finally {
    state.history = [];
    globalThis.fetch = realFetch;
    globalThis.document = realDoc;
    state.route = null;
  }
});

test('the week board promises no repeats only when there are none, and says rain in words', () => {
  const days = week(forecast, nowMs);
  const one = bottles[1];
  const pickOf = (f, ctx) => ({ pick: { fragrance: f, parts: {}, reasons: [] }, ctx, worn: false });
  // Each window its own bottle, as the planner does with enough of them.
  let i = 1;
  const varied = days.map(d => ({ ...d, day: d.day && pickOf(bottles[i++], 'a'), night: d.night && pickOf(bottles[i++], 'b') }));
  assert.match(wear.weekHTML(varied), /<p>Planned by how each day and night will feel, so nothing repeats back to back\.<\/p>/);
  // A list of one: the same bottle every window.
  const same = days.map(d => ({ ...d, day: d.day && pickOf(one, 'a'), night: d.night && pickOf(one, 'b') }));
  const html = wear.weekHTML(same);
  assert.ok(!/repeats/.test(html), 'a list of one can’t keep that promise');
  assert.match(html, /<p>Planned by how each day and night will feel\.<\/p>/);
  // Rain: the chance and the word, the whole phrase for screen readers.
  const wet = wear.weekHTML(varied.map((d, n) => ({ ...d, pop: n === 1 ? 87 : 10 })));
  assert.match(wet, /<span class="wk-pop">87%<span class="visually-hidden"> chance of<\/span> rain<\/span>/);
  assert.equal((wet.match(/% rain|chance of/g) ?? []).length, 1, 'only on the rainy day');
});

test('each of the Week’s picks says how its window feels, what the plan picked for, beside the day’s high and low', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast: live, wx: summarize(live), loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], occasionSlot: null });
  const days = app.computeWeek();
  const board = clean(wear.weekHTML(days), 'week');
  const slots = days.flatMap(d => [d.day, d.night]).filter(Boolean);
  assert.ok(slots.length > 7);
  for (const p of slots) {
    const cell = wear.weekPick(p, p.win.slot, 'Friday');
    const feels = `${Math.round(p.win.feelsF)}°`;
    assert.ok(cell.includes(`<span class="wk-feels">${feels}</span>`), `${p.win.dateISO} ${p.win.slot}: its window's ${feels}`);
    assert.match(cell, new RegExp(`aria-label="Friday (daytime|night): [^"]+, feels ${feels}`), 'said after the name, as Trip says it');
  }
  // The day's air high and low stay in the date column.
  for (const d of days) assert.ok(board.includes(`<b>${Math.round(d.hiF)}°</b><small>${Math.round(d.loF)}°</small>`));
  assert.match(board, /Planned by how each day and night will feel/);
  // A window without a reading (a pick handed in bare) shows none.
  const bare = wear.weekPick({ ...slots[0], win: undefined }, 'day', 'Friday');
  assert.ok(!bare.includes('wk-feels') && !bare.includes('feels'));
});

test('the Week counts a window’s equals under its pick, “+2 as good” in a row and the columns alike, and names them in its tooltip and label', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast: live, wx: summarize(live), loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], occasionSlot: null });
  const days = app.computeWeek();
  const slots = days.flatMap(d => [d.day, d.night]).filter(Boolean);
  // The plan's own ties, as Now finds them.
  const windows = slots.map(p => ({ win: p.win, ranked: p.ranked, pick: p.pick }));
  assert.deepEqual(slots.map(p => p.ties.map(t => t.entry.fragrance.id)), planTies(windows).map(ts => ts.map(t => t.entry.fragrance.id)));
  const one = slots.find(p => p.ties.length === 1), two = slots.find(p => p.ties.length === 2);
  assert.ok(one && two, 'the fixture’s week has both');
  // The board can't link them, so the pick's page leads its shelf with them, wherever they rank;
  // another bottle's page keeps the list's order.
  const shelf = (id, ctx) => bottleModel({ dest: 'bottle', arg: id, query: { ctx } }).alts.map(r => r.fragrance.id);
  for (const p of [one, two]) {
    const names = p.ties.map(t => t.entry.fragrance.id);
    assert.deepEqual(shelf(p.pick.fragrance.id, p.ctx).slice(0, names.length), names);
    assert.equal(new Set(shelf(p.pick.fragrance.id, p.ctx)).size, 4);
  }
  const other = two.ranked.find(r => r !== two.pick && !two.ties.some(t => t.entry === r));
  assert.deepEqual(shelf(other.fragrance.id, two.ctx), two.ranked.filter(r => r !== other).slice(0, 4).map(r => r.fragrance.id));
  const cell = p => clean(wear.weekPick(p, p.win.slot, 'Friday'), 'week pick');
  const [first, second] = two.ties.map(t => t.entry.fragrance.name);
  // One wording for both layouts: a name kept four letters in the columns.
  assert.match(cell(two), /<small class="wk-mark wk-tie">.*<span>\+2 as good<\/span><\/small>/s);
  assert.match(cell(one), /<small class="wk-mark wk-tie">.*<span>\+1 as good<\/span><\/small>/s);
  assert.ok(!/wk-long|wk-short/.test(cell(two).match(/<small class="wk-mark wk-tie">.*<\/small>/s)[0]), 'no wording for one layout only');
  // A column holds the 64px it takes only without its glyph (it was "+2 as go…" at every width).
  const css = readFileSync(new URL('../src/css/wear.css', import.meta.url), 'utf8');
  const columns = [...css.matchAll(/@container page \(min-width: 700px\) \{([\s\S]*?)\n\}/g)].map(m => m[1]).find(b => b.includes('.wk-list'));
  assert.match(columns, /\.wk-tie svg \{ display: none; \}/);
  // So does a 320px phone's row beside the window's feels-like (71px), where the marks take the columns' words.
  const narrow = css.match(/@media \(max-width: 374px\) \{([\s\S]*?)\n\}/)[1];
  assert.ok(narrow.includes('.wk-pick {') && narrow.includes('.wk-tie svg { display: none; }') && narrow.includes('.wk-mark .wk-short { display: inline; }'));
  assert.ok(cell(two).includes(`aria-label="${esc(`Friday ${two.win.slot === 'day' ? 'daytime' : 'night'}: ${two.pick.fragrance.name}, feels ${Math.round(two.win.feelsF)}°, ${first} and ${second} suit it as well`)}"`));
  assert.match(cell(two), / title="[^"]+ suit [^"]+ just as well\."/, 'the tooltip has their tags');
  // An event's mark says what it's for instead; a worn window has none.
  assert.ok(!cell({ ...two, win: { ...two.win, occasion: occasionById('formal') } }).includes('wk-tie'));
  assert.ok(!cell({ ...two, ties: [] }).includes('wk-tie'));
  // The line under the list says what the scales mean, only when one shows,
  // after the rows rather than between the heading and today.
  const board = clean(wear.weekHTML(days), 'week');
  assert.match(board, /<\/ol>\s*<p class="wk-legend">.*<span><svg[^>]*>.*<\/svg>others suit as well<\/span>.*<\/p>/s);
  assert.match(board, /class="wk-list marked"/);
  assert.ok(!wear.weekHTML(days.map(d => ({ ...d, day: d.day && { ...d.day, ties: [] }, night: d.night && { ...d.night, ties: [] } }))).includes('others suit as well'));
  // Worn: that window's choice is made.
  state.history = [{ id: two.pick.fragrance.id, date: two.win.dateISO, slot: two.win.slot }];
  try {
    const again = app.computeWeek().flatMap(d => [d.day, d.night]).filter(Boolean).find(p => p.win.dateISO === two.win.dateISO && p.win.slot === two.win.slot);
    assert.deepEqual(again.ties, []);
  } finally {
    state.history = [];
  }
});

test('Now and the Week name the same ties for today: Now plans the window after today’s too, unshown', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast: live, wx: summarize(live), loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], occasionSlot: null, events: [] });
  app.computeToday();
  const slots = app.todaySlots();
  const week = app.computeWeek().flatMap(d => [d.day, d.night]).filter(Boolean);
  const at = win => week.findIndex(p => p.win.dateISO === win.dateISO && p.win.slot === win.slot);
  const last = at(slots.at(-1).win);
  // The window after today's, planned as the Week plans it, and never one of Now's slots.
  assert.ok(state.after, 'planned');
  assert.equal(at(state.after.win), last + 1);
  assert.equal(state.after.pick.fragrance.id, week[last + 1].pick.fragrance.id);
  assert.deepEqual(slots.map(p => p.pick.fragrance.id), slots.map(p => week[at(p.win)].pick.fragrance.id), 'today’s picks agree');
  const plan = app.todayPlan();
  assert.equal(plan.length, slots.length + 1);
  const ids = ts => ts.map(t => t.entry.fragrance.id);
  const ties = planTies(plan);
  assert.deepEqual(slots.map((p, i) => ids(ties[i])), slots.map(p => ids(week[at(p.win)].ties)));
  // Tonight's ties never offer what the next window is planned to wear.
  assert.ok(!ties[slots.length - 1].some(t => t.entry.fragrance.id === state.after.pick.fragrance.id));
});

test('the Occasion card names the bottles that suit formal wear, the office or a night in as well, until he’s wearing one, and no other occasion’s', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  const base = { forecast: live, wx: summarize(live), loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], occasionSlot: null };
  const pane = wear.wear.panes.find(p => p.id === 'occasion');
  // Each occasion's pick with a twin of it beside it: a toss-up every time,
  // named only where a tie is news (TIE_OCCASIONS: formal wear, the office,
  // a night in, the beach, bedtime and the holidays).
  const tossUp = o => {
    Object.assign(state, { ...base, demo: { fetched: today, fragrances } });
    pane.render({}, { dest: 'wear', pane: 'occasion', arg: o.id });
    const f = state.contexts.occ.ranked[0].fragrance;
    Object.assign(state, { demo: { fetched: today, fragrances: [...fragrances, { ...f, id: `${f.id}-twin`, name: `${f.name} Twin` }] } });
    const html = clean(pane.render({}, { dest: 'wear', pane: 'occasion', arg: o.id }), o.id);
    return { o, html, ranked: state.contexts.occ.ranked, win: state.contexts.occ.win };
  };
  for (const o of OCCASIONS.filter(x => !TIE_OCCASIONS.has(x.id))) assert.ok(!tossUp(o).html.includes('class="ties"'), o.id);
  for (const id of ['office', 'cozy']) assert.ok(tossUp(occasionById(id)).html.includes('class="ties"'), `${id} names its twin`);
  const found = tossUp(occasionById('formal'));
  assert.ok(found.html.includes('class="ties"'), 'formal wear names its twin');
  const { o, html, ranked, win } = found;
  const phrase = o.phrase ?? o.label.toLowerCase();
  assert.match(html, new RegExp(`<p class="ties">.*suits? ${esc(phrase)} just as well\\.</span></p>`, 's'));
  const pick = html.indexOf('class="pick full"');
  assert.ok(html.indexOf('class="ties"') > html.indexOf('class="reasons lead"', pick) && html.indexOf('class="ties"') < html.indexOf('class="chips"', pick), 'under the reasons');
  assert.ok(rankedTies(ranked, win).some(t => t.entry.fragrance.id.endsWith('-twin')));
  for (const t of rankedTies(ranked, win)) assert.ok(html.includes(`data-action="open" data-ctx="occ" data-id="${t.entry.fragrance.id}">${esc(t.entry.fragrance.name)}</button>`));
  state.history = [{ id: ranked[0].fragrance.id, date: win.dateISO, slot: win.slot, occasion: o.id }];
  try {
    assert.ok(!pane.render({}, { dest: 'wear', pane: 'occasion', arg: o.id }).includes('class="ties"'), 'he’s chosen');
  } finally {
    Object.assign(state, { history: [], demo: { fetched: today, fragrances } });
  }
});

test('the compact band keeps trees and the cabin off the ground under its line of text', () => {
  // Where the scene stands its trees and cabin, as shares of its width.
  const props = svg => {
    const W = +svg.match(/viewBox="0 0 (\d+)/)[1];
    return [...svg.matchAll(/translate\(([\d.]+) ([\d.]+)\)/g)].filter(m => +m[2] > 130).map(m => +m[1] / W);
  };
  assert.ok(props(renderScene({ aspect: 2.6 })).some(x => x < 0.3), 'without it, trees stand on the left');
  for (const clear of [0.35, 0.6, 0.8]) {
    const xs = props(renderScene({ aspect: 2.6, clear }));
    assert.ok(xs.length && xs.every(x => x >= clear), `${clear}: ${xs.map(x => x.toFixed(2))}`);
  }
  // The line ends about two thirds of the way across a phone's band, a third
  // of the way across a desktop's (measured at 390 and 1440 wide).
  const sky = { loc: { name: 'New York', lat: 40 }, wx, loading: false, error: null };
  for (const [aspect, end] of [[390 / 148, 0.67], [760 / 156, 0.35]]) {
    const xs = props(wear.heroHTML(sky, { aspect, compact: true }));
    assert.ok(xs.length && xs.every(x => x > end + 0.02), `${aspect.toFixed(2)}: ${xs.map(x => x.toFixed(2))}`);
  }
  // Now's tall hero with no bottle (no place yet, loading, an error, nothing
  // to rank) keeps the ground under its temperature open, as it does with one.
  for (const state of [sky, { loc: null, wx: null, loading: true, error: null }, { loc: null, wx: null, loading: false, error: 'x' }]) {
    for (const aspect of [1.3, 2.4]) {
      const svg = wear.heroHTML(state, { aspect });
      const xs = props(svg);
      assert.ok(xs.length && xs.every(x => x >= 0.45), `${aspect}: ${xs.map(x => x.toFixed(2))}`);
      assert.match(svg, /<rect x="-13" y="-18" width="26"/, 'the cabin still stands');
    }
  }
});

test('a first visit waiting on the forecast says so, and says it’s slow once it is', () => {
  const loc = { name: 'Chicago', lat: 41.88 };
  const words = state => wear.heroHTML({ loc, wx: null, error: null, loading: false, ...state }, { aspect: 1.3 })
    .match(/<div class="hero-meta">([\s\S]*?)<\/div>\s*<\/div>/)[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(words({ loading: true }), 'Checking the sky…');
  assert.equal(words({ loading: true, slow: true }), 'Still checking the sky… The forecast is slow to answer.');
  assert.equal(words({ error: 'The forecast service isn’t answering. Try again in a minute.' }), 'Weather unavailable Chicago');
  assert.equal(words({ loc: null }), 'Where are you? Set a location to get picks.');
});

test('on phones the hero’s name stands under the bottle: trees keep off it, and a long name takes two lines; beside the bottle a longer one steps down a size', () => {
  const props = svg => {
    const W = +svg.match(/viewBox="0 0 (\d+)/)[1];
    return [...svg.matchAll(/translate\(([\d.]+) ([\d.]+)\)/g)].filter(m => +m[2] > 180).map(m => +m[1] / W);
  };
  const ranked = rank(fragrances, wx.day, 'day', { history: [], todayISO: today });
  const sky = { loc: { name: 'New York', lat: 40 }, wx, loading: false, error: null };
  const hero = (aspect, f) => wear.heroHTML(sky, { aspect, pick: { entry: { ...ranked[0], fragrance: f }, win: wx.day, worn: false } });
  const short = fragrances.find(f => f.name.length <= 16), long = fragrances.find(f => f.name.length > 18 && f.name.length <= 26);
  const longer = fragrances.find(f => f.name.length > 30);
  // The near hill's trees: none behind the name on a phone (from 320 to 430
  // wide), where they stand on a wide hero.
  for (const aspect of [320 / 288, 375 / 288, 430 / 320]) {
    const near = props(hero(aspect, short));
    assert.ok(near.every(x => x < 0.45), `${aspect.toFixed(2)}: ${near.map(x => x.toFixed(2))}`);
  }
  assert.ok(props(hero(2.4, short)).some(x => x > 0.87), 'a wide hero keeps them');
  assert.match(hero(1.3, long), /class="hero-pick long"/);
  assert.match(hero(1.3, short), /class="hero-pick"/);
  // Beside the bottle, past two lines of the title size, it steps down a size.
  assert.match(hero(2.4, longer), /class="hero-pick long longer"/);
});

test('on wide heroes the sun keeps clear of the name beside the bottle, waiting on the bottle’s left', async () => {
  const { stagePoint, skyLight } = await import('../src/scene.js');
  for (const aspect of [1.8, 2.3, 3.4]) {
    const stage = stagePoint(aspect, 0.64);
    const W = 220 * aspect;
    for (let p = 0; p <= 1; p += 0.01) {
      const sun = skyLight({ phase: 'day', sunProgress: p, aspect, stage: stage.scene });
      // The name stands right of the bottle, about a third of the width, no higher than its cap.
      const x = sun.x * W, sx = stage.scene * W;
      const behind = x > sx - 44 - 17 && x < sx + 44 + 0.32 * W + 17 && sun.y * 220 + 17 > stage.y * 220 - 92;
      assert.ok(!behind, `at ${aspect} the sun at ${p.toFixed(2)} hangs behind the bottle or its name`);
    }
    // Late in the day it waits on the bottle's left, so the rim light comes from there.
    assert.ok(skyLight({ phase: 'day', sunProgress: 0.9, aspect, stage: stage.scene }).x < stage.scene);
  }
});

test('night windows draw the moon, days the sun', () => {
  assert.match(wxIconFor({ slot: 'night', category: 'clear' }), /class="mn"/);
  assert.match(wxIconFor({ slot: 'night', category: 'partly' }), /class="mn"/);
  assert.match(wxIconFor({ slot: 'day', category: 'clear' }), /class="sn"/);
  assert.match(wxIconFor({ slot: 'night', category: 'rain' }), /data-cat="rain"/, 'clouds and rain look the same either way');
  const nightHead = wear.slotHeadHTML({ ...wx.night, category: 'clear' }, 20, { id: 'x' });
  assert.match(nightHead, /class="mn"/);
  assert.ok(!/class="sn"/.test(nightHead));
  assert.ok(!/class="sn"/.test(trip.tripPlanHTML({ ...packed, plan: packed.plan.filter(p => p.window.slot === 'night').map(p => ({ ...p, window: { ...p.window, category: 'clear' } })) }, { today })), 'nor the trip’s nights');
});

test('“When and where?” says Day and Night, and the date of the window shown', () => {
  const later = { ...wx, day: { ...wx.day, dateISO: shiftISO(today, 1) } };
  const bar = slot => when.whenBarHTML({ home: { name: 'Here' }, today, slot, wx: later });
  for (const slot of ['day', 'night']) assert.match(bar(slot), /aria-label="Time of day"[^]*>Day<[^]*>Night</);
  assert.ok(!/Tonight|Tomorrow night/.test(bar('night')));
  assert.match(bar('day'), /Date: Tomorrow\. Change/, 'today’s daytime over: Day is tomorrow’s, and the pill says so');
  assert.match(bar('night'), /Date: Today\. Change/);
});

test('an event’s heading says what, when and where', () => {
  const formal = occasionById('formal');
  const sat = { slot: 'night', dateISO: '2026-10-17' };
  assert.equal(when.occasionTitle(formal, sat, { today: '2026-10-14', place: { name: 'Chicago' } }), 'Formal · Sat night in Chicago');
  assert.equal(when.occasionTitle(formal, { ...sat, dateISO: '2026-10-14' }, { today: '2026-10-14' }), 'Formal · tonight');
  assert.equal(when.whenPhrase({ slot: 'day', dateISO: '2026-10-15' }, '2026-10-14'), 'tomorrow');
  assert.equal(when.whenPhrase({ slot: 'day', dateISO: '2026-12-12' }, '2026-10-14'), 'Sat, Dec 12');
  assert.equal(when.whenPhrase({ slot: 'night', dateISO: '2026-12-12' }, '2026-10-14'), 'Sat night, Dec 12');
});

test('rankings take your ratings and the rotation nudge; the cache follows the saved ratings', async () => {
  const { state } = app;
  // The Week reads the clock, so this forecast starts today (UTC-4, as the fixture).
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  const wx = summarize(live);
  const today = wx.todayISO;
  state.demo = { fetched: today, fragrances };
  state.forecast = live;
  state.wx = wx;
  // A journal begun 60 days ago in which every bottle was worn 10 to 17
  // days back (too long ago to count against it), but one that ranks within
  // reach of today's top and was never worn.
  // Now plans its next window first (tonight, once the day is over).
  const next = [wx.day, wx.night].filter(Boolean).sort(app.byTime)[0];
  const plain = rank(app.activeFragrances(), next, next.slot, { todayISO: next.dateISO });
  const idle = plain.find((r, i) => i > 0 && plain[0].score - r.score <= PLAN_MARGIN && r.tier === plain[0].tier).fragrance;
  state.history = [
    ...app.activeFragrances().filter(f => f.id !== idle.id).map((f, i) => ({ id: f.id, date: shiftISO(today, -10 - (i % 8)), slot: 'day' })),
    { id: plain[0].fragrance.id, date: shiftISO(today, -60), slot: 'night' },
  ];
  const records = app.rankedFragrances();
  assert.equal(app.rankedFragrances(), records, 'cached while nothing changes');
  assert.deepEqual(records.map(f => f.id), app.activeFragrances().map(f => f.id), 'the bottles switched on');

  app.computeToday();
  const day = state.today[next.slot];
  const direct = rank(records, day.win, next.slot, { history: state.history, todayISO: day.win.dateISO, nudge: true });
  assert.ok(direct.some(r => r.nudged), 'the fixture leaves a bottle neglected a month within reach');
  assert.deepEqual(day.ranked.map(r => r.fragrance.id), direct.map(r => r.fragrance.id), 'Now plans with the nudge');
  assert.equal(day.pick.fragrance.id, direct[0].fragrance.id);
  assert.ok(day.pick.reasons.some(r => /^Not worn (yet|in \d+ days)$/.test(r.text)));
  const occ = app.rankContext('occ', wx.night, occasionById('formal'));
  assert.deepEqual(occ.map(r => r.fragrance.id), rank(records, wx.night, 'night', { occasion: occasionById('formal'), history: state.history, todayISO: wx.night.dateISO, nudge: true }).map(r => r.fragrance.id), 'Occasion ranks with it too');
  assert.ok(app.computeWeek().some(d => [d.day, d.night].some(p => p?.pick.nudged)), 'and the Week');

  // Rate today's pick 1★: the bottle page saves it and renders, and the next ranking reads it.
  const top = day.pick.fragrance.id;
  setSkin(top, { rating: 1, longevity: 1 });
  const rated = app.rankedFragrances();
  assert.notEqual(rated, records, 'a saved rating refreshes the cache');
  assert.deepEqual(rated.find(f => f.id === top).personal, { rating: 1, longevity: 1, sillage: 0 });
  app.computeToday();
  assert.notEqual(state.today[next.slot].pick.fragrance.id, top, 'a 1★ bottle sits out');
  assert.ok(state.today[next.slot].ranked.find(r => r.fragrance.id === top).reasons.some(r => r.text === 'You rate it 1★'));
  assert.ok(!fragrances.find(f => f.id === top).personal, 'the records themselves stay as they were');
  assert.ok(!app.activeFragrances().find(f => f.id === top).personal, 'activeFragrances() stays as the crowd has it');
  // The pool's questions send the rated records, so the gap finder lets a 1★ bottle cover nothing.
  const loc = state.loc;
  state.loc = null; // no place: the default climate, no archive call
  try {
    assert.deepEqual((await app.poolInputs()).owned.find(f => f.id === top).personal, { rating: 1, longevity: 1, sillage: 0 });
  } finally {
    state.loc = loc;
  }
});

test('Occasion nudges only today here: an event on a later date gets the best for it', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  const wx = summarize(live);
  const today = wx.todayISO;
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast: live, wx, loc: { name: 'Here', lat: 40, lon: -74 }, shared: null, active: 'demo', occasionSlot: null });
  const casual = occasionById('casual');
  const pane = wear.wear.panes.find(p => p.id === 'occasion');
  const route = { dest: 'wear', pane: 'occasion', arg: 'casual' };
  const win = when.eventWindow(casual.slot).win;
  // A journal where the one bottle within reach of the top has sat a month
  // (the rest worn 12 to 19 days back, too long ago to count against them).
  const plain = rank(app.rankedFragrances(), win, win.slot, { occasion: casual, todayISO: win.dateISO });
  const idle = plain.find((r, i) => i > 0 && plain[0].score - r.score <= PLAN_MARGIN && r.tier === plain[0].tier).fragrance;
  state.history = app.activeFragrances().filter(f => f.id !== idle.id).map((f, i) => ({ id: f.id, date: shiftISO(today, -12 - (i % 8)), slot: 'day' }))
    .concat({ id: idle.id, date: shiftISO(today, -40), slot: 'night' });
  const nowHtml = pane.render({}, route);
  assert.equal(state.contexts.occ.ranked[0].fragrance.id, idle.id, 'today here, the idle bottle takes its turn');
  assert.ok(state.contexts.occ.ranked[0].nudged);
  assert.match(nowHtml, /<p class="kicker">Due a wear<\/p>/, 'and the card doesn’t call it the best');
  assert.ok(!nowHtml.includes('Best for casual'));
  assert.match(nowHtml, /Also good for casual wear/, 'the occasion as the reasons name it');
  // Five days on, the journal can't say what will be idle: the best leads.
  when.when.dateISO = shiftISO(today, 5);
  try {
    const laterHtml = pane.render({}, route);
    assert.equal(state.contexts.occ.win.dateISO, shiftISO(today, 5));
    assert.ok(!state.contexts.occ.ranked.some(r => r.nudged), 'never nudged on another date');
    assert.ok(!state.contexts.occ.ranked.some(r => r.reasons.some(x => /^Not worn/.test(x.text))));
    assert.match(laterHtml, /<p class="kicker">Best for casual wear<\/p>/);
  } finally {
    when.when.dateISO = null;
  }
});

test('a wear from the Occasion pane keeps its occasion; from Now, daily', t => {
  const { state } = app;
  // Noon on the fixture's first day, so both windows can still be worn.
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  Object.assign(state, { forecast, wx });
  state.loc = { name: 'Here', lat: 40.7, lon: -74 };
  const formal = occasionById('formal');
  app.storeContext('occ', wx.night, formal, rank(fragrances, wx.night, 'night', { occasion: formal }));
  app.storeContext('day', wx.day, null, rank(fragrances, wx.day, 'day'));
  const ui = { keepingFocus() {}, render() {} };
  wear.actions.wear({ dataset: { ctx: 'occ', id: fragrances[2].id } }, ui);
  wear.actions.wear({ dataset: { ctx: 'day', id: fragrances[3].id } }, ui);
  const byslot = Object.fromEntries(state.history.filter(h => h.date === today).map(h => [h.slot, h]));
  assert.equal(byslot.night.occasion, 'formal');
  assert.equal(byslot.day.occasion, 'daily');
});

test('Wear this in a tab drawn before another tab logged the same wear keeps it', t => {
  const { state } = app;
  // Noon on the fixture's first day, so its daytime can still be worn.
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  Object.assign(state, { forecast, wx });
  state.loc = { name: 'Here', lat: 40.7, lon: -74 };
  app.storeContext('day', wx.day, null, rank(fragrances, wx.day, 'day'));
  state.history = [];
  const id = fragrances[3].id;
  toggleWear(id, today, 'day'); // the other tab
  let drawn = 0;
  const ui = { keepingFocus(el, scope, fn) { fn(); }, render() { drawn++; } };
  wear.actions.wear({ dataset: { ctx: 'day', id } }, ui);
  assert.equal(wornIn(loadHistory(), today, 'day')?.id, id, 'still logged');
  assert.equal(app.wornId(wx.day), id, 'and this tab reads it');
  assert.equal(drawn, 1);
  // From there the button says Wearing, and a tap clears it as ever.
  wear.actions.wear({ dataset: { ctx: 'day', id } }, ui);
  assert.equal(wornIn(loadHistory(), today, 'day'), null);
});

test('a wear keeps the weather it was logged in and the pick its list showed', t => {
  const { state } = app;
  // Noon on the fixture's first day, so both windows can still be worn.
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  Object.assign(state, { forecast, wx });
  state.loc = { name: 'Here', lat: 40.7, lon: -74 };
  state.history = [];
  const formal = occasionById('formal');
  const ranked = rank(fragrances, wx.night, 'night', { occasion: formal });
  app.storeContext('occ', wx.night, formal, ranked, { pick: ranked[0] });
  const ui = { keepingFocus() {}, render() {} };
  wear.actions.wear({ dataset: { ctx: 'occ', id: ranked[3].fragrance.id } }, ui);
  const [entry] = state.history;
  assert.equal(entry.pick, ranked[0].fragrance.id);
  assert.deepEqual(entry.wx, { f: Math.round(wx.night.feelsF * 10) / 10, d: Math.round(wx.night.dewF * 10) / 10, h: Math.round(wx.night.humidity), p: wx.night.pop, c: wx.night.code });
  // A trip's list has no pick of its own: the weather alone, and the trip's place.
  app.storeContext('trip:x', wx.day, null, rank(fragrances, wx.day, 'day'), { place: { name: 'Miami', lat: 25.7617, lon: -80.1918 } });
  wear.actions.wear({ dataset: { ctx: 'trip:x', id: fragrances[1].id } }, ui);
  const day = state.history.find(h => h.slot === 'day');
  assert.ok(day.wx && !('pick' in day));
  assert.deepEqual([day.lat, day.lon], [25.76, -80.19], 'where the trip is, not home');
  assert.deepEqual([entry.lat, entry.lon], [40.7, -74], 'a list at home logs home');
  state.history = [];
});

test('the Occasion card in another city reads that city’s today: late evening at home is tomorrow in Tokyo', async t => {
  const { state } = app;
  // 10:14 pm in New York (UTC-4 in the fixture), 11:14 am the next day in Tokyo.
  const at = Date.parse('2026-09-29T02:14:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: at });
  const home = syntheticForecast(8, { start: '2026-09-27' });
  const tokyo = { name: 'Tokyo', region: 'Japan', lat: 35.68, lon: 139.69, timezone: 'Asia/Tokyo' };
  const asked = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const u = new URL(String(url));
    asked.push(u.searchParams.get('start_date'));
    return { ok: true, status: 200, json: async () => ({ ...syntheticForecast(8, { start: '2026-09-28' }), utc_offset_seconds: 9 * 3600 }) };
  };
  Object.assign(state, { demo: { fetched: '2026-09-28', fragrances }, forecast: home, wx: summarize(home), loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], occasionSlot: null, route: null });
  when.when.place = tokyo;
  try {
    assert.equal(state.wx.todayISO, '2026-09-28');
    assert.equal(when.todayThere(), '2026-09-29');
    const pane = wear.wear.panes.find(p => p.id === 'occasion');
    const route = { dest: 'wear', pane: 'occasion', arg: 'casual' };
    pane.render({}, route);
    for (let i = 0; i < 50 && when.eventWindow('day').status === 'loading'; i++) await new Promise(r => setTimeout(r, 5));
    const html = pane.render({}, route);
    const ev = when.eventWindow('day');
    assert.equal(ev.win.dateISO, '2026-09-29', 'Tokyo’s today, not home’s night gone by there');
    assert.ok(!asked.some(d => d && d < '2026-09-29'), 'nothing asked for a day over in Tokyo');
    assert.equal(app.canWear(ev.win, tokyo), true);
    assert.match(html, /data-action="wear"/, 'Wear this, by Tokyo’s clock');
  } finally {
    globalThis.fetch = realFetch;
    when.when.place = null;
  }
});

test('a wear from the Occasion card in another city logs that city', async t => {
  const { state } = app;
  // Noon at home, so today's window can still be worn.
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  const start = new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10);
  const live = syntheticForecast(8, { start });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ...syntheticForecast(8, { start: shiftISO(start, -1) }), utc_offset_seconds: -4 * 3600 }) });
  Object.assign(state, { demo: { fetched: start, fragrances }, forecast: live, wx: summarize(live), loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], occasionSlot: null, route: null });
  when.when.place = { name: 'Chicago', region: 'Illinois', lat: 41.88, lon: -87.63 };
  try {
    const pane = wear.wear.panes.find(p => p.id === 'occasion');
    const route = { dest: 'wear', pane: 'occasion', arg: 'casual' };
    pane.render({}, route);
    for (let i = 0; i < 50 && when.eventWindow('day').status === 'loading'; i++) await new Promise(r => setTimeout(r, 5));
    pane.render({}, route);
    const ctx = state.contexts.occ;
    assert.equal(ctx.place, when.when.place);
    wear.actions.wear({ dataset: { ctx: 'occ', id: ctx.ranked[0].fragrance.id } }, { keepingFocus() {}, render() {} });
    assert.deepEqual([state.history[0].lat, state.history[0].lon], [41.88, -87.63]);
  } finally {
    globalThis.fetch = realFetch;
    when.when.place = null;
    state.history = [];
  }
});

test('a morning not logged: Now offers to log it once the day has rolled over, and the log sheet counts it for rotation', () => {
  const { state } = app;
  // 7 pm there: Now's Day is tomorrow's.
  const evening = summarize(forecast, Date.parse('2026-09-28T23:00:00Z'));
  const day = evening.todayISO;
  assert.notEqual(evening.day.dateISO, day);
  Object.assign(state, { demo: { fetched: day, fragrances }, forecast, wx: evening, loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], slot: null, sheet: null, route: { dest: 'wear', pane: 'now' } });
  const now = () => {
    app.computeToday();
    return wear.wear.panes.find(p => p.id === 'now').render({}, state.route);
  };
  try {
    assert.ok(!now().includes('log-missed'), 'not for someone who keeps no journal');
    state.history = [{ id: fragrances[5].id, date: shiftISO(day, -10), slot: 'night' }];
    assert.ok(!now().includes('log-missed'), 'nor for one who stopped logging, past rotation’s reach');
    // Yesterday's bottle with no nudges of his own: Now asks how it wore, and the line waits its turn.
    state.history = [{ id: fragrances[5].id, date: shiftISO(day, -1), slot: 'night' }];
    assert.ok(now().includes('data-kind="skin"'), 'Now’s question');
    assert.ok(!now().includes('log-missed'), 'one question at a time');
    state.history = [{ id: fragrances[5].id, date: shiftISO(day, -2), slot: 'night' }];
    assert.match(now(), /<p class="log-missed">.*<span>Wore something this morning\?<\/span><button class="link-btn" data-action="journal-log" data-date="2026-09-28" data-slot="day">Log it/s);
    // Log it: the sheet opens on this morning; never on a day ahead.
    let toast = '';
    const ui = { openSheet(s) { state.sheet = s; }, render() { app.computeToday(); }, closeSheet() { state.sheet = null; }, showToast(html) { toast = html; } };
    wardrobe.actions['journal-log']({ dataset: { date: shiftISO(day, 1) } }, ui);
    assert.equal(state.sheet, null);
    wardrobe.actions['journal-log']({ dataset: { date: day, slot: 'day' } }, ui);
    assert.deepEqual(state.sheet, { kind: 'journal-log', dateISO: day, slot: 'day', filter: '', said: '' });
    // Tonight's pick, worn this morning after all.
    const tonight = state.today.night.pick.fragrance;
    wardrobe.actions['journal-log-pick']({ dataset: { id: tonight.id }, getAttribute: () => null }, ui);
    assert.equal(state.sheet, null, 'logged: the sheet closes');
    assert.match(toast, new RegExp(`Logged ${tonight.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} for today\\.`));
    assert.deepEqual(state.history[0], { id: tonight.id, date: day, slot: 'day', lat: 40.7, lon: -74 }, 'no window to stamp, no use: untagged');
    const entry = state.today.night.ranked.find(r => r.fragrance.id === tonight.id);
    assert.ok(entry.parts.rotation > 0, 'tonight gives it a rest');
    assert.notEqual(state.today.night.pick.fragrance.id, tonight.id);
    assert.ok(!now().includes('log-missed'), 'the morning is logged');
    // A day with its daytime logged opens on its night.
    wardrobe.actions['journal-log']({ dataset: { date: day } }, ui);
    assert.equal(state.sheet.slot, 'night');
  } finally {
    Object.assign(state, { history: [], sheet: null, route: null });
  }
});

test('the log sheet sets the window’s wear to the bottle chosen, never undoing one another tab logged since it was drawn', () => {
  const { state } = app;
  const realDoc = globalThis.document;
  globalThis.document = { activeElement: null, getElementById: () => null, querySelector: () => null };
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast, wx, loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], sheet: null, route: null });
  let toast = '';
  const ui = { openSheet(s) { state.sheet = s; }, render() {}, closeSheet() { state.sheet = null; }, showToast(html) { toast = html.replace(/<[^>]+>/g, ''); } };
  const [a, b, c] = fragrances.slice(2, 5);
  const open = () => wardrobe.actions['journal-log']({ dataset: { date: today, slot: 'day' } }, ui);
  // `drawn`: whether the sheet drew the row as the window's wear.
  const pick = (f, drawn = false) => wardrobe.actions['journal-log-pick']({ dataset: { id: f.id }, getAttribute: k => (k === 'aria-disabled' && drawn ? 'true' : null) }, ui);
  const clear = f => wardrobe.actions['journal-log-clear']({ dataset: { slot: 'day', id: f.id } }, ui);
  const stored = () => wornIn(loadHistory(), today, 'day')?.id ?? null;
  try {
    // Open on this morning with nothing logged; another tab then logs A.
    open();
    toggleWear(a.id, today, 'day', state.loc, 'daily');
    pick(a);
    assert.equal(stored(), a.id, 'chosen again, it stays logged');
    assert.equal(toast, esc(`${a.name} was already logged for today.`));
    assert.equal(state.history[0]?.id, a.id, 'the page reads the journal again');
    assert.equal(state.sheet, null);
    // Another bottle takes its place, and says so.
    open();
    pick(b);
    assert.equal(stored(), b.id);
    assert.equal(toast, esc(`Logged ${b.name} for today, in place of ${a.name}.`));
    // A row drawn as the wear: nothing to do while it is one, logged again once another tab cleared it.
    open();
    toast = '';
    pick(b, true);
    assert.deepEqual([stored(), toast, state.sheet?.kind], [b.id, '', 'journal-log']);
    toggleWear(b.id, today, 'day');
    pick(b, true);
    assert.deepEqual([stored(), toast], [b.id, esc(`Logged ${b.name} for today.`)]);
    // Clear clears only the wear it was drawn for.
    open();
    toggleWear(c.id, today, 'day'); // another tab changes the morning to C
    clear(b);
    assert.equal(stored(), c.id, 'C stays');
    assert.equal(state.sheet.said, `Nothing cleared: ${c.name} is logged for today now.`);
    toggleWear(c.id, today, 'day'); // and clears it
    clear(c);
    assert.equal(state.sheet.said, `${c.name} was already cleared from today.`);
    toggleWear(c.id, today, 'day');
    clear(c);
    assert.deepEqual([stored(), state.sheet.said], [null, `Cleared ${c.name} from today.`]);
  } finally {
    globalThis.document = realDoc;
    Object.assign(state, { history: [], sheet: null, route: null });
  }
});

test('a wear logged after the fact goes where it was worn: on the saved trip’s place on its days, else where the window’s wear was', () => {
  const { state } = app;
  const miami = { name: 'Miami', region: 'Florida', lat: 25.7617, lon: -80.1918 };
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast, wx, loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], sheet: null, route: null });
  const ui = { openSheet(s) { state.sheet = s; }, render() {}, closeSheet() { state.sheet = null; }, showToast() {} };
  const log = (dateISO, slot, f) => {
    wardrobe.actions['journal-log']({ dataset: { date: dateISO, slot } }, ui);
    wardrobe.actions['journal-log-pick']({ dataset: { id: f.id }, getAttribute: () => null }, ui);
    return wornIn(loadHistory(), dateISO, slot);
  };
  const at = h => [h.lat, h.lon];
  // A trip to Miami under way since yesterday.
  trip.saveTrip({ ...saved, place: miami, fromISO: shiftISO(today, -1), events: [] });
  trip.forgetTrip();
  try {
    // Now's "Wore something this morning?" opens the sheet on today's daytime.
    assert.deepEqual(at(log(today, 'day', fragrances[2])), [25.76, -80.19], 'this morning, in Miami');
    assert.deepEqual(at(log(shiftISO(today, -1), 'night', fragrances[3])), [25.76, -80.19], 'the trip’s first night');
    assert.deepEqual(at(log(shiftISO(today, -2), 'day', fragrances[4])), [40.7, -74], 'the day before it, home');
    // Worn in Chicago from the Occasion pane, changed on the calendar: still Chicago, with its weather.
    const stamp = wearStamp(wx.day);
    toggleWear(fragrances[5].id, shiftISO(today, -3), 'night', { lat: 41.88, lon: -87.63 }, 'casual', stamp);
    const h = log(shiftISO(today, -3), 'night', fragrances[6]);
    assert.deepEqual([h.id, ...at(h), h.wx, h.occasion], [fragrances[6].id, 41.88, -87.63, stamp.wx, 'casual']);
  } finally {
    localStorage.removeItem('scentcast.trip');
    trip.forgetTrip();
    Object.assign(state, { history: [], sheet: null, route: null });
  }
});

test('Gathering dust reads the Week’s own plan: a bottle planned on it, else one within a point of a pick, else none', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  const wxNow = summarize(live);
  Object.assign(state, { demo: { fetched: wxNow.todayISO, fragrances }, forecast: null, wx: null, loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [] });
  try {
    // Never worn, every bottle gathers dust; before the forecast, nothing to say of when.
    assert.ok(app.journalData().dusty.every(d => d.when === null));
    Object.assign(state, { forecast: live, wx: wxNow });
    const { dusty } = app.journalData();
    const windows = app.computeWeek().flatMap(d => [d.day, d.night]).filter(Boolean);
    assert.ok(dusty.length && dusty.some(d => d.when.kind === 'planned'), dusty.map(d => d.when.kind).join(' '));
    for (const { f, when } of dusty) {
      const first = windows.find(p => p.pick.fragrance.id === f.id);
      const close = windows.find(p => { const e = p.ranked.find(r => r.fragrance.id === f.id); return matchPct(p.pick) - matchPct(e) <= TIE_POINTS; });
      const expected = first ? ['planned', first.ctx] : close ? ['suits', close.ctx] : ['none', undefined];
      assert.deepEqual([when.kind, when.ctx], expected, f.name);
    }
    // A pick's own bottle reads as planned, from the dust list's own pure reading too.
    const pick = windows[1].pick.fragrance;
    assert.deepEqual(app.dustWhen(pick.id, app.computeWeek()).kind, 'planned');
  } finally {
    Object.assign(state, { forecast: null, wx: null, history: [] });
  }
});

test('when a bottle gathering dust would suit: its first window as the Week’s pick, else within a point of one with nothing logged', () => {
  const { state } = app;
  const entry = (id, score) => ({ fragrance: { id }, score });
  const slot = (dateISO, slotName, pick, ranked) => ({ win: { dateISO, slot: slotName }, ctx: `w:${dateISO}:${slotName}`, pick: entry(pick, ranked[pick]), ranked: Object.entries(ranked).map(([id, sc]) => entry(id, sc)) });
  const days = [
    { day: slot('2026-11-02', 'day', 'a', { a: 0.9, b: 0.893, c: 0.7 }), night: slot('2026-11-02', 'night', 'a', { a: 0.88, b: 0.86, c: 0.8 }) },
    { day: null, night: slot('2026-11-03', 'night', 'c', { c: 0.8, b: 0.795 }) },
  ];
  try {
    state.history = [];
    assert.deepEqual(app.dustWhen('c', days), { kind: 'planned', win: days[1].night.win, ctx: 'w:2026-11-03:night' });
    assert.deepEqual(app.dustWhen('b', days), { kind: 'suits', win: days[0].day.win, ctx: 'w:2026-11-02:day' }, '89 against 90: as good');
    // A wear logged today: that choice is made, so the next window that close.
    state.history = [{ id: 'a', date: '2026-11-02', slot: 'day' }];
    assert.equal(app.dustWhen('b', days).ctx, 'w:2026-11-03:night');
    assert.deepEqual(app.dustWhen('x', days), { kind: 'none' });
  } finally {
    state.history = [];
  }
});

test('Now’s cards read in the order they’re drawn, and only the window has a heading', () => {
  const ranked = rank(fragrances, wx.day, 'day', { history: [], todayISO: today });
  const pick = wear.pickHTML(ranked[0], 'day', null, { spray: sprayGuide(ranked[0].fragrance, wx.day) });
  assert.ok(pick.indexOf('data-action="spray-open"') < pick.indexOf('data-action="wear"'), 'the spray line, drawn above Wear this, comes first for Tab too');
  // Beside today's card, tonight's pick is a landmark named "Tonight", not a
  // heading that would file it (and the shelf after it) under "Today".
  const next = wear.nextWindowHTML({ win: wx.night, pick: ranked[1] }, null, 12);
  assert.match(next, /<aside class="next-window" aria-labelledby="next-title"/);
  assert.ok(!/<h\d/.test(next), 'no heading');
});

test('an occasion tile is named by its label and described by its blurb, once', () => {
  const html = wear.occasionPickerHTML('formal');
  assert.ok(!html.includes('visually-hidden'), 'the blurb isn’t in the name too');
  for (const o of OCCASIONS) assert.ok(html.includes(`title="${esc(o.blurb)}"`), `${o.id}: its blurb is the title`);
});

test('an event’s heading keeps the date and place asked for while the weather loads', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  const wxNow = summarize(live);
  Object.assign(state, { forecast: live, wx: wxNow, loc: { name: 'Here', lat: 40, lon: -74 }, occasionSlot: null });
  const pane = wear.wear.panes.find(p => p.id === 'occasion');
  const route = { dest: 'wear', pane: 'occasion', arg: 'formal' };
  // A date past the forecast and a city: nothing fetched yet.
  const far = shiftISO(wxNow.todayISO, 40);
  Object.assign(when.when, { dateISO: far, place: null });
  try {
    assert.equal(pane.heading(route), when.occasionTitle(occasionById('formal'), { dateISO: far, slot: 'night' }, { today: wxNow.todayISO }));
    assert.match(pane.heading(route), /^Formal · \w{3} night, \w{3} \d+$/);
    when.when.place = { name: 'Chicago', lat: 41.9, lon: -87.6 };
    assert.match(pane.heading(route), /^Formal · \w{3} night, \w{3} \d+ in Chicago$/);
    when.when.dateISO = null;
    assert.equal(pane.heading(route), 'Formal · tonight in Chicago', 'a place alone means today there');
  } finally {
    Object.assign(when.when, { dateISO: null, place: null });
  }
});

test('a shared link that loads nothing offers the way back to the list under it, by name', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  Object.assign(state, { forecast: live, wx: summarize(live), loc: { name: 'Here', lat: 40, lon: -74 }, demo: { fetched: today, fragrances } });
  state.shared = { name: 'Sam', ids: ['999999991'], records: [], missing: ['999999991'], loading: false };
  const now = wear.wear.panes.find(p => p.id === 'now');
  try {
    state.active = 'demo';
    assert.match(now.render({}, { dest: 'wear', pane: 'now' }), /data-action="shared-close"><span>Back to David’s wardrobe<\/span>/);
    state.active = 'mine';
    assert.match(now.render({}, { dest: 'wear', pane: 'now' }), /<span>Back to Mine<\/span>/);
    assert.ok(!now.render({}, { dest: 'wear', pane: 'now' }).includes('my picks'));
  } finally {
    Object.assign(state, { shared: null, active: 'demo' });
  }
});

test('copying the packing list: when the browser won’t, it offers Share only where there is one, and focus stays on Copy', async () => {
  trip.saveTrip(saved);
  const realDoc = globalThis.document, realNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const button = { focused: 0, focus() { this.focused++; } };
  const field = { select() { doc.activeElement = field; }, remove() { doc.activeElement = null; }, style: {} };
  const doc = { activeElement: button, body: { append() {} }, createElement: () => field, execCommand: () => false, querySelector: () => null };
  const toasts = [];
  const ui = { showToast: html => toasts.push(html) };
  try {
    globalThis.document = doc;
    for (const share of [undefined, async () => {}]) {
      Object.defineProperty(globalThis, 'navigator', { value: { share, clipboard: { writeText: async () => { throw new Error('denied'); } } }, configurable: true });
      doc.activeElement = button;
      await trip.actions['trip-copy'](button, ui);
      assert.ok(button.focused > 0, 'focus goes back to the button');
    }
    assert.match(toasts[0], /won’t let the page copy\. Select the plan and copy it yourself\./);
    assert.ok(!/Share/.test(toasts[0]), 'no Share button, so no mention of one');
    assert.match(toasts[1], /Try Share instead\./);
  } finally {
    globalThis.document = realDoc;
    if (realNav) Object.defineProperty(globalThis, 'navigator', realNav);
  }
});

test('in forced colors the chosen occasion tile keeps a ring of its own', () => {
  // Its gold border, tint and glow are colors forced colors replace.
  const css = readFileSync(new URL('../src/css/wear.css', import.meta.url), 'utf8');
  const forced = [...css.matchAll(/@media \(forced-colors: active\) \{([\s\S]*?)\n\}/g)].map(m => m[1]).join('');
  assert.match(forced, /\.occ\[aria-checked='true'\] \{ outline: 2px solid Highlight/);
});

test('a night planned for a date: Now and the Week plan around it, say what for, and log the wear for it', t => {
  const { state } = app;
  // Noon today on the fixture's clock (UTC-4), so tonight can still be worn.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(`${new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10)}T16:00:00Z`) });
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  const wx = summarize(live);
  const today = wx.todayISO;
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast: live, wx, loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], occasionSlot: null, slot: null, route: { dest: 'wear', pane: 'now' } });
  const date = occasionById('date'), formal = occasionById('formal');
  // Tonight a date, and a formal night later in the week.
  const later = week(live).find(d => d.dateISO === shiftISO(today, 3)).night;
  app.setEvent(wx.night.dateISO, 'night', 'date');
  app.setEvent(later.dateISO, 'night', 'formal');
  assert.deepEqual(JSON.parse(store.get('scentcast.events')).map(e => e.occasion), ['date', 'formal'], 'kept on the device');
  try {
    app.computeToday();
    const night = state.today.night;
    assert.equal(night.win.occasion.id, 'date');
    assert.equal(night.pick.fragrance.id, rank(app.rankedFragrances(), wx.night, 'night', { occasion: date })[0].fragrance.id, 'the best for a date');
    assert.equal(state.contexts.night.occasion, date, 'its context carries the occasion');
    // The Week agrees about today, and keeps the formal night's best for it.
    const days = app.computeWeek();
    const first = days.flatMap(d => [d.day, d.night]).filter(Boolean).slice(0, app.todaySlots().length);
    assert.deepEqual(app.todaySlots().map(p => p.pick.fragrance.id), first.map(p => p.pick.fragrance.id));
    const sat = days.find(d => d.dateISO === later.dateISO).night;
    assert.equal(sat.pick.fragrance.id, rank(app.rankedFragrances(), later, 'night', { occasion: formal, todayISO: later.dateISO })[0].fragrance.id);
    assert.ok(days.filter(d => d.dateISO < later.dateISO).every(d => [d.day, d.night].every(p => !p || p.pick.fragrance.id !== sat.pick.fragrance.id)), 'not worn the days before');
    // Now reads tonight's ties with the formal night's plan, so they never offer its bottle.
    const plan = app.todayPlan();
    assert.equal(plan.at(-1).win.occasion.id, 'formal');
    assert.equal(plan.at(-1).pick.fragrance.id, sat.pick.fragrance.id);
    assert.ok(!planTies(plan)[plan.indexOf(night)].some(t => t.entry.fragrance.id === sat.pick.fragrance.id));
    // Now's card says what tonight is for, with a way to clear it; the Week marks the planned nights.
    state.slot = { slot: 'night', dateISO: wx.night.dateISO };
    const now = wear.wear.panes.find(p => p.id === 'now').render({}, state.route);
    assert.match(now, /<span class="event-tag">.*<span>For a date<\/span><\/span><button class="link-btn" data-action="event-clear" data-date="[\d-]+" data-slot="night">Clear<span class="visually-hidden">: (Tonight|Tomorrow night) isn’t for a date<\/span><\/button>/s);
    const board = wear.weekHTML(days);
    assert.equal((board.match(/class="wk-mark wk-event"/g) ?? []).length, 2);
    assert.match(board, /aria-label="[^"]+ night: [^"]+, for formal wear[",]/);
    assert.match(board, /a plan gets its best bottle, saved until then/);
    // A wear logged from tonight's card counts for a date.
    const ui = { keepingFocus() {}, render() {} };
    wear.actions.wear({ dataset: { ctx: 'night', id: night.pick.fragrance.id } }, ui);
    assert.equal(state.history.find(h => h.date === wx.night.dateISO && h.slot === 'night').occasion, 'date');
    // Its stars on Now say where it stands for the date, as the bottle page does.
    wear.forgetAsked();
    wear.actions['ask-rate']({ dataset: { id: night.pick.fragrance.id, value: '5' }, getAttribute: () => 'false' }, { keepingFocus(el, scope, fn) { fn(); }, render() { app.computeToday(); } }, { detail: 1 });
    assert.match(wear.wear.panes.find(p => p.id === 'now').render({}, state.route), /<p class="ask-said">Rated 5★\. (Still|Now) \d+\w+ for date night (tonight|tomorrow night)[.,]/);
    wear.forgetAsked();
    setSkin(night.pick.fragrance.id, { rating: null });
    // Clear: tonight is everyday again.
    wear.actions['event-clear']({ dataset: { date: wx.night.dateISO, slot: 'night' } }, { render() { app.computeToday(); }, showToast() {} });
    assert.equal(app.eventAt(wx.night), null);
    assert.ok(!state.today.night.win.occasion);
  } finally {
    app.setEvent(wx.night.dateISO, 'night', null);
    app.setEvent(later.dateISO, 'night', null);
    state.history = [];
    state.slot = null;
  }
});

test('the Occasion pane plans the window shown, at home only, and ranks a planned one as the plan does', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  const wx = summarize(live);
  const today = wx.todayISO;
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast: live, wx, loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', occasionSlot: null });
  const formal = occasionById('formal');
  const pane = wear.wear.panes.find(p => p.id === 'occasion');
  const route = { dest: 'wear', pane: 'occasion', arg: 'formal' };
  when.when.dateISO = shiftISO(today, 3);
  const win = when.eventWindow('night').win;
  // Wore its best two days before: unplanned, that counts against it there.
  const best = rank(app.rankedFragrances(), win, 'night', { occasion: formal, todayISO: win.dateISO })[0].fragrance;
  state.history = [{ id: best.id, date: shiftISO(today, 1), slot: 'night' }];
  try {
    const before = pane.render({}, route);
    assert.match(before, /<button class="btn secondary compact" data-action="occ-plan" data-date="[\d-]+" data-slot="night" data-occasion="formal">.*Plan it for \w+ night<\/span><\/button>/s);
    assert.ok(state.contexts.occ.ranked.find(r => r.fragrance.id === best.id).parts.rotation > 0);
    // Planned: the best for it, as Now and the Week will have it.
    const ui = { keepingFocus(el, scope, render) { render(); }, render() {}, showToast() {} };
    when.actions['occ-plan']({ dataset: { date: win.dateISO, slot: 'night', occasion: 'formal' } }, ui);
    assert.equal(app.eventAt(win).occasion, 'formal');
    const after = pane.render({}, route);
    assert.match(after, /<p class="occ-plan on">.*Planned for \w+ night<\/span><button class="link-btn" data-action="occ-plan"[^>]*>Clear/s);
    assert.equal(state.contexts.occ.ranked[0].fragrance.id, best.id);
    assert.ok(state.contexts.occ.event);
    assert.equal(app.computeWeek().find(d => d.dateISO === win.dateISO).night.pick.fragrance.id, best.id, 'the Week agrees');
    // On the same night another occasion says it's taken; planning it takes its place.
    const date = pane.render({}, { ...route, arg: 'date' });
    assert.match(date, /is planned for formal wear<\/span>/);
    assert.match(date, /Plan it for \w+ night/);
    // Elsewhere there's no plan to make: Now and the Week are for home.
    when.when.place = { name: 'Chicago', lat: 41.9, lon: -87.6 };
    assert.ok(!when.whenBarHTML({ ...when.when, home: state.loc, today, slot: 'night', wx, plan: null }).includes('occ-plan'));
    when.when.place = null;
    when.actions['occ-plan']({ dataset: { date: win.dateISO, slot: 'night', occasion: 'formal' } }, ui);
    assert.equal(app.eventAt(win), null, 'the same control clears it');
  } finally {
    when.when.dateISO = null;
    when.when.place = null;
    state.history = [];
    for (const e of [...state.events]) app.setEvent(e.dateISO, e.slot, null);
  }
});

// Now on a forecast that starts today, David's wardrobe, nothing worn: the
// pane as the shell draws it (computeToday, then the pane).
function nowOnToday(history = []) {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast: live, wx: summarize(live), loc: { name: 'Here', lat: 40, lon: -74 }, shared: null, active: 'demo', slot: null, history });
  const pane = wear.wear.panes.find(p => p.id === 'now');
  const draw = () => {
    app.computeToday();
    return clean(pane.render({}, { dest: 'wear', pane: 'now' }), 'Now');
  };
  return { state, draw };
}

test('Now says which bottles suit the window just as well, and how each differs, until he’s wearing one', () => {
  const { state, draw } = nowOnToday();
  let html = draw();
  let slots = app.todaySlots(), now = app.nowSlot();
  // Whether a window is a toss-up turns with its weather and the season, so
  // when the one Now opens on isn't (Infini Rose leads a cool late-February
  // night by a point and a half since rose read heavier), Now is switched to
  // the other of today's windows, as its Day/Night toggle would.
  if (!planTies(slots)[slots.indexOf(now)].length) {
    const other = slots.find((s, i) => planTies(slots)[i].length);
    assert.ok(other, 'one of the fixture’s windows is a toss-up');
    state.slot = { slot: other.win.slot, dateISO: other.win.dateISO };
    html = draw();
    [slots, now] = [app.todaySlots(), app.nowSlot()];
  }
  const ties = planTies(slots)[slots.indexOf(now)];
  assert.ok(ties.length, 'the window Now shows is a toss-up');
  assert.match(html, /<p class="ties">/);
  for (const t of ties) {
    assert.ok(html.includes(`data-action="open" data-ctx="${now.win.slot}" data-id="${t.entry.fragrance.id}">${esc(t.entry.fragrance.name)}</button>`), `${t.entry.fragrance.name} opens its page`);
  }
  assert.ok(html.includes(` ${whenOf(now.win)} just as well.`), 'today, tonight, or tomorrow once tonight is over');
  assert.ok(html.indexOf('class="ties"') > html.indexOf('class="reasons lead"') && html.indexOf('class="ties"') < html.indexOf('class="chips"'), 'one line under the reasons');
  // The Also good shelf tags the bottles within reach of the pick in a word,
  // above it or below.
  const tagged = html => [...html.matchAll(/data-id="([^"]+)" aria-label="[^"]*">(?:(?!<\/button>)[\s\S])*<span class="shelf-tag">/g)].map(m => m[1]);
  const within = (ids, slot) => ids.every(id => Math.abs(slot.ranked.find(r => r.fragrance.id === id).score - slot.pick.score) <= PLAN_MARGIN);
  assert.ok(tagged(html).length && within(tagged(html), now), 'only bottles within reach of the pick');
  // Wearing the pick: the choice is made. Wearing one far down the list,
  // the bottles well above it go untagged too.
  state.history = [{ id: now.pick.fragrance.id, date: now.win.dateISO, slot: now.win.slot, occasion: 'daily' }];
  html = draw();
  assert.ok(!html.includes('class="ties"'));
  state.history = [{ id: now.ranked.at(-1).fragrance.id, date: now.win.dateISO, slot: now.win.slot, occasion: 'daily' }];
  html = draw();
  assert.ok(within(tagged(html), app.nowSlot()));
  assert.ok(!tagged(html).includes(now.ranked[0].fragrance.id));
  // Every bottle within a point worn lately: nothing to offer.
  state.history = ties.map((t, i) => ({ id: t.entry.fragrance.id, date: shiftISO(now.win.dateISO, -1 - i), slot: 'day' }));
  html = draw();
  const after = planTies(app.todaySlots())[app.todaySlots().indexOf(app.nowSlot())];
  assert.ok(!after.some(t => ties.some(u => u.entry.fragrance.id === t.entry.fragrance.id)), 'what he wore lately isn’t offered');
  assert.equal(html.includes('class="ties"'), after.length > 0);
});

test('Now asks what it needs once each: stars for the unrated bottle he’s wearing, then how yesterday’s wore', () => {
  wear.forgetAsked();
  const { state, draw } = nowOnToday();
  state.base = { dest: 'wear', pane: 'now' };
  let html = draw();
  const now = app.nowSlot(), pick = now.pick.fragrance.id;
  const day = shiftISO(app.state.wx.todayISO, -1);
  const worn = fragrances.find(f => f.id !== pick && f.id !== evil.id);
  assert.ok(!html.includes('class="ask'), 'nothing worn, nothing asked');

  // Worn yesterday: how it wore, under today's picks.
  const yesterday = { id: worn.id, date: day, slot: 'night', occasion: 'daily' };
  state.history = [yesterday];
  html = draw();
  assert.ok(html.includes(`How did <b>${esc(worn.name)}</b> wear yesterday?`));
  assert.ok(html.indexOf('ask-skin') > html.indexOf('class="now-picks"') && html.indexOf('ask-skin') < html.indexOf('class="also"'));
  assert.match(html, /data-action="ask-lasts" data-value="1" data-id="[^"]+" aria-pressed="false"><span>Lasted longer/);
  assert.ok(!/aria-pressed="true"/.test(html.slice(html.indexOf('ask-skin'))), 'no answer chosen for him');

  // Wearing today's pick, unrated: its stars, in the pick card, alone.
  state.history = [{ id: pick, date: now.win.dateISO, slot: now.win.slot, occasion: 'daily' }, yesterday];
  html = draw();
  assert.match(html, /<div class="ask ask-stars">/);
  assert.ok(html.indexOf('ask-stars') > html.indexOf('data-action="wear"') && html.indexOf('ask-stars') < html.indexOf('class="next-window"'), 'beside Wear this');
  assert.ok(!html.includes('ask-skin'), 'one question at a time');
  assert.equal((html.match(/data-action="ask-rate"/g) ?? []).length, 5);

  // Rating it saves the stars, and they stay this visit, saying where it moved.
  const ui = { keepingFocus(el, scope, fn) { fn(); }, render() { app.computeToday(); } };
  wear.actions['ask-rate']({ dataset: { id: pick, value: '5' }, getAttribute: () => 'false' }, ui, { detail: 1 });
  assert.equal(loadSkin()[pick].rating, 5);
  assert.ok(loadAsked()[pick].stars);
  html = draw();
  assert.match(html, /<p class="ask-said">Rated 5★\. (Still|Now) \d+(st|nd|rd|th) for (today|tonight|tomorrow)[.,]/);
  assert.match(html, /data-action="ask-rate" data-value="5" data-id="[^"]+" aria-label="5 stars"/);
  assert.match(html, /aria-checked="true" tabindex="0" data-action="ask-rate" data-value="5"/);
  assert.ok(!html.includes('ask-skin'), 'still one at a time');
  // The bottle page beside it rates it again: the stars follow, and the line about 5★ goes.
  setSkin(pick, { rating: 2 });
  html = draw();
  assert.match(html, /aria-checked="true" tabindex="0" data-action="ask-rate" data-value="2"/);
  assert.ok(!html.includes('class="ask-said"') && !html.includes('data-action="ask-skip"'));
  setSkin(pick, { rating: 5 });

  // The next visit: rated, so not asked again, even once the stars are cleared; yesterday's turn.
  state.base = { dest: 'wear', pane: 'now' };
  setSkin(pick, { rating: null });
  html = draw();
  assert.ok(!html.includes('data-action="ask-rate"'), 'asked once');
  assert.ok(html.includes('ask-skin'));

  // An answer saves at once and holds the question for the other, then Done.
  wear.actions['ask-lasts']({ dataset: { id: worn.id, value: '1' } }, ui);
  assert.equal(loadSkin()[worn.id].longevity, 1);
  assert.ok(loadAsked()[worn.id].skin, 'asked from the first answer');
  html = draw();
  assert.ok(html.includes('Saved: it lasts longer on you.'));
  assert.match(html, /data-action="ask-lasts" data-value="1" data-id="[^"]+" aria-pressed="true"/);
  assert.match(html, /data-action="ask-skip" data-kind="skin" data-id="[^"]+">Done</);
  // Changed on the bottle page meanwhile: the answer follows, and the saved line goes.
  setSkin(worn.id, { longevity: -1 });
  html = draw();
  assert.match(html, /data-action="ask-lasts" data-value="-1" data-id="[^"]+" aria-pressed="true"/);
  assert.ok(!html.includes('Saved: it lasts longer'));
  setSkin(worn.id, { longevity: 1 });
  assert.ok(draw().includes('Saved: it lasts longer on you.'), 'back as it was said');
  wear.actions['ask-projects']({ dataset: { id: worn.id, value: '-1' } }, ui);
  assert.ok(draw().includes('Saved: it lasts longer and sits closer on you.'));
  wear.actions['ask-skip']({ dataset: { id: worn.id, kind: 'skin' }, isConnected: false }, ui);
  html = draw();
  assert.ok(!html.includes('class="ask'), 'Done puts it away');
  state.base = { dest: 'wear', pane: 'now' };
  assert.ok(!draw().includes('class="ask'), 'and it never comes back');
  wear.forgetAsked();
});

test('on a phone the question a tap brings up comes into view above the tab bar, and only when it’s out of sight', t => {
  // Noon there, so Now's window can still be worn.
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  const scrolled = [];
  const ask = { scrollIntoView: o => scrolled.push(o) };
  const asked = [];
  const realDoc = globalThis.document, realRaf = globalThis.requestAnimationFrame, realMatch = globalThis.matchMedia;
  globalThis.document = { querySelector: sel => { asked.push(sel); return ask; } };
  globalThis.requestAnimationFrame = fn => fn();
  try {
    globalThis.matchMedia = () => ({ matches: false });
    wear.showAsk({ inSight: () => false });
    assert.deepEqual(scrolled, [{ block: 'nearest', behavior: 'smooth' }], 'under the bar (or past the screen): just far enough up');
    wear.showAsk({ inSight: () => true });
    assert.equal(scrolled.length, 1, 'in sight already: the page stays put');
    globalThis.matchMedia = () => ({ matches: true });
    wear.showAsk({ inSight: () => false }, '#app .pick .ask');
    assert.deepEqual(scrolled.at(-1), { block: 'nearest', behavior: 'auto' }, 'no glide with reduced motion');
    assert.deepEqual(asked, ['#app .ask', '#app .ask', '#app .pick .ask']);
    // Wear this on Now's card asks for the stars beside it; anywhere else, nothing scrolls.
    const { state } = nowOnToday();
    app.computeToday();
    const now = app.nowSlot();
    const ui = { keepingFocus(el, scope, fn) { fn(); }, render() { app.computeToday(); }, inSight: () => false };
    const button = { dataset: { ctx: now.win.slot, id: now.pick.fragrance.id }, closest: sel => (sel === '#app .pick' ? {} : null) };
    asked.length = 0;
    wear.actions.wear(button, ui);
    assert.deepEqual(asked, ['#app .pick .ask'], 'worn: its stars');
    asked.length = 0;
    wear.actions.wear(button, ui);
    assert.deepEqual(asked, [], 'taken off: no question to show');
    wear.actions.wear({ ...button, closest: () => null }, ui);
    assert.deepEqual(asked, [], 'from the bottle page: Now behind it stays put');
    state.history = [];
  } finally {
    globalThis.document = realDoc;
    globalThis.requestAnimationFrame = realRaf;
    globalThis.matchMedia = realMatch;
    wear.forgetAsked();
  }
});

test('Not now waves a question off for good; a bottle with his own nudges isn’t asked how it wore', () => {
  wear.forgetAsked();
  const a = { ...fragrances[1] }, b = { ...fragrances[2] }, c = { ...fragrances[3], personal: { rating: 4, longevity: 1, sillage: 0 } };
  assert.deepEqual(wear.askFor({ worn: a, yesterday: [b], asked: {} }), { kind: 'stars', f: a });
  assert.deepEqual(wear.askFor({ worn: { ...a, personal: { rating: 4, longevity: 0, sillage: 0 } }, yesterday: [b], asked: {} }), { kind: 'skin', f: b }, 'rated already: how yesterday’s wore');
  assert.deepEqual(wear.askFor({ worn: null, yesterday: [c, b], asked: {} }), { kind: 'skin', f: b }, 'his own nudge says it already');
  assert.equal(wear.askFor({ worn: a, yesterday: [b], asked: { [a.id]: { stars: '2026-10-01' }, [b.id]: { skin: '2026-10-01' } } }), null);
  assert.deepEqual(wear.askFor({ worn: a, yesterday: [], asked: { [a.id]: { skin: '2026-10-01' } } }), { kind: 'stars', f: a }, 'asked how it wore isn’t asked for stars');

  const { state, draw } = nowOnToday();
  state.base = { dest: 'wear', pane: 'now' };
  app.computeToday();
  const now = app.nowSlot(), pick = now.pick.fragrance.id;
  state.history = [{ id: pick, date: now.win.dateISO, slot: now.win.slot, occasion: 'daily' }];
  assert.ok(draw().includes('data-action="ask-skip" data-kind="stars"'));
  wear.actions['ask-skip']({ dataset: { id: pick, kind: 'stars' }, isConnected: false }, { render() {} });
  assert.ok(!draw().includes('class="ask'));
  assert.ok(!loadSkin()[pick], 'nothing saved');
  // Stored asks read back whole; anything else in the key is dropped.
  markAsked('x', 'skin', '2026-10-02');
  localStorage.setItem('scentcast.asked', JSON.stringify({ ...JSON.parse(localStorage.getItem('scentcast.asked')), y: { stars: 3 }, z: 'no' }));
  assert.deepEqual(loadAsked().x, { skin: '2026-10-02' });
  assert.ok(!('y' in loadAsked()) && !('z' in loadAsked()));
});

test('a trip under way puts its day above Now: today’s and tonight’s packed bottles, opening in the trip’s windows', t => {
  // Noon there, so today's day and night are both still ahead.
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  const { state, draw } = nowOnToday();
  const today = state.wx.todayISO;
  const windows = week(state.forecast).flatMap(d => [d.day, d.night].filter(Boolean));
  const at = (from, to) => ({ ...saved, fromISO: from, toISO: to, windows: windows.filter(w => w.dateISO >= from && w.dateISO <= to), events: [] });
  const keep = t => { trip.saveTrip(t); trip.forgetTrip(); };
  try {
    // Not begun, or over: nothing on Now.
    keep(at(shiftISO(today, 1), shiftISO(today, 4)));
    assert.equal(trip.tripToday(), null);
    assert.ok(!draw().includes('trip-now'));
    keep({ ...at(today, shiftISO(today, 3)), fromISO: shiftISO(today, -4), toISO: shiftISO(today, -1) });
    assert.equal(trip.tripToday(), null);

    // Under way, with a formal night tonight.
    keep({ ...at(today, shiftISO(today, 3)), fromISO: shiftISO(today, -2), events: [{ dateISO: today, slot: 'night', occasion: 'formal' }] });
    const t = trip.tripToday();
    assert.deepEqual([t.day, t.days], [3, 6]);
    const packed = packTrip(app.rankedFragrances(), withEvents(trip.loadTrip().windows, [{ dateISO: today, slot: 'night', occasion: occasionById('formal') }]), { max: 3 });
    assert.equal(t.bottles, packed.bottles.length);
    assert.deepEqual(t.picks.map(p => [p.window.slot, p.pick.id]), packed.plan.filter(p => p.window.dateISO === today).map(p => [p.window.slot, p.pick.id]), 'as the Trip pane packs');
    const night = t.picks.find(p => p.window.slot === 'night');
    assert.equal(night.occasion.id, 'formal');
    // Each window's context is stored for the bottle page, which can log the wear there.
    const ctx = state.contexts[`trip:${today}:night`];
    assert.equal(ctx.occasion.id, 'formal');
    assert.ok(ctx.entries.has(night.pick.id));
    const model = bottleModel({ dest: 'bottle', arg: night.pick.id, query: { ctx: `trip:${today}:night` } });
    assert.equal(model.ctx, `trip:${today}:night`);
    assert.equal(model.canWear, app.canWear(ctx.win, ctx.place), 'Wear this by the trip’s clock');
    assert.equal(model.canWear, true);

    const html = draw();
    assert.ok(html.indexOf('class="card trip-now"') > -1 && html.indexOf('class="card trip-now"') < html.indexOf('class="card slot"'), 'above Now’s own card');
    assert.match(html, /<h2 id="trip-now-title">.*<\/h2>/s, 'its own heading, the trip’s place escaped');
    assert.ok(html.includes('Day 3 of 6, from the ') && html.includes(' bottles you packed'));
    assert.match(html, /<a class="btn secondary compact" href="#\/wear\/trip">Trip plan/);
    assert.ok(html.includes(`data-action="open" data-ctx="trip:${today}:night" data-id="${esc(night.pick.id)}" aria-label="${esc(`Tonight: ${night.pick.name}, for formal wear`)}"`));
    assert.ok(html.includes('For formal wear</small>'));
    // Now's own ranking stays the whole wardrobe's.
    assert.equal(state.contexts[app.nowSlot().win.slot].ranked.length, app.rankedFragrances().length);

    // Worn from the trip's window: it says so.
    state.history = [{ id: night.pick.id, date: today, slot: 'night', occasion: 'formal' }];
    assert.match(draw(), /class="trip-now-pick worn"[^>]*aria-label="[^"]*, wearing"/);
  } finally {
    localStorage.removeItem('scentcast.trip');
    trip.forgetTrip();
    state.history = [];
  }
});

test('a long trip packs after Now paints, its rows holding the card’s place until then', async t => {
  // Noon there, so both of today's windows are still to come.
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  const { state, draw } = nowOnToday();
  const today = state.wx.todayISO;
  const windows = week(state.forecast).flatMap(d => [d.day, d.night].filter(Boolean));
  const pair = ['day', 'night'].map(slot => windows.find(w => w.slot === slot));
  // Past the Trip pane's 1,000 bottle-windows packed at once.
  const days = Math.ceil(1001 / (2 * app.rankedFragrances().length)) + 1;
  const long = Array.from({ length: days }, (_, i) => pair.map(w => ({ ...w, dateISO: shiftISO(today, i - 1) }))).flat();
  const frames = [];
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = cb => frames.push(cb);
  state.route = null;
  try {
    trip.saveTrip({ ...saved, fromISO: long[0].dateISO, toISO: long.at(-1).dateISO, windows: long, events: [] });
    trip.forgetTrip();
    const ui = {};
    const waiting = trip.tripToday(ui);
    assert.deepEqual([waiting.day, waiting.picks, waiting.slots], [2, null, 2]);
    const html = clean(trip.tripNowHTML(waiting), 'trip on Now, packing');
    assert.match(html, /role="status" aria-busy="true"><span class="visually-hidden">Planning today’s bottles…<\/span>(<span class="sk trip-now-sk"><\/span>){2}<\/div>/);
    assert.ok(html.includes(`Day 2 of ${days}<`) && !html.includes('you packed'), 'no count before it’s packed');
    assert.ok(draw().includes('trip-now-sk'), 'on Now');
    assert.equal(frames.length, 1);
    frames[0]();
    await new Promise(resolve => setTimeout(resolve, 0));
    const done = trip.tripToday(ui);
    assert.deepEqual(done.picks.map(p => p.window.slot), ['day', 'night']);
    assert.ok(!draw().includes('trip-now-sk'));
  } finally {
    globalThis.requestAnimationFrame = raf;
    localStorage.removeItem('scentcast.trip');
    trip.forgetTrip();
  }
});

test('a trip nine hours ahead of home reads its own day and hour: the card, its pages and Wear this', t => {
  const { state } = app;
  // Home is New York (UTC-5 in November); the trip is Tokyo (UTC+9), Nov 2–5,
  // its last two days past the forecast.
  const ny = { name: 'New York', lat: 40.71, lon: -74.01 };
  const tokyo = { name: 'Tokyo', region: 'JP', lat: 35.68, lon: 139.69, timezone: 'Asia/Tokyo' };
  const home = { ...syntheticForecast(7, { start: '2026-11-01' }), utc_offset_seconds: -5 * 3600 };
  const there = { ...syntheticForecast(7, { start: '2026-11-01' }), utc_offset_seconds: 9 * 3600 };
  const days = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'];
  const windows = days.flatMap(d => ['day', 'night'].map(slot => ({ ...windowOn(there, d, slot), ...(d >= '2026-11-04' && { typical: true, samples: 21 }) })));
  const named = picks => picks.map(p => `${p.window.dateISO} ${p.window.slot}`);
  const at = iso => {
    t.mock.timers.setTime(Date.parse(iso));
    home.fetchedAt = Date.now() - 600_000;
    state.wx = wxAt(home);
    app.computeToday();
  };
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-03T00:30:00Z') });
  Object.assign(state, { demo: { fetched: '2026-11-02', fragrances }, shared: null, active: 'demo', loc: ny, forecast: home, history: [], events: [], slot: null, route: null, error: null });
  trip.saveTrip({ place: tokyo, fromISO: days[0], toISO: days.at(-1), events: [], max: 3, windows, fetchedAt: Date.now() });
  trip.forgetTrip();
  const pane = wear.wear.panes.find(p => p.id === 'now');
  const draw = () => clean(pane.render({}, { dest: 'wear', pane: 'now' }), 'Now on a trip');
  const ui = { render() {}, keepingFocus(el, scope, f) { f(); } };
  const pageOf = p => bottleModel({ dest: 'bottle', arg: p.pick.id, query: { ctx: p.ctx } });
  try {
    assert.equal(trip.loadTrip().place.timezone, 'Asia/Tokyo', 'the trip keeps its zone');
    // 9:30 am on Nov 3 in Tokyo, 7:30 pm on Nov 2 at home: the card is
    // Tokyo's Nov 3, day 2, both its windows still to come.
    at('2026-11-03T00:30:00Z');
    assert.equal(app.todayISO(), '2026-11-02');
    let away = trip.tripToday();
    assert.deepEqual([away.day, away.days], [2, 4]);
    assert.deepEqual(named(away.picks), ['2026-11-03 day', '2026-11-03 night']);
    const [day, night] = away.picks;
    assert.deepEqual([pageOf(day).ctxLabel, pageOf(night).ctxLabel], ['Today', 'Tonight'], 'its pages say what the card says');
    assert.deepEqual([pageOf(day).canWear, pageOf(night).canWear], [true, true]);
    // Home's tonight is the morning after the trip's first night, over there.
    assert.equal(app.canWear(windows[1], tokyo), false);
    assert.equal(app.canWear(app.nowSlot().win), true, 'Now’s own window reads home’s clock');
    wear.actions.wear({ dataset: { ctx: day.ctx, id: day.pick.id } }, ui);
    assert.deepEqual(state.history.map(h => [h.id, h.date, h.slot, h.lat, h.lon]), [[day.pick.id, '2026-11-03', 'day', 35.68, 139.69]], 'on Tokyo’s date');
    assert.ok(state.history[0].wx, 'in the forecast’s weather');
    // Worn reads Tokyo's day, so the wear shows and its day can be changed.
    const worn = wardrobe.wardrobe.panes.find(p => p.id === 'worn').render({}, { dest: 'wardrobe', pane: 'worn' });
    assert.match(worn, /data-action="journal-log" data-date="2026-11-03"[^>]*aria-current="date"/);
    // Home's evening is Tokyo's morning: no "Wore something this morning?"
    // under the trip's card for home's day gone by.
    state.history = [...state.history, { id: night.pick.id, date: '2026-10-31', slot: 'night' }];
    assert.ok(draw().includes('class="card trip-now"') && !draw().includes('log-missed'));
    state.history = state.history.filter(h => h.date !== '2026-10-31');
    // 7:30 pm there: the day is over, so the card has tonight alone, and
    // the day's page no longer logs it.
    at('2026-11-03T10:30:00Z');
    away = trip.tripToday();
    assert.deepEqual(named(away.picks), ['2026-11-03 night']);
    const html = draw();
    assert.ok(html.includes('Day 2 of 4') && html.includes(`data-ctx="${night.ctx}"`) && !html.includes(`data-ctx="${day.ctx}"`));
    assert.equal(pageOf(day).canWear, false);
    // Past 11 pm there, its day is done: no card until the morning.
    at('2026-11-03T14:30:00Z');
    assert.equal(trip.tripToday(), null);
    assert.ok(!draw().includes('trip-now'));

    // Nov 4 there, with home's forecast out of reach: the trip's day shows
    // from its saved weather above the message, and still logs, but typical
    // weather isn't the weather it was worn in.
    at('2026-11-04T00:30:00Z');
    Object.assign(state, { forecast: null, wx: null, today: null, error: 'Can’t reach the forecast. Check your connection and try again.' });
    const offline = draw();
    assert.ok(offline.includes('class="card trip-now"') && offline.includes('Day 3 of 4'));
    assert.ok(offline.indexOf('trip-now') < offline.indexOf('Couldn’t load the weather'));
    away = trip.tripToday();
    assert.deepEqual(named(away.picks), ['2026-11-04 day', '2026-11-04 night']);
    assert.equal(pageOf(away.picks[0]).canWear, true);
    wear.actions.wear({ dataset: { ctx: away.picks[0].ctx, id: away.picks[0].pick.id } }, ui);
    assert.deepEqual(state.history.map(h => [h.date, h.slot, 'wx' in h]), [['2026-11-04', 'day', false], ['2026-11-03', 'day', true]]);
  } finally {
    localStorage.removeItem('scentcast.trip');
    trip.forgetTrip();
    Object.assign(state, { history: [], error: null, today: null });
  }
});

test('a trip whose days are all over there packs again from its saved weather, asking for none', async t => {
  // 8:30 pm in New York on Nov 3 (UTC-4 in the fixture): past midnight in London.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-04T00:30:00Z') });
  const { state } = app;
  const home = syntheticForecast(8, { start: '2026-11-01' });
  Object.assign(state, { forecast: home, wx: summarize(home), demo: { fetched: '2026-11-03', fragrances }, shared: null, active: 'demo', route: { dest: 'wear', pane: 'trip' } });
  assert.equal(state.wx.todayISO, '2026-11-03');
  const london = { name: 'London', region: 'England', lat: 51.51, lon: -0.13, timezone: 'Europe/London' };
  const days = week(home, Date.parse('2026-11-01T14:00:00Z')).flatMap(d => [d.day, d.night].filter(Boolean)).filter(w => w.dateISO <= '2026-11-03');
  const realFetch = globalThis.fetch, realDoc = globalThis.document;
  const asked = [];
  globalThis.fetch = async url => { asked.push(String(url)); throw new Error('no fetch expected'); };
  globalThis.document = { querySelector: () => null, getElementById: () => null, activeElement: null };
  const ui = { renderPage() {}, refocus() { return false; }, inSight() { return true; }, keepingFocus(el, scope, f) { f(); } };
  try {
    trip.saveTrip({ place: london, fromISO: '2026-11-01', toISO: '2026-11-03', events: [], max: 3, windows: days, fetchedAt: Date.now() });
    trip.forgetTrip();
    trip.actions['trip-edit'](null, ui);
    trip.changes['trip-from']({ value: '2026-11-03' }, ui);
    trip.changes['trip-to']({ value: '2026-11-03' }, ui);
    await trip.forms['trip-pack'](null, ui);
    const back = trip.loadTrip();
    assert.deepEqual([back.fromISO, back.toISO], ['2026-11-03', '2026-11-03']);
    assert.deepEqual(back.windows.map(w => `${w.dateISO} ${w.slot}`), ['2026-11-03 day', '2026-11-03 night'], 'the weather saved for it');
    assert.deepEqual(asked, []);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.document = realDoc;
    localStorage.removeItem('scentcast.trip');
    trip.forgetTrip();
    state.route = null;
  }
});

test('a Trip form not planned yet keeps an outdated page from reloading out of sight, as an open sheet does', () => {
  const realDoc = globalThis.document;
  globalThis.document = { querySelector: () => null, getElementById: () => null, activeElement: null };
  const page = { renderPage() {}, inSight: () => false, keepingFocus(el, scope, f) { f(); } };
  const inForm = { closest: sel => (sel === '.trip-form' ? {} : null) };
  try {
    // The empty form, as it opens.
    trip.forgetTrip();
    trip.actions['trip-cancel'](null, page);
    trip.renderTrip();
    assert.equal(wear.unsaved(), false);
    // An event being filled in, then dates of his own.
    trip.actions['trip-ev-add'](null, page);
    assert.equal(wear.unsaved(), true);
    trip.actions['trip-ev-cancel'](null, page);
    assert.equal(wear.unsaved(), false);
    trip.changes['trip-to']({ value: shiftISO(app.todayISO(), 6) }, page);
    assert.equal(wear.unsaved(), true);
    // A planned trip: its plan is saved, and so is a count changed on it.
    trip.saveTrip(saved);
    trip.actions['trip-cancel'](null, page);
    assert.equal(wear.unsaved(), false);
    trip.actions['trip-max']({ dataset: { value: '4' }, closest: () => null }, page);
    assert.equal(wear.unsaved(), false);
    // Its form opened: only a change counts.
    trip.actions['trip-edit'](null, page);
    assert.equal(wear.unsaved(), false);
    trip.actions['trip-max']({ dataset: { value: '2' }, ...inForm }, page);
    assert.equal(wear.unsaved(), true);
    trip.actions['trip-cancel'](null, page);
    assert.equal(wear.unsaved(), false);
  } finally {
    localStorage.removeItem('scentcast.trip');
    trip.actions['trip-cancel'](null, page);
    trip.forgetTrip();
    globalThis.document = realDoc;
  }
});

test('Out all day? names one bottle that suits both of today’s windows, and only while it can', t => {
  // The morning of the fixture's first day, where the trip below is under way.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-09-28T13:00:00Z') });
  const { state } = app;
  const hot = syntheticForecast(8, { start: '2026-09-28', hot: d => d === '2026-09-28' });
  const morning = (forecast, history = []) => {
    Object.assign(state, { demo: { fetched: '2026-09-28', fragrances }, forecast, wx: summarize(forecast, Date.parse('2026-09-28T13:00:00Z')), loc: { name: 'Here', lat: 40, lon: -74 }, shared: null, active: 'demo', slot: null, history });
    app.computeToday();
    return wear.allDayPick();
  };
  try {
    const f = morning(hot);
    const [day, night] = app.todaySlots();
    assert.deepEqual([day.win.dateISO, night.win.dateISO], ['2026-09-28', '2026-09-28']);
    assert.notEqual(day.pick.fragrance.id, night.pick.fragrance.id);
    const alone = packTrip(app.rankedFragrances(), [day.win, night.win], { max: 1 });
    assert.ok(f && !alone.uncovered.length);
    assert.equal(f.id, alone.bottles[0].record.id, 'as --pack --max 1 packs it');
    const html = wear.wear.panes.find(p => p.id === 'now').render({}, { dest: 'wear', pane: 'now' });
    assert.ok(html.includes('<p class="all-day">') && html.includes(`data-ctx="day" data-id="${esc(f.id)}">${esc(f.name)}</button> suits today and tonight.`));
    assert.ok(html.indexOf('class="all-day"') > html.indexOf('class="now-picks"') && html.indexOf('class="all-day"') < html.indexOf('class="also"'));
    // On a trip, the trip's card says what's in the bag for today and tonight.
    trip.saveTrip({ ...saved, fromISO: '2026-09-27', toISO: '2026-09-30', windows: week(hot, Date.parse('2026-09-28T13:00:00Z')).flatMap(d => [d.day, d.night].filter(Boolean)), events: [] });
    trip.forgetTrip();
    const away = wear.wear.panes.find(p => p.id === 'now').render({}, { dest: 'wear', pane: 'now' });
    assert.ok(away.includes('class="card trip-now"') && !away.includes('class="all-day"'));
    localStorage.removeItem('scentcast.trip');
    trip.forgetTrip();
    assert.equal(wear.allDayHTML(null, 'day'), '');
    assert.ok(!wear.allDayHTML(evil, 'day').includes(EVIL), 'escaped');

    // Worn yesterday, it gives way, as Now's picks do; one saved for an event later on sits out.
    assert.notEqual(morning(hot, [{ id: f.id, date: '2026-09-27', slot: 'night', occasion: 'daily' }])?.id, f.id);
    morning(hot);
    state.ahead = [{ pick: { fragrance: f } }];
    assert.notEqual(wear.allDayPick()?.id, f.id);
    // A wear logged today, or the day over: nothing to say.
    assert.equal(morning(hot, [{ id: day.pick.fragrance.id, date: '2026-09-28', slot: 'day', occasion: 'daily' }]), null);
    state.wx = summarize(hot, Date.parse('2026-09-28T23:00:00Z'));
    app.computeToday();
    assert.equal(wear.allDayPick(), null, 'tonight and tomorrow aren’t one day out');
    // Tonight planned for an occasion: it takes its own best.
    app.setEvent('2026-09-28', 'night', 'date');
    assert.equal(morning(hot), null);
    app.setEvent('2026-09-28', 'night', null);
    // A mild day and a cool night no one bottle suits: nothing rather than a weak suggestion.
    const split = syntheticForecast(8, { start: '2026-09-28' });
    assert.equal(morning(split), null);
    const [d2, n2] = app.todaySlots();
    assert.ok(packTrip(app.rankedFragrances(), [d2.win, n2.win], { max: 1 }).uncovered.length);
  } finally {
    for (const e of [...state.events]) app.setEvent(e.dateISO, e.slot, null);
    localStorage.removeItem('scentcast.trip');
    trip.forgetTrip();
    state.history = [];
    state.ahead = [];
  }
});

test('Out all day? never names a bottle he rates 2★ or lower, and reads the best as Now does', () => {
  const { state } = app;
  // A 90°F day where Jean Lowe Summer Vibes is the one fresh bottle of five.
  const list = ['Jean Lowe Summer Vibes', 'Cream Velvet', 'Amber Empire', 'CH Men Prive', 'Liquid Brun'].map(n => fragrances.find(f => f.name === n));
  const hot = syntheticForecast(8, { start: '2026-09-28', hot: d => d === '2026-09-28' });
  const morning = stars => {
    localStorage.removeItem('scentcast.skin');
    if (stars) setSkin(list[0].id, { rating: stars }, '2026-09-28');
    Object.assign(state, { demo: { fetched: '2026-09-28', fragrances: list }, forecast: hot, wx: summarize(hot, Date.parse('2026-09-28T13:00:00Z')), loc: { name: 'Here', lat: 40, lon: -74 }, shared: null, active: 'demo', slot: null, history: [], ahead: [] });
    app.computeToday();
    return { slots: app.todaySlots(), all: wear.allDayPick() };
  };
  try {
    // Rated 1★, it would still lead both windows, as a trip reads them; Now holds it back.
    const loathed = morning(1);
    assert.deepEqual(loathed.slots.map(p => p.pick.fragrance.name), ['Cream Velvet', 'Liquid Brun']);
    assert.equal(packTrip(app.rankedFragrances(), loathed.slots.map(p => p.win), { max: 1 }).bottles[0].record.id, list[0].id);
    assert.equal(loathed.all?.name, 'Cream Velvet', 'within reach of what Now ranks first in both windows');
    const html = wear.wear.panes.find(p => p.id === 'now').render({}, { dest: 'wear', pane: 'now' });
    assert.ok(!html.includes(`>${esc(list[0].name)}</button> suits today and tonight.`));
    // Rated 2★, it's still today's pick, the clear only fit: no bottle he likes suits today too.
    const disliked = morning(2);
    assert.equal(disliked.slots[0].pick.fragrance.id, list[0].id);
    assert.equal(disliked.all, null);
    assert.equal(morning(3).all, null, 'his 3★ takes both windows itself');
  } finally {
    localStorage.removeItem('scentcast.skin');
    state.history = [];
    state.ahead = [];
  }
});

test('a plan link shows what it would plan, in the plan’s words, and plans nothing until asked', () => {
  const { state } = app;
  const live = syntheticForecast(8, { start: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10) });
  const wx = summarize(live);
  const today = wx.todayISO;
  Object.assign(state, { demo: { fetched: today, fragrances }, forecast: live, wx, loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], slot: null });
  const [sat, mon] = [shiftISO(today, 3), shiftISO(today, 5)];
  const route = plan => ({ dest: 'wear', pane: 'week', arg: null, query: { plan } });
  const pane = wear.wear.panes.find(p => p.id === 'week');
  const toasts = [];
  const ui = { render() { app.computeToday(); }, showToast(html) { toasts.push(html); } };
  app.setEvent(sat, 'night', 'date');
  try {
    const text = `${mon} office; ${shiftISO(today, -2)} night formal;${sat} night formal`;
    const link = route(text);
    const plan = wear.linkedPlan(link);
    assert.deepEqual(plan.items.map(i => [i.dateISO, i.slot, i.occasion.id, i.past, i.was?.id ?? null]),
      [[shiftISO(today, -2), 'night', 'formal', true, null], [sat, 'night', 'formal', false, 'date'], [mon, 'day', 'office', false, null]], 'in time order');
    const html = clean(pane.render({}, link), 'Week with a plan link');
    assert.ok(html.indexOf('class="card plan-link"') < html.indexOf('class="card week"'), 'over the Week');
    assert.match(html, /Plan these 2\?/);
    assert.ok(html.includes(`<b>${cap(eventPhrase({ dateISO: sat, slot: 'night', occasion: occasionById('formal') }, today))}</b><small>In place of a date</small>`));
    // Gone by, in the words eventPhrase has for a far date: "tonight" would be today's.
    assert.ok(html.includes(`<b>Formal wear on the night of ${shortDate(shiftISO(today, -2))}</b><small>Gone by</small>`));
    assert.match(html, /data-action="plan-link-apply">.*Plan them<\/button><button class="btn tertiary compact" data-action="plan-link-skip">Not now<\/button>/s);
    assert.equal(app.eventAt({ dateISO: sat, slot: 'night' }).occasion, 'date', 'nothing planned by opening it');
    assert.equal(app.eventAt({ dateISO: mon, slot: 'day' }), null);

    // Not now: nothing planned, and the link's plan leaves the URL.
    state.base = state.route = route(text);
    wear.actions['plan-link-skip']({}, ui);
    assert.deepEqual(state.base.query, {});
    assert.equal(app.eventAt({ dateISO: mon, slot: 'day' }), null);
    assert.ok(!pane.render({}, state.base).includes('plan-link'));

    // Plan them: each still to come, one there already giving way.
    state.base = state.route = route(text);
    wear.actions['plan-link-apply']({}, ui);
    assert.equal(app.eventAt({ dateISO: sat, slot: 'night' }).occasion, 'formal');
    assert.equal(app.eventAt({ dateISO: mon, slot: 'day' }).occasion, 'office');
    assert.ok(!state.events.some(e => e.dateISO < today));
    assert.deepEqual(state.base.query, {});
    // The long form, up to four lines: a week's plans don't fit two on a phone.
    assert.match(toasts.at(-1), /^<span class="note">Planned formal wear (on \w+day night|tomorrow night) and the office on \w+day\.<\/span>$/);
    const board = pane.render({}, state.base);
    assert.ok(!board.includes('plan-link'));
    assert.match(board, /aria-label="[^"]+ night: [^"]+, for formal wear[",]/, 'the Week plans around it');

    // Answered with a bottle page docked beside the Week: Back onto the
    // Week's entry, which still has the plan, doesn't ask again, and the
    // Week drops it from the URL.
    for (const e of [...state.events]) app.setEvent(e.dateISO, e.slot, null);
    state.base = route(`${mon} office`);
    state.route = { dest: 'bottle', pane: null, arg: '1', query: { ctx: 'w:x' } };
    wear.actions['plan-link-skip']({}, ui);
    const back = state.base = state.route = route(`${mon} office`);
    assert.ok(!pane.render({}, back).includes('plan-link'));
    pane.after({}, back);
    assert.deepEqual(back.query, {});
    assert.match(pane.render({}, route(`${mon} office`)), /Plan this\?/, 'once only: the link opened again asks');
    app.setEvent(sat, 'night', 'formal');
    app.setEvent(mon, 'day', 'office');

    // Opened again: nothing new; a link that doesn't read says so, and plans nothing.
    const again = pane.render({}, route(text));
    assert.match(again, /Nothing new to plan/);
    assert.ok(again.includes('<small>Planned already</small>') && !again.includes('plan-link-apply'));
    const bad = clean(pane.render({}, route('next saturday: a wedding')), 'bad plan link');
    assert.match(bad, /Couldn’t read this plan/);
    assert.ok(!bad.includes('plan-link-apply'));
    assert.equal(wear.linkedPlan({ dest: 'wear', pane: 'week', query: {} }), null);
    // Its words escaped like the rest.
    assert.ok(!wear.planLinkHTML({ items: [{ dateISO: sat, slot: 'night', occasion: { ...occasionById('formal'), phrase: EVIL }, past: false, was: null }] }, today).includes(EVIL));
  } finally {
    for (const e of [...state.events]) app.setEvent(e.dateISO, e.slot, null);
    state.base = state.route = null;
  }
});

test('a plan link opened after one of today’s windows has ended calls it gone by, as the Week no longer shows it', t => {
  // 10:59 pm at the place (UTC-4), with the forecast just in.
  const nowMs = Date.parse('2026-11-03T02:59:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  const { state } = app;
  const live = { ...syntheticForecast(8, { start: '2026-11-02' }), fetchedAt: nowMs };
  Object.assign(state, { demo: { fetched: '2026-11-02', fragrances }, forecast: live, wx: summarize(live, nowMs), loc: { name: 'Here', lat: 40.7, lon: -74 }, shared: null, active: 'demo', history: [], slot: null });
  const route = plan => ({ dest: 'wear', pane: 'week', arg: null, query: { plan } });
  const pane = wear.wear.panes.find(p => p.id === 'week');
  const toasts = [];
  const ui = { render() { app.computeToday(); }, showToast(html) { toasts.push(html); } };
  try {
    assert.match(pane.render({}, route('2026-11-02 night formal')), /Plan this\?.*Formal wear tonight/s, 'still on');
    // A tap after 11 finds tonight over: nothing planned, and the card says so.
    state.base = state.route = route('2026-11-02 night formal');
    t.mock.timers.tick(2 * 60e3);
    wear.actions['plan-link-apply']({}, ui);
    assert.deepEqual(state.events, [], 'nothing planned for a window no one will see');
    assert.deepEqual(toasts, []);
    assert.equal(state.base.query.plan, '2026-11-02 night formal', 'the card stays to say why');
    // Opened at 11:30 pm: the Week starts tomorrow, and tonight is gone by.
    t.mock.timers.tick(29 * 60e3);
    state.wx = summarize(live, Date.now());
    assert.equal(state.wx.todayISO, '2026-11-02');
    assert.ok(!app.computeWeek().some(d => d.dateISO === '2026-11-02'), 'the Week has nothing left of today');
    const plan = wear.linkedPlan(route('2026-11-02 night formal; 2026-11-03 night formal'));
    assert.deepEqual(plan.items.map(i => [i.dateISO, i.past]), [['2026-11-02', true], ['2026-11-03', false]]);
    const html = clean(pane.render({}, route('2026-11-02 night formal')), 'a plan link for a window over');
    assert.match(html, /Nothing new to plan/);
    assert.ok(html.includes('<b>Formal wear on the night of Nov 2</b><small>Gone by</small>'), 'not "Formal wear tonight" to plan');
    assert.ok(!html.includes('plan-link-apply'));

    // At 5:30 pm, the day window is over and tonight's still to come.
    state.wx = summarize(live, Date.parse('2026-11-02T21:30:00Z'));
    assert.deepEqual(wear.linkedPlan(route('2026-11-02 office; 2026-11-02 night formal')).items.map(i => [i.slot, i.past]), [['day', true], ['night', false]]);
    state.wx = summarize(live, Date.parse('2026-11-02T20:30:00Z'));
    assert.deepEqual(wear.linkedPlan(route('2026-11-02 office')).items.map(i => i.past), [false], 'until 5');
  } finally {
    for (const e of [...state.events]) app.setEvent(e.dateISO, e.slot, null);
    state.base = state.route = null;
  }
});

// ---------- Planning the week from the Week ----------

test('the Week’s Plan sheet has a choice for every window it shows, and none for one that’s over', () => {
  const days = [
    { dateISO: '2026-11-09', name: 'Monday', isToday: true, day: null, night: { win: {} } },
    { dateISO: '2026-11-10', name: 'Tuesday', day: { win: {} }, night: { win: {} } },
    { dateISO: '2026-11-11', name: 'Wednesday', day: { win: {} }, night: { win: {} } },
  ];
  const events = [{ dateISO: '2026-11-10', slot: 'night', occasion: 'date' }];
  const planned = win => events.find(e => e.dateISO === win.dateISO && e.slot === win.slot) ?? null;
  const rows = wear.weekPlanRows(days, planned);
  assert.deepEqual(rows.map(r => [r.dateISO, r.day, r.night]), [['2026-11-09', null, ''], ['2026-11-10', '', 'date'], ['2026-11-11', '', '']]);
  const html = wear.weekPlanSheetHTML(rows);
  assert.equal(html.match(/<select /g).length, 5, 'this morning is over: no choice for it');
  assert.match(html, /<span class="wkp-over">Over<\/span>/);
  assert.match(html, /<span class="visually-hidden">Today, night<\/span><select class="" data-field="week-plan-set" data-date="2026-11-09" data-slot="night">/);
  const tuesdayNight = html.slice(html.indexOf('data-date="2026-11-10" data-slot="night"'));
  assert.match(tuesdayNight.slice(0, tuesdayNight.indexOf('</select>')), /<option value="date" selected>Date Night<\/option>/, 'a planned window shows its plan');
  assert.match(html, /<span class="visually-hidden">Tuesday, night<\/span><select class="on"/, 'and is marked');
  assert.match(html, /<option value=""( selected)?>No plan<\/option>/);
  for (const o of OCCASIONS) assert.ok(html.includes(`<option value="${o.id}"`), `${o.label} can be planned`);
  assert.match(html, /<p class="wkp-said" role="status" id="week-plan-live"><\/p>/, 'the status line is drawn empty, so what a choice did is announced');
  // A day whose windows are both over isn't listed (11:30 pm).
  assert.deepEqual(wear.weekPlanRows([{ dateISO: '2026-11-09', name: 'Monday', isToday: true, day: null, night: null }, days[1]], planned).map(r => r.dateISO), ['2026-11-10']);
});

test('an occasion’s picks lead to the pairs that suit it', () => {
  const html = wear.occasionLayerHTML(occasionById('date'));
  assert.match(html, /^<p class="occ-layer"><a class="link-btn" href="#\/wear\/layer\?for=date" data-focus="occ-layer">Or layer two for a date<svg/);
  assert.match(wear.occasionLayerHTML(occasionById('office')), /href="#\/wear\/layer\?for=office"[^>]*>Or layer two for the office</);
});

test('the Plan sheet lists the plans made further out than the Week shows, each with Clear', () => {
  const rows = [{ dateISO: '2026-11-09', name: 'Monday', isToday: true, day: '', night: '' }, { dateISO: '2026-11-15', name: 'Sunday', day: '', night: 'date' }];
  const events = [
    { dateISO: '2026-12-12', slot: 'night', occasion: 'formal' },
    { dateISO: '2026-11-15', slot: 'night', occasion: 'date' },
    { dateISO: '2026-11-21', slot: 'night', occasion: 'nightout' },
    { dateISO: '2026-11-21', slot: 'day', occasion: 'office' },
    { dateISO: '2026-11-30', slot: 'day', occasion: 'gone' },
  ];
  const later = wear.laterPlans(events, rows);
  assert.deepEqual(later.map(e => `${e.dateISO} ${e.slot} ${e.occasion.id}`), ['2026-11-21 day office', '2026-11-21 night nightout', '2026-12-12 night formal'], 'soonest first, the day before its night; the Week’s own and an occasion it doesn’t know left out');
  const html = wear.weekPlanSheetHTML(rows, { later });
  assert.match(html, /<p class="list-title" id="week-later-title">Later<\/p>\s*<ul class="wkp-later" aria-labelledby="week-later-title">/);
  assert.equal(html.match(/data-action="week-plan-clear"/g).length, 3);
  assert.match(html, /<b>Sat, Dec 12<\/b><small>Formal · night<\/small><\/span>\s*<button class="btn tertiary compact" data-action="week-plan-clear" data-date="2026-12-12" data-slot="night">Clear<span class="visually-hidden">: formal wear on the night of Dec 12<\/span><\/button>/);
  assert.match(html, /<b>Sat, Nov 21<\/b><small>Office · day<\/small>/);
  // With none, the sheet is as it was.
  assert.doesNotMatch(wear.weekPlanSheetHTML(rows), /Later|week-plan-clear/);
  assert.deepEqual(wear.laterPlans(events, []).length, 4, 'before the Week has rows, every plan is further out');
});

test('a choice in the Plan sheet says what it did, in the plan’s own words', () => {
  const date = occasionById('date'), formal = occasionById('formal');
  const win = { dateISO: '2026-11-13', slot: 'night' };
  assert.equal(wear.weekPlanSaid(win, date, null, '2026-11-09', { name: 'Amber Empire' }), 'Planned: a date on Friday night, with Amber Empire.');
  assert.equal(wear.weekPlanSaid(win, formal, date, '2026-11-09', { name: 'Sticky Fingers' }), 'Planned: formal wear on Friday night, with Sticky Fingers.');
  assert.equal(wear.weekPlanSaid(win, null, date, '2026-11-09'), 'No plan for a date on Friday night any more.');
  assert.equal(wear.weekPlanSaid({ dateISO: '2026-11-09', slot: 'night' }, date, null, '2026-11-09'), 'Planned: a date tonight.');
  assert.equal(wear.weekPlanSaid(win, date, date, '2026-11-09'), '', 'the same choice again changes nothing');
  assert.equal(wear.weekPlanSaid(win, null, null, '2026-11-09'), '');
});

test('the Week offers Plan beside its heading, and the sheet’s choices save through the view’s own handlers', () => {
  const html = wear.weekHTML([]);
  assert.match(html, /<button class="btn tertiary compact wk-plan" data-action="week-plan" aria-label="Plan a day or night for an occasion">/);
  assert.equal(typeof wear.actions['week-plan'], 'function');
  assert.equal(typeof wear.changes['week-plan-set'], 'function');
  assert.equal(typeof wear.sheets['week-plan'], 'function');
});

test('the Occasion pane’s place sheet offers the way home only once another place is chosen', () => {
  const home = { name: 'New York' };
  const atHome = placeSheetHTML({ for: 'occ' }, [], home);
  assert.doesNotMatch(atHome, /Back to New York|class="or"/, 'already there: it led nowhere');
  assert.match(placeSheetHTML({ for: 'occ', away: true }, [], home), /data-action="place-home"[^>]*>.*<span>Back to New York<\/span>/s);
  assert.match(placeSheetHTML({ for: 'trip' }, [], home), /<span>Here, in New York<\/span>/, 'a trip can still be planned here');
});

test('an occasion’s plan and the way to its pairs stand under its pick, not over it', async () => {
  const when = await import('../src/views/wear/when.js');
  // The bar is the date, the place and Day or Night alone.
  const bar = when.whenBarHTML({ home: { name: 'New York' }, today: '2026-12-01', slot: 'night', wx: { night: { dateISO: '2026-12-01' } } });
  assert.doesNotMatch(bar, /occ-plan/);
  assert.equal(wear.occasionMoreHTML({}), '');
  const more = wear.occasionMoreHTML({ plan: '<p class="occ-plan">P</p>', layer: '<p class="occ-layer">L</p>' });
  assert.match(more, /^<div class="occ-more"><p class="occ-plan">P<\/p><p class="occ-layer">L<\/p><\/div>$/);
});

test('the hero’s shape is read with its transitions off, as it lands, and put back after', async () => {
  const { landedAspect } = await import('../src/app/sheets.js');
  const set = [];
  const el = {
    style: { setProperty: (k, v, p) => set.push(['set', k, v, p]), removeProperty: k => set.push(['remove', k]) },
    get clientWidth() { return 390; },
    // The height a reflow gives once nothing is in flight.
    get clientHeight() { return set.length % 2 ? 304 : 148; },
  };
  assert.equal(landedAspect(el), 390 / 304);
  assert.deepEqual(set, [['set', 'transition', 'none', 'important'], ['remove', 'transition']]);
  assert.equal(landedAspect({ style: el.style, clientWidth: 390, clientHeight: 0 }, 2), 2, 'no height yet: the fallback');
});
