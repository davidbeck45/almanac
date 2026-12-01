// Wardrobe › Owned, Worn and the add, paste and add-it-yourself sheets: what
// their templates say to screen readers and keyboards, and what they count.
// Insights and the Wishlist are test/wardrobe-screens.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as wardrobe from '../src/views/wardrobe.js';
import * as settings from '../src/views/settings.js';
import { localMatches } from '../src/collections.js';
import { ACCORDS } from '../src/accords.js';
import { insightsSkeletonHTML } from '../src/views/wardrobe/insights.js';
import { wishlistHTML } from '../src/views/wardrobe/wishlist.js';
import { liveHTML } from '../src/views/wardrobe/parts.js';
import { state, setWornSpan, loadPrefs } from '../src/app/state.js';
import { wearGrid } from '../src/history.js';

const bottle = (id, name, brand) => ({ id, name, brand, accords: { woody: 80 } });
const aventus = bottle('9828', 'Aventus', 'Creed');
const nish = bottle('91000', 'Aventus', 'Nish Parfum');
const mango = bottle('128201', 'Mango Sticky Rice', 'd’Annam');
const many = Array.from({ length: 10 }, (_, i) => bottle(String(i + 1), `Bottle ${i + 1}`, 'House'));

test('two results with one name are told apart by their brands, added or not', () => {
  const html = wardrobe.addSheetHTML({ query: 'aventus', results: [aventus, nish] }, new Set([nish.id]));
  assert.match(html, /aria-label="Add Aventus by Creed"/);
  assert.match(html, /disabled aria-label="Added Aventus by Nish Parfum"/);
  assert.match(html, /id="add-q"/, 'the search field has an id focus can find it by after a redraw');
});

test('the add sheet’s status line says searching, how many matched, and what went wrong', () => {
  assert.equal(wardrobe.addSheetStatus({ busy: true, query: 'aventus' }), 'Searching…');
  assert.equal(wardrobe.addSheetStatus({ query: 'aventus', results: [aventus, nish] }), '2 matches for “aventus”.');
  assert.equal(wardrobe.addSheetStatus({ query: 'av', results: null, error: 'Type at least 3 letters.' }), 'Type at least 3 letters.');
  assert.equal(wardrobe.addSheetStatus({ query: 'zzz', results: [] }), 'No matches for “zzz”.');
  assert.equal(wardrobe.addSheetStatus({}), '');
  // Drawn empty, with what to say in data-say (speak fills it a moment later).
  const html = wardrobe.addSheetHTML({ query: 'aventus', results: [aventus] }, new Set());
  assert.match(html, /<p class="visually-hidden" role="status" id="add-live" data-say="1 match for “aventus”\."><\/p>/);
  assert.equal(liveHTML('x', '<b>'), '<p class="visually-hidden" role="status" id="x" data-say="&lt;b&gt;"></p>');
});

test('a pasted line already in Mine is marked, not ticked, and the count leaves it and repeats out', () => {
  const rows = [
    { line: 'Aventus', status: 'done', match: aventus, checked: true },
    { line: 'Creed Aventus', status: 'done', match: aventus, checked: true },
    { line: 'Mango Sticky Rice', status: 'done', match: mango, checked: false, owned: true },
    { line: 'Aventus Nish', status: 'done', match: nish, checked: false, weak: true },
    { line: 'Some Made Up Perfume', status: 'done', match: null, note: '' },
  ];
  assert.deepEqual(wardrobe.importPicks(rows).map(r => r.id), [aventus.id]);
  // Even ticked by hand, a bottle in Mine adds nothing.
  assert.deepEqual(wardrobe.importPicks([{ ...rows[2], checked: true }]), []);
  const html = wardrobe.importSheetHTML({ rows }, 15);
  assert.match(html, /Add 1 bottle</);
  assert.equal((html.match(/role="checkbox"/g) ?? []).length, 3, 'no tick for the one in Mine');
  assert.match(html, /<span class="owned-tag">[^]*?In Mine<\/span>/);
  // Each row's controls say which line they're for.
  assert.match(html, /aria-label="Add Aventus by Creed, for “Creed Aventus”"/);
  assert.match(html, /Add it yourself<span class="visually-hidden">: Some Made Up Perfume<\/span>/);
  assert.match(html, /Add it yourself<span class="visually-hidden">: Aventus Nish<\/span>/);
  assert.equal(wardrobe.importSheetStatus({ rows }), 'Found 4 of 5 lines. 1 already in Mine.');
  assert.equal(wardrobe.importSheetStatus({ rows, busy: true }), 'Looking up 5 lines…');
  assert.match(html, /id="import-title" class="sheet-title" tabindex="-1"/, 'the title can take focus when the text box goes');
});

test('a pasted line ticks a bottle only when its whole name was typed', () => {
  const demo = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url))).fragrances;
  const elixir = demo.find(f => f.name === 'Hawas Elixir');
  const forHim = bottle('31862', 'Hawas for Him', 'Rasasi');
  // "Hawas" finds Hawas Elixir on the shelf, but doesn't name it: offered, unticked.
  assert.equal(localMatches('Hawas', demo, 1)[0], elixir);
  assert.deepEqual(wardrobe.lineMatch('Hawas', elixir, []), { match: elixir, checked: false, weak: true });
  // The library's best guess comes first when it has one, unticked too.
  assert.deepEqual(wardrobe.lineMatch('Hawas', elixir, [forHim, elixir]), { match: forHim, checked: false, weak: true });
  assert.deepEqual(wardrobe.lineMatch('Hawas Elixir', elixir, [forHim]), { match: elixir, checked: true, weak: false });
  assert.deepEqual(wardrobe.lineMatch('Hawas for Him Rasasi', null, [forHim]), { match: forHim, checked: true, weak: false });
  assert.deepEqual(wardrobe.lineMatch('Some Made Up Perfume', null, []), { match: null, checked: false, weak: false });
});

test('Paste a list says when lines wait for another round, and the box keeps them', () => {
  const rows = Array.from({ length: 15 }, (_, i) => ({ line: `Bottle ${i + 1}`, status: 'done', match: many[i % 10], checked: true }));
  assert.equal(wardrobe.importSheetStatus({ rows, more: 3 }), 'Found 15 of 15 lines. 3 more lines left for the next round.');
  assert.equal(wardrobe.importSheetStatus({ rows, busy: true, more: 1 }), 'Looking up 15 lines… 1 more line left for the next round.');
  const html = wardrobe.importSheetHTML({ rows, more: 3 }, 15);
  assert.match(html, /<p class="notice">Only the first 15 lines\. Add these, and the other 3 come back here for another round\.<\/p>/);
  assert.match(wardrobe.importSheetHTML({ rows, more: 1 }, 15), /the last line comes back here/);
  assert.ok(!wardrobe.importSheetHTML({ rows }, 15).includes('class="notice"'));
  const box = wardrobe.importSheetHTML({ text: 'A\nB\nC', carried: 3 }, 15);
  assert.match(box, /The last 3 lines of your list, ready for another round/);
  assert.match(box, /data-field="import-text"[^>]*>A\nB\nC<\/textarea>/, 'saved as typed, so a render keeps it');
});

