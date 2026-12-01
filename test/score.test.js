// The wardrobe's score (src/score.js): its parts read off the gap finder's
// own table, the standing beside wardrobes of its size, the journal's
// Rotation, the pool's `report` that carries it and the card Insights draws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadPool, fromPool } from '../src/fragrantica.js';
import { gapContext, gapReport, GAP_HEADROOM, FILL_MARGIN, MIN_WEIGHT } from '../src/gaps.js';
import { applySkin } from '../src/skin.js';
import { sharesFrom, parseUses } from '../src/uses.js';
import { STYLES, styleMix } from '../src/scent-styles.js';
import { journalToken, readJournal, shiftISO } from '../src/history.js';
import {
  PARTS, WORDS, CREDIT_REACH, DEPTH_STEPS, SIMS, MAX_SIM_SIZE, ROTATION_DAYS, ROTATION_MIN_WEARS, ROTATION_MIN_DAYS, ROTATION_START,
  scoreWord, standingOf, standingText, rangePart, rotationPart, rotationAsked, wardrobeScore, withRotation, scoreSummary,
} from '../src/score.js';
import { handlePool, newPoolCache } from '../src/pool-tasks.js';
import { scoreHTML, weakestPart } from '../src/views/wardrobe/insights.js';

const dir = new URL('../data/fragrantica/', import.meta.url);
const load = async path => {
  const file = new URL(path, dir);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};
const pool = await loadPool(load);
const records = Array.from({ length: pool.count }, (_, i) => fromPool(pool, i));
const byId = new Map(records.map(r => [r.id, r]));
const read = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url))).fragrances.map(f => ({ ...f, id: String(f.id) }));
const wardrobe = read('collection'), catalog = read('catalog');
// Brooke's nine: a narrow wardrobe, mostly gourmands.
const brooke = ['69541', '122015', '128201', '115992', '64338', '137101', '77284', '97237', '88207'].map(id => catalog.find(f => f.id === id));
const contextOf = (owned, opts = {}) => gapContext({ owned, records, byId, ...opts });
const scoreOf = (ctx, k = 5) => wardrobeScore(ctx, { picks: gapReport(ctx, { k }).picks });
const ctx = contextOf(wardrobe), report = gapReport(ctx, { k: 5 }), score = wardrobeScore(ctx, { picks: report.picks });
const part = (s, id) => s.parts.find(p => p.id === id);
const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const sentences = s => [...s.parts.flatMap(p => [p.text, p.weak, p.tip?.text]), s.standing?.text, s.after?.text].filter(Boolean);

test('five parts in a fixed order, their weights ten in all, and a word for every score', () => {
  assert.deepEqual(PARTS.map(p => p.id), ['weather', 'occasions', 'depth', 'range', 'rotation']);
  assert.equal(PARTS.reduce((sum, p) => sum + p.weight, 0), 10);
  assert.deepEqual(score.parts.map(p => [p.id, p.label, p.weight]), PARTS.map(p => [p.id, p.label, p.weight]));
  assert.deepEqual([100, 90, 89, 75, 74, 60, 59, 40, 39, 0].map(scoreWord), ['Excellent', 'Excellent', 'Strong', 'Strong', 'Good', 'Good', 'Fair', 'Fair', 'Thin', 'Thin']);
  assert.equal(WORDS.at(-1)[0], 0, 'every score has a word');
  assert.equal(CREDIT_REACH, 2 * GAP_HEADROOM, 'a best that falls a gap short earns half');
  assert.ok(DEPTH_STEPS[0] === 0 && DEPTH_STEPS.at(-1) === 1 && DEPTH_STEPS.every((x, i) => !i || x > DEPTH_STEPS[i - 1]));
  // The second strong pick adds the most after the first.
  assert.ok(DEPTH_STEPS[2] - DEPTH_STEPS[1] > DEPTH_STEPS[3] - DEPTH_STEPS[2]);
});

