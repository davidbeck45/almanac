// The Best fit switch (Now, the Week and Occasion; state.js setBestFit): on,
// every list ranked at home goes by fit alone, so a bottle worn last night can
// be today's pick, and every screen that reads those lists agrees with them.
// So does the CLI's --best. The engine's side of it (planWindows' `rotate:
// false`) is in engine.test.js, the toss-ups' in contrast.test.js.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pinCLI } from './at.mjs';
import { rank, rankEvent } from '../src/engine.js';
import { occasionById } from '../src/occasions.js';
import { summarize, week } from '../src/weather.js';
import { journalToken, shiftISO } from '../src/history.js';
import { matchPct } from '../src/ui.js';
import * as app from '../src/app/state.js';
import * as wear from '../src/views/wear.js';
import * as trip from '../src/views/wear/trip.js';
import * as when from '../src/views/wear/when.js';
import * as wardrobe from '../src/views/wardrobe.js';
import { compareModel } from '../src/views/compare.js';
import { bottleModel } from '../src/views/bottle.js';
import { backupExport } from '../src/backup.js';
import { syntheticForecast } from './fixtures.js';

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
const { state } = app;

// Noon on the fixture's first day, so today's day and night are both ahead.
const NOW = Date.parse('2026-09-28T16:00:00Z'), TODAY = '2026-09-28', YESTERDAY = '2026-09-27';
const forecast = syntheticForecast(8);
const wx = summarize(forecast, NOW);
const topOf = (win, occasion = null) => rankEvent(app.rankedFragrances(), win, occasion)[0];

// The app at that noon, with David's wardrobe, a journal and the switch set.
function home(t, { history = [], on = false, ...rest } = {}) {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  Object.assign(state, {
    demo: { fetched: TODAY, fragrances }, forecast, wx, loc: { name: 'Here', lat: 40, lon: -74 }, shared: null, active: 'demo', slot: null, occasionSlot: null,
    history, events: [], ahead: [], contexts: {}, bestFit: on, welcomed: true, base: { dest: 'wear', pane: 'now' }, route: { dest: 'wear', pane: 'now' }, ...rest,
  });
  t.after(() => Object.assign(state, { bestFit: false, history: [], events: [], ahead: [], slot: null, ownedSort: 'brand' }));
}
const pane = (id, arg) => {
  app.computeToday();
  return wear.wear.panes.find(p => p.id === id).render({}, { dest: 'wear', pane: id, arg });
};
const wore = (f, dateISO = YESTERDAY, slot = 'night') => ({ id: f.id, date: dateISO, slot, occasion: 'daily' });
const flip = on => { state.bestFit = on; };

test('the switch is named by the words beside it, says what each way means, and stands only where bottles take turns', t => {
  const off = wear.bestFitHTML(false);
  // Its words are its label, so a tap on them flips it, and they're said once.
  assert.match(off, /^<label class="best-fit" title="([^"]+)"><span aria-hidden="true">Best fit<\/span><button class="switch" role="switch" aria-checked="false" data-action="best-fit" data-id="best-fit" aria-label="Best fit" aria-describedby="best-fit-note">.*<\/button><span class="visually-hidden" id="best-fit-note">\1<\/span><\/label>$/);
  assert.match(off, /On, picks are the top match even if you wore it lately\. Off, bottles take turns\./);
  assert.match(wear.bestFitHTML(true), /aria-checked="true"/);
  home(t);
  for (const [id, arg] of [['now'], ['week'], ['occasion', 'date']]) assert.equal(pane(id, arg).match(/data-action="best-fit"/g)?.length, 1, id);
  // A list of one has nothing to take turns with.
  state.demo = { fetched: TODAY, fragrances: fragrances.slice(0, 1) };
  for (const [id, arg] of [['now'], ['week'], ['occasion', 'date']]) assert.ok(!pane(id, arg).includes('best-fit'), id);
});

