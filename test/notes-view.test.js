// The Notes screens (src/views/notes.js, src/views/notes/): Pairings, where
// notes are put down and what goes with them comes up, the Library, and a
// note's own page. Templates over the library's own files, then the handlers
// on a stubbed page.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as view from '../src/views/notes.js';
import { idsFrom, findHash, bottleRowsHTML, yoursHTML, markHTML, noteHash } from '../src/views/notes/parts.js';
import { benchHTML, chosenIds, hitsHTML, pairingsHeading, resultsHTML, startersHTML } from '../src/views/notes/pairings.js';
import { countLine, filterNotes, libraryHTML, libraryHeading, libraryQuery, suitsSeason } from '../src/views/notes/library.js';
import { noteHTML } from '../src/views/notes/page.js';
import { clearText, doesTo, mixingLine, percent, placeText, seasonText, soldText, strengthWord, timesMark, timesWords, wearText, yearsText, yoursText } from '../src/note-words.js';
import { findNotes } from '../src/note-search.js';
import { goesWith, noteCounts, wayOf } from '../src/complements.js';
import { GROUPS, MATERIALS, materialById, materialOf } from '../src/note-names.js';
import { loadNote, loadNoteIndex } from '../src/note-data.js';
import { rankedPairs } from '../src/blend.js';
import { isPlural, sayNote } from '../src/layering.js';
import { loadPool } from '../src/fragrantica.js';
import { discoverContext, searchNotes } from '../src/discover.js';
import { parseRoute, routeHash } from '../src/app/router.js';
import { state, markBottlesLoaded } from '../src/app/state.js';
import { DEFAULT_HIDDEN } from '../src/hidden.js';
import { esc } from '../src/ui.js';

const dir = new URL('../data/notes/', import.meta.url);
const onDisk = path => (existsSync(new URL(path, dir)) ? readFileSync(new URL(path, dir), 'utf8') : null);
const load = async path => onDisk(path);
const index = await loadNoteIndex(load);
const files = new Map(await Promise.all(MATERIALS.map(async ({ id }) => [id, await loadNote(id, load)])));
const put = (...ids) => ids.map(id => files.get(id));

const all = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url), 'utf8')).fragrances.map(f => ({ ...f, id: String(f.id) }));
const bottles = all.filter(f => !DEFAULT_HIDDEN.includes(f.id)); // the demo, as the app ranks it
const pairs = rankedPairs(bottles);
const named = name => all.find(f => f.name === name);

const PANES = { wear: ['now'], wardrobe: ['owned'], discover: [], notes: view.notes.panes.map(p => p.id) };
const parse = hash => parseRoute(hash, PANES);
const EVIL = '<img src=x onerror="alert(1)">Rose & Oud\'s';
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
// (Infinity is a perfume's name as well: Elyon's, and Infinity For Men.)
const LEFTOVER = /\bundefined\b|\bNaN\b|\[object |\bnull\b|(?<!<b>)\bInfinity\b/;
const clean = (html, what = '') => {
  const found = html.match(LEFTOVER);
  assert.ok(!found, `${what}: …${html.slice(Math.max(0, (found?.index ?? 0) - 90), (found?.index ?? 0) + 50)}…`);
  return html;
};
const found = query => findNotes(query, index).map(({ row }) => row.name);

beforeEach(() => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  Object.assign(state, {
    demo: { fetched: '2026-12-01', fragrances: all }, shared: null, active: 'demo', history: [], events: [], route: null, base: null, hiding: { hidden: new Set(), shown: new Set() },
  });
});

// ---------- Search ----------

test('a note is found by its name, a word of it, another name it goes by, a plural, its smell or its shelf', () => {
  for (const [query, first] of [
    ['oud', 'Oud'], ['OUD ', 'Oud'], ['agarwood', 'Oud'], ['orris', 'Iris'], ['muguet', 'Lily of the valley'], ['cherries', 'Cherry'], ['roses', 'Rose'], ['peaches', 'Peach'],
    ['black pepper', 'Pepper'], ['iso e', 'Iso E Super'], ['cinammon', 'Cinnamon'], ['tonka', 'Tonka bean'], ['cedarwood', 'Cedar'], ['ylang-ylang', 'Ylang-ylang'], ['v', 'Vanilla'],
  ]) assert.equal(found(query)[0], first, query);
  assert.deepEqual(found('rose').slice(0, 1), ['Rose'], 'the note itself before rosemary and rosewood');
  assert.ok(found('rose').includes('Rosemary') && found('rose').includes('Rosewood'));
  // Another name says so; the note's own doesn't.
  assert.deepEqual(findNotes('agarwood', index).map(({ row, by, read }) => [row.id, by.toLowerCase(), read]), [['oud', 'agarwood', '']]);
  assert.equal(findNotes('oud', index)[0].by, '');
  // By how it smells, or its shelf: every word of it, as a smell or a thing
  // (smoky finds "smoke"), the note named for it first. That's no misspelling.
  const shelf = row => GROUPS.find(({ id }) => id === row.group).label;
  for (const [query, first, word] of [['smoky', 'Smoke', /smok/i], ['woody', 'Woods', /wood/i], ['soapy', 'Soap', /soap/i], ['nutty', 'Nuts', /nut/i], ['citrusy', 'Citrus', /citrus/i], ['mossy', 'Oakmoss', /moss/i]]) {
    const hits = findNotes(query, index);
    assert.equal(hits[0].row.name, first, query);
    assert.ok(hits.length >= 6, `${query}: ${hits.length}`);
    for (const { row, by, read } of hits) assert.ok(!read && word.test(`${row.smell} ${row.name} ${by} ${shelf(row)}`), `${query}: ${row.name}`);
  }
  assert.ok(!found('tarry').includes('Tarragon'));
  for (const { row } of findNotes('sweet woods', index)) assert.ok(row.id === 'woods' || /sweet/i.test(row.smell) && /wood/i.test(`${row.smell} ${row.name} ${shelf(row)}`), row.name);
  assert.ok(found('sweet woods').length > 0);
  assert.deepEqual(found('creamy').filter(name => name === 'Sandalwood'), ['Sandalwood']);
  // Two letters start too many words to search the descriptions by.
  assert.ok(findNotes('va', index).every(({ row, by }) => /\bva/i.test(`${row.name} ${by}`)));
  for (const none of ['', '   ', 'xyz', 'qqqq', '<b>']) assert.deepEqual(found(none), [], none);
});