test('Weather, Occasions and Depth are the coverage map’s own cells, weighed as it weighs them', () => {
  const credit = c => Math.max(0, Math.min(1, 1 - (c.target - (c.top[0]?.score ?? 0)) / CREDIT_REACH));
  const mean = (cells, of) => cells.reduce((sum, c) => sum + c.cell.weight * of(c), 0) / cells.reduce((sum, c) => sum + c.cell.weight, 0);
  const up = ctx.cov.filter(c => c.cell.weight > 0);
  const daily = up.filter(c => c.cell.use === 'daily'), rest = up.filter(c => c.cell.use !== 'daily');
  assert.ok(close(part(score, 'weather').value, mean(daily, credit), 1e-4));
  assert.ok(close(part(score, 'occasions').value, mean(rest, credit), 1e-4));
  assert.ok(close(part(score, 'depth').value, mean(up, c => DEPTH_STEPS[Math.min(4, c.strong)]), 1e-4));
  for (const p of score.parts.slice(0, 3)) assert.equal(p.score, Math.round(p.value * 100), p.id);
  // The total is the parts by their weights, a part that isn't scored left out.
  const scored = score.parts.filter(p => p.value != null);
  assert.equal(part(score, 'rotation').value, null, 'no journal here');
  assert.equal(score.total, Math.round(100 * scored.reduce((sum, p) => sum + p.weight * p.value, 0) / scored.reduce((sum, p) => sum + p.weight, 0)));
  assert.equal(score.word, scoreWord(score.total));
  assert.equal(score.bottles, ctx.worn.length);
});

test('a part’s weakest spot is the situation furthest under the best out there, and its tip the suggestion for it', () => {
  for (const id of ['weather', 'occasions']) {
    const p = part(score, id), daily = id === 'weather';
    const named = ctx.cov.filter(c => c.cell.weight >= MIN_WEIGHT && (c.cell.use === 'daily') === daily);
    const worst = named.reduce((a, b) => (b.headroom > a.headroom ? b : a));
    assert.ok(worst.headroom >= FILL_MARGIN, 'David’s has room somewhere');
    assert.equal(p.cell, worst.cell.id, id);
    assert.ok(p.weak.includes(worst.top[0].bottle.name) && p.weak.includes(`${Math.round(worst.top[0].score * 100)}%`) && p.weak.includes(`${Math.round(worst.target * 100)}%`), p.weak);
    assert.match(p.weak, daily ? /^Weakest on \w+ (days|nights): your best is / : /^Weakest for [A-Z][\w ]+ on \w+ (days|nights): your best is /);
    // The tip is a pick the report lists for that very cell.
    const fills = report.picks.filter(x => x.fills.some(f => f.cell === worst.cell.id && f.matters));
    if (fills.length) {
      assert.equal(p.tip.kind, 'bottle');
      assert.ok(fills.some(x => x.id === p.tip.id) && p.tip.text.startsWith(p.tip.name), p.tip.text);
    } else assert.equal(p.tip, null);
  }
  // Every situation of David's has a strong pick, and the sentence says so.
  assert.equal(part(score, 'weather').text, 'A strong daily pick for every kind of weather you get, day and night.');
  assert.equal(part(score, 'occasions').text, 'A strong pick for every occasion you dress for.');
  assert.match(part(score, 'depth').text, /^Four or more strong picks for (everything|\d+% of what) you wear\.$/);
  const thin = ctx.cov.filter(c => c.cell.weight >= MIN_WEIGHT).reduce((a, b) => (b.strong < a.strong || (b.strong === a.strong && b.cell.weight > a.cell.weight) ? b : a));
  assert.equal(part(score, 'depth').cell, thin.strong >= 4 ? null : thin.cell.id);
});

test('David’s wardrobe scores in the nineties on what it covers, with the picks taking it further', () => {
  assert.ok(score.total >= 88 && score.total <= 95, `total ${score.total}`);
  assert.ok(part(score, 'weather').score >= 85 && part(score, 'occasions').score >= 80 && part(score, 'depth').score >= 95);
  assert.ok(score.standing.beats >= 0.95, `beats ${score.standing.beats}`);
  assert.equal(score.standing.text, `Covers more than 99% of ${ctx.worn.length}-bottle wardrobes picked from what Fragrantica members own.`);
  assert.ok(score.after.total > score.total && score.after.total <= 100);
  assert.deepEqual(score.after.ids, report.picks.map(p => p.id));
  assert.equal(score.after.text, `${report.picks.slice(0, -1).map(p => p.name).join(', ')} and ${report.picks.at(-1).name} would take it to ${score.after.total}.`);
  // With them owned nothing it covers gets worse.
  for (const id of ['weather', 'occasions', 'depth']) assert.ok(score.lift.values[id] >= part(score, id).value - 1e-4, id);
});