test('Add bottles keeps the search field as typed through a redraw', () => {
  const html = wardrobe.addSheetHTML({ query: 'aventus', draft: 'dior sau', results: [aventus] }, new Set());
  assert.match(html, /id="add-q" name="q" data-field="add-q"[^>]*value="dior sau"/);
  assert.match(html, /1 match for “aventus”/, 'the results still say what was searched');
  assert.match(wardrobe.addSheetHTML({ query: 'aventus' }, new Set()), /value="aventus"/);
});

test('a share link that can’t go to the clipboard shows whole, to copy by hand', () => {
  const url = `https://example.com/almanac/?c=${Array.from({ length: 24 }, (_, i) => 90000 + i).join(',')}&n=David`;
  const html = wardrobe.shareSheetHTML({ url, name: 'David' });
  assert.ok(html.includes(`id="share-url" data-action="share-select" value="${url.replace(/&/g, '&amp;')}" readonly`), 'the whole link, in a field');
  assert.match(html, /data-action="share-copy"/);
  assert.match(html, /David’s bottles/);
  assert.match(wardrobe.shareSheetHTML({ url, copied: true }), /<span>Copied<\/span>/);
  assert.match(wardrobe.shareSheetHTML({ url, copied: 'Couldn’t copy' }), /<p class="muted small">Couldn’t copy<\/p>/);
  // The journal's Copy for Claude falls back on the same sheet, in its own words.
  // One bottle's link says what it opens, and never lets its name through unescaped.
  const one = wardrobe.shareSheetHTML({ url, bottle: 'Rose & <b>Oud</b>' });
  assert.match(one, /it opens Rose &amp; &lt;b&gt;Oud&lt;\/b&gt; in Almanac, with what it smells like and how it would suit their own bottles\./);
  assert.doesNotMatch(one, /ranked for their weather/);
  const claude = wardrobe.shareSheetHTML({ url: 'scj1.eyJ0Ijoi', claude: true });
  assert.match(claude, /<h2 id="share-title" class="sheet-title">Copy for Claude<\/h2>/);
  assert.match(claude, /Paste it to Claude so its picks know what you’ve worn/);
  assert.match(claude, /value="scj1\.eyJ0Ijoi" readonly/);
  assert.match(claude, /<span>Copy<\/span>/);
  assert.doesNotMatch(claude, /link/i);
});

test('Worn’s summary puts the span’s wears into a few sentences to send someone', () => {
  const resolve = id => [mango, aventus, nish].find(f => f.id === id);
  const stats = { wears: 14, bottles: 3, top: [[mango.id, 8], [aventus.id, 5], ['gone', 3], [nish.id, 1]], lastWorn: new Map() };
  assert.equal(wardrobe.wornSummary({ stats, span: 30 }, resolve, '2026-11-23'),
    `My last 30 days in scent: 14 wears of 3 bottles. Most worn: ${mango.name} (8×), ${aventus.name} (5×) and ${nish.name} (1×).`, 'a bottle no list holds any more is passed over');
  const year = wardrobe.wornSummary({
    stats, span: 365,
    months: [{ month: '2025-12', wears: 9, bottles: 3 }, { month: '2026-10', wears: 4, bottles: 2 }, { month: '2026-11', wears: 1, bottles: 1 }],
    praise: [{ id: 'gone', praise: 9, wears: 2 }, { id: aventus.id, praise: 1, wears: 5 }],
    pairs: [{ ids: [mango.id, aventus.id], wears: 2, latest: '2026-11-01' }],
  }, resolve, '2026-11-23');
  assert.equal(year, `My last 12 months in scent: 14 wears of 3 bottles. Most worn: ${mango.name} (8×), ${aventus.name} (5×) and ${nish.name} (1×). Busiest month: December 2025, with 9 wears of 3 bottles. Most complimented: ${aventus.name} (1 compliment). Worn together most: ${mango.name} + ${aventus.name} (2×).`);
  assert.match(wardrobe.wornSummary({ stats, span: 90, months: [{ month: '2026-10', wears: 4, bottles: 2 }, { month: '2026-11', wears: 10, bottles: 3 }] }, resolve, '2026-11-23'), /Busiest month: November, with 10 wears of 3 bottles\./);
  assert.equal(wardrobe.wornSummary({ stats: { wears: 0, bottles: 0, top: [], lastWorn: new Map() } }, resolve, '2026-11-23'), '', 'nothing logged, nothing to say');
  assert.doesNotMatch(year, /\d\s?°|New York/);
  // The button sits under the tiles once the span has a wear, and its sheet says what it is.
  const data = { stats: { ...stats, lastWorn: new Map([[mango.id, '2026-11-20']]) }, calendar: [], dusty: [], todayISO: '2026-11-23' };
  assert.match(wardrobe.wornHTML(data, resolve), /<p class="journal-share"><button class="btn tertiary compact" data-action="journal-summary">/);
  assert.doesNotMatch(wardrobe.wornHTML({ ...data, stats: { wears: 0, bottles: 0, top: [], lastWorn: new Map([[mango.id, '2026-09-01']]) } }, resolve), /journal-summary/);
  const sheet = wardrobe.shareSheetHTML({ url: year, summary: true });
  assert.match(sheet, /<h2 id="share-title" class="sheet-title">Share your summary<\/h2>/);
  assert.match(sheet, /Summary\s*<input type="text" id="share-url"/);
});

test('the journal says it covers every list when the ranked one isn’t all it holds', () => {
  const data = {
    stats: { wears: 2, bottles: 2, top: [[mango.id, 1], [aventus.id, 1]], lastWorn: new Map([[mango.id, '2026-10-01'], [aventus.id, '2026-10-01']]) },
    calendar: [], dusty: [{ f: nish, last: null }], todayISO: '2026-10-02',
  };
  const resolve = id => [mango, aventus, nish].find(f => f.id === id);
  const mixed = wardrobe.wornHTML(data, resolve, { list: 'Mine' });
  assert.match(mixed, /Every wear logged on this device, from any list\./);
  assert.match(mixed, /<h3>Gathering dust<\/h3><p class="muted small journal-scope">From Mine: in rotation, not worn in 30 days\.<\/p>/);
  assert.ok(!wardrobe.wornHTML(data, resolve).includes('journal-scope'), 'one list: nothing to say');
  assert.match(wardrobe.wornHTML(data, resolve, { confirmClear: true }), /Press again to clear/, 'no Tap on a desktop');
  // Copy for Claude heads the card, where a phone's first screen shows it (at
  // the foot it was a screen and a half down); Export and Clear stay there.
  // The button alone: what it copies is the toast's to say when it's pressed
  // (and Settings › Wear journal's), not a standing line under "Last 30 days".
  const worn = wardrobe.wornHTML(data, resolve);
  assert.match(worn, /<header class="section-head"><h2 id="journal-title">Last 30 days<\/h2><button class="btn secondary compact" data-action="journal-claude">.*Copy for Claude<\/button><\/header>/s);
  assert.doesNotMatch(worn, /Copies your last ten days/);
  assert.equal((worn.match(/data-action="journal-claude"/g) ?? []).length, 1);
  assert.ok(worn.indexOf('journal-claude') < worn.indexOf('class="stat-tiles"'));
  assert.match(worn, /data-action="journal-export">.*Export<\/button>\s*<button class="btn tertiary" data-action="journal-clear">/s);
});