test('a note misspelled is read as the one it means, and says so', () => {
  for (const [query, first, read] of [
    ['lavendar', 'Lavender', 'lavender'], ['cardamon', 'Cardamom', 'cardamom'], ['peppr', 'Pepper', 'pepper'], ['sandelwood', 'Sandalwood', 'sandalwood'], ['leathr', 'Leather', 'leather'],
    ['bergamont', 'Bergamot', 'bergamot'], ['vetivier', 'Vetiver', 'vetiver'], ['saffran', 'Saffron', 'saffron'], ['frankinsence', 'Frankincense', 'frankincense'], ['orange blosom', 'Orange blossom', 'orange blossom'],
    ['lilly of the vally', 'Lily of the valley', 'lily of the valley'], ['black peper', 'Pepper', 'black pepper'], ['ambergis', 'Ambergris', 'ambergris'], ['irsi', 'Iris', 'iris'],
  ]) {
    const [hit] = findNotes(query, index);
    assert.equal(hit?.row.name, first, query);
    assert.equal(hit.read, read, query);
  }
  // A name it holds counts before a guess: cedarwood is cedar, two slips from clearwood.
  assert.deepEqual(found('cedarwood'), ['Cedar']);
  assert.ok(findNotes('cedarwood', index).every(({ read }) => !read));
  // Spelled right, nothing's read for it.
  assert.ok(findNotes('lavender', index).every(({ read }) => read === ''));
});

test('a route’s notes: by id or any name, once each, four at most', () => {
  assert.deepEqual(chosenIds(parse('#/notes/pairings?n=oud,rose')), ['oud', 'rose']);
  assert.deepEqual(chosenIds(parse('#/notes/pairings?n=agarwood,Oud,wolfwood,%20rose')), ['oud', 'rose']);
  assert.deepEqual(chosenIds(parse('#/notes/pairings?n=oud,rose,vanilla,musk,cedar')), ['oud', 'rose', 'vanilla', 'musk']);
  assert.deepEqual(chosenIds(parse('#/notes/pairings')), []);
  assert.deepEqual(chosenIds(null), []);
  assert.deepEqual(idsFrom('oud,rose,musk', 2), ['oud', 'rose']);
  assert.equal(pairingsHeading(parse('#/notes/pairings')), 'What goes with a note');
  assert.equal(pairingsHeading(parse('#/notes/pairings?n=oud')), 'What goes with oud');
  assert.equal(pairingsHeading(parse('#/notes/pairings?n=oud,rose,iso-e-super')), 'What goes with oud, rose and Iso E Super');
});

// ---------- Words ----------

test('how often two notes meet, as a figure and in words', () => {
  assert.deepEqual([2.96, 1.5, 0.31, 9.94, 9.96, 24.3].map(timesMark), ['3.0×', '1.5×', '0.3×', '9.9×', '10×', '24×']);
  for (const [times, want] of [
    [24.3, '24 times as often as chance'], [2.96, '3 times as often as chance'], [2.4, '2.4 times as often as chance'], [1.5, '1.5 times as often as chance'], [1.2, 'a little more often than chance'],
    [1, 'about as often as chance'], [0.7, 'less often than chance'], [0.5, 'about half as often as chance'], [0.33, 'about a third as often as chance'], [0.1, 'hardly ever'],
  ]) assert.equal(timesWords(times), want);
  assert.match(mixingLine('easy'), /^An easy mixer/);
  assert.match(mixingLine('choosy'), /^Choosy/);
  assert.equal(mixingLine(null), '');
  assert.deepEqual([1, 0.9, 0.6, 0.3, 0.1, 0].map(strengthWord), ['It leads here', 'It leads here', 'Easy to pick out', 'In the mix', 'Listed, but few smell it', 'Listed, but few smell it']);
  assert.deepEqual([0.5, 0.12, 0.094, 0.031, 0.02, 0.0005, 0].map(percent), ['50%', '12%', '9.4%', '3.1%', '2%', 'under 0.1%', 'under 0.1%']);
});

test('what a partner does for the notes down agrees with its name: saffron spices, powdery notes soften', () => {
  const does = (id, many) => doesTo({ name: materialById(id).name, way: wayOf(id) }, many);
  assert.deepEqual([does('saffron', false), does('saffron', true), does('raspberry', false), does('oakmoss', true)], ['spices it up', 'spices them up', 'makes it juicier', 'grounds them']);
  assert.deepEqual([does('powdery-notes', true), does('aldehydes', false), does('dates', false), does('dried-fruits', true)], ['soften them', 'brighten it', 'sweeten it', 'sweeten them']);
  // Every partner whose name ends in s, by its number: a new one goes in here if it's a plural.
  assert.deepEqual(MATERIALS.filter(m => !m.general && isPlural(m.name)).map(m => m.id).sort(),
    ['aldehydes', 'baked-goods', 'cocktails', 'dates', 'dried-fruits', 'marine-notes', 'metallic-notes', 'mineral-notes', 'ozonic-notes', 'powdery-notes', 'solar-notes']);
});

test('a note’s numbers read as a sentence each, beside the average perfume', () => {
  const { totals } = index;
  assert.equal(placeText([1000, 30, 20]), 'Nearly always a top note.');
  assert.equal(placeText([10, 60, 30]), 'Mostly a heart note.');
  assert.equal(placeText([45, 45, 10]), 'A top or a heart note, seldom a base one.');
  assert.equal(placeText([40, 30, 30]), 'At home anywhere, from the first spray to the end of the day.');
  assert.equal(placeText([3, 2, 1]), '', 'too few say');
  // When: over the season's usual share, which every perfume's votes set.
  const like = season => ({ season: season.map((x, i) => x * totals.season[i]), night: 0.4 });
  assert.equal(seasonText(like([1.5, 0.7, 0.6, 1.4]), totals), 'At its best in fall and winter.');
  assert.equal(seasonText({ ...like([1.5, 0.7, 0.6, 1.4]), night: 0.6 }, totals), 'At its best in fall and winter, and after dark more than most.');
  assert.equal(seasonText({ ...like([0.6, 1.2, 1.4, 0.8]), night: 0.2 }, totals), 'At its best in spring and summer, and by day.');
  assert.equal(seasonText(like([1, 1.1, 1, 0.9]), totals), 'Worn all year, a little more in spring.');
  assert.equal(seasonText(like([1, 1, 1, 1]), totals), 'Worn all year.');
  assert.equal(seasonText({}, totals), '');
  assert.equal(clearText({ voted: 100, felt: 80, leads: 40 }), 'Hard to miss: voters smell it plainly in 80% of the perfumes that list it, and it leads 40% of them.');
  assert.match(clearText({ voted: 100, felt: 55, leads: 4 }), /^Voters smell it plainly in 55%/);
  assert.match(clearText({ voted: 100, felt: 20, leads: 2 }), /^Easy to miss: voters/);
  assert.equal(clearText({ voted: 29, felt: 20, leads: 2 }), '');
  assert.equal(wearText({ lasting: [3.5, 2.5], rating: 0.05 }), 'Perfumes where it stands out last longer than most and carry further. They’re rated a shade above others of their day.');
  assert.equal(wearText({ lasting: [3.2, 2.3], rating: 0 }), 'Perfumes where it stands out last about as long as most, and carry about as far.');
  assert.equal(wearText({ lasting: [3, 2.1], rating: 0 }), 'Perfumes where it stands out fade sooner than most and stay closer to the skin.');
  assert.equal(wearText({ rating: -0.1 }), 'Perfumes with it are rated a shade below others of their day.');
  // And of notes anyone knows, from their files.
  const says = (id, tell) => tell(files.get(id), totals);
  assert.equal(says('bergamot', n => placeText(n.tiers)), 'Nearly always a top note.');
  assert.equal(says('oud', n => placeText(n.tiers)), 'Mostly a base note.');
  assert.equal(says('oud', seasonText), 'At its best in fall and winter, and after dark more than most.');
  assert.equal(says('bergamot', seasonText), 'At its best in spring and summer, and by day.');
  assert.equal(says('oud', (n, t) => soldText(n.gender, t)), 'Mostly in scents sold to everyone.');
  assert.equal(says('bergamot', (n, t) => soldText(n.gender, t)), 'Turns up most in men’s scents.');
  assert.match(says('peony', (n, t) => soldText(n.gender, t)), /women’s/);
  assert.match(says('oud', (n, t) => yearsText(n.decades, t)), /^On the rise: in \d+% of perfumes since 2020, up from \d(\.\d)?% in the 1990s\.$/);
  assert.match(says('aldehydes', (n, t) => yearsText(n.decades, t)), /^Once far more common: in \d+% of perfumes in the 1970s, \d(\.\d)?% since 2020\.$/);
  assert.match(says('vanilla', (n, t) => yearsText(n.decades, t)), /^As common now as it has ever been/);
  assert.match(says('oud', clearText), /^Hard to miss/);
  assert.match(says('oud', wearText), /last longer than most and carry further/);
});