test('a narrow wardrobe scores low and says where, a single bottle lower, and nothing at all zero', () => {
  const hers = scoreOf(contextOf(brooke));
  assert.ok(hers.total >= 20 && hers.total <= 45, `Brooke’s ${hers.total}`);
  assert.ok(hers.total < score.total - 30);
  assert.match(part(hers, 'weather').text, /^A strong daily pick for \d+% of the weather you get; none (on|by|at) /);
  assert.match(part(hers, 'occasions').text, /^A strong pick for \d+% of what you dress for; none for [A-Z]/);
  assert.match(part(hers, 'depth').weak, /^(Nothing strong for|Only .+ is strong for) /);
  assert.ok(hers.standing.beats < 0.5);
  assert.match(hers.standing.text, /^\d+% of 9-bottle wardrobes picked from what Fragrantica members own cover more\.$/);
  assert.ok(hers.after.total >= hers.total + 20, 'five well-chosen bottles lift a thin wardrobe a long way');

  const one = scoreOf(contextOf(wardrobe.slice(0, 1)));
  assert.ok(one.total < hers.total && one.total > 0);
  assert.equal(part(one, 'range').text.startsWith('Your bottle shows '), true);
  assert.match(part(one, 'depth').text, /^(No situation has a second strong pick yet|No strong picks yet)\.$/);

  const none = scoreOf(contextOf([]));
  assert.equal(none.total, 0);
  assert.equal(none.standing, null);
  assert.deepEqual(none.parts.slice(0, 3).map(p => p.text), Array(3).fill('Nothing you’d wear yet.'));
  assert.equal(part(none, 'range').text, 'No bottles yet.');
});

test('a bigger wardrobe covers at least as much', () => {
  const half = scoreOf(contextOf(wardrobe.slice(0, 16)));
  for (const id of ['weather', 'occasions', 'depth']) assert.ok(part(score, id).value >= part(half, id).value - 1e-9, id);
});

test('the standing draws wardrobes of the same size, the same ones every time', () => {
  const again = standingOf(contextOf(wardrobe));
  assert.deepEqual({ ...again }, { beats: score.standing.beats, n: wardrobe.length, sims: SIMS });
  assert.ok(again.beats >= 0 && again.beats <= 1);
  assert.equal(standingText({ beats: 0.998, n: 32 }), 'Covers more than 99% of 32-bottle wardrobes picked from what Fragrantica members own.');
  assert.equal(standingText({ beats: 0.6275, n: 12 }), 'Covers more than 62% of 12-bottle wardrobes picked from what Fragrantica members own.');
  assert.equal(standingText({ beats: 0.11, n: 9 }), '89% of 9-bottle wardrobes picked from what Fragrantica members own cover more.');
  // Drawn as members own them, a wardrobe sits somewhere in the middle of its own kind: a
  // popular few scored against draws of their size don't all land at an end.
  const popular = [...records].sort((a, b) => b.ratingVotes - a.ratingVotes).slice(0, 400);
  const beats = [0, 1, 2, 3, 4, 5].map(k => standingOf(contextOf(popular.filter((_, i) => i % 40 === k * 6).slice(0, 10))).beats);
  assert.ok(beats.some(b => b > 0.1) && beats.some(b => b < 0.9), `beats ${beats}`);
  // Past what a draw can stand for, there's none.
  assert.equal(standingOf(contextOf(records.slice(0, MAX_SIM_SIZE + 1))), null);
});

test('an occasion you never dress for doesn’t count, and with none of them Occasions isn’t scored', () => {
  const never = sharesFrom(parseUses('casual=never,office=never,date=never,nightout=never,formal=never,outdoors=never,cozy=never'));
  const daily = scoreOf(contextOf(wardrobe, { shares: never }));
  const occasions = part(daily, 'occasions');
  assert.deepEqual([occasions.value, occasions.score, occasions.word], [null, null, null]);
  assert.equal(occasions.text, 'You dress for no occasion, so there’s nothing to score here.');
  const scored = daily.parts.filter(p => p.value != null);
  assert.deepEqual(scored.map(p => p.id), ['weather', 'depth', 'range']);
  assert.equal(daily.total, Math.round(100 * scored.reduce((sum, p) => sum + p.weight * p.value, 0) / scored.reduce((sum, p) => sum + p.weight, 0)));
  // Office set to Often weighs its cells more, so its weakest spot counts for more.
  const office = scoreOf(contextOf(wardrobe, { shares: sharesFrom(parseUses('office=often')) }));
  assert.notEqual(part(office, 'occasions').value, part(score, 'occasions').value);
});