test('on, Now shows each window’s best, worn last night or not, and says when he wore it', t => {
  home(t);
  const best = { day: topOf(wx.day), night: topOf(wx.night) };
  state.history = [wore(best.day.fragrance)];
  const turns = pane('now');
  assert.notEqual(state.today.day.pick.fragrance.id, best.day.fragrance.id, 'taking turns, last night’s bottle sits out');
  assert.ok(!turns.includes('<span>Worn yesterday</span>'));

  flip(true);
  const html = pane('now');
  for (const slot of ['day', 'night']) {
    const p = state.today[slot];
    assert.equal(p.pick.fragrance.id, best[slot].fragrance.id, slot);
    assert.equal(matchPct(p.pick), matchPct(best[slot]), `${slot}: its own match, nothing off for the wear`);
    assert.deepEqual(p.ranked, rankEvent(app.rankedFragrances(), p.win, null));
    assert.equal(state.contexts[slot].rotate, false, 'its list says how it was ranked');
  }
  // In the nudge's line on the card, not among the reasons it fits.
  assert.match(html, /<p class="nudge"><svg.*<\/svg><span>Worn yesterday<\/span><\/p>/s);
  assert.ok(!state.today.day.ranked.some(r => r.reasons.some(x => /^(Worn|Picked|Not worn|Saved)/.test(x.text))));
  // A wear logged for the window is still what its card shows.
  const other = state.today.day.ranked.at(-1).fragrance;
  state.history = [{ ...wore(other, TODAY, 'day') }];
  pane('now');
  assert.equal(state.today.day.pick.fragrance.id, other.id);
  assert.equal(state.today.day.ranked[0].fragrance.id, best.day.fragrance.id, 'and Also good leads with the best fit');
});

test('on, the Week is each window’s best fit, agrees with Now, and marks nothing as due or saved', t => {
  home(t);
  const best = topOf(wx.day).fragrance;
  // A month idle but for the day's best, worn last night: taking turns, the Week nudges one in.
  const history = [wore(best), ...app.activeFragrances().filter(f => f.id !== best.id).map((f, i) => wore(f, shiftISO(TODAY, -40 - (i % 9))))];
  // And a formal night on Thursday.
  Object.assign(state, { history, events: [{ dateISO: '2026-10-01', slot: 'night', occasion: 'formal' }] });
  const turns = pane('week');
  assert.match(turns, /due a turn/);
  assert.match(turns, /a plan gets its best bottle, saved until then/);

  flip(true);
  const html = pane('week');
  const windows = app.computeWeek().flatMap(d => [d.day, d.night]).filter(Boolean);
  for (const p of windows) {
    assert.equal(p.pick.fragrance.id, topOf(p.win, p.win.occasion ?? null).fragrance.id, `${p.win.dateISO} ${p.win.slot}`);
    assert.ok(!p.pick.nudged && !p.ranked.some(r => r.parts.saved));
  }
  assert.deepEqual(windows.slice(0, 2).map(p => p.pick.fragrance.id), app.todaySlots().map(p => p.pick.fragrance.id), 'as Now has today');
  assert.match(html, /<div class="wk-how"><p>The best fit for each day and night, repeats and all\.<\/p><label class="best-fit"/);
  assert.ok(!html.includes('due a turn') && !html.includes('saved until then'));
  assert.match(html, /<span><svg[^>]*>.*<\/svg>a plan gets its best bottle<\/span>/s, 'the plan’s own mark stays');
  // The Plan sheet makes no promise about the days before, which it no longer keeps.
  const sheet = () => wear.sheets['week-plan']({});
  assert.match(sheet(), /It gets that occasion’s best bottle\.<\/p>/);
  flip(false);
  assert.match(sheet(), /It gets that occasion’s best bottle, and the days before leave the bottle be\.<\/p>/);
  // Drawn without the switch (a list of one), the line is a plain one.
  assert.ok(!wear.weekHTML([]).includes('best-fit'));
});

