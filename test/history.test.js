import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  journalStats, journalCalendar, journalExport, toggleWear, parseJournal, occasionCounts, loadHistory,
  journalToken, journalFromToken, readJournal, isJournalToken, journalFreshness, RECENT_DAYS, shiftISO,
  wearStamp, stampedWindow, addPraise, praiseStats, MAX_PRAISE, wearStreak, wearGrid, rotationFacts,
} from '../src/history.js';
import { ROTATION_PENALTY } from '../src/engine.js';
import { windowOn, week } from '../src/weather.js';
import { syntheticForecast } from './fixtures.js';

const history = [
  { id: 'a', date: '2026-09-28', slot: 'day' },
  { id: 'b', date: '2026-09-27', slot: 'night' },
  { id: 'a', date: '2026-09-20', slot: 'day' },
  { id: 'c', date: '2026-07-01', slot: 'day' },
];

test('journal counts wears in the look-back window and remembers older ones', () => {
  const s = journalStats(history, '2026-09-28');
  assert.equal(s.wears, 3);
  assert.equal(s.bottles, 2);
  assert.deepEqual(s.top, [['a', 2], ['b', 1]]);
  assert.equal(s.lastWorn.get('a'), '2026-09-28');
  assert.equal(s.lastWorn.get('c'), '2026-07-01');
});

test('journal calendar runs Sunday to Saturday and ends this week', () => {
  const weeks = journalCalendar(history, '2026-09-28', 5);
  assert.equal(weeks.length, 5);
  assert.equal(weeks[0][0].dateISO, '2026-08-30'); // a Sunday
  const today = weeks[4][1];
  assert.equal(today.dateISO, '2026-09-28');
  assert.equal(today.day.id, 'a');
  assert.equal(weeks[4][0].night.id, 'b');
  assert.ok(weeks[4][2].future);
});

test('a logged wear remembers roughly where it happened', () => {
  const [entry] = toggleWear('a', '2026-10-01', 'day', { lat: 40.71283, lon: -74.00597, name: 'New York' });
  assert.deepEqual(entry, { id: 'a', date: '2026-10-01', slot: 'day', lat: 40.71, lon: -74.01 });
  assert.deepEqual(toggleWear('a', '2026-10-01', 'day')[0], { id: 'a', date: '2026-10-01', slot: 'day' });
});

test('the journal export carries the wears, place and hidden bottles', () => {
  const data = journalExport(history, { name: 'New York', lat: 40.71283, lon: -74.00597 }, new Set(['4310']), { nowISO: '2026-10-03T12:00:00Z' });
  assert.equal(data.app, 'scentcast-journal');
  assert.deepEqual(data.location, { name: 'New York', lat: 40.71, lon: -74.01 });
  assert.deepEqual(data.hidden, ['4310']);
  assert.equal(data.history.length, history.length);
  assert.equal(journalExport([], null, new Set()).location, null);
});

test('a past window rebuilds from hourly data alone, as the archive returns it', () => {
  const forecast = syntheticForecast(3);
  delete forecast.hourly.precipitation_probability;
  const win = windowOn(forecast, '2026-09-29', 'night');
  assert.equal(win.feelsF, 55);
  assert.equal(win.slot, 'night');
  assert.equal(win.pop, 0);
  const fromWeek = week(syntheticForecast(3), Date.parse('2026-09-28T13:00:00Z')).find(d => d.dateISO === '2026-09-29').night;
  assert.equal(win.dewF, fromWeek.dewF);
});

test('a wear logged for an occasion keeps it, and wears count per use', () => {
  const [entry] = toggleWear('a', '2026-10-02', 'night', null, 'date');
  assert.deepEqual(entry, { id: 'a', date: '2026-10-02', slot: 'night', occasion: 'date' });
  const log = [
    { id: 'a', date: '2026-10-02', slot: 'night', occasion: 'date' },
    { id: 'b', date: '2026-10-01', slot: 'day', occasion: 'office' },
    { id: 'c', date: '2026-09-30', slot: 'day', occasion: 'office' },
    { id: 'c', date: '2026-09-29', slot: 'night' },
    { id: 'd', date: '2026-10-03', slot: 'day', planned: true },
    { id: 'e', date: '2026-08-01', slot: 'day' },
  ];
  assert.deepEqual(occasionCounts(log), { date: 1, office: 2, untagged: 2 }, 'untagged wears stay apart; plans don’t count');
  assert.deepEqual(occasionCounts([{ id: 'a', date: '2026-10-01', slot: 'day', occasion: 'daily' }]), { daily: 1 }, 'daily when Today says so');
  assert.deepEqual(occasionCounts(log, '2026-09-30'), { date: 1, office: 2 });
  assert.deepEqual(occasionCounts([]), {});
});