test('a bottle you rate 2★ or lower covers nothing, though its styles still count toward Range', () => {
  const best = ctx.cov.filter(c => c.cell.weight > 0).sort((a, b) => b.cell.weight - a.cell.weight)[0].top[0].bottle;
  const rated = applySkin(wardrobe, { [best.id]: { rating: 1 } });
  const lower = scoreOf(contextOf(rated));
  assert.equal(lower.bottles, wardrobe.length - 1);
  assert.ok(part(lower, 'weather').value <= part(score, 'weather').value + 0.02);
  assert.equal(part(lower, 'range').value, part(score, 'range').value);
});

test('Range counts the scent styles the bottles show, as the style mix does', () => {
  const scent = STYLES.filter(s => s.kind === 'scent'), mix = styleMix(wardrobe);
  const held = scent.filter(s => mix.counts[s.id] > 0), missing = scent.filter(s => !mix.counts[s.id]);
  const range = part(score, 'range');
  assert.ok(close(range.value, held.length / scent.length, 1e-4));
  assert.equal(range.text, `Your bottles show ${held.length} of the ${scent.length} scent styles.`);
  assert.deepEqual(range.styles, missing.map(s => s.id));
  assert.ok(missing.length > 0 && missing.length <= 4, 'David’s lacks a few');
  for (const s of missing) assert.ok(range.weak.includes(s.label.toLowerCase()), s.label);
  assert.equal(range.tip.kind, 'styles');
  assert.match(range.tip.text, /^An? [a-z& ]+ scent would add one\.$/);
  // "An amber", not "A amber"; many missing are counted, not all named.
  const few = rangePart(wardrobe.filter(f => mix.ids.citrus.includes(f.id)).slice(0, 1));
  assert.match(few.weak, /^Not among them: [a-z& ]+, [a-z& ]+, [a-z& ]+ and \d+ more\.$/);
  assert.equal(rangePart([]).value, 0);
  // Every style at once reads as all of them.
  const all = rangePart(scent.map((s, i) => ({ id: `x${i}`, name: s.label, accords: {}, notes: {} })).slice(0, 0).concat(wardrobe, records.slice(0, 600)));
  assert.equal(all.value, 1);
  assert.equal(all.text, `Your bottles show every one of the ${scent.length} scent styles.`);
  assert.equal(all.weak, null);
});

// ---------- Rotation ----------

const TODAY = '2026-11-30';
// A wear a night for `days` days, cycling the first `bottles` of the wardrobe.
const nightly = (days, bottles, from = 0) => Array.from({ length: days }, (_, d) => ({ id: wardrobe[d % bottles].id, date: shiftISO(TODAY, -(d + from)), slot: 'night' }));

test('Rotation isn’t scored until the journal has ten wears over two weeks, and says what’s missing', () => {
  assert.deepEqual([ROTATION_MIN_WEARS, ROTATION_MIN_DAYS, ROTATION_DAYS], [10, 14, 90]);
  const empty = rotationPart([], wardrobe, TODAY);
  assert.deepEqual([empty.value, empty.text], [null, 'Log what you wear and this scores how much of your wardrobe gets worn.']);
  const few = rotationPart(nightly(4, 4), wardrobe, TODAY);
  assert.deepEqual([few.value, few.text], [null, 'Scored once you’ve logged 10 wears: 6 to go.']);
  const young = rotationPart([...nightly(6, 6), ...nightly(6, 6).map(h => ({ ...h, slot: 'day' }))], wardrobe, TODAY);
  assert.deepEqual([young.value, young.text], [null, 'Scored once your journal is 14 days old: it’s 6.']);
  assert.equal(rotationPart(nightly(30, 5), [], TODAY).text, 'No bottles in rotation yet.');
  // Unscored, it leaves the total to the other parts.
  const s = withRotation(score, few);
  assert.equal(s.total, score.total);
  assert.equal(part(s, 'rotation').score, null);
  assert.equal(part(s, 'rotation').tip, null);
});