test('on, an occasion’s pick is the best for it; off, one that stands in for a bottle worn lately is only the pick', t => {
  home(t);
  const date = occasionById('date');
  const win = when.eventWindow(date.slot).win;
  const best = topOf(win, date);
  assert.match(pane('occasion', 'date'), /<p class="kicker">Best for a date<\/p>/, 'nothing worn: it’s the best either way');
  state.history = [wore(best.fragrance)];
  const turns = pane('occasion', 'date');
  assert.notEqual(state.contexts.occ.ranked[0].fragrance.id, best.fragrance.id);
  assert.match(turns, /<p class="kicker">Pick for a date<\/p>/, 'a better one gave way to it');
  assert.ok(!turns.includes('Best for a date'));

  flip(true);
  const html = pane('occasion', 'date');
  assert.deepEqual(state.contexts.occ.ranked, rankEvent(app.rankedFragrances(), win, date));
  assert.equal(state.contexts.occ.pick.fragrance.id, best.fragrance.id);
  assert.match(html, /<p class="kicker">Best for a date<\/p>/);
  assert.match(html, /<p class="nudge">.*<span>Worn yesterday<\/span><\/p>/s);
  // One the nudge brought back is neither.
  assert.equal(wear.occasionKicker([{ ...best, nudged: true }], date), 'Due a wear');
});

test('on, a window’s toss-ups are every bottle as good for it: tonight’s pick is offered for today, and one worn last night', t => {
  home(t);
  // Near twins, one a hair more a day scent and one a hair more a night one.
  const base = fragrances.find(f => f.name.startsWith('Supremacy')), votes = base.dayNight.day + base.dayNight.night;
  const twin = (id, name, night) => ({ ...base, id, name, dayNight: { day: votes * (1 - night), night: votes * night } });
  state.demo = { fetched: TODAY, fragrances: [twin('dawn', 'Dawn', 0.496), twin('dusk', 'Dusk', 0.504)] };
  const offered = html => [...(html.match(/<p class="ties">.*?<\/p>/s)?.[0] ?? '').matchAll(/data-id="([^"]+)"/g)].map(m => m[1]);
  const weekTies = () => app.computeWeek()[0].day.ties.map(tie => tie.entry.fragrance.id);
  assert.deepEqual([offered(pane('now')), weekTies()], [[], []], 'taking turns, tonight wears the other');
  assert.deepEqual(app.todaySlots().map(p => p.pick.fragrance.id), ['dawn', 'dusk']);
  flip(true);
  assert.deepEqual([offered(pane('now')), weekTies()], [['dusk'], ['dusk']]);
  assert.deepEqual(app.todaySlots().map(p => p.pick.fragrance.id), ['dawn', 'dusk'], 'the picks as they were');
  // Tonight planned for formal wear, which names its ties: Dawn, worn last night, sits out only while bottles take turns.
  Object.assign(state, { events: [{ dateISO: TODAY, slot: 'night', occasion: 'formal' }], history: [wore({ id: 'dawn' })] });
  assert.deepEqual(offered(pane('occasion', 'formal')), ['dawn']);
  assert.equal(state.contexts.occ.pick.fragrance.id, 'dusk');
  flip(false);
  assert.deepEqual(offered(pane('occasion', 'formal')), []);
});

test('Out all day? reads the day as the switch has it', t => {
  const hot = syntheticForecast(8, { hot: d => d === TODAY });
  home(t, { forecast: hot, wx: summarize(hot, NOW) });
  app.computeToday();
  const all = wear.allDayPick();
  assert.ok(all, 'one bottle suits both');
  state.history = [wore(all)];
  app.computeToday();
  assert.notEqual(wear.allDayPick()?.id, all.id, 'taking turns, worn last night it gives way');
  state.ahead = [{ pick: { fragrance: all } }];
  flip(true);
  app.computeToday();
  state.ahead = [{ pick: { fragrance: all } }];
  assert.equal(wear.allDayPick()?.id, all.id, 'neither the wear nor a plan later on takes it off');
});