// A stand-in localStorage for `fn`, for toggleWear's reads of what it saved.
function withStore(fn) {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } });
  try {
    return fn(store);
  } finally {
    if (real) Object.defineProperty(globalThis, 'localStorage', real);
    else delete globalThis.localStorage;
  }
}

test('a wear logged from a live window keeps its weather and the pick shown, and reads back as the window', () => {
  const win = { slot: 'night', dateISO: '2026-10-02', feelsF: 51.237, dewF: 44.06, humidity: 71.4, pop: 35, code: 61, condition: 'Light rain', category: 'rain', hiF: 60, loF: 50 };
  const stamp = wearStamp(win, 70748);
  assert.deepEqual(stamp, { wx: { f: 51.2, d: 44.1, h: 71, p: 35, c: 61 }, pick: '70748' });
  assert.deepEqual(wearStamp(win), { wx: stamp.wx }, 'a trip’s list has no pick');
  const [entry] = toggleWear('a', '2026-10-02', 'night', { lat: 40.71283, lon: -74.00597 }, 'daily', stamp);
  assert.deepEqual(entry, { id: 'a', date: '2026-10-02', slot: 'night', lat: 40.71, lon: -74.01, occasion: 'daily', ...stamp });
  assert.ok(JSON.stringify(stamp).length <= 64, 'small: a year of wears carries about 45 KB of them');
  const back = stampedWindow(entry, 40.71);
  // Its date is noon that day on the device's clock (the day before in UTC, east of UTC+12).
  assert.deepEqual({ ...back, date: back.date.toLocaleDateString('en-CA') }, {
    slot: 'night', dateISO: '2026-10-02', date: '2026-10-02', lat: 40.71, feelsF: 51.2, dewF: 44.1, humidity: 71, pop: 35, code: 61, condition: 'Light rain', category: 'rain',
  });
  assert.equal(stampedWindow({ id: 'a', date: '2026-10-02', slot: 'day' }), null, 'a wear from before stamps');
  assert.equal(stampedWindow({ id: 'a', date: '2026-10-02', slot: 'day', wx: { f: 'warm', d: 40, h: 50, c: 0 } }), null, 'a stamp in another shape');
  // Typical weather (a trip's day past the forecast) is an average of past
  // years, not the weather it was worn in: no stamp, so the check reads the archive's.
  const typical = { ...win, typical: true, samples: 21 };
  assert.deepEqual(wearStamp(typical, 70748), { pick: '70748' });
  assert.deepEqual(wearStamp(typical), {});
  assert.equal(stampedWindow({ id: 'a', date: '2026-10-02', slot: 'night', ...wearStamp(typical) }), null);
});

test('the export carries the stamps and Copy for Claude leaves them out', () => {
  const stamped = history.map((h, i) => ({ ...h, ...wearStamp({ feelsF: 60 + i, dewF: 50, humidity: 70, pop: 10, code: 3 }, 'p') }));
  const data = parseJournal(JSON.parse(JSON.stringify(journalExport(stamped, null, new Set(), { nowISO: '2026-10-03T12:00:00Z' }))));
  assert.deepEqual(data.history, stamped);
  assert.equal(stampedWindow(data.history[0], 40).feelsF, 60);
  assert.equal(parseJournal({ app: 'scentcast-journal', history: [{ ...stamped[0], pick: 70748 }] }).history[0].pick, '70748', 'ids as strings');
  const plain = journalToken(history, [], {}, { todayISO: '2026-10-03' });
  assert.equal(journalToken(stamped, [], {}, { todayISO: '2026-10-03' }), plain);
});