test('Settings copies the journal for Claude too, beside its export, with or without wears', () => {
  const base = { loc: { name: 'Here' }, units: 'F', themeName: 'default', active: 'demo', mineCount: 0, shared: null, on: 1, total: 1, updated: '', stale: false, credits: '' };
  for (const wears of [0, 66]) {
    const html = settings.settingsHTML({ ...base, wears });
    const journal = html.slice(html.indexOf('id="set-wear-journal"'), html.indexOf('id="set-about"'));
    assert.match(journal, /data-action="journal-export"/);
    assert.match(journal, /For Claude’s picks<small>Recent wears and stars<\/small>[^]*<button class="btn tertiary compact" data-action="journal-claude">.*Copy for Claude<\/button>/);
    assert.ok(!/data-action="journal-claude"[^>]*disabled/.test(journal), 'its stars and hidden bottles count without a wear');
  }
  // The handler is Worn's: action names are global, so one does for both.
  assert.equal(typeof wardrobe.actions['journal-claude'], 'function');
});

test('the accord chips are one Tab stop, and a chosen chip says its rank in words', () => {
  const all = Object.keys(ACCORDS);
  const stops = html => [...html.matchAll(/data-value="([^"]+)" aria-pressed="(?:true|false)" tabindex="0"/g)].map(m => m[1]);
  const none = wardrobe.customSheetHTML({}, 6);
  assert.deepEqual(stops(none), [all[0]]);
  assert.equal((none.match(/tabindex="-1"/g) ?? []).length, all.length - 1);
  const two = wardrobe.customSheetHTML({ accords: ['cacao', 'amber'] }, 6);
  assert.deepEqual(stops(two), ['cacao'], 'the strongest chosen');
  assert.match(two, /<b aria-hidden="true">1<\/b>Cacao<span class="visually-hidden">, strongest<\/span>/);
  assert.match(two, /<b aria-hidden="true">2<\/b>Amber<span class="visually-hidden">, 2nd<\/span>/);
  assert.deepEqual(stops(wardrobe.customSheetHTML({ accords: ['cacao'], chip: 'amber' }, 6)), ['amber'], 'the one arrows moved to');
  // A full set disables the rest: the stop is never a disabled chip.
  const full = all.slice(0, 6);
  assert.deepEqual(stops(wardrobe.customSheetHTML({ accords: full, chip: all[10] }, 6)), [full[0]]);
});

test('an add-it-yourself error points at its field, and only the accords’ is said aloud', () => {
  const name = wardrobe.customSheetHTML({ error: 'Give it a name.', invalid: 'name' }, 6);
  assert.match(name, /id="custom-name"[^>]*aria-invalid="true" aria-describedby="custom-error"/);
  assert.match(name, /<\/label>\s*<p class="error" id="custom-error">Give it a name\.<\/p>/, 'under the field it’s about');
  assert.ok(!name.includes('role="alert"'), 'focus on the field reads it; no second announcement');
  assert.match(name, /id="custom-live" data-say=""/);
  const accords = wardrobe.customSheetHTML({ name: 'My Rose', error: 'Pick at least one accord.', invalid: 'accords' }, 6);
  assert.match(accords, /<fieldset aria-describedby="custom-error">[^]*?<\/legend>\s*<p class="error" id="custom-error">/);
  assert.ok(!/aria-invalid/.test(accords));
  assert.match(accords, /id="custom-live" data-say="Pick at least one accord\."/);
  assert.match(wardrobe.customSheetHTML({}, 6), />Add to Mine</);
});

test('Owned asks for a share name only once Mine has something to share, and says how a filter went', () => {
  const owned = mine => wardrobe.ownedHTML({ tab: 'mine', demo: many, mine, shared: null, hidden: new Set() });
  const empty = owned({ name: '', records: [] });
  assert.ok(!empty.includes('data-field="mine-name"'));
  assert.match(empty, /No bottles yet/);
  assert.match(owned({ name: 'Alex', records: [mango] }), /data-field="mine-name" value="Alex"/);
  // Over eight bottles there's a filter, and a status line it reports to.
  const long = owned({ name: '', records: many });
  // The placeholder is what a phone's field has room for beside the sort; the label says all it reads.
  assert.match(long, /data-field="collection-filter" placeholder="Name or note" value="" autocomplete="off" aria-label="Filter \d+ bottles by name, note, style or season"/);
  assert.match(long, /role="status" id="owned-live"/);
  assert.match(long, /aria-label="Share Mine"/);
});

test('the calendar’s 1st names its month in parts a narrow cell can drop', () => {
  const day = (dateISO, extra = {}) => ({ dateISO, future: false, day: null, night: null, ...extra });
  const html = wardrobe.wornHTML({
    stats: { wears: 1, bottles: 1, top: [[mango.id, 1]], lastWorn: new Map([[mango.id, '2026-10-01']]) },
    calendar: [[day('2026-09-30'), day('2026-10-01', { day: { id: mango.id } }), day('2026-10-02')]],
    dusty: [],
    todayISO: '2026-10-02',
  }, id => (id === mango.id ? mango : null));
  assert.match(html, /class="cal-cell has first"[^>]*title="Yesterday, Oct 1: Mango Sticky Rice by day"/);
  assert.match(html, /<span class="cal-mon">Oct<\/span><span class="cal-day"> 1<\/span>/);
  assert.match(html, /<small aria-hidden="true">30<\/small>/);
});