test('what reads Now’s lists agrees with them: Compare, Fits now, the Wishlist’s match and a bottle’s page', t => {
  home(t);
  const best = topOf(wx.day).fragrance;
  const [second, , switchedOff] = rankEvent(app.rankedFragrances(), wx.day, null).slice(1).map(r => r.fragrance);
  // Bottles outside the list, each worn last night: one to buy, one out of rotation.
  const want = { ...best, id: '900001', name: 'Out of the list' };
  store.set('scentcast.want', JSON.stringify([{ id: want.id, added: '2026-09-01', record: want }]));
  app.keepBottles([want]);
  state.hiding.hidden.add(switchedOff.id);
  t.after(() => state.hiding.hidden.delete(switchedOff.id));
  Object.assign(state, { ownedSort: 'fit', history: [wore(best), wore(want), wore(switchedOff)] });
  const alone = f => rank([f], wx.day, 'day', { todayISO: TODAY })[0];
  const read = on => {
    flip(on);
    app.computeToday();
    const now = state.today.day;
    const compared = compareModel({ arg: [best.id, second.id, want.id].join(',') });
    const date = app.rankContext('occ', wx.night, occasionById('date'));
    const owned = wardrobe.wardrobe.panes.find(p => p.id === 'owned').render({}, { dest: 'wardrobe', pane: 'owned' });
    const wishes = wardrobe.wardrobe.panes.find(p => p.id === 'wishlist').render({}, { dest: 'wardrobe', pane: 'wishlist' });
    const fact = f => owned.match(new RegExp(`data-bottle="${f.id}"[\\s\\S]*?<span class="own-fact[^"]*">(.*?)</span></`))?.[1].replace(/<[^>]+>/g, '');
    const page = (f, ctx) => bottleModel({ dest: 'bottle', arg: f.id, query: { ctx } });
    return { now, compared, date, fact, wishes, page };
  };

  const off = read(false);
  assert.notEqual(off.now.pick.fragrance.id, best.id);
  assert.ok(matchPct(off.compared.now.entries.get(want.id)) < matchPct(alone(want)), 'taking turns, last night’s wear counts');
  assert.ok(off.page(want, 'day').entry.parts.rotation > 0);

  const on = read(true);
  assert.equal(on.now.pick.fragrance.id, best.id);
  for (const f of [best, second]) assert.equal(on.compared.now.entries.get(f.id), on.now.ranked.find(r => r.fragrance.id === f.id), 'Compare reads Now’s own entry');
  // The bottle out of the list ranks beside them on the same terms: the same scent, the same match.
  assert.equal(matchPct(on.compared.now.entries.get(want.id)), matchPct(on.now.pick));
  assert.equal(on.compared.now.entries.get(want.id).parts.rotation, 0);
  assert.equal(on.compared.tonight.entries.get(want.id).parts.rotation, 0);
  assert.equal(on.compared.occ.entries.get(want.id).parts.rotation, 0);
  assert.equal(on.fact(best), `${matchPct(on.now.pick)}% today · Now’s pick`);
  assert.equal(on.fact(switchedOff), `${matchPct(alone(switchedOff))}% today · left out`);
  assert.ok(matchPct(alone(switchedOff)) > Number(off.fact(switchedOff).match(/^\d+/)[0]), 'its wear took some off before');
  assert.match(on.wishes, new RegExp(`${matchPct(alone(want))}%`));
  assert.ok(!off.wishes.includes(`${matchPct(alone(want))}%`));
  // Its own page, in Now's list and in the occasion's.
  for (const ctx of ['day', 'occ']) assert.equal(on.page(want, ctx).entry.parts.rotation, 0, ctx);
  assert.equal(matchPct(on.page(want, 'day').entry), matchPct(on.now.pick));
  assert.equal(on.page(best, 'day').entry, on.now.pick);
});