test('Rotation is the bottles worn in 90 days against what a wear a day of Now’s picks would wear', () => {
  // The yardstick: about 3.4 × the square root of the bottles, at most nine in ten of them.
  assert.ok(close(rotationAsked(32), 3.4 * Math.sqrt(32)) && Math.round(rotationAsked(32)) === 19);
  assert.ok(close(rotationAsked(6), 5.4) && close(rotationAsked(12), 10.8));
  assert.ok(close(rotationAsked(32, 0), ROTATION_START * rotationAsked(32)) && close(rotationAsked(32, 45), (ROTATION_START + (1 - ROTATION_START) / 2) * rotationAsked(32)));
  assert.equal(rotationAsked(32, 400), rotationAsked(32));

  const n = wardrobe.length, asked = Math.round(rotationAsked(n));
  const ten = rotationPart(nightly(120, 10), wardrobe, TODAY);
  assert.equal(ten.text, `You wore 10 of your ${n} bottles in the last 90 days; a wear a day of Now’s picks would wear about ${asked}.`);
  assert.ok(close(ten.value, 10 / asked));
  assert.equal(ten.idle, n - 10);
  assert.match(ten.weak, new RegExp(`^${n - 10} haven’t been worn since the journal began, .+ among them\\.$`));
  // As many as the yardstick, or more, is full marks; every bottle says so.
  assert.equal(rotationPart(nightly(120, asked), wardrobe, TODAY).value, 1);
  const all = rotationPart(nightly(90, n), wardrobe, TODAY);
  assert.deepEqual([all.value, all.text, all.weak], [1, `You wore all ${n} of your bottles in the last 90 days.`, null]);
  // Two bottles are "both", one is "your one bottle": never "all 2".
  const two = rotationPart(nightly(40, 2), wardrobe.slice(0, 2), TODAY), one = rotationPart(nightly(40, 1), wardrobe.slice(0, 1), TODAY);
  assert.equal(two.text, 'You wore both of your bottles in the 40 days since your first logged wear.');
  assert.equal(one.text, 'You wore your one bottle in the 40 days since your first logged wear.');
  // A young journal is asked for less, over its own days.
  const month = rotationPart(nightly(30, 10), wardrobe, TODAY);
  assert.equal(month.text, `You wore 10 of your ${n} bottles in the 30 days since your first logged wear; a wear a day of Now’s picks would wear about ${Math.round(rotationAsked(n, 30))}.`);
  assert.ok(month.value > ten.value);
  // Worn before the 90 days: idle, and the longest of them named with its days.
  const old = rotationPart([...nightly(40, n), ...nightly(n, n, 100)], wardrobe, TODAY);
  assert.equal(old.weak, null, 'every bottle within 90 days');
  const lapsed = rotationPart([...nightly(40, 10), ...nightly(n, n, 100)], wardrobe, TODAY);
  assert.match(lapsed.weak, /^Longest idle: .+, not worn in 1\d\d days\.$/);
  // Two bottles layered are both worn.
  const pair = rotationPart(nightly(60, 5).map(h => ({ ...h, with: wardrobe[20].id })), wardrobe, TODAY);
  assert.match(pair.text, /^You wore 6 of your /);
});

test('a Copy for Claude reads the same Rotation as the whole journal', () => {
  const history = [...nightly(70, 12), ...nightly(9, 9, 80).map(h => ({ ...h, slot: 'day' }))];
  const whole = rotationPart(history, wardrobe, TODAY);
  const journal = readJournal(journalToken(history, [], {}, { todayISO: TODAY }));
  assert.ok(journal.history.length < history.length, 'the token carries part of the log');
  const wears = Object.values(journal.counts).reduce((sum, k) => sum + k, 0);
  assert.equal(wears, history.length);
  assert.deepEqual(rotationPart(journal.history, wardrobe, TODAY, { wears }), whole);
  // Without the count, a short token could read as too few wears to score.
  const short = readJournal(journalToken(nightly(40, 3), [], {}, { todayISO: TODAY }));
  assert.ok(short.history.length <= ROTATION_MIN_WEARS + 1);
  assert.notEqual(rotationPart(short.history, wardrobe, TODAY, { wears: 40 }).value, null);
});