test('a wear that replaces another in its window keeps the pick shown before either, and the log stays newest first', () => withStore(() => {
  const stamp = pick => wearStamp({ feelsF: 70, dewF: 55, humidity: 60, pop: 0, code: 1 }, pick);
  toggleWear('a', '2026-10-02', 'day', null, 'formal', stamp('a'));
  // Wear this on another bottle: the window's pick had become the wear.
  let [entry] = toggleWear('b', '2026-10-02', 'day', null, 'formal', stamp('b'));
  assert.deepEqual([entry.id, entry.pick], ['b', 'a']);
  // Corrected after the fact (no stamp), it keeps the window's weather and use too.
  [entry] = toggleWear('c', '2026-10-02', 'day', null, null);
  assert.deepEqual([entry.id, entry.pick, entry.wx, entry.occasion], ['c', 'a', stamp('a').wx, 'formal']);
  // Cleared, then logged after the fact: no stamp, untagged.
  assert.equal(toggleWear('c', '2026-10-02', 'day').length, 0);
  [entry] = toggleWear('c', '2026-10-02', 'day', null, null);
  assert.deepEqual(Object.keys(entry), ['id', 'date', 'slot']);
  // Worn from a list: the pick shown is the list's own again.
  assert.equal(toggleWear('c', '2026-10-02', 'day').length, 0);
  assert.equal(toggleWear('b', '2026-10-02', 'day', null, 'daily', stamp('d'))[0].pick, 'd');
  // A forgotten day goes in its place: newest first, a night before its day.
  toggleWear('e', '2026-09-30', 'day');
  toggleWear('f', '2026-10-03', 'night');
  toggleWear('g', '2026-09-30', 'night');
  const log = toggleWear('h', '2026-10-03', 'day');
  assert.deepEqual(log.map(h => `${h.date} ${h.slot} ${h.id}`), ['2026-10-03 night f', '2026-10-03 day h', '2026-10-02 day b', '2026-09-30 night g', '2026-09-30 day e']);
  assert.deepEqual(loadHistory(), log);
}));

test('a wear corrected after the fact keeps where the window was worn, with its weather', () => withStore(() => {
  const miami = { lat: 25.7617, lon: -80.1918 }, home = { lat: 40.71, lon: -74.01 };
  const stamp = wearStamp({ feelsF: 69.8, dewF: 59, humidity: 67, pop: 4, code: 3 });
  toggleWear('a', '2026-11-02', 'night', miami, 'daily', stamp); // from the trip's card
  // Changed on Worn's calendar, which was handed home's place.
  let [entry] = toggleWear('b', '2026-11-02', 'night', home);
  assert.deepEqual(entry, { id: 'b', date: '2026-11-02', slot: 'night', lat: 25.76, lon: -80.19, occasion: 'daily', wx: stamp.wx });
  // Worn from a live window: that window's place.
  [entry] = toggleWear('c', '2026-11-02', 'night', home, 'daily', stamp);
  assert.deepEqual([entry.lat, entry.lon], [40.71, -74.01]);
  // Then from a trip window on typical weather: no weather, not the wear it replaced.
  [entry] = toggleWear('f', '2026-11-02', 'night', miami, 'daily', wearStamp({ feelsF: 44, typical: true }, 'f'));
  assert.ok(!('wx' in entry), 'the replaced wear was another place’s weather');
  // One from before wears kept a place takes the place given.
  toggleWear('d', '2026-11-01', 'day');
  [entry] = toggleWear('e', '2026-11-01', 'day', miami).filter(h => h.date === '2026-11-01');
  assert.deepEqual([entry.lat, entry.lon], [25.76, -80.19]);
}));

test('the export carries ratings when there are some, and older files still read', () => {
  const skin = { 31861: { rating: 5, longevity: 1, sillage: 0, updated: '2026-10-01' } };
  const data = journalExport(history, null, new Set(), { nowISO: '2026-10-03T12:00:00Z', skin });
  assert.deepEqual(data.skin, skin);
  assert.ok(!('skin' in journalExport(history, null, new Set(), { skin: {} })), 'no empty skin key');
  assert.ok(!('skin' in journalExport(history, null, new Set())));
  assert.deepEqual(parseJournal(JSON.parse(JSON.stringify(data))).skin, { 31861: skin[31861] });
  const old = parseJournal({ app: 'scentcast-journal', version: 1, history: [{ id: 4310, date: '2026-10-01', slot: 'day', occasion: 'office' }] });
  assert.deepEqual(old.skin, {});
  assert.equal(old.history[0].occasion, 'office');
  assert.equal(old.history[0].id, '4310');
});