test('a trip’s few bottles keep taking turns, whatever the switch says', t => {
  home(t);
  t.after(trip.forgetTrip);
  const windows = week(forecast, NOW).flatMap(d => [d.day, d.night]).filter(Boolean);
  trip.saveTrip({ place: { name: 'Philadelphia', region: 'Pennsylvania', lat: 40, lon: -75.2 }, fromISO: TODAY, toISO: windows.at(-1).dateISO, events: [], max: 3, windows, fetchedAt: NOW });
  // The pane's whole plan, and the trip's day over Now's card.
  const planned = on => {
    flip(on);
    trip.forgetTrip();
    const html = pane('trip');
    return { html, today: trip.tripToday().picks.map(p => p.pick.id), rotate: state.contexts[`trip:${TODAY}:day`].rotate };
  };
  const on = planned(true);
  assert.match(on.html, /class="trip-out"/);
  assert.equal(on.rotate, true, 'a bottle ranked beside its list has its wears counted');
  assert.deepEqual(on, planned(false));
});

test('a bottle’s page says the Week’s next turn for it as the switch has the Week', t => {
  home(t);
  const best = topOf(wx.day).fragrance;
  state.history = [wore(best)];
  const turn = () => {
    app.computeToday();
    app.computeWeek();
    return bottleModel({ dest: 'bottle', arg: best.id, query: {} }).week;
  };
  const off = turn();
  assert.notEqual(off?.win.dateISO, TODAY, 'worn last night, its turn comes later');
  flip(true);
  const on = turn();
  assert.deepEqual([on.kind, on.win.dateISO, on.win.slot], ['planned', TODAY, 'day'], 'read again once it’s flipped');
});

test('flipping it saves the setting, draws again and says what changed, in a toast only when the page doesn’t show it', t => {
  home(t);
  const best = topOf(wx.day).fragrance;
  const said = [], toasts = [];
  let heroInView = true;
  const ui = {
    keepingFocus(el, scope, fn) { fn(); }, render() { pane(state.base.pane, 'date'); },
    announce(text) { said.push(text); }, showToast(html) { toasts.push(html.replace(/<[^>]+>/g, '')); }, inSight() { return heroInView; },
  };
  const tap = () => {
    said.length = toasts.length = 0;
    wear.actions['best-fit']({ dataset: { id: 'best-fit' } }, ui);
    return { on: state.bestFit, said: [...said], toasts: [...toasts] };
  };
  const prefs = () => JSON.parse(store.get('scentcast.prefs') ?? '{}');

  // Last night's bottle comes back as the pick, and the hero shows it: said to screen readers alone.
  state.history = [wore(best)];
  ui.render();
  const turned = state.today.day.pick.fragrance;
  assert.deepEqual(tap(), { on: true, said: [`Best fit today: ${best.name}.`], toasts: [] });
  assert.equal(prefs().bestFit, true);
  assert.equal(state.today.day.pick.fragrance.id, best.id);
  assert.deepEqual(tap(), { on: false, said: [`Bottles take turns again: ${turned.name} today.`], toasts: [] });
  assert.ok(!('bestFit' in prefs()), 'off is the default, stored as nothing');
  // The hero scrolled away: a toast names it.
  heroInView = false;
  assert.deepEqual(tap(), { on: true, said: [], toasts: [`Best fit today: ${best.name}.`] });
  // Turned off, it only puts things back: never a toast.
  assert.deepEqual(tap(), { on: false, said: [`Bottles take turns again: ${turned.name} today.`], toasts: [] });
  heroInView = true;
  // Nothing worn: the pick was the best fit already, which the page alone can't say.
  state.history = [];
  ui.render();
  assert.deepEqual(tap(), { on: true, said: [], toasts: [`${best.name} is already the best fit today.`] });
  tap();

  // The Week counts the picks that moved.
  state.base = state.route = { dest: 'wear', pane: 'week' };
  ui.render();
  const before = app.computeWeek().flatMap(d => [d.day, d.night]).filter(Boolean).map(p => p.pick.fragrance.id);
  const week = tap();
  const moved = app.computeWeek().flatMap(d => [d.day, d.night]).filter(Boolean).filter((p, i) => p.pick.fragrance.id !== before[i]).length;
  assert.ok(moved > 1);
  assert.deepEqual(week, { on: true, said: [`Best fit for the week: ${moved} picks changed.`], toasts: [] });
  assert.deepEqual(tap(), { on: false, said: [`Bottles take turns again: ${moved} picks changed.`], toasts: [] });

  // Occasion names what it's for.
  state.base = state.route = { dest: 'wear', pane: 'occasion', arg: 'date' };
  const date = topOf(when.eventWindow('night').win, occasionById('date')).fragrance;
  state.history = [wore(date)];
  ui.render();
  assert.deepEqual(tap(), { on: true, said: [`Best fit for a date tonight: ${date.name}.`], toasts: [] });

  // A bottle's page docked beside Now can be in one of the Week's lists: that follows too.
  tap();
  Object.assign(state, { base: { dest: 'wear', pane: 'now' }, history: [wore(best)] });
  ui.render();
  app.computeWeek();
  const ctx = `w:${TODAY}:day`;
  assert.notEqual(state.contexts[ctx].pick.fragrance.id, best.id);
  state.route = { dest: 'bottle', arg: best.id, query: { ctx } };
  tap();
  assert.equal(state.contexts[ctx].pick.fragrance.id, best.id);
});