test('withRotation totals the score again with the journal’s part, and points at what gathers dust', () => {
  const rotation = rotationPart(nightly(120, 10), wardrobe, TODAY);
  const s = withRotation(score, rotation);
  const scored = s.parts.filter(p => p.value != null);
  assert.equal(scored.length, 5);
  assert.equal(s.total, Math.round(100 * scored.reduce((sum, p) => sum + p.weight * p.value, 0) / 10));
  assert.ok(s.total < score.total, 'ten of thirty-two pulls it down');
  assert.deepEqual(part(s, 'rotation').tip, { text: 'Gathering dust says when each would suit this week.', kind: 'worn' });
  assert.equal(part(s, 'rotation').word, scoreWord(part(s, 'rotation').score));
  // What the picks would make it is totalled again too, and still more.
  assert.ok(s.after.total > s.total && s.after.total < score.after.total);
  // The score it was made from is untouched, and adding it twice changes nothing.
  assert.equal(part(score, 'rotation').value, null);
  assert.deepEqual(withRotation(s, rotation), s);
});

test('a score reads as a few sentences to send, with no bottle named', () => {
  const s = withRotation(score, rotationPart(nightly(120, 10), wardrobe, TODAY));
  const text = scoreSummary(s);
  assert.match(text, /^My fragrance wardrobe scores \d+ of 100 on Almanac \((excellent|strong|good)\): weather \d+, occasions \d+, depth \d+, range \d+ and rotation \d+\. It covers more than 99% of \d+-bottle wardrobes picked from what Fragrantica members own\.$/);
  for (const f of wardrobe) assert.ok(!text.includes(f.name), f.name);
  assert.match(scoreSummary(score), /range \d+\. It covers/, 'an unscored part is left out');
  assert.match(scoreSummary(scoreOf(contextOf(brooke))), /\d+% of 9-bottle wardrobes picked from what Fragrantica members own cover more\.$/);
});