test('the export and Copy for Claude carry the days and nights planned in the app, and older ones read without', () => {
  const events = [{ dateISO: '2026-10-25', slot: 'night', occasion: 'date' }, { dateISO: '2026-10-31', slot: 'night', occasion: 'formal' }, { dateISO: '2026-11-02', slot: 'day', occasion: 'office' }];
  const data = journalExport(history, null, new Set(), { nowISO: '2026-10-26T12:00:00Z', events });
  assert.deepEqual(parseJournal(JSON.parse(JSON.stringify(data))).events, events);
  assert.ok(!('events' in journalExport(history, null, new Set())), 'no empty events key');
  const token = journalToken(history, [], {}, { todayISO: '2026-10-26', events });
  assert.deepEqual(readJournal(token).events, events, 'a day back too: a place can be behind the device');
  // Before events were carried, neither had any.
  assert.deepEqual(readJournal(journalToken(history, [], {}, { todayISO: '2026-10-26' })).events, []);
  assert.deepEqual(parseJournal({ app: 'scentcast-journal', history: [] }).events, []);
  // An event in another shape is left out of a file; a token's is garbled.
  assert.deepEqual(parseJournal({ app: 'scentcast-journal', history: [], events: [{ dateISO: '2026-10-31', slot: 'evening', occasion: 'date' }, null, events[1]] }).events, [events[1]]);
  assert.throws(() => journalFromToken(`scj1.${btoa('{"t":"2026-10-26","i":[],"w":[],"e":[[5,2,"date"]]}')}`), /garbled/);
});

test('the stored log keeps only wears it can read: a real date, day or night', () => {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } });
  try {
    store.set('scentcast.history', JSON.stringify([
      { id: 1, date: 20261013, slot: 'day' }, { id: 2, date: '2026-10-13', slot: 'evening' }, null, 'x',
      { id: 3, date: '2026-10-12', slot: 'night', occasion: 'date' },
    ]));
    assert.deepEqual(loadHistory(), [{ id: '3', date: '2026-10-12', slot: 'night', occasion: 'date' }]);
    store.set('scentcast.history', JSON.stringify({ not: 'a list' }));
    assert.deepEqual(loadHistory(), []);
  } finally {
    if (real) Object.defineProperty(globalThis, 'localStorage', real);
    else delete globalThis.localStorage;
  }
});

// A year of wears: two bottles a day across eight, every use, planned entries mixed in.
function yearLog(todayISO) {
  const uses = ['daily', 'daily', 'office', undefined, 'date', 'daily'];
  const log = [];
  for (let d = 0; d < 365; d++) {
    for (const [k, slot] of [[0, 'night'], [1, 'day']]) {
      const occasion = uses[(d + k) % uses.length];
      log.push({ id: String(100 + ((d * 3 + k) % 8)), date: shiftISO(todayISO, -d), slot, ...(occasion && { occasion }), ...(d === 3 && k && { lat: 40.71, lon: -74.01 }) });
    }
  }
  log.push({ id: '999', date: shiftISO(todayISO, -400), slot: 'day' }, { id: '108', date: shiftISO(todayISO, 1), slot: 'day', planned: true });
  return log;
}