// ---------- The bench ----------

test('the field’s suggestions: the best first, none that’s down already, and words when there’s nothing', () => {
  assert.equal(hitsHTML('', index), '');
  assert.equal(hitsHTML('  ', index), '');
  assert.match(hitsHTML('oud', null), /aria-busy="true">Looking through the library…</);
  const rose = clean(hitsHTML('rose', index));
  assert.equal(rose.match(/data-action="nt-add"/g).length, 6);
  assert.match(rose, /^<ul class="nt-hits" aria-label="Notes that match"><li><button type="button" class="nt-hit" data-action="nt-add" data-id="rose">/);
  assert.match(text(rose), /Rose Heart note, in [\d,]+ perfumes/);
  assert.match(text(hitsHTML('agarwood', index)), /Oud Also listed as agarwood/);
  assert.ok(!hitsHTML('rose', index, ['rose']).includes('data-id="rose"'));
  assert.match(text(hitsHTML('lavender', index, ['lavender'])), /^Lavender is down already\.$/);
  const none = hitsHTML('xyz', index);
  assert.match(text(none), /^No note by that name\. Try part of the word, or look along the shelves ?\.$/);
  assert.match(none, /href="#\/notes\/library"/);
});

test('the bench: a field, what’s down with a way to take it off, and how the notes get along', () => {
  const none = clean(benchHTML({ ids: [], index }));
  assert.match(none, /placeholder="Vanilla, oud, rose…"/);
  assert.match(none, /<span class="visually-hidden">Put a note down<\/span>/);
  assert.doesNotMatch(none, /nt-down|nt-clear|nt-about/);

  const one = clean(benchHTML({ ids: ['oud'], index, chosen: put('oud') }));
  assert.match(one, /<a class="nt-put-name" href="#\/note\/oud" data-note="oud">/);
  assert.match(one, /data-action="nt-take" data-id="oud" aria-label="Take off oud"/);
  assert.match(one, /placeholder="Add another note"/);
  assert.match(text(one), /Choosy: it has firm favorites, and notes it hardly ever meets\. All about oud/);
  assert.doesNotMatch(one, /nt-clear|Between them/, 'one is taken off by its ×');

  const two = clean(benchHTML({ ids: ['oud', 'rose'], index, chosen: put('oud', 'rose') }));
  assert.match(two, /data-action="nt-clear">Clear</);
  assert.match(text(two), /Between them Oud and rose Good friends [\d,]+ perfumes have both, 1\.\d times as often as chance/);
  // Four is the most: no field left to type in, and all six pairs of them.
  const ids = ['oud', 'rose', 'saffron', 'vanilla'], four = clean(benchHTML({ ids, index, chosen: put(...ids) }));
  assert.doesNotMatch(four, /<input|nt-hits/);
  assert.match(text(four), /Four notes is the most\. Take one off to try another\./);
  assert.equal(four.slice(four.indexOf('nt-between')).match(/<li>/g).length, 6);
  // What's typed comes back escaped, with its suggestions; nothing is said twice.
  const typed = benchHTML({ ids: [], index, draft: EVIL });
  assert.ok(typed.includes(`value="${esc(EVIL)}"`) && !typed.includes('<img src=x'));
  assert.match(benchHTML({ ids: ['oud'], index, chosen: put('oud'), news: 'Oud is down.' }), /role="status" id="nt-status" data-say="Oud is down\."><\/p>/);
  // Before the library is in, the names stand already.
  assert.match(clean(benchHTML({ ids: ['oud'] })), /<span>Oud<\/span>/);
});

test('nothing down: the notes your bottles have most, and accords to start from', () => {
  const html = clean(startersHTML(index, noteCounts(bottles), bottles.length));
  assert.match(text(html), new RegExp(`Start from a note you own The ones most of your ${bottles.length} bottles have\\.`));
  const chips = [...html.slice(0, html.indexOf('nt-classics')).matchAll(/class="nt-chip" href="#\/notes\/pairings\?n=([a-z-]+)"/g)].map(m => m[1]);
  assert.equal(chips.length, 12);
  const counts = noteCounts(bottles);
  assert.deepEqual(chips.map(id => counts.get(id)), chips.map(id => counts.get(id)).sort((a, b) => b - a));
  assert.ok(chips.every(id => !materialById(id).general), 'no “woods”');
  assert.match(text(html), /, in \d+ bottles/);
  // The classics open with every note of theirs down, each a real one.
  const classics = [...html.matchAll(/class="nt-classic" href="#\/notes\/pairings\?n=([a-z,-]+)"/g)].map(m => m[1].split(','));
  assert.ok(classics.length >= 5);
  for (const ids of classics) {
    assert.ok(ids.every(materialById) && ids.length <= 4, ids.join());
    assert.ok(goesWith(put(...ids), index).best.length >= 4, `${ids.join()} has company`);
  }
  // With no bottles, the ones perfumers use most; while they load, a skeleton stands in.
  assert.match(text(startersHTML(index, new Map(), 0)), /Start from a common one The notes perfumers reach for most\. Musk Vanilla Jasmine /);
  assert.match(startersHTML(index, new Map(), 0, { waiting: true }), /aria-busy="true"/);
});

// ---------- The answers ----------