test('what the switch did is one sentence, whichever way it went and whatever he’s wearing', () => {
  const terra = { id: '1', name: 'Terra' }, liam = { id: '2', name: 'Liam' };
  const now = { where: 'tonight', pick: terra, was: liam };
  assert.equal(wear.bestFitSaid(true, now), 'Best fit tonight: Terra.');
  assert.equal(wear.bestFitSaid(true, { ...now, was: terra }), 'Terra is already the best fit tonight.');
  assert.equal(wear.bestFitSaid(true, { ...now, worn: true }), 'You’re wearing the best fit tonight: Terra.');
  assert.equal(wear.bestFitSaid(true, { ...now, worn: true, best: liam }), 'Best fit tonight: Liam. You’re wearing Terra.');
  assert.equal(wear.bestFitSaid(false, now), 'Bottles take turns again: Terra tonight.');
  assert.equal(wear.bestFitSaid(false, { ...now, worn: true }), 'Bottles take turns again.');
  assert.equal(wear.bestFitSaid(true, { ...now, where: 'for a date on Friday night' }), 'Best fit for a date on Friday night: Terra.');
  assert.equal(wear.bestFitSaid(true, { changed: 7 }), 'Best fit for the week: 7 picks changed.');
  assert.equal(wear.bestFitSaid(true, { changed: 1 }), 'Best fit for the week: 1 pick changed.');
  assert.equal(wear.bestFitSaid(true, { changed: 0 }), 'The week’s picks are already the best fit.');
  assert.equal(wear.bestFitSaid(false, { changed: 7 }), 'Bottles take turns again: 7 picks changed.');
  assert.equal(wear.bestFitSaid(false, { changed: 0 }), 'Bottles take turns again.');
});

test('“Worn yesterday” counts from today, only as far back as a wear counts, and never the window’s own', () => {
  const win = { dateISO: '2026-10-05', slot: 'night' };
  const said = (date, slot = 'night', today = '2026-10-05') => wear.wornLately('1', win, [{ id: '1', date, slot }], today);
  assert.equal(said('2026-10-04'), 'Worn yesterday');
  assert.equal(said('2026-10-05', 'day'), 'Worn today', 'this morning, for tonight');
  assert.equal(said('2026-10-02'), 'Worn 3 days ago');
  assert.equal(said('2026-10-04', 'night', '2026-10-04'), 'Worn today', 'tomorrow night’s, read today');
  assert.equal(said('2026-10-05'), '', 'the wear it shows as Wearing');
  assert.equal(said('2026-09-20'), '', 'too long ago to have counted');
  assert.equal(wear.wornLately('2', win, [{ id: '1', date: '2026-10-04', slot: 'night' }], '2026-10-05'), '');
});

// The CLI on the synthetic forecast, as test/recommend.test.js runs it.
const script = fileURLToPath(new URL('../scripts/recommend.mjs', import.meta.url)), mock = fileURLToPath(new URL('./mock-fetch.mjs', import.meta.url));
const cli = (...args) => new Promise((resolve, reject) => {
  execFile(process.execPath, ['--import', mock, script, '--loc', '40,-74', ...args], { encoding: 'utf8' }, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout)));
});