test('Copy for Claude carries what rotation and the nudge read, and reads back as a journal', () => {
  assert.equal(RECENT_DAYS, ROTATION_PENALTY.length, 'the token reaches as far back as rotation');
  const today = '2026-10-26';
  const log = yearLog(today);
  const skin = { 101: { rating: 5, longevity: 0, sillage: 0, updated: '2026-10-01' }, 'my:abc': { rating: null, longevity: -1, sillage: 1 } };
  const token = journalToken(log, new Set(['4310', 'my:abc']), skin, { todayISO: today });
  assert.match(token, /^scj1\.[\w-]+$/, 'base64url after a version');
  assert.ok(token.length < 600, `a few hundred bytes, not ${token.length}`);
  assert.ok(isJournalToken(token) && isJournalToken(` ${token}\n`) && !isJournalToken('almanac-journal-2026-10-26.json'));
  for (const pasted of [`"${token}"`, `\`${token}\`.`, `${token}.`]) assert.deepEqual(readJournal(pasted), readJournal(token), pasted);

  const back = readJournal(token);
  // Every wear of the last ten days, as logged (no places), with its use.
  const since = shiftISO(today, -(RECENT_DAYS - 1));
  const recent = log.filter(h => !h.planned && h.date >= since && h.date <= today).map(({ lat, lon, ...h }) => h);
  const sameWear = (a, b) => a.id === b.id && a.date === b.date && a.slot === b.slot && a.occasion === b.occasion;
  for (const h of recent) assert.ok(back.history.some(b => sameWear(b, h)), `${h.date} ${h.slot}`);
  assert.ok(back.history.every(h => !('lat' in h)), 'no coordinates');
  assert.ok(!back.history.some(h => h.planned || h.date > today), 'plans stay behind');
  // Each bottle's last wear and the journal's first, so idle days count as in the app.
  const last = (list, id) => list.filter(h => h.id === id && !h.planned).map(h => h.date).sort().at(-1);
  for (const id of new Set(log.map(h => h.id))) assert.equal(last(back.history, id), last(log, id), id);
  assert.equal(back.history.map(h => h.date).sort()[0], shiftISO(today, -400));
  assert.equal(new Set(back.history.map(h => `${h.date} ${h.slot}`)).size, back.history.length, 'each wear once');
  // Switched-off bottles, stars and nudges, and the whole log's wears per use.
  assert.deepEqual(back.hidden, ['4310', 'my:abc']);
  assert.deepEqual(back.skin, { 101: { rating: 5, longevity: 0, sillage: 0 }, 'my:abc': { rating: null, longevity: -1, sillage: 1 } });
  assert.deepEqual(back.counts, occasionCounts(log));
  assert.equal(back.location, null);
  assert.deepEqual(journalFreshness(back.history, today), { newest: today, daysAgo: 0, recent: recent.length });
  assert.deepEqual(journalFreshness(back.history, shiftISO(today, 3)).daysAgo, 3);
});

test('an empty journal makes a token too, and a bad one says so in a sentence', () => {
  const empty = readJournal(journalToken([], [], {}, { todayISO: '2026-10-26' }));
  // An export's wear with a use of null (hand-edited, or a future app's) travels as one without.
  assert.equal(readJournal(journalToken([{ id: 'a', date: '2026-10-25', slot: 'day', occasion: null }], [], {}, { todayISO: '2026-10-26' })).history[0].occasion, undefined);
  assert.deepEqual([empty.history, empty.hidden, empty.skin, empty.counts], [[], [], {}, {}]);
  assert.deepEqual(journalFreshness([], '2026-10-26'), { newest: null, daysAgo: null, recent: 0 });
  const token = journalToken(history, [], {}, { todayISO: '2026-09-28' });
  const garbled = /^Error: This Copy for Claude is cut short or garbled: copy it again from Wardrobe › Worn and paste it whole\.$/;
  for (const bad of [token.slice(0, -6), `${token.slice(0, 12)}!${token.slice(13)}`, 'scj1.', 'scj1.e30', 'scj0.e30', `scj1.${btoa('{"t":"2026-09-28","i":[1],"w":[[3,0,0]]}')}`]) {
    assert.throws(() => journalFromToken(bad), garbled, bad);
  }
  assert.throws(() => readJournal('scj2.abc'), /^Error: This Copy for Claude comes from a newer Almanac \(scj2\) than this checkout reads; update it\.$/);
  // Not a token: an export's text, or nothing it knows.
  assert.equal(readJournal(JSON.stringify(journalExport(history, null, []))).history.length, 4);
  assert.equal(readJournal('not json'), null);
  assert.equal(readJournal('{"app":"else"}'), null);
});