test('one note down: its partners, what each does, where it sits, and what of yours has it', () => {
  const html = clean(resultsHTML({ chosen: put('oud'), index, bottles, pairs })), goes = goesWith(put('oud'), index);
  assert.match(html, /<h2 id="nt-best-title">Goes best with oud<\/h2>/);
  const best = html.slice(html.indexOf('nt-goes-list'), html.indexOf('</ul>', html.indexOf('nt-goes-list')));
  assert.deepEqual([...best.matchAll(/data-action="nt-add" data-id="([a-z-]+)"/g)].map(m => m[1]), goes.best.map(row => row.id));
  assert.match(text(best), /Saffron spices it up .* 3,\d{3} perfumes have both .* 3\.0×/);
  assert.match(best, /aria-label="Put saffron down too"/);
  assert.match(html, /href="#\/discover\?q=oud&amp;by=notes">Find perfumes with oud</);
  // Each thing you could do to it, once, with the notes that do it; and what perfumers seldom do.
  for (const way of goes.ways) assert.ok(html.includes(`<h3>${way.label}</h3>`), way.label);
  assert.match(text(html), /Perfumers seldom [a-z ]*brighten it/);
  assert.match(text(html), /Rarely together Perfumers mostly keep these away from oud, so go gently\./);
  // Top to bottom: a base note, with something for the two places it leaves empty.
  assert.match(html, /<li data-at="top" class="gap">.*Nothing yet\. Try:/s);
  assert.match(html, /<li data-at="base"><div class="nt-stage">|<li data-at="base">\s*<div class="nt-stage">/);
  // Your bottles, and a pair to layer for it.
  assert.match(text(html), new RegExp(`In your bottles \\d+ of your ${bottles.length} bottles have oud, and it leads in `));
  assert.match(text(html), /Layer for it Oud from one, a note it goes with from the other\. Scored for any weather\./);
  assert.match(html, /<a class="nt-pair" href="#\/wear\/layer\?pair=\d+,\d+">/);
});