test('the CLI’s --best answers as the app does with the switch on, window for window', async t => {
  t.after(pinCLI(new Date(NOW).toISOString()));
  // The mock's forecast starts the day before.
  const same = syntheticForecast(8, { start: YESTERDAY });
  home(t, { forecast: same, wx: summarize(same, NOW) });
  const best = ['day', 'night'].map(slot => topOf(state.wx[slot]).fragrance);
  state.history = [wore(best[0], YESTERDAY, 'day'), wore(best[1])];
  const on = new Set(app.activeFragrances().map(f => f.id));
  const journal = ['--journal', journalToken(state.history, fragrances.filter(f => !on.has(f.id)).map(f => f.id), {}, { todayISO: TODAY })];
  const thursday = '2026-10-01', formal = ['--events', `${thursday} night formal`];
  const [turns, now, text, night, week, day, later, why, whyText, event, around] = await Promise.all([
    cli(...journal, '--json'), cli(...journal, '--best', '--json'), cli(...journal, '--best'),
    cli(...journal, '--best', '--slot', 'night', '--json'), cli(...journal, '--best', '--week', '--json'),
    cli(...journal, '--best', '--date', thursday, '--json'), cli(...journal, '--best', '--date', thursday, '--slot', 'night', '--json'),
    cli(...journal, '--best', '--why', best[1].name, '--json'), cli(...journal, '--best', '--why', best[1].name),
    cli(...journal, '--best', '--week', ...formal, '--json'), cli(...journal, '--best', ...formal, '--json'),
  ]);
  const picksOf = out => JSON.parse(out).slots.map(s => [s.slot, s.pick.name, s.pick.score, s.pick.ties.map(x => x.name)]);
  const shown = p => [p.win.slot, p.pick.fragrance.name, Number(p.pick.score.toFixed(3)), p.ties.map(x => x.entry.fragrance.name)];
  const weekOf = () => app.computeWeek().flatMap(d => [d.day, d.night]).filter(Boolean);
  // Taking turns, yesterday's two sit out, in the terminal as in the app.
  assert.deepEqual(picksOf(turns), weekOf().slice(0, 2).map(shown));
  assert.ok(!picksOf(turns).some(([, name]) => best.some(f => f.name === name)));
  assert.ok(!('best' in JSON.parse(turns)));

  flip(true);
  const planned = weekOf();
  assert.deepEqual(picksOf(now), planned.slice(0, 2).map(shown));
  assert.deepEqual(picksOf(now).map(([, name]) => name), best.map(f => f.name), 'the best, worn yesterday or not');
  assert.deepEqual(JSON.parse(week).days.flatMap(d => d.picks.map(p => [p.slot, p.name, p.score, p.ties.map(x => x.name)])), planned.map(shown));
  assert.deepEqual(picksOf(night), [shown(planned[1])], 'one window alone');
  const that = planned.filter(p => p.win.dateISO === thursday);
  assert.deepEqual(picksOf(day), that.map(shown), 'one date');
  assert.deepEqual(picksOf(later), [shown(that[1])], 'and one window of it');
  for (const out of [now, night, week, day, later, why, event, around]) assert.equal(JSON.parse(out).best, true);
  assert.equal(JSON.parse(now).journal.newest, YESTERDAY, 'the journal is read all the same');
  // The text says how it ranked in place of how current the journal is.
  for (const out of [text, whyText]) assert.match(out, /\nBy fit alone: what you've worn lately doesn't count, so one bottle can take window after window\.\n$/);
  assert.doesNotMatch(text, /Worn|Picked|Not worn|Not counting|Newest wear/);
  const [, tonight] = JSON.parse(why).windows;
  assert.deepEqual([tonight.rank, tonight.isPick, tonight.gap.line, tonight.notes], [1, true, 'It\'s the pick for tonight.', []]);
  // An event still takes its occasion's best, and nothing is saved for it.
  state.events = [{ dateISO: thursday, slot: 'night', occasion: 'formal' }];
  const withFormal = weekOf().map(p => p.pick.fragrance.name);
  assert.deepEqual(JSON.parse(event).days.flatMap(d => d.picks.map(p => p.name)), withFormal);
  assert.deepEqual(JSON.parse(around).slots.map(s => s.pick.name), withFormal.slice(0, 2));
  assert.equal(JSON.parse(around).events[0].pick, withFormal[planned.indexOf(that[1])]);
  for (const out of [event, around]) assert.doesNotMatch(out, /Saved for/);
});