test('a wear keeps the compliments it got: added and taken off on the wear they name, never past what one keeps', () => withStore(store => {
  toggleWear('100', '2026-11-14', 'night', { lat: 40.71, lon: -74.01 }, 'date', { wx: { f: 50, d: 40, h: 60, p: 0, c: 3 }, pick: '200' });
  toggleWear('200', '2026-11-15', 'day');
  const one = addPraise('100', '2026-11-14', 'night');
  assert.deepEqual([one.praise, one.changed], [1, true]);
  assert.deepEqual(loadHistory()[1], { id: '100', date: '2026-11-14', slot: 'night', lat: 40.71, lon: -74.01, occasion: 'date', wx: { f: 50, d: 40, h: 60, p: 0, c: 3 }, pick: '200', praise: 1 }, 'the wear as it was, with its compliment');
  assert.equal(addPraise(100, '2026-11-14', 'night').praise, 2, 'an id as a number finds it too');
  assert.equal(loadHistory()[0].praise, undefined, 'the other wear untouched');
  // Taken off one at a time; at none the key goes, and there's nothing below it.
  assert.equal(addPraise('100', '2026-11-14', 'night', -1).praise, 1);
  assert.deepEqual([addPraise('100', '2026-11-14', 'night', -1).praise, 'praise' in loadHistory()[1]], [0, false]);
  assert.deepEqual([addPraise('100', '2026-11-14', 'night', -1).praise, addPraise('100', '2026-11-14', 'night', -1).changed], [0, false]);
  // A wear keeps MAX_PRAISE at most.
  for (let i = 0; i < MAX_PRAISE + 3; i++) addPraise('200', '2026-11-15', 'day');
  assert.equal(loadHistory()[0].praise, MAX_PRAISE);
  assert.equal(addPraise('200', '2026-11-15', 'day').changed, false);
  // Another bottle's, another window's, or a wear since cleared: nothing to add to.
  assert.equal(addPraise('999', '2026-11-14', 'night'), null);
  assert.equal(addPraise('100', '2026-11-14', 'day'), null);
  // The window logged again for another bottle starts without any; cleared and logged again, the same.
  toggleWear('300', '2026-11-15', 'day');
  assert.deepEqual(loadHistory()[0], { id: '300', date: '2026-11-15', slot: 'day' }, 'a compliment is the bottle’s, not the window’s');
  assert.equal(addPraise('200', '2026-11-15', 'day'), null);
  // Read back only as a whole number from 1: anything else is no compliment.
  store.set('scentcast.history', JSON.stringify([{ id: 1, date: '2026-11-15', slot: 'day', praise: 'lots' }, { id: 2, date: '2026-11-14', slot: 'day', praise: 40 }, { id: 3, date: '2026-11-13', slot: 'day', praise: 0 }, { id: 4, date: '2026-11-12', slot: 'day', praise: 2.5 }]));
  assert.deepEqual(loadHistory().map(h => h.praise), [undefined, MAX_PRAISE, undefined, undefined]);
}));

test('compliments count by bottle over a span, most first, and the journal’s other readers leave them out', () => {
  const log = [
    { id: 'a', date: '2026-11-15', slot: 'night', praise: 1 },
    { id: 'b', date: '2026-11-14', slot: 'night', praise: 2 },
    { id: 'a', date: '2026-11-10', slot: 'day' },
    { id: 'c', date: '2026-11-09', slot: 'day', praise: 1 },
    { id: 'a', date: '2026-11-01', slot: 'night', praise: 1 },
    { id: 'b', date: '2026-09-01', slot: 'night', praise: 3 },
    { id: 'd', date: '2026-11-16', slot: 'day', praise: 4 }, // tomorrow: not worn yet
    { id: 'e', date: '2026-11-12', slot: 'day', praise: 5, planned: true }, // a plan's, not a wear
    { id: 'f', date: '2026-11-11', slot: 'day' },
  ];
  assert.deepEqual(praiseStats(log, '2026-11-15', 30), [
    { id: 'b', praise: 2, wears: 1, praised: 1 }, // as many as a's, on every wear
    { id: 'a', praise: 2, wears: 3, praised: 2 },
    { id: 'c', praise: 1, wears: 1, praised: 1 },
  ]);
  assert.deepEqual(praiseStats(log, '2026-11-15')[0], { id: 'b', praise: 5, wears: 2, praised: 2 }, 'the whole log without a span');
  assert.deepEqual(praiseStats(log, '2026-11-15', 2).map(r => r.id), ['b', 'a']);
  assert.deepEqual(praiseStats([], '2026-11-15'), []);
  // Copy for Claude carries no compliments, and the export carries the wears as they are.
  const token = journalFromToken(journalToken(log, [], {}, { todayISO: '2026-11-15' }));
  assert.ok(token.history.length && token.history.every(h => !('praise' in h)));
  assert.equal(parseJournal(journalExport(log, null, [])).history.find(h => h.id === 'b').praise, 2);
  assert.deepEqual(occasionCounts(log), { untagged: 8 }, 'and they change no count of wears');
});

// ---------- Streaks, the year day by day, and what's been worn lately ----------

const wearsOn = (dates, slot = 'night') => dates.map((date, i) => ({ id: String.fromCharCode(97 + (i % 5)), date, slot }));
const run = (endISO, days) => Array.from({ length: days }, (_, d) => shiftISO(endISO, -d));