test('the calendar’s days gone by and today open the log sheet; days ahead don’t', () => {
  const day = (dateISO, extra = {}) => ({ dateISO, future: false, day: null, night: null, ...extra });
  const html = wardrobe.wornHTML({
    stats: { wears: 1, bottles: 1, top: [[mango.id, 1]], lastWorn: new Map([[mango.id, '2026-10-31']]) },
    calendar: [[day('2026-10-31', { night: { id: mango.id } }), day('2026-11-01'), day('2026-11-02'), day('2026-11-03', { future: true })]],
    dusty: [],
    todayISO: '2026-11-02',
  }, id => (id === mango.id ? mango : null));
  assert.match(html, /<button type="button" class="cal-cell has" data-action="journal-log" data-date="2026-10-31" title="Sat, Oct 31: Mango Sticky Rice at night" tabindex="-1">/);
  assert.match(html, /<span class="visually-hidden">Sat, Oct 31: Mango Sticky Rice at night<\/span>/, 'named by its day and what was worn when');
  assert.match(html, /data-date="2026-11-01" title="Yesterday, Nov 1: nothing logged" tabindex="-1">/);
  // Today is the one stop in the tab order; arrow keys move from there.
  assert.match(html, /class="cal-cell today" data-action="journal-log" data-date="2026-11-02" title="Today, Nov 2: nothing logged" tabindex="0" aria-current="date">/);
  assert.match(html, /<span class="cal-cell future" title="Nov 3">/);
  assert.ok(!html.includes('data-date="2026-11-03"'), 'a day ahead can’t be worn yet');
  // Its heading says the days on the page, up to today.
  assert.match(html, /<h3 id="worn-cal-title">Calendar<small class="cal-range"><span class="visually-hidden">, <\/span>Oct 31 – Nov 2<\/small><\/h3><\/header>\s*<p class="muted small cal-hint">Choose a day to log a wear you didn’t at the time\.<\/p>/);
  assert.ok(!html.includes('journal-page'), 'a journal all on one page has no Earlier or Later');
  // An empty journal offers one too, for today.
  const empty = wardrobe.wornHTML({ stats: { wears: 0, bottles: 0, top: [], lastWorn: new Map() }, calendar: [], dusty: [], todayISO: '2026-11-02' }, () => null);
  assert.match(empty, /data-action="journal-log" data-date="2026-11-02">.*Log a wear<\/button>/s);
});

test('a calendar day names what was worn by day and at night, a bottle no list has included', () => {
  const resolve = id => (id === mango.id ? mango : null);
  const c = { dateISO: '2026-10-28', future: false, day: { id: 'gone' }, night: { id: mango.id } };
  assert.equal(wardrobe.calendarLabel(c, resolve, '2026-11-02'), 'Wed, Oct 28: a bottle from another list by day, Mango Sticky Rice at night');
  assert.equal(wardrobe.calendarLabel({ ...c, dateISO: '2026-11-04', future: true }, resolve, '2026-11-02'), 'Nov 4');
});

test('arrow keys step through the calendar’s days, a week up or down, never past today', () => {
  // Five weeks, today the Monday of the last (index 29).
  const today = 29;
  assert.equal(wardrobe.calendarStep('ArrowLeft', today, today), 28);
  assert.equal(wardrobe.calendarStep('ArrowRight', today, today), today, 'tomorrow can’t be worn yet');
  assert.equal(wardrobe.calendarStep('ArrowUp', today, today), 22);
  assert.equal(wardrobe.calendarStep('ArrowDown', 22, today), today);
  assert.equal(wardrobe.calendarStep('ArrowDown', 26, today), today, 'next Thursday is ahead: today');
  assert.equal(wardrobe.calendarStep('ArrowUp', 3, today), 0);
  assert.equal(wardrobe.calendarStep('ArrowLeft', 0, today), 0);
  assert.deepEqual(['Home', 'End'].map(k => wardrobe.calendarStep(k, 10, today)), [7, 13]);
  assert.equal(wardrobe.calendarStep('End', 28, today), today);
  assert.equal(wardrobe.calendarStep('Enter', 10, today), null);
});

test('the calendar keeps one tab stop, on the day focus came back to', () => {
  // As drawn: today the stop. Then focus lands on Sat, Oct 31, as it does
  // coming back from logging a wear there, which every draw gives -1.
  const days = ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02'].map(date => ({ date, tabIndex: date === '2026-11-02' ? 0 : -1 }));
  const stops = () => days.filter(d => d.tabIndex === 0).map(d => d.date);
  wardrobe.calendarStop(days, days[1]);
  assert.deepEqual(stops(), ['2026-10-31']);
  wardrobe.calendarStop(days, days[0]);
  assert.deepEqual(stops(), ['2026-10-30']);
});

// Monday, Nov 9, 2026: today's page runs Sun, Oct 11 to Sat, Nov 14.
const wear = (id, date, slot = 'day') => ({ id, date, slot });