test('the CLI’s --best offers each window’s ties on their own, as the app does', async t => {
  t.after(pinCLI(new Date(NOW).toISOString()));
  const same = syntheticForecast(8, { start: YESTERDAY });
  home(t, { forecast: same, wx: summarize(same, NOW) });
  // Two of his bottles where one leads by day, the other a hair behind it, and the other by night.
  const leads = (a, b, win) => rankEvent([a, b], win, null).map(r => (r.fragrance === a ? r.score : -r.score)).reduce((x, y) => x + y);
  const [a, b] = fragrances.flatMap(x => fragrances.filter(y => y !== x).map(y => [x, y]))
    .find(([x, y]) => leads(x, y, state.wx.day) > 0.001 && leads(x, y, state.wx.day) < 0.005 && leads(x, y, state.wx.night) < -0.02) ?? [];
  assert.ok(a, 'the wardrobe has such a pair');
  state.demo = { fetched: TODAY, fragrances: [a, b] };
  const journal = ['--journal', journalToken([], fragrances.filter(f => f !== a && f !== b).map(f => f.id), {}, { todayISO: TODAY })];
  const [turns, now, week, day] = await Promise.all([[], ['--best'], ['--best', '--week'], ['--best', '--date', '2026-10-01']].map(async args => JSON.parse(await cli(...journal, ...args, '--json'))));
  const names = picks => picks.map(p => [p.name, p.ties.map(x => x.name)]);
  assert.deepEqual(names(turns.slots.map(s => s.pick)), [[a.name, []], [b.name, []]], 'taking turns, tonight wears the other');
  assert.deepEqual(names(now.slots.map(s => s.pick)), [[a.name, [b.name]], [b.name, []]]);
  assert.deepEqual(names(day.slots.map(s => s.pick)), [[a.name, [b.name]], [b.name, []]]);
  flip(true);
  assert.deepEqual(names(week.days.flatMap(d => d.picks)), app.computeWeek().flatMap(d => [d.day, d.night]).filter(Boolean).map(p => [p.pick.fragrance.name, p.ties.map(x => x.entry.fragrance.name)]));
  assert.ok(week.days.flatMap(d => d.picks).some(p => p.ties.length));
});

test('the setting is this device’s: another tab’s change arrives with the rest, and an export leaves it out', async () => {
  const [a, b] = await Promise.all([import('../src/app/state.js?fit=1'), import('../src/app/state.js?fit=2')]);
  assert.equal(a.state.bestFit, false, 'off until he turns it on');
  a.setBestFit(true);
  assert.equal(b.state.bestFit, false);
  b.setStillSky(true);
  assert.equal(b.loadPrefs().bestFit, true, 'a save of something else leaves it');
  b.reloadStored();
  assert.equal(b.state.bestFit, true);
  const c = await import('../src/app/state.js?fit=3');
  assert.equal(c.state.bestFit, true, 'and it stays on the next time the app opens');
  assert.deepEqual(c.countedWears(), []);
  b.setBestFit(false);
  a.reloadStored();
  assert.equal(a.state.bestFit, false);
  const journal = { app: 'scentcast-journal', history: [], hidden: [] };
  assert.ok(!('bestFit' in backupExport(journal, { prefs: { bestFit: true, stillSky: true } }).prefs), 'how he reads picks on this device, not what he wore');
});