test('no sentence holds a temperature, an unfinished value or a raw id', () => {
  const never = sharesFrom(parseUses('office=never,formal=often'));
  const all = [
    withRotation(score, rotationPart(nightly(120, 10), wardrobe, TODAY)), scoreOf(contextOf(brooke)), scoreOf(contextOf(wardrobe.slice(0, 1))),
    scoreOf(contextOf(wardrobe.slice(3, 6))), scoreOf(contextOf(wardrobe, { shares: never })), scoreOf(contextOf(catalog.slice(0, 20))),
  ];
  for (const s of all) {
    for (const line of sentences(s)) {
      assert.doesNotMatch(line, /\d\s?°|degrees|undefined|NaN|\[object|null|\bdaily:|:day:|:night:/, line);
      assert.match(line, /^[A-Z0-9].*[.]$/, line);
    }
    // Plain data: it survives JSON and a structured clone as it is.
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
    assert.deepEqual(structuredClone(s), s);
  }
});

// ---------- The pool's report and the card ----------

test('the pool’s report carries the score, read off the same context as its coverage', async () => {
  const cache = newPoolCache({ load });
  const answer = await handlePool({ id: 1, type: 'report', payload: { owned: wardrobe, k: 5 } }, cache);
  assert.equal(answer.error, undefined, answer.error);
  const s = answer.result.score;
  assert.deepEqual(s, JSON.parse(JSON.stringify(score)), 'the same as worked out here');
  assert.deepEqual(s.after.ids, answer.result.picks.map(p => p.id));
  // Asked again (the worker keeps the context), the same answer.
  const again = await handlePool({ id: 2, type: 'report', payload: { owned: wardrobe, k: 5 } }, cache);
  assert.deepEqual(again.result.score, s);
  // Switched-off bottles cover nothing, as the roles have it.
  const off = await handlePool({ id: 3, type: 'report', payload: { owned: wardrobe.slice(5), exclude: wardrobe.slice(0, 5), k: 5 } }, cache);
  assert.equal(off.result.score.bottles, wardrobe.length - 5);
});

const EVIL = '<img src=x onerror="alert(1)">Rose & Oud\'s';
test('the card draws the score clean: a ring, a bar a part, the weakest open, and what would raise it', () => {
  const s = withRotation(score, rotationPart(nightly(120, 10), wardrobe, TODAY));
  const html = scoreHTML(s);
  assert.ok(!/\bundefined\b|\bNaN\b|\[object Object\]/.test(html));
  assert.match(html, /<section class="card ins-score" aria-labelledby="score-title">/);
  assert.match(html, new RegExp(`<div class="score-dial" style="--v:${(s.total / 100).toFixed(2)}" aria-hidden="true"><b>${s.total}</b><small>of 100</small></div>`));
  assert.match(html, new RegExp(`<h3 id="score-title">Your wardrobe score</h3>\\s*<p class="score-word"><span class="visually-hidden">${s.total} of 100: </span>${s.word}</p>`));
  assert.ok(html.includes(s.standing.text));
  assert.equal((html.match(/data-action="ins-score-part"/g) ?? []).length, 5);
  // The lowest part opens first, the rest are closed and hidden.
  const lowest = weakestPart(s);
  assert.equal(lowest, s.parts.filter(p => p.score != null).reduce((a, b) => (b.score < a.score ? b : a)).id);
  assert.match(html, new RegExp(`data-value="${lowest}" aria-expanded="true" aria-controls="score-${lowest}"`));
  assert.equal((html.match(/aria-expanded="true"/g) ?? []).length, 1);
  assert.equal((html.match(/class="score-detail" id="score-\w+" hidden>/g) ?? []).length, 4);
  for (const p of s.parts) assert.match(html, new RegExp(`<div class="score-detail" id="score-${p.id}"`), 'each bar controls a detail that is there');
  // Each part's bar is its score, said in full for screen readers.
  for (const p of s.parts) assert.ok(html.includes(`<span class="score-bar" style="width:${p.score}%"></span>`) && html.includes(`${p.score}<span class="visually-hidden"> of 100, ${p.word}</span>`), p.id);
  // Opened by hand, another part; closed, none.
  const weather = scoreHTML(s, { open: 'weather' });
  assert.match(weather, /data-value="weather" aria-expanded="true"/);
  assert.match(weather, /<button class="link-btn" data-action="open" data-ctx="" data-id="\d+">[^<]+<\/button> would lift it to \d+%\. <button class="link-btn" data-action="ins-cell" data-value="daily:(day|night):\w+">Show it on the map<\/button>/);
  assert.equal((scoreHTML(s, { open: null }).match(/aria-expanded="true"/g) ?? []).length, 0);
  // Where each tip leads: the starters, Worn, the suggestions.
  assert.match(scoreHTML(s, { open: 'range' }), /scent would add one\. <button class="link-btn" data-action="ins-jump" data-value="start-title">See a starter for each<\/button>/);
  assert.match(scoreHTML(s, { open: 'rotation' }), /<a class="link-btn" href="#\/wardrobe\/worn">Gathering dust<\/a> says when each would suit this week\./);
  assert.match(html, /would take it to \d+\. <button class="link-btn" data-action="ins-jump" data-value="fill-title">See them<\/button>/);
  assert.match(html, /data-action="ins-score-share"/);
  // A part's detail is what it read, its weakest spot and what would raise
  // it, said once: no line under them restating what the part measures, and
  // no standing sentence on how the parts weigh (the guide's to say).
  assert.match(weather, /<div class="score-detail" id="score-weather">\s*<p>[^<]+<\/p>\s*<p class="score-tip">.*?<\/p>\s*<\/div>/s);
  assert.ok(s.parts.every(p => !('blurb' in p)), 'a part carries no blurb');
  assert.doesNotMatch(html, /three parts in ten|counts most/);
  assert.match(html, /<div class="score-foot">\s*<button class="btn tertiary compact" data-action="ins-score-share">/);

  // Without a journal Rotation shows a dash and says how to score it.
  const plain = scoreHTML(score, { open: 'rotation' });
  assert.match(plain, /<li class="score-part unscored">\s*<button class="score-main" data-action="ins-score-part" data-value="rotation"/);
  assert.match(plain, /<span aria-hidden="true">—<\/span><span class="visually-hidden">not scored yet<\/span>/);
  assert.ok(plain.includes('Log what you wear and this scores how much of your wardrobe gets worn.'));
  // A report from before scores draws nothing.
  assert.equal(scoreHTML(null), '');
  assert.equal(scoreHTML({ parts: [] }), '');

  // Names come from the library and a visitor's own bottles: none gets through unescaped.
  const hostile = structuredClone(s);
  for (const p of hostile.parts) {
    p.text = EVIL; p.weak = EVIL; p.label = EVIL;
    if (p.tip) Object.assign(p.tip, { text: `${EVIL} would lift it.`, name: EVIL });
  }
  hostile.after.text = EVIL;
  hostile.standing.text = EVIL;
  hostile.word = EVIL;
  for (const open of ['weather', 'range', 'rotation']) {
    const out = scoreHTML(hostile, { open });
    assert.ok(!out.includes(EVIL) && !out.includes('onerror="alert'), open);
  }
});