test('the calendar pages back five weeks at a time, to the journal’s first wear and at most a year', () => {
  const today = '2026-11-09';
  assert.equal(wardrobe.calendarPages([], today), 0);
  assert.equal(wardrobe.calendarPages([wear('1', '2026-11-09'), wear('1', '2026-10-11')], today), 0, 'every wear on today’s page');
  assert.equal(wardrobe.calendarPages([wear('1', '2026-10-10')], today), 1, 'the Saturday before it');
  assert.equal(wardrobe.calendarPages([wear('1', '2026-09-06')], today), 1);
  assert.equal(wardrobe.calendarPages([wear('1', '2026-09-05')], today), 2);
  assert.equal(wardrobe.calendarPages([wear('1', '2026-11-12')], today), 0, 'a wear dated ahead opens nothing');
  // Nov 10, 2025 is the first of the 365 days kept: ten pages back, however old the log.
  assert.equal(wardrobe.calendarPages([wear('1', '2025-11-10')], today), 10);
  assert.equal(wardrobe.calendarPages([wear('1', '2024-03-01')], today), 10);

  const history = [wear('1', '2026-11-09'), wear('2', '2026-10-10', 'night'), wear('1', '2026-09-06')];
  const now = wardrobe.calendarPage(history, today, 0), before = wardrobe.calendarPage(history, today, 1);
  assert.deepEqual([now.length, now[0].length, now[0][0].dateISO, now.at(-1).at(-1).dateISO], [5, 7, '2026-10-11', '2026-11-14']);
  assert.deepEqual(now.flat().filter(c => c.future).map(c => c.dateISO), ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14']);
  assert.equal(now.flat().find(c => c.dateISO === today).day.id, '1');
  assert.deepEqual([before[0][0].dateISO, before.at(-1).at(-1).dateISO], ['2026-09-06', '2026-10-10'], 'the five weeks before, none skipped or shown twice');
  assert.ok(before.flat().every(c => !c.future));
  assert.deepEqual([before[0][0].day.id, before.at(-1).at(-1).night.id], ['1', '2']);
  // The page in words: its days, up to today on today's.
  assert.equal(wardrobe.calendarRange(before, today), 'Sep 6 – Oct 10');
  assert.equal(wardrobe.calendarRange(now, today), 'Oct 11 – Nov 9');
  assert.equal(wardrobe.calendarRange([], today), '');
  // A year back the months come round again, so a page that ends in an earlier year says so.
  const old = [wear('1', '2025-11-10')];
  assert.equal(wardrobe.calendarRange(wardrobe.calendarPage(old, today, 10), today), 'Oct 26 – Nov 29, 2025');
  assert.equal(wardrobe.calendarRange(wardrobe.calendarPage(old, today, 9), today), 'Nov 30 – Jan 3', 'into this year: no need');
  assert.equal(wardrobe.calendarSaid(before, today), 'Calendar, Sep 6 – Oct 10: 2 wears logged.');
  assert.equal(wardrobe.calendarSaid(wardrobe.calendarPage(history, today, 2), today), 'Calendar, Aug 2 – Sep 5: nothing logged.');
  // A wear dated after today isn't in the days the page names, so it isn't in their count.
  const ahead = [wear('1', '2026-11-08'), wear('1', '2026-11-10'), wear('1', '2026-11-11', 'night')];
  assert.equal(wardrobe.calendarSaid(wardrobe.calendarPage(ahead, today, 0), today), 'Calendar, Oct 11 – Nov 9: 1 wear logged.');
});

test('an earlier page has Earlier and Later, one tab stop on its last day, and days that open the log sheet', () => {
  const today = '2026-11-09';
  const history = [wear(mango.id, '2026-09-20', 'night'), wear(mango.id, '2026-08-30')];
  const stats = { wears: 0, bottles: 0, top: [], lastWorn: new Map([[mango.id, '2026-09-20']]) };
  const worn = (page, pages = 2) => wardrobe.wornHTML({ stats, calendar: wardrobe.calendarPage(history, today, page), dusty: [], todayISO: today, page, pages }, id => (id === mango.id ? mango : null));
  const turn = (html, to) => html.match(new RegExp(`<button class="btn secondary compact" data-action="journal-page" data-value="${to}"( disabled)?>`));
  const mid = worn(1);
  assert.match(mid, /<h3 id="worn-cal-title">Calendar<small class="cal-range"><span class="visually-hidden">, <\/span>Sep 6 – Oct 10<\/small><\/h3><div class="cal-pager" role="group" aria-label="Calendar pages">/);
  assert.match(mid, /data-value="earlier">.*Earlier<\/button><button[^>]*data-value="later">Later/s);
  assert.deepEqual([turn(mid, 'earlier')[1], turn(mid, 'later')[1]], [undefined, undefined], 'both ways open in the middle');
  assert.equal((mid.match(/data-action="journal-log"/g) ?? []).length, 35, 'every day gone by can be logged');
  assert.match(mid, /data-date="2026-09-20" title="Sun, Sep 20: Mango Sticky Rice at night" tabindex="-1">/);
  assert.equal((mid.match(/tabindex="0"/g) ?? []).length, 1);
  assert.match(mid, /data-date="2026-10-10" title="Sat, Oct 10: nothing logged" tabindex="0">/, 'the stop: the page’s last day, as today is on its own');
  assert.ok(!mid.includes('aria-current'), 'today isn’t on it');
  // At either end the way on is switched off, so focus goes to the other.
  assert.deepEqual([turn(worn(2), 'earlier')[1], turn(worn(2), 'later')[1]], [' disabled', undefined]);
  assert.deepEqual([turn(worn(0), 'earlier')[1], turn(worn(0), 'later')[1]], [undefined, ' disabled']);
  assert.match(worn(0), /data-date="2026-11-09" title="Today, Nov 9: nothing logged" tabindex="0" aria-current="date">/);
});

test('the span chosen heads the card, and a longer one lists more bottles and its wears by month', () => {
  const today = '2026-11-09';
  const stats = { wears: 30, bottles: 10, top: many.map((f, i) => [f.id, 12 - i]), lastWorn: new Map(many.map(f => [f.id, today])) };
  const resolve = id => many.find(f => f.id === id);
  const worn = (span, months = null) => wardrobe.wornHTML({ stats, calendar: [], dusty: [], todayISO: today, span, months }, resolve);
  const rows = html => (html.match(/class="rank-n"/g) ?? []).length;
  const pressed = html => [...html.matchAll(/data-action="journal-span" data-value="(\d+)" aria-pressed="true"><span>([^<]+)</g)].map(m => [m[1], m[2]]);
  const month = worn(30);
  assert.match(month, /<h2 id="journal-title">Last 30 days<\/h2>/);
  assert.match(month, /<div class="seg journal-span" role="group" aria-label="Look back">/);
  assert.deepEqual([pressed(month), rows(month)], [[['30', '30 days']], 5]);
  assert.ok(!month.includes('By month'), 'a month is one bar: none');
  assert.ok(month.indexOf('journal-span') < month.indexOf('class="stat-tiles"'), 'over the tiles it changes');

  const months = [{ month: '2026-08', wears: 0, bottles: 0 }, { month: '2026-09', wears: 20, bottles: 6 }, { month: '2026-10', wears: 40, bottles: 9 }, { month: '2026-11', wears: 1, bottles: 1 }];
  const quarter = worn(90, months);
  assert.match(quarter, /<h2 id="journal-title">Last 90 days<\/h2>/);
  assert.deepEqual([pressed(quarter), rows(quarter)], [[['90', '90 days']], 6]);
  assert.match(quarter, /<section aria-labelledby="worn-months-title"><h3 id="worn-months-title">By month<\/h3><ul class="month-bars" role="list">/);
  // Each bar says its month, wears and distinct bottles; the tallest is the busiest month.
  assert.match(quarter, /<li title="Oct: 40 wears, 9 bottles"><span class="visually-hidden">Oct: 40 wears, 9 bottles<\/span><b aria-hidden="true">40<\/b><span class="month-bar" aria-hidden="true"><span style="height:100%"><\/span><\/span><small aria-hidden="true">O<span>ct<\/span><\/small><\/li>/);
  assert.match(quarter, /<li title="Sep: 20 wears, 6 bottles">.*?style="height:50%"/);
  assert.match(quarter, /<li title="Nov: 1 wear, 1 bottle">/);
  assert.match(quarter, /<li title="Aug: nothing logged"><span class="visually-hidden">Aug: nothing logged<\/span><b aria-hidden="true"><\/b>.*?style="height:0%"/);
  assert.ok(quarter.indexOf('class="stat-tiles"') < quarter.indexOf('By month') && quarter.indexOf('By month') < quarter.indexOf('worn-cal-title'), 'between the tiles and the calendar');

  // A year's has two Novembers: last year's says so, and thirteen bars go by initials on a phone (.long).
  const year = worn(365, [{ month: '2025-11', wears: 2, bottles: 1 }, ...Array.from({ length: 8 }, (_, i) => ({ month: `2026-0${i + 1}`, wears: 0, bottles: 0 })), ...months]);
  assert.match(year, /<ul class="month-bars long" role="list"><li title="Nov 2025: 2 wears, 1 bottle">.*<li title="Nov: 1 wear, 1 bottle">/s);
  assert.match(year, /<small aria-hidden="true">N<span>ov ’25<\/span><\/small>/, 'last year’s November says so under its bar, where names fit');
  assert.match(year, /<small aria-hidden="true">N<span>ov<\/span><\/small>/);
  assert.match(year, /<h2 id="journal-title">Last 12 months<\/h2>/);
  assert.deepEqual([pressed(year), rows(year)], [[['365', 'Year']], 8]);
  // Gathering dust stays about rotation: the last 30 days, whatever the span.
  assert.match(wardrobe.wornHTML({ stats, calendar: [], dusty: [{ f: nish, last: null }], todayISO: today, span: 365 }, resolve, { list: 'Mine' }), /From Mine: in rotation, not worn in 30 days\./);
  const none = wardrobe.wornHTML({ stats: { ...stats, wears: 0, bottles: 0, top: [] }, calendar: [], dusty: [], todayISO: today, span: 365 }, resolve);
  assert.match(none, /Nothing logged in the last 12 months\./);
  assert.equal(wardrobe.spanOf(7).days, 30, 'a span it doesn’t know reads as 30 days');
});

test('a streak reads in a few words: the run going, what today would make it, and the longest behind it', () => {
  const words = s => wardrobe.streakWords(s);
  assert.deepEqual(words({ current: 6, today: true, longest: 14 }), { lead: '6 days in a row', tail: 'Longest run: 14 days.' });
  assert.deepEqual(words({ current: 6, today: true, longest: 6 }), { lead: '6 days in a row', tail: 'Your longest run yet.' });
  assert.deepEqual(words({ current: 2, today: true, longest: 2 }), { lead: '2 days in a row', tail: '' }, 'two days is no record to speak of');
  // Still alive until today is over: it says what logging today makes it.
  assert.deepEqual(words({ current: 4, today: false, longest: 9 }), { lead: '4 days in a row', tail: 'Log today to make it 5.' });
  assert.deepEqual(words({ current: 1, today: false, longest: 1 }), { lead: '1 day in a row', tail: 'Log today to make it 2.' });
  assert.deepEqual(words({ current: 1, today: true, longest: 9 }), { lead: 'Logged today', tail: 'Longest run: 9 days.' });
  assert.deepEqual(words({ current: 1, today: true, longest: 1 }), { lead: 'Logged today', tail: '' });
  assert.deepEqual(words({ current: 0, today: false, longest: 9 }), { lead: 'No run going', tail: 'Longest: 9 days in a row.' });
  assert.equal(words({ current: 0, today: false, longest: 1 }), null, 'a single day long ago is nothing to say');
  assert.equal(words({ current: 0, today: false, longest: 0 }), null);
  assert.equal(words(null), null);

  // Under the tiles, whatever the span; nothing where there's nothing to say.
  const stats = { wears: 3, bottles: 1, top: [[mango.id, 3]], lastWorn: new Map([[mango.id, '2026-11-09']]) };
  const data = { stats, calendar: [], dusty: [], todayISO: '2026-11-09' };
  const resolve = id => (id === mango.id ? mango : null);
  const html = wardrobe.wornHTML({ ...data, streak: { current: 6, today: true, longest: 14 } }, resolve);
  assert.match(html, /<p class="streak"><svg[^>]*aria-hidden="true">.*?<\/svg><b>6 days in a row<\/b><span>Longest run: 14 days\.<\/span><\/p>/);
  assert.ok(html.indexOf('class="stat-tiles"') < html.indexOf('class="streak"') && html.indexOf('class="streak"') < html.indexOf('journal-summary'));
  assert.match(wardrobe.wornHTML({ ...data, streak: { current: 2, today: true, longest: 2 } }, resolve), /<b>2 days in a row<\/b><\/p>/, 'no empty tail');
  assert.doesNotMatch(wardrobe.wornHTML(data, resolve), /class="streak"/);
  assert.doesNotMatch(wardrobe.wornHTML({ ...data, streak: { current: 0, today: false, longest: 1 } }, resolve), /class="streak"/);
});

test('the year draws a square a day, a column a week, and says in words what it shows', () => {
  const today = '2026-11-30'; // a Monday
  const history = [wear('1', today), wear('1', today, 'night'), wear('1', '2026-11-29'), wear('2', '2026-11-20', 'night'), wear('1', '2026-03-01'), wear('9', '2026-12-02')];
  const grid = wearGrid(history, today);
  const html = wardrobe.yearGridHTML(grid, today, { current: 2, today: true, longest: 2 });
  assert.match(html, /<section aria-labelledby="worn-year-title"><h3 id="worn-year-title">Day by day<\/h3>/);
  assert.match(html, /<div class="year-grid" role="img" aria-label="Wears a day over the last 12 months: 5 wears on 4 days\. Longest run: 2 days in a row\." style="--weeks:53">/);
  // 53 weeks of 7: the days gone by carry their wears, the ones ahead are blank.
  const cells = html.match(/<div class="year-cells" aria-hidden="true">(.*?)<\/div>/s)[1];
  assert.equal((cells.match(/<span/g) ?? []).length, 53 * 7);
  assert.equal((cells.match(/data-n="2"/g) ?? []).length, 1);
  assert.equal((cells.match(/data-n="1"/g) ?? []).length, 3);
  assert.equal((cells.match(/class="ahead"/g) ?? []).length, 5, 'the rest of this week');
  assert.equal((cells.match(/data-today/g) ?? []).length, 1);
  assert.match(cells, /<span data-n="1"><\/span><span data-n="2" data-today><\/span><span class="ahead"><\/span>/, 'Sunday, today, then the days ahead');
  // Thirteen month names over the weeks their 1sts fall in, each by its initial with the rest for wider columns.
  const months = [...html.matchAll(/style="grid-column:(\d+)">(\w)<span>(\w+)<\/span>/g)].map(m => [Number(m[1]), m[2] + m[3]]);
  assert.deepEqual(months.map(m => m[1]), ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  assert.deepEqual([months[0][0], months.at(-1)[0]], [1, 53]);
  assert.ok(months.every((m, i) => !i || m[0] > months[i - 1][0]), 'in order');
  assert.match(html, /<span class="end" style="grid-column:53">D<span>ec<\/span><\/span>/, 'the last column’s name reads leftward');
  assert.match(html, /<p class="year-key" aria-hidden="true"><span data-n="0"><\/span>None<span data-n="1"><\/span>One wear<span data-n="2"><\/span>Day and night<\/p>/);
  // Nothing logged in the year, or no grid: nothing drawn.
  assert.equal(wardrobe.yearGridHTML(wearGrid([wear('9', '2026-12-02')], today), today), '');
  assert.equal(wardrobe.yearGridHTML(null, today), '');
  // Worn shows it with the year's span, after By month and before the calendar.
  const stats = { wears: 5, bottles: 2, top: [[mango.id, 4]], lastWorn: new Map([[mango.id, today]]) };
  const worn = wardrobe.wornHTML({ stats, calendar: [], dusty: [], todayISO: today, span: 365, months: [{ month: '2026-10', wears: 0, bottles: 0 }, { month: '2026-11', wears: 4, bottles: 2 }], year: grid }, id => (id === mango.id ? mango : null));
  assert.ok(worn.indexOf('By month') < worn.indexOf('worn-year-title') && worn.indexOf('worn-year-title') < worn.indexOf('worn-cal-title'));
  assert.doesNotMatch(wardrobe.wornHTML({ stats, calendar: [], dusty: [], todayISO: today, span: 30 }, () => mango), /worn-year-title/);
});

test('wears count by calendar month over the span, a month with none included', () => {
  const history = [
    wear('1', '2026-11-09'), wear('2', '2026-11-09', 'night'), wear('1', '2026-10-31'), wear('1', '2026-10-01', 'night'), wear('3', '2026-10-01'),
    wear('1', '2026-08-12'), wear('9', '2026-08-11'), wear('9', '2026-11-20'),
  ];
  // 90 days up to Nov 9 start on Aug 12: the 11th is before them, the 20th ahead.
  assert.deepEqual(wardrobe.wearsByMonth(history, '2026-11-09', 90), [
    { month: '2026-08', wears: 1, bottles: 1 }, { month: '2026-09', wears: 0, bottles: 0 },
    { month: '2026-10', wears: 3, bottles: 2 }, { month: '2026-11', wears: 2, bottles: 2 },
  ]);
  const year = wardrobe.wearsByMonth(history, '2026-11-09', 365);
  assert.deepEqual([year.length, year[0].month, year[1].month, year[2].month, year.at(-1).month], [13, '2025-11', '2025-12', '2026-01', '2026-11'], 'over the new year');
  assert.equal(year.reduce((n, m) => n + m.wears, 0), 7);
});

test('the span is kept with the prefs, and only when it isn’t the 30 days it starts on', () => {
  const real = globalThis.localStorage, store = new Map();
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  try {
    setWornSpan(365);
    assert.equal(state.wornSpan, 365);
    assert.equal(loadPrefs().wornSpan, 365);
    setWornSpan(45);
    assert.equal(state.wornSpan, 30, 'only the three spans');
    assert.ok(!('wornSpan' in loadPrefs()));
    setWornSpan(90);
    assert.equal(loadPrefs().wornSpan, 90);
  } finally {
    setWornSpan(30);
    globalThis.localStorage = real;
  }
});

test('the log sheet’s filter says how many bottles are left, or that none match, past a Clear’s message', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const realDoc = globalThis.document;
  // The sheet as drawn: its status line empty, with nothing to say yet.
  const draw = (say = '') => ({ id: 'log-live', dataset: { say }, textContent: '' });
  let live = draw();
  const rows = ['cream velvet xerjoff', 'liam lattafa', 'aventus creed'].map(name => ({ dataset: { name }, hidden: false }));
  const sheet = { querySelectorAll: sel => (sel === '[data-say]' ? [live] : []) };
  globalThis.document = {
    activeElement: null,
    getElementById: id => (id === 'log-live' ? live : id === 'sheet' ? sheet : null),
    querySelector: sel => (sel === '#sheet .log-empty' ? { hidden: true } : null),
    querySelectorAll: sel => (sel === '#sheet .log-rows li[data-name]' ? rows : []),
  };
  const ui = { openSheet(s) { state.sheet = s; } };
  const type = value => {
    wardrobe.fields['journal-log-filter']({ value });
    t.mock.timers.tick(400);
    t.mock.timers.tick(150);
    return live.textContent;
  };
  try {
    wardrobe.actions['journal-log']({ dataset: { date: '2026-10-31', slot: 'day' } }, ui);
    assert.equal(type('cream'), '1 bottle');
    assert.equal(state.sheet.said, '1 bottle', 'a redraw keeps it, unsaid');
    assert.equal(type('zzzz'), 'No bottles match');
    // A Clear's message in the line: the count still takes its place.
    live = draw('Cleared Liam from Sat, Oct 31.');
    live.textContent = live.dataset.say;
    assert.equal(type(''), '3 bottles');
    // Opened again, the same filter is said again.
    state.sheet = null;
    live = draw();
    wardrobe.actions['journal-log']({ dataset: { date: '2026-10-31', slot: 'day' } }, ui);
    assert.equal(type('cream'), '1 bottle');
  } finally {
    globalThis.document = realDoc;
    state.sheet = null;
  }
});

test('the log sheet names the day, its wears with Clear, and the bottles most recently worn first', () => {
  const bottles = [aventus, mango, ...many];
  const lastWorn = new Map([[mango.id, '2026-11-01'], [aventus.id, '2026-10-20'], ['3', '2026-10-31']]);
  const ordered = wardrobe.logOrder(bottles, lastWorn);
  assert.deepEqual(ordered.slice(0, 4).map(f => f.name), ['Mango Sticky Rice', 'Bottle 3', 'Aventus', 'Bottle 1'], 'then by name');
  const sheet = (s, worn = { day: null, night: null }) => wardrobe.logSheetHTML({ dateISO: '2026-10-31', slot: 'night', ...s }, { bottles: ordered, worn, lastWorn, todayISO: '2026-11-02' });
  const html = sheet({}, { day: { id: mango.id, f: mango }, night: { id: aventus.id, f: aventus } });
  assert.match(html, /<h2 id="log-title" class="sheet-title">Sat, Oct 31<\/h2>/);
  assert.match(html, /data-action="journal-log-slot" data-value="night" aria-pressed="true"/);
  // Each Clear carries the wear it was drawn for, so it never clears one another tab logged since.
  assert.match(html, /<b>Mango Sticky Rice<\/b><small>Day<\/small><\/span>\s*<button class="btn tertiary compact" data-action="journal-log-clear" data-slot="day" data-id="128201">Clear<span class="visually-hidden">: Mango Sticky Rice by day<\/span>/);
  assert.match(html, /data-action="journal-log-clear" data-slot="night" data-id="9828">Clear<span class="visually-hidden">: Aventus at night/);
  assert.match(html, /<p class="list-title" id="log-list-title">What you wore at night<\/p>/);
  // The night's bottle is marked, and logging it again does nothing.
  assert.match(html, /data-id="9828" aria-disabled="true">[^]*?<small>Logged at night<\/small>/);
  assert.match(html, /data-id="128201">[^]*?<small>d’Annam · worn yesterday<\/small>/);
  assert.match(html, /placeholder="Filter 12 bottles"/);
  // A filter hides the rest as drawn, so a redraw keeps it.
  const filtered = sheet({ filter: 'bottle 1' });
  assert.equal((filtered.match(/<li class="row"[^>]* hidden>/g) ?? []).length, 10, 'Bottle 1 and Bottle 10 stay');
  assert.match(sheet({ filter: 'zzz' }), /<p class="muted small log-empty">No bottles match\.<\/p>/);
  assert.match(sheet({ said: 'Cleared Aventus from Sat night, Oct 31.' }), /id="log-live" data-say="Cleared Aventus from Sat night, Oct 31\."/);
  assert.ok(!sheet({}).includes('class="log-worn"'), 'nothing logged: no list of wears');
  assert.match(wardrobe.logSheetHTML({ dateISO: '2026-11-02', slot: 'day' }, { bottles: [], worn: { day: null, night: null }, lastWorn, todayISO: '2026-11-02' }), /Today, Nov 2[^]*Every bottle is switched off/);
});

test('a logged wear takes a compliment in the log sheet, and Worn lists the most complimented', () => {
  const lastWorn = new Map();
  const sheet = worn => wardrobe.logSheetHTML({ dateISO: '2026-10-31', slot: 'night' }, { bottles: [aventus, mango], worn, lastWorn, todayISO: '2026-11-02' });
  const html = sheet({ day: { id: mango.id, f: mango, praise: 2 }, night: { id: aventus.id, f: aventus, praise: 0 } });
  // The count beside the window, and the wear each button was drawn for (its bottle and slot; the sheet has the date).
  assert.match(html, /<b>Mango Sticky Rice<\/b><small>Day · 2 compliments<\/small>/);
  assert.match(html, /data-action="journal-log-praise" data-id="128201" data-slot="day" data-by="1">.*?<span>Another compliment<span class="visually-hidden">: Mango Sticky Rice by day<\/span>/);
  assert.match(html, /data-action="journal-log-praise" data-id="128201" data-slot="day" data-by="-1">Take one off<span class="visually-hidden">: Mango Sticky Rice by day<\/span>/);
  assert.match(html, /<b>Aventus<\/b><small>Night<\/small>/);
  assert.match(html, /data-action="journal-log-praise" data-id="9828" data-slot="night" data-by="1">.*?<span>Got a compliment<span class="visually-hidden">: Aventus at night<\/span>/);
  assert.equal((html.match(/data-by="-1"/g) ?? []).length, 1, 'nothing to take off a wear without one');
  assert.match(sheet({ day: { id: mango.id, f: mango, praise: 9 }, night: null }), /data-slot="day" data-by="1" disabled>/, 'a wear keeps nine at most');
  assert.ok(!sheet({ day: null, night: null }).includes('journal-log-praise'));
  // Worn: the bottles with a compliment in the span, the count at the row's end over how many wears.
  const stats = { wears: 6, bottles: 2, top: [[mango.id, 4], [aventus.id, 2]], lastWorn: new Map() };
  const worn = praise => wardrobe.wornHTML({ stats, calendar: [], dusty: [], todayISO: '2026-11-02', praise }, id => [mango, aventus].find(f => f.id === id));
  const praised = worn([{ id: aventus.id, praise: 3, wears: 2, praised: 2 }, { id: mango.id, praise: 1, wears: 4, praised: 1 }, { id: 'gone', praise: 9, wears: 9, praised: 9 }]);
  assert.match(praised, /<h3 id="worn-praise-title">Most complimented<\/h3>/);
  const rows = praised.slice(praised.indexOf('worn-praise-title'), praised.indexOf('Gathering dust'));
  assert.deepEqual([...rows.matchAll(/<b>([^<]+)<\/b><small>([^<]+)<\/small>/g)].map(m => [m[1], m[2]]), [['Aventus', 'over 2 wears'], ['Mango Sticky Rice', 'over 4 wears']], 'a bottle no list has is left out');
  assert.match(rows, /<span style="width:100%"><\/span><\/span><span class="rank-n">3<span class="visually-hidden"> compliments<\/span>/);
  assert.match(rows, /<span style="width:33%"><\/span><\/span><span class="rank-n">1<span class="visually-hidden"> compliment<\/span>/);
  assert.ok(praised.indexOf('Most worn') < praised.indexOf('Most complimented') && praised.indexOf('Most complimented') < praised.indexOf('Gathering dust'));
  assert.ok(!worn([]).includes('Most complimented') && !worn(undefined).includes('Most complimented'), 'nothing until a wear gets one');
});

test('a wear logged after the fact is said by when it was', () => {
  const today = '2026-11-02';
  assert.deepEqual(['day', 'night'].map(k => wardrobe.loggedWhen(today, k, today)), ['today', 'tonight']);
  assert.deepEqual(['day', 'night'].map(k => wardrobe.loggedWhen('2026-11-01', k, today)), ['yesterday', 'last night']);
  assert.deepEqual(['day', 'night'].map(k => wardrobe.loggedWhen('2026-10-31', k, today)), ['Sat, Oct 31', 'Sat night, Oct 31']);
  assert.equal(wardrobe.logDayTitle('2026-11-01', today), 'Yesterday, Nov 1');
});

test('Gathering dust says when this week each bottle would suit, and opens it in that window’s list', () => {
  const win = (dateISO, slot) => ({ dateISO, slot });
  const data = {
    stats: { wears: 1, bottles: 1, top: [[mango.id, 1]], lastWorn: new Map([[mango.id, '2026-10-01']]) },
    calendar: [],
    dusty: [
      { f: aventus, last: null, when: { kind: 'planned', win: win('2026-11-03', 'night'), ctx: 'w:2026-11-03:night' } },
      { f: nish, last: '2026-09-20', when: { kind: 'suits', win: win('2026-11-07', 'night'), ctx: 'w:2026-11-07:night' } },
      { f: many[0], last: null, when: { kind: 'none' } },
      { f: many[1], last: null, when: null },
    ],
    todayISO: '2026-11-02',
  };
  const html = wardrobe.wornHTML(data, id => [mango, aventus, nish].find(f => f.id === id));
  assert.match(html, /data-ctx="w:2026-11-03:night" data-id="9828">[^]*?<small>Not worn yet<\/small><small class="dust-when on">Week’s pick for tomorrow night<\/small>/);
  assert.match(html, /data-ctx="w:2026-11-07:night" data-id="91000">[^]*?<small>Last worn Sep 20<\/small><small class="dust-when on">Would suit Sat night<\/small>/);
  assert.match(html, /data-ctx="" data-id="1">[^]*?<small class="dust-when">Not this week’s weather<\/small>/);
  assert.match(html, /data-ctx="" data-id="2">[^]*?<small>Not worn yet<\/small><\/span>/, 'before the forecast, nothing to say');
});

test('the Insights map’s skeleton has a vial for every cell of both slots', () => {
  assert.equal((insightsSkeletonHTML().match(/sk-vial/g) ?? []).length, 80);
});

test('the Wishlist’s summary is said from a status line of its own, not the one it redraws', () => {
  const want = { want: { id: '1', added: '2026-10-01' }, record: mango, check: { verdict: 'Good', reasons: [], fills: [], gain: 1 }, owned: null, today: null };
  const html = wishlistHTML({ items: [want] });
  assert.match(html, /<p class="muted small wish-status">1 bottle: 1 good\.<\/p>/);
  assert.match(html, /role="status" id="wish-live" data-say="1 bottle: 1 good\."/);
  assert.equal((html.match(/role="status"/g) ?? []).length, 1);
  assert.match(wishlistHTML({ items: [want], busy: true }), /data-say="Checking 1 bottle against your wardrobe…"/);
});