test('a streak is the days in a row with a wear, alive until today is over', () => {
  const today = '2026-11-30';
  assert.deepEqual(wearStreak([], today), { current: 0, today: false, longest: 0, longestEnd: null, days: 0 });
  // Six days up to today, and an older run of three.
  const log = wearsOn([...run(today, 6), ...run('2026-11-10', 3)]);
  assert.deepEqual(wearStreak(log, today), { current: 6, today: true, longest: 6, longestEnd: today, days: 9 });
  // Nothing logged today yet: the run that ended yesterday still stands.
  assert.deepEqual(wearStreak(wearsOn(run('2026-11-29', 4)), today), { current: 4, today: false, longest: 4, longestEnd: '2026-11-29', days: 4 });
  // A day missed breaks it; the longest run stays on record.
  const broken = wearStreak(wearsOn([...run('2026-11-28', 2), ...run('2026-11-10', 9)]), today);
  assert.deepEqual([broken.current, broken.longest, broken.longestEnd], [0, 9, '2026-11-10']);
  // A day counts once, by day and at night alike, and a day ahead of today not at all.
  const twice = [...wearsOn(run(today, 3)), ...wearsOn(run(today, 3), 'day'), { id: 'z', date: '2026-12-01', slot: 'day' }];
  assert.deepEqual([wearStreak(twice, today).current, wearStreak(twice, today).days], [3, 3]);
  // Across a month's end and a year's.
  assert.equal(wearStreak(wearsOn(run('2027-01-02', 5)), '2027-01-02').current, 5);
  assert.equal(wearStreak(wearsOn(run('2028-03-01', 3)), '2028-03-01').current, 3, 'over a leap day');
});

test('the year grid is a column a week, Sunday first, ending on this week, with each day’s wears', () => {
  const today = '2026-11-30'; // a Monday
  const log = [...wearsOn(run(today, 3)), { id: 'x', date: '2026-11-29', slot: 'day' }, { id: 'y', date: '2026-12-02', slot: 'day' }];
  const grid = wearGrid(log, today);
  assert.equal(grid.length, 53);
  assert.ok(grid.every(week => week.length === 7));
  assert.equal(grid[0][0].dateISO, '2025-11-30', 'a Sunday, 52 weeks back');
  const last = grid.at(-1);
  assert.deepEqual(last.map(c => c.dateISO), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  assert.deepEqual(last.map(c => c.wears), [2, 1, 0, 0, 0, 0, 0], 'a wear dated ahead isn’t counted');
  assert.deepEqual(last.map(c => c.future), [false, false, true, true, true, true, true]);
  assert.equal(grid.at(-2)[6].wears, 1, 'Saturday the 28th');
  assert.equal(wearGrid(log, today, 4).length, 4);
});

test('rotation facts read each bottle’s latest wear, a layered one too, over the days asked', () => {
  const today = '2026-11-30';
  const log = [
    { id: 'a', date: today, slot: 'night' },
    { id: 'b', date: shiftISO(today, -20), slot: 'day', with: 'c' },
    { id: 'd', date: shiftISO(today, -100), slot: 'night' },
    { id: 'a', date: shiftISO(today, -120), slot: 'night' },
    { id: 'z', date: shiftISO(today, 2), slot: 'night' },
  ];
  const facts = rotationFacts(log, ['a', 'b', 'c', 'd', 'e', 'e'], today, 90);
  assert.deepEqual([facts.wears, facts.first, facts.age, facts.span, facts.total, facts.worn], [4, shiftISO(today, -120), 121, 90, 5, 3]);
  // Never worn first, then the longest idle.
  assert.deepEqual(facts.idle, [{ id: 'e', last: null, days: null }, { id: 'd', last: shiftISO(today, -100), days: 100 }]);
  // A log younger than the days asked reads its own age.
  const young = rotationFacts(log.slice(0, 2), ['a', 'b'], today, 90);
  assert.deepEqual([young.age, young.span, young.worn, young.idle], [21, 21, 2, []]);
  assert.deepEqual(rotationFacts([], ['a'], today), { wears: 0, first: null, age: 0, span: 0, total: 1, worn: 0, idle: [{ id: 'a', last: null, days: null }] });
  // The edge of the span: worn 89 days ago is in, 90 is out.
  const edge = rotationFacts([{ id: 'a', date: shiftISO(today, -89), slot: 'day' }, { id: 'b', date: shiftISO(today, -90), slot: 'day' }], ['a', 'b'], today, 90);
  assert.deepEqual([edge.worn, edge.idle.map(r => r.id)], [1, ['b']]);
});