test('several down: said of them together, each partner with every one of them, and no more than four', () => {
  const two = clean(resultsHTML({ chosen: put('oud', 'rose'), index, bottles, pairs })), said = text(two);
  assert.match(two, /<h2 id="nt-best-title">Goes best with both<\/h2>/);
  assert.match(said, /2× means perfumers put it with yours twice as often as chance would\./);
  assert.match(said, /Saffron spices them up/);
  assert.match(said, /with oud 3\.0× [^×]*with rose \d\.\d×/);
  assert.match(two, /<h2 id="nt-ways-title">What you could do with them<\/h2>/);
  assert.doesNotMatch(said, /\b(Warm|Darken|Brighten|Soften|Ground|Sweeten) it\b/);
  assert.match(two, /q=oud\+and\+rose&amp;by=notes">Find perfumes with oud and rose</);
  assert.match(said, /Two bottles that bring oud and rose between them\. Scored for any weather\./);
  const ids = ['oud', 'rose', 'saffron', 'vanilla'], four = clean(resultsHTML({ chosen: put(...ids), index, bottles, pairs }));
  assert.match(four, /Goes best with all 4/);
  assert.doesNotMatch(four, /data-action="nt-add"/, 'no room to put another down, so a partner is a link');
  assert.match(four, /class="nt-chip" href="#\/note\//);
  // Two that nothing goes with say what to do.
  const lonely = MATERIALS.filter(m => !m.general).flatMap((a, i, list) => list.slice(i + 1).map(b => [a.id, b.id])).find(([a, b]) => files.get(a).n < 60 && files.get(b).n < 60 && !goesWith(put(a, b), index).best.length);
  assert.ok(lonely, 'two rare ones');
  assert.match(text(clean(resultsHTML({ chosen: put(...lonely), index, bottles, pairs }))), /Nothing goes with .+ all at once\. Take one off to see more\./);
});

test('your bottles: how many have it, by how much, and the switched-off ones only counted', () => {
  const oud = put('oud'), goes = goesWith(oud, index), ask = (chosen, list, more = {}) => yoursHTML(chosen, goesWith(chosen, index), list, more.pairs ?? [], { names: chosen.map(n => sayNote(n.name)), ...more });
  const has = [named('Rifaaqat'), named('Terra')], without = [named('Essence de Blanc'), named('Sauvage')];
  assert.equal(ask(oud, []), '', 'no bottles, no section');
  assert.match(text(ask(oud, without)), /Neither of your bottles has oud\./);
  assert.match(text(ask(oud, without, { off: 1 })), /Only a bottle you’ve switched off has oud\./);
  assert.match(text(ask(oud, without, { off: 2 })), /Only bottles you’ve switched off have oud\./);
  assert.match(text(ask(put('oud', 'rose'), without)), /Neither of your bottles has both to speak of\./);
  assert.match(text(ask(put('oud', 'rose', 'vanilla'), without)), /Neither of your bottles has all of them to speak of\./);
  // The count reads as a person would say it, however few bottles there are.
  const count = (shares, total, names = ['oud'], off = 0) => yoursText(shares.map(share => ({ share })), total, names, off);
  for (const [said, ...args] of [
    ['Your bottle has oud, and it leads there.', [1], 1],
    ['Your bottle doesn’t have oud.', [], 1],
    ['Your bottle has both already.', [1], 1, ['oud', 'rose']],
    ['1 of your 2 bottles has oud.', [0.4], 2],
    ['Both your bottles have oud, and it leads in 1.', [1, 0.4], 2],
    ['Both your bottles have oud, and it leads in both.', [1, 1], 2],
    ['All 3 of your bottles have oud, and it leads in every one.', [1, 1, 1], 3],
    ['1 of your 33 bottles has oud, and it leads there.', [1], 33],
    ['7 of your 33 bottles have oud, and it leads in 2.', [1, 0.95, 0.6, 0.5, 0.4, 0.3, 0.1], 33],
    ['None of your 33 bottles has oud.', [], 33],
    ['None of your 33 bottles has all of them to speak of.', [], 33, ['oud', 'rose', 'vanilla']],
    ['Only a bottle you’ve switched off has oud.', [], 33, ['oud'], 1],
  ]) assert.equal(count(...args), said);
  const some = ask(oud, [...has, ...without]);
  assert.match(text(some), /\d of your 4 bottles ha(s|ve) oud/);
  assert.match(text(some), /No two of your bottles make a good pair around oud\./);
  assert.doesNotMatch(ask(oud, [has[0]]), /nt-layer/, 'one bottle has nothing to layer with');
  // Undefined while the pairs are worked out: a skeleton, not a verdict.
  assert.match(yoursHTML(oud, goes, bottles, undefined, { names: ['oud'] }), /<div class="nt-layer" aria-busy="true">/);
  for (const page of [noteHTML({ note: oud[0], index, bottles, pairs: undefined }), resultsHTML({ chosen: oud, index, bottles, pairs: undefined })]) {
    assert.match(page, /<div class="nt-layer" aria-busy="true">/);
    assert.doesNotMatch(page, /make a good pair/, 'nothing said of the pairs before they’re in');
  }
  // A note none of them has: that's said once, and there's nothing to layer it with.
  const none = MATERIALS.find(({ id }) => !noteCounts(bottles).has(id)).id;
  const lone = text(yoursHTML(put(none), goesWith(put(none), index), bottles, undefined, { names: ['it'] }));
  assert.equal(lone, `In your bottles None of your ${bottles.length} bottles has it.`);
  // The rows say how much of each it is, and what the bottle calls it; the rest fold.
  const rows = bottleRowsHTML(has.map(frag => ({ frag, share: 0.95, note: 'Agarwood (Oud)' })), 'Oud', 1);
  assert.match(rows, /It leads here/);
  assert.match(rows, /<details class="fold" data-keep-open="nt-bottles-Oud"><summary>Show 1 more<\/summary>/);
  assert.match(bottleRowsHTML([{ frag: { ...has[0], name: EVIL }, share: 0.3, note: 'Bulgarian Rose' }], 'Rose'), /In the mix, as Bulgarian rose/);
  assert.ok(!bottleRowsHTML([{ frag: { ...has[0], name: EVIL }, share: 0.3 }], 'Rose').includes('<img src=x onerror'));
});

test('any few notes put down get an answer with nothing left over', () => {
  let seed = 11;
  const rand = n => (seed = (seed * 16807) % 2147483647) % n;
  const common = index.notes.slice(0, 180);
  for (let i = 0; i < 60; i++) {
    const ids = new Set();
    while (ids.size < 2 + (i % 3)) ids.add(common[rand(common.length)].id);
    const chosen = put(...ids), what = [...ids].join('+');
    clean(benchHTML({ ids: [...ids], index, chosen }) + resultsHTML({ chosen, index, bottles, pairs }), what);
  }
});

// ---------- A note's page ----------

test('every note has a page: what it is and does, its numbers, its company, its bottles, and nothing left over', () => {
  for (const [id, note] of files) {
    const html = clean(noteHTML({ note, index, bottles, pairs }), id), said = text(html);
    for (const heading of ['By the numbers', 'In depth', 'Goes with', 'Near it']) assert.ok(html.includes(`${heading}</h2>`), `${id}: ${heading}`);
    for (const label of ['Where it comes from', 'What it does', 'Layering it']) assert.ok(html.includes(`<dt>${label}</dt>`), `${id}: ${label}`);
    assert.ok(said.includes(note.smell) || html.includes(esc(note.smell)), id);
    assert.ok(html.includes(`href="#/notes/library?shelf=${note.group}"`), `${id}: its shelf`);
    assert.ok(html.includes(`href="#/notes/pairings?n=${id}"`), `${id}: the finder`);
    assert.doesNotMatch(said.replace(/N°5|360°|\S*°С/g, ''), /\d\s?°|degrees/, `${id} names a temperature`);
    // No id twice on the page (a label or a jump would find the wrong one).
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${id}: ${ids}`);
  }
});

test('a page leads with the note, names your bottles, and marks the famous ones you own', () => {
  const html = clean(noteHTML({ note: files.get('oud'), index, bottles, pairs })), said = text(html);
  assert.match(html, /^<nav class="nt-crumbs" aria-label="Where this is"><a class="link-btn" href="#\/notes\/library">Library<\/a>/);
  assert.match(said, /In [\d,]+ perfumes , \d+(st|nd|rd|th) most used of \d+ , in \d+ of yours/);
  assert.match(html, /<a class="btn primary" href="#\/notes\/pairings\?n=oud">/);
  assert.match(html, /<a class="btn secondary" href="#\/discover\?q=oud&amp;by=notes">/);
  // Each figure on a bar is beside the average perfume's, in words too.
  assert.match(html, /<span class="bar-value">\d+%<\/span><span class="visually-hidden">, \d+% for the average perfume<\/span>/);
  assert.equal(html.slice(html.indexOf('nt-decades')).match(/<li title="/g).length, 7);
  assert.match(said, /Best known The most talked about of the ones it leads\./);
  assert.match(html, /<details class="fold" data-keep-open="nt-known-oud"><summary>Show \d more<\/summary>/);
  const mine = [...files.values()].find(note => note.known.some(([id]) => bottles.some(f => f.id === String(id))));
  assert.ok(mine, 'one of David’s is among the best known for something');
  assert.match(noteHTML({ note: mine, index, bottles, pairs }), /<span class="nt-owned">Yours<\/span>/);
  assert.doesNotMatch(noteHTML({ note: mine, index }), /nt-owned/);
  // A note with a place in the pyramid is drawn in it: lit where it sits.
  const lit = html => [...html.matchAll(/fill-opacity="([\d.]+)"/g)].map(m => Number(m[1]));
  assert.deepEqual(lit(markHTML({ group: 'wood', at: 'base' })), [0.2, 0.2, 1]);
  assert.deepEqual(lit(markHTML({ group: 'wood', at: ['top', 'base'] })), [1, 0.2, 1]);
  assert.deepEqual(lit(markHTML({ group: 'wood', at: null })), [0.2, 0.2, 0.2]);
  assert.deepEqual(lit(markHTML({ group: 'wood' }, { shares: [0, 0.5, 1] })), [0.2, 0.6, 1]);
});

// ---------- The library ----------

test('the library narrows by shelf, season, place and search, and says what’s left', () => {
  const left = query => filterNotes(index, libraryQuery({ query }), noteCounts(bottles));
  const line = query => countLine(left(query).length, libraryQuery({ query }), left(query)[0]?.read);
  assert.deepEqual(libraryQuery(parse('#/notes/library?shelf=wood&season=fall&place=base&sort=az&q=dry')), { q: 'dry', shelf: 'wood', season: 'fall', place: 'base', sort: 'az' });
  assert.deepEqual(libraryQuery(parse('#/notes/library?shelf=woods&season=monsoon&place=middle&sort=name')), { q: '', shelf: '', season: '', place: '', sort: '' }, 'what it doesn’t know is left alone');
  assert.equal(libraryHeading(parse('#/notes/library')), 'Notes library');
  assert.equal(libraryHeading(parse('#/notes/library?shelf=wood')), 'Woods');
  assert.equal(left({}).length, MATERIALS.length);
  for (const { id, label } of GROUPS) {
    const rows = left({ shelf: id }).map(({ row }) => row);
    assert.ok(rows.length >= 8 && rows.every(row => row.group === id), `${label}: ${rows.length}`);
  }
  for (const season of ['winter', 'spring', 'summer', 'fall']) {
    const rows = left({ season });
    assert.ok(rows.length >= 40 && rows.length <= 120, `${season}: ${rows.length}`);
    assert.ok(rows.every(({ row }) => suitsSeason(row, season, index.totals)));
  }
  assert.ok(left({ season: 'winter' }).some(({ row }) => row.id === 'cinnamon') && !left({ season: 'summer' }).some(({ row }) => row.id === 'cinnamon'));
  assert.ok(left({ shelf: 'wood', place: 'base' }).every(({ row }) => row.group === 'wood' && row.at === 'base'));
  const az = left({ sort: 'az' }).map(({ row }) => row.name);
  assert.deepEqual(az, [...az].sort((a, b) => a.localeCompare(b)));
  // By your bottles: only the ones they have, most first.
  const counts = noteCounts(bottles), mine = left({ sort: 'mine' }).map(({ row }) => counts.get(row.id));
  assert.ok(mine.length > 40 && mine.length < MATERIALS.length && mine.every(Boolean));
  assert.deepEqual(mine, [...mine].sort((a, b) => b - a));
  // In words.
  assert.equal(countLine(87, libraryQuery({ query: { season: 'winter' } })), '87 notes for winter');
  assert.equal(countLine(6, libraryQuery({ query: { shelf: 'wood', season: 'fall', place: 'base' } })), '6 base notes for fall on the Woods shelf');
  assert.equal(countLine(1, libraryQuery({ query: { place: 'heart', shelf: 'drink' } })), '1 heart note on the Spirits and drinks shelf');
  assert.equal(countLine(0, libraryQuery({ query: { q: 'xyz' } })), '0 notes matching “xyz”');
  assert.equal(countLine(140, libraryQuery({ query: { sort: 'mine' } })), '140 notes in your bottles');
  assert.equal(line({ q: 'lavendar' }), 'Showing lavender for “lavendar”: 1 note');
  assert.equal(line({ q: 'cardamon', season: 'winter' }), 'Showing cardamom for “cardamon”: 1 note for winter');
  assert.equal(line({ q: 'cardamon', season: 'summer' }), '0 notes for summer matching “cardamon”');
});

test('the library opens on its shelves, and lists the notes once it’s narrowed', () => {
  const none = libraryQuery(parse('#/notes/library')), counts = noteCounts(bottles);
  const shelves = clean(libraryHTML(index, none, counts));
  assert.equal(shelves.match(/class="card nt-shelf"/g).length, GROUPS.length);
  for (const { id, label } of GROUPS) assert.ok(shelves.includes(`<h2><a href="#/notes/library?shelf=${id}">${esc(label)}</a>`), label);
  assert.match(text(shelves), new RegExp(`^${MATERIALS.length} notes, what each one smells like and what it does, worked out from [\\d,]+ perfumes\\.`));
  const wood = clean(libraryHTML(index, { ...none, shelf: 'wood' }, counts));
  assert.doesNotMatch(wood, /nt-shelf"/);
  assert.match(wood, /data-action="lib-shelf" data-id="wood" aria-pressed="true"/);
  assert.equal(wood.match(/aria-pressed="true"/g).length, 1);
  assert.match(wood, /<li class="nt-row">.*<a href="#\/note\/sandalwood">Sandalwood<\/a>/s);
  assert.match(text(wood), /in \d+ of yours/);
  assert.match(clean(libraryHTML(index, { ...none, q: 'agarwood' }, counts)), /<a href="#\/note\/oud">Oud<\/a> <small class="nt-by">also agarwood<\/small>/i);
  const lost = clean(libraryHTML(index, { ...none, q: 'xyz' }, counts));
  assert.match(text(lost), /0 notes matching “xyz” All shelves No note goes by that name, or smells like that\. Try another word\./);
  assert.match(text(libraryHTML(index, { ...none, q: 'smoky', shelf: 'citrus' }, counts)), /Nothing here has all of that\. Take something off, or try another word\./);
  assert.match(text(libraryHTML(index, { ...none, shelf: 'citrus', place: 'base' }, counts)), /Nothing here has all of that\. Take something off to see more\./);
  assert.match(lost, /data-action="lib-clear">All shelves</);
  const odd = clean(libraryHTML(index, { ...none, q: EVIL }, counts));
  assert.ok(odd.includes(`matching “${esc(EVIL)}”`) && !odd.includes('<img src=x'));
});

// ---------- Discover ----------

test('Discover is asked only for notes its pool can find, in words it reads the same', async () => {
  const pool = await loadPool(async path => { const file = new URL(`../data/fragrantica/${path}`, import.meta.url); return existsSync(file) ? readFileSync(file, 'utf8') : null; });
  const ctx = discoverContext(pool, []);
  const held = new Map();
  for (const { notes } of ctx.records) for (const id of new Set(Object.values(notes ?? {}).flat().map(note => materialOf(note)?.id))) held.set(id, (held.get(id) ?? 0) + 1);
  const find = (ids, k) => searchNotes(ids.map(id => sayNote(materialById(id).name)).join(' and '), ctx, { excludeOwned: false }, { k });
  // (A note under nine of the pool's bottles list; the search takes a hundredth of a second each.)
  const lacking = MATERIALS.filter(({ id }) => (held.get(id) ?? 0) < 9 && !find([id], 1).results.length).map(m => m.id);
  assert.ok(lacking.length, 'some are too rare');
  assert.deepEqual(MATERIALS.filter(m => !findHash([m.id])).map(m => m.id).sort(), lacking.sort(), 'UNFOUND in src/views/notes/parts.js is the notes the search finds nothing for');
  assert.equal(findHash(['oud', lacking[0]]), '', 'nor for one of them beside another');
  for (const ids of [['oud'], ['lily-of-the-valley'], ['iso-e-super'], ['tonka-bean'], ['orange-blossom'], ['oud', 'rose'], ['vanilla', 'tobacco'], ['bergamot', 'lavender']]) {
    const { q } = parse(findHash(ids)).query, { results, unknown, corrected } = searchNotes(q, ctx, { excludeOwned: false }, { k: 6 });
    assert.deepEqual([unknown, corrected], [[], []], q);
    assert.ok(results.length === 6, `${q}: ${results.length}`);
    for (const { record } of results) {
      const has = new Set(Object.values(record.notes).flat().map(note => materialOf(note)?.id));
      assert.ok(ids.some(id => has.has(id)), `${record.name} for ${q}`);
    }
  }
});

// ---------- On the page ----------

// A page just real enough for the handlers: what's focused, what the URL says.
function onPage(t) {
  const real = Object.fromEntries(['document', 'location', 'history', 'matchMedia', 'scrollTo', 'CSS', 'fetch'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const set = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const page = { focused: [], went: [], drawn: 0, touch: false, elements: new Map(), fetched: [], online: true, lacks: null };
  // An element finds the bold names in what was drawn into it, which is all a handler asks of one.
  const element = id => ({
    id, dataset: {}, textContent: '', innerHTML: '', focus: () => page.focused.push(id), blur: () => page.focused.push(`${id} left`),
    querySelectorAll(sel) { return sel.endsWith(' b') ? [...this.innerHTML.matchAll(/<b\b[^>]*>([^<]+)<\/b>/g)].map(([, name]) => ({ textContent: name })) : []; },
  });
  for (const id of ['nt-q', 'nt-hits', 'nt-status', 'nt-lib-body', 'nt-lib-status', 'page-title']) page.elements.set(id, element(id));
  set('location', { href: 'http://x.test/' });
  set('history', { state: null, replaceState(s, _, url) { page.went.push(['replace', new URL(url).hash]); location.href = String(url); }, pushState(s, _, url) { page.went.push(['push', new URL(url).hash]); } });
  set('matchMedia', query => ({ matches: query.includes('hover') ? page.touch : true }));
  set('scrollTo', () => {});
  set('CSS', { escape: id => id });
  set('document', {
    activeElement: null, getElementById: id => page.elements.get(id) ?? null, querySelectorAll: () => [],
    querySelector: sel => { const id = sel.match(/data-(?:note|id)="([^"]+)"/)?.[1]; return id ? { focus: () => page.focused.push(`${sel.match(/^\.([a-z-]+)/)[1]} ${id}`) } : null; },
  });
  set('fetch', async url => {
    const path = String(url).split('/data/notes/')[1];
    page.fetched.push(path);
    if (!page.online) throw new TypeError('Failed to fetch');
    const body = path === page.lacks ? null : onDisk(path);
    return { ok: body !== null, status: body === null ? 404 : 200, text: async () => body };
  });
  page.app = {
    renderPage() { page.drawn++; }, keepingFocus(el, scope, draw) { page.focused.push(`kept ${el.id ?? el.dataset?.id}`); draw(); }, inSight: () => false, refocus: () => false,
  };
  page.open = hash => { state.base = state.route = parse(hash); page.went.length = 0; page.focused.length = 0; location.href = `http://x.test/${hash}`; };
  // Waits for what a test is about to look at, however busy the machine. A test
  // sees every timer it started through: one firing after it finds no document.
  page.settle = async (until = () => page.drawn > 0) => { for (const end = performance.now() + 30_000; !until() && performance.now() < end;) await new Promise(resolve => setTimeout(resolve, 5)); };
  t.after(() => {
    for (const [key, was] of Object.entries(real)) if (was) Object.defineProperty(globalThis, key, was); else delete globalThis[key];
  });
  return page;
}

test('the library that doesn’t load says why, and Try again asks again', async t => {
  const page = onPage(t);
  page.online = false;
  page.open('#/notes/pairings?n=oud');
  assert.match(view.notes.panes[0].render(page.app, state.base), /nt-sk/, 'a skeleton until it’s in');
  await page.settle();
  assert.equal(page.drawn, 1, 'drawn once for the two files that failed');
  const failed = view.notes.panes[0].render(page.app, state.base);
  assert.match(failed, /The notes library didn’t load/);
  assert.match(text(failed), /Can’t reach the notes library\. Check your connection\. Try again/);
  assert.match(failed, /data-action="nt-retry"/);
  assert.match(failed, /<span>Oud<\/span>/, 'the notes put down still stand');
  const asked = page.fetched.length;
  view.notes.panes[1].render(page.app, state.base);
  view.note.render(page.app, parse('#/note/oud'));
  assert.equal(page.fetched.length, asked, 'and nothing asks again on its own');
  page.online = true;
  page.drawn = 0;
  view.actions['nt-retry'](null, page.app);
  assert.equal(page.drawn, 1);
  view.notes.panes[0].render(page.app, state.base);
  await page.settle(() => page.drawn > 1);
  assert.match(view.notes.panes[0].render(page.app, state.base), /Goes best with oud/);
  // The connection coming back does the same, and nothing when nothing failed.
  page.drawn = 0;
  view.retryLibrary(page.app);
  assert.equal(page.drawn, 0);
  // Each file came once more, for good.
  view.note.render(page.app, parse('#/note/oud'));
  assert.deepEqual([page.fetched.filter(path => path === 'oud.json').length, page.fetched.filter(path => path === 'index.json').length], [2, 2]);
  await page.settle(() => page.drawn > 0); // the pairs, worked out after the page
});

test('putting notes down and taking them off: in the URL, in place, with focus where the reader is', async t => {
  const page = onPage(t), { actions, forms, fields } = view, el = (id, more = {}) => ({ dataset: { id }, ...more });
  const down = () => chosenIds(state.base).join();
  const drawing = () => view.notes.panes[0].render(page.app, state.base);
  page.open('#/notes/pairings');
  // The library is in, the wardrobe not yet: the classics stand, your own notes wait.
  assert.match(drawing(), /nt-sk.*nt-classics/s);
  markBottlesLoaded();
  assert.match(drawing(), /Start from a note you own/);
  actions['nt-add'](el('oud'), page.app);
  assert.deepEqual([down(), page.went.at(-1), page.focused.at(-1)], ['oud', ['replace', '#/notes/pairings?n=oud'], 'nt-put-name oud']);
  actions['nt-add'](el('oud'), page.app);
  assert.equal(page.went.length, 1, 'down already');
  // Typed: a list of names puts them all down, one name its first suggestion, and the field keeps focus.
  const typed = q => forms['nt-find'](new Map([['q', q]]), page.app);
  typed('rose, saffron');
  assert.deepEqual([down(), page.focused.at(-1)], ['oud,rose,saffron', 'nt-q']);
  typed('lavendar');
  assert.equal(down(), 'oud,rose,saffron,lavender');
  actions['nt-add'](el('musk'), page.app);
  typed('musk');
  assert.equal(down(), 'oud,rose,saffron,lavender', 'four at most');
  // Off, and the × of the one that takes its place has focus; the last leaves the field.
  actions['nt-take'](el('rose'), page.app);
  assert.deepEqual([down(), page.focused.at(-1)], ['oud,saffron,lavender', 'nt-put-x saffron']);
  actions['nt-take'](el('lavender'), page.app);
  assert.equal(page.focused.at(-1), 'nt-put-x saffron');
  actions['nt-clear'](null, page.app);
  assert.deepEqual([down(), page.went.at(-1), page.focused.at(-1)], ['', ['replace', '#/notes/pairings'], 'nt-q']);
  for (const [query, want] of [['', ''], ['xyz', ''], ['oud and rose', 'oud,rose'], ['agarwood + vanilla', 'oud,rose,vanilla']]) {
    typed(query);
    assert.equal(down(), want, query);
  }
  // Without a mouse the keyboard would cover what changed: focus goes to the chip.
  page.touch = true;
  typed('iris');
  assert.equal(page.focused.at(-1), 'nt-put-name iris');
  assert.ok(page.went.every(([how]) => how === 'replace'), 'Back leaves the pane, not a note');
  // Typing redraws the suggestions alone, and says how many and what Enter does.
  page.open('#/notes/pairings');
  const drawn = page.drawn, status = page.elements.get('nt-status');
  fields['nt-q']({ value: 'lavendar' }, page.app);
  assert.match(page.elements.get('nt-hits').innerHTML, /data-id="lavender"/);
  assert.equal(page.drawn, drawn);
  await page.settle(() => status.textContent);
  assert.match(status.textContent, /^\d+ notes?\. Enter puts lavender down\.$/);
  fields['nt-q']({ value: '' }, page.app);
  assert.equal(page.elements.get('nt-hits').innerHTML, '');
  await page.settle(() => !status.textContent);
  assert.equal(status.textContent, '');
  // Beside a docked bottle page the notes change under it, and the URL stays the bottle's.
  page.open('#/notes/pairings?n=oud');
  state.route = parse('#/bottle/85097');
  actions['nt-add'](el('rose'), page.app);
  assert.deepEqual([down(), page.went.length], ['oud,rose', 0]);
  // On another page (a late tap) nothing moves.
  page.open('#/notes/library');
  actions['nt-add'](el('rose'), page.app);
  assert.deepEqual([state.base.query, page.went.length], [{}, 0]);
  // The status line said what happened and what it goes with now.
  page.open('#/notes/pairings');
  actions['nt-add'](el('oud'), page.app);
  await page.settle(() => drawing().includes('nt-pair"')); // its file, then the pairs of your bottles
  assert.match(drawing(), /data-say="Oud is down\. It goes best with saffron, [a-z ]+ and [a-z ]+\."/);
});

test('narrowing the library: its choices in the URL, the count said, and typing that settles before it moves', async t => {
  const page = onPage(t), { actions, changes, fields, forms } = view;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  page.open('#/notes/library');
  const drawing = () => view.notes.panes[1].render(page.app, state.base);
  drawing();
  for (let i = 0; i < 50; i++) await Promise.resolve();
  actions['lib-shelf']({ dataset: { id: 'wood' } }, page.app);
  assert.deepEqual([state.base.query, page.went.at(-1), page.focused.at(-1)], [{ shelf: 'wood' }, ['replace', '#/notes/library?shelf=wood'], 'kept wood']);
  assert.match(drawing(), /data-say="\d+ notes on the Woods shelf"/);
  changes['lib-season']({ value: 'fall', dataset: {} }, page.app);
  changes['lib-place']({ value: 'base', dataset: {} }, page.app);
  assert.match(drawing(), /data-say="\d+ base notes for fall on the Woods shelf"/);
  changes['lib-sort']({ value: 'az', dataset: {} }, page.app);
  assert.match(drawing(), /data-say="Sorted by name\."/);
  assert.deepEqual(state.base.query, { shelf: 'wood', season: 'fall', place: 'base', sort: 'az' });
  actions['lib-shelf']({ dataset: { id: 'wood' } }, page.app);
  assert.equal(state.base.query.shelf, undefined, 'the shelf that’s on goes off');
  actions['lib-clear']({ dataset: {} }, page.app);
  assert.deepEqual([state.base.query, page.focused.at(-1)], [{}, 'page-title']);
  // Typing: the list at once, the URL when it pauses, with what was picked meanwhile.
  page.went.length = 0;
  fields['lib-q']({ value: 'smo' }, page.app);
  fields['lib-q']({ value: 'smoky ' }, page.app);
  assert.match(page.elements.get('nt-lib-body').innerHTML, /matching “smoky”/);
  assert.equal(page.went.length, 0);
  assert.match(drawing(), /id="lib-q"[^>]* value="smoky "/, 'a redraw keeps what’s typed');
  t.mock.timers.tick(400);
  assert.deepEqual([page.went, state.base.query], [[['replace', '#/notes/library?q=smoky']], { q: 'smoky' }]);
  fields['lib-q']({ value: 'sweet' }, page.app);
  changes['lib-season']({ value: 'winter', dataset: {} }, page.app);
  assert.deepEqual(state.base.query, { q: 'sweet', season: 'winter' }, 'a choice made before the pause takes the typing with it');
  t.mock.timers.tick(400);
  assert.deepEqual(state.base.query, { q: 'sweet', season: 'winter' });
  // Enter puts a phone's keyboard away.
  const blurred = [];
  forms['lib-find'](new Map(), page.app, { querySelector: () => ({ blur: () => blurred.push(1) }) });
  assert.equal(blurred.length, 0);
  page.touch = true;
  forms['lib-find'](new Map(), page.app, { querySelector: () => ({ blur: () => blurred.push(1) }) });
  assert.equal(blurred.length, 1);
});

test('a first visitor never meets the bottle David hides, by name or by count', async t => {
  const page = onPage(t), hidden = all.filter(f => DEFAULT_HIDDEN.includes(f.id));
  assert.ok(hidden.length);
  const drawn = async hash => {
    page.open(hash);
    const render = () => (state.base.dest === 'note' ? view.note : view.notes.panes.find(p => p.id === state.base.pane)).render(page.app, state.base);
    render();
    await page.settle(() => !/nt-sk|nt-layer" aria-busy/.test(render()));
    return render();
  };
  const theirs = [...noteCounts(hidden).keys()];
  assert.ok(theirs.length);
  for (const id of theirs) {
    for (const hash of [`#/note/${id}`, `#/notes/pairings?n=${id}`]) {
      const html = await drawn(hash);
      for (const f of hidden) assert.ok(!html.includes(`/bottle/${f.id}`) && !new RegExp(`\\b${f.name}\\b`).test(text(html)), `${f.name} on ${hash}`);
      assert.doesNotMatch(html, /switched off/);
    }
  }
  // Nor counted: "in 7 of yours" and "of your 33 bottles" are the bottles on show.
  assert.ok(!(await drawn('#/note/vanilla')).includes(`of your ${all.length} bottles`));
  assert.match(await drawn('#/note/vanilla'), new RegExp(`of your ${bottles.length} bottles have vanilla`));
  // One this device switched off is counted, not named.
  const sole = [...noteCounts(bottles)].filter(([, n]) => n === 1).map(([id]) => id).find(id => bottles.some(f => f.name !== 'Jake' && noteCounts([f]).has(id)));
  const owner = bottles.find(f => noteCounts([f]).has(sole));
  state.hiding = { hidden: new Set([owner.id]), shown: new Set() };
  const html = await drawn(`#/note/${sole}`);
  assert.match(text(html), /Only a bottle you’ve switched off has /);
});

test('a note there’s no page for, and the routes', async t => {
  const page = onPage(t);
  assert.deepEqual(view.notes.panes.map(p => [p.id, p.label]), [['pairings', 'Pairings'], ['library', 'Library']]);
  assert.equal(noteHash('oud'), '#/note/oud');
  assert.equal(routeHash(parse('#/note/agarwood')), '#/note/oud');
  assert.equal(view.note.heading(parse('#/note/tonka-bean')), 'Tonka bean');
  assert.equal(view.note.under, 'notes');
  // One the library has no file for (a deploy half in) says so, once that's known.
  page.lacks = 'hyssop.json';
  page.open('#/note/hyssop');
  assert.match(view.note.render(page.app, state.base), /aria-busy="true"/);
  await page.settle();
  assert.match(text(view.note.render(page.app, state.base)), new RegExp(`^No page for this one yet The library has ${MATERIALS.length} others\\. See the library$`));
});
