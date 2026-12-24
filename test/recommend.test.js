import { test } from 'node:test';
import { pinCLI } from './at.mjs';
import assert from 'node:assert/strict';
import { spawnSync, execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchBottles, parseEvents, weatherFailure, misread, modeOf } from '../scripts/recommend.mjs';
import { journalExport, journalToken, shiftISO } from '../src/history.js';
import { OCCASIONS } from '../src/occasions.js';

const script = fileURLToPath(new URL('../scripts/recommend.mjs', import.meta.url));
const mock = fileURLToPath(new URL('./mock-fetch.mjs', import.meta.url));
const { fragrances } = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url)));
// The CLI against the synthetic forecast, no network.
const cli = (...args) => spawnSync(process.execPath, ['--import', mock, script, ...args], { encoding: 'utf8' });
const offline = (...args) => spawnSync(process.execPath, ['--import', mock, script, ...args], { encoding: 'utf8', env: { ...process.env, MOCK_OFFLINE: '1' } });
// The same, as a promise, for runs side by side.
const run = (...args) => new Promise(resolve => {
  execFile(process.execPath, ['--import', mock, script, ...args], { encoding: 'utf8' }, (err, stdout, stderr) => resolve({ status: err ? err.code ?? 1 : 0, stdout, stderr }));
});
test('bottle names match exactly first, else by part', () => {
  assert.deepEqual(matchBottles(fragrances, 'sauvage').map(f => f.name), ['Sauvage']);
  assert.deepEqual(matchBottles(fragrances, 'détour').map(f => f.name), ['Détour Noir']);
  assert.deepEqual(matchBottles(fragrances, 'detour').map(f => f.name), ['Détour Noir'], 'accents don’t matter');
  assert.ok(matchBottles(fragrances, 'blanc').length >= 3);
  assert.deepEqual(matchBottles(fragrances, 'zzz'), []);
  const named = [{ name: 'Opium (1977)', brand: 'Yves Saint Laurent' }, { name: '212 VIP', brand: 'Carolina Herrera' }, { name: '2121', brand: 'X' }];
  assert.deepEqual(matchBottles(named, 'opium').map(f => f.name), ['Opium (1977)'], 'a year after the name isn’t part of it');
  assert.deepEqual(matchBottles(named, '212').map(f => f.name), ['212 VIP'], 'a number matches whole');
  assert.deepEqual(matchBottles(named, '1977'), []);
  // Read off the name as written: a digit in a decimal isn't a number of its own.
  const numbered = [{ name: '9.0 Zara', brand: 'Zara' }, { name: 'Thank U Next 2.0', brand: 'Ariana Grande' }, { name: 'Chanel N°5', brand: 'Chanel' }, { name: 'Vol.1', brand: 'X' }];
  for (const q of ['0', '9', '2']) assert.deepEqual(matchBottles(numbered, q), [], q);
  assert.deepEqual(matchBottles(numbered, '5').map(f => f.name), ['Chanel N°5']);
  assert.deepEqual(matchBottles(numbered, '1').map(f => f.name), ['Vol.1']);
});

test('names match as the app searches them: any apostrophe, whole words for a short part', () => {
  const guerlain = [{ name: 'L’Homme Idéal Extrême', brand: 'Guerlain' }, { name: 'L’Homme Idéal', brand: 'Guerlain' }, { name: 'L’Homme Idéal Eau de Parfum', brand: 'Guerlain' }];
  assert.deepEqual(matchBottles(guerlain, "L'Homme Ideal").map(f => f.name), ['L’Homme Idéal'], 'a straight apostrophe finds a curly one');
  assert.equal(matchBottles(guerlain, 'lhomme ideal').length, 0);
  assert.equal(matchBottles(guerlain, "l'homme ideal extreme").length, 1);
  assert.equal(matchBottles(guerlain, 'ideal eau').length, 1);
  // Under three letters a part matches whole words only.
  assert.deepEqual(matchBottles(fragrances, 'a'), []);
  assert.deepEqual(matchBottles(fragrances, 'e'), []);
  assert.deepEqual(matchBottles(fragrances, 'ch').map(f => f.name), ['CH Men Prive']);
  assert.deepEqual(matchBottles(fragrances, 'oud').map(f => f.name), ['Noir Illuminé', 'Barakkat Satin Oud', 'Glorious Oud Royal Blanc']);
});

test('--exclude refuses a term that takes out most of the wardrobe, and an empty one stops plainly', () => {
  const broad = cli('--loc', '40.7,-74', '--exclude', 'French Avenue', '--slot', 'night');
  assert.equal(broad.status, 1);
  assert.match(broad.stderr, /--exclude "French Avenue" matches 6 bottles \(Amber Empire, .+\); give more of the name/);
  const letter = cli('--loc', '40.7,-74', '--exclude', 'a', '--slot', 'night', '--json');
  assert.equal(letter.status, 0, letter.stderr);
  assert.match(letter.stderr, /"a" matches no bottle/);
  // A journal that switched every bottle off leaves nothing to rank, in every mode.
  const dir = mkdtempSync(join(tmpdir(), 'almanac-'));
  const file = join(dir, 'journal.json');
  writeFileSync(file, JSON.stringify({ app: 'scentcast-journal', history: [], hidden: fragrances.map(f => String(f.id)) }));
  const here = ['--loc', '40.7,-74'];
  for (const extra of [[...here, '--slot', 'night'], [...here, '--week'], [...here, '--json'], [...here, '--date', dayISO(1)], [...here, '--layer', 'all'], ['--mix']]) {
    const run = cli('--journal', file, ...extra);
    assert.equal(run.status, 1, extra.join(' '));
    assert.ok(run.stderr.startsWith(`Nothing left to rank: the journal leaves out all ${fragrances.length} bottles`), run.stderr);
    assert.doesNotMatch(run.stderr, /at .*\.mjs:\d+/, 'no stack trace');
  }
});

test('switched-off bottles are left out of picks but still owned for suggestions and checks, as in the app', async () => {
  const runs = await Promise.all([
    run('--check', 'Liquid Brun', '--exclude', 'Liquid Brun', '--json'), run('--check', 'Althair', '--exclude', 'Liquid Brun', '--json'),
    run('--style', 'vanilla', '--exclude', 'Liquid Brun,Amber Empire,Cream Velvet', '--top', '12', '--json'),
    run('--gaps', '--exclude', 'Liquid Brun', '--json'), run('--gaps', '--top', '0'),
  ]);
  const [own, original, style, gaps] = runs.slice(0, 4).map(r => JSON.parse(r.stdout));
  assert.deepEqual([own.verdict, own.reasons[0]], ['Redundant', 'You own it.']);
  assert.equal(original.verdict, 'Redundant', 'the original of a bottle he owns');
  assert.ok(!style.results.some(r => ['Liquid Brun', 'Amber Empire', 'Cream Velvet'].includes(r.name)), style.results.map(r => r.name).join(', '));
  assert.equal(gaps.bottles, fragrances.length - 1, 'covers nothing');
  assert.match(runs[4].stderr, /--top takes 1 or more for --gaps/);
});

test('--journal leaves out the bottles the app switched off and tunes the use shares by its wears', () => {
  const dir = mkdtempSync(join(tmpdir(), 'almanac-'));
  const file = join(dir, 'journal.json');
  const jake = fragrances.find(f => f.name === 'Jake');
  const formal = Array.from({ length: 30 }, (_, i) => ({ id: String(fragrances[i % 5].id), date: dayISO(-i - 1), slot: 'night', occasion: 'formal' }));
  writeFileSync(file, JSON.stringify({ app: 'scentcast-journal', history: formal, hidden: [String(jake.id)] }));
  const run = cli('--loc', '40.7,-74', '--json', '--journal', file, '--slot', 'day');
  assert.equal(run.status, 0, run.stderr);
  assert.ok(!JSON.parse(run.stdout).slots[0].ranked.some(r => r.name === 'Jake'));
  const shares = text => Number(text.match(/Formal (\d+)%/)[1]);
  assert.ok(shares(cli('--gaps', '--journal', file, '--top', '1').stdout) > 2 * shares(cli('--gaps', '--top', '1').stdout));
  const missing = cli('--loc', '40.7,-74', '--journal', join(dir, 'nope.json'));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^Can't read .*nope\.json/);
  writeFileSync(file, '{"app":');
  assert.match(cli('--loc', '40.7,-74', '--journal', file).stderr, /isn't an Almanac journal export/);
});

test('bad arguments stop with a message before any request', () => {
  const slot = cli('--loc', '40.7,-74', '--slot', 'evening');
  assert.equal(slot.status, 1);
  assert.match(slot.stderr, /--slot must be day or night/);
  const occ = cli('--loc', '40.7,-74', '--occasion', 'Evening');
  assert.equal(occ.status, 1);
  assert.match(occ.stderr, /Pick one of: casual \(Casual\), office/);
  const loc = cli('--loc', '40.7');
  assert.equal(loc.status, 1);
  assert.match(loc.stderr, /--loc takes LAT,LON/);
  assert.doesNotMatch(loc.stderr, /at .*\.mjs:\d+/, 'no stack trace');
  assert.equal(cli('--loc', ',-74').status, 1, 'an empty latitude isn’t 0');
});

test('a flag its mode doesn\'t read stops with what to do instead, not a quiet answer to another question', () => {
  for (const [args, message] of [
    [{ gaps: true, occasion: 'Formal' }, /^--occasion doesn't apply to --gaps; say how often you dress for it with --uses "formal=often"$/],
    [{ check: 'Zenith', occasion: 'office' }, /--uses "office=often"/],
    // A specific occasion isn't a use the gap finder weighs: its picks are the answer.
    [{ gaps: true, occasion: 'gym' }, /^--occasion doesn't apply to --gaps, which weighs the broad uses only; for the gym, ask for its picks with --occasion gym and a place$/],
    [{ score: true, occasion: 'Job interview' }, /for an interview, ask for its picks with --occasion interview and a place$/],
    [{ loc: '40.7,-74', from: '2026-11-03', to: '2026-11-05' }, /^--from doesn't apply to today's picks; --from and --to give --pack its dates/],
    [{ loc: '40.7,-74', season: 'winter' }, /^--season doesn't apply to today's picks; it filters --style, --more-like, --notes and --trending$/],
    [{ trending: true, occasion: 'date' }, /^--occasion doesn't apply to --trending; narrow suggestions with --season or --slot$/],
    [{ trending: true, notes: 'iris' }, /^--trending doesn't apply to --notes; ask one at a time$/],
    [{ loc: '40.7,-74', week: true, top: '3' }, /^--top doesn't apply to --week, which gives each window's pick/],
    [{ pack: true, loc: '40.7,-74', date: '2026-11-05' }, /^--date doesn't apply to --pack; give the trip's dates with --from and --to$/],
    [{ style: 'skin', city: 'Paris' }, /^--city doesn't apply to --style; suggestions don't read the weather/],
    [{ style: 'skin', 'no-value': true }, /--min-value 3\.8$/],
    [{ dupes: 'Aventus', mists: true }, /^--mists doesn't apply to --dupes/],
    [{ layer: 'Liam', uses: 'office=often' }, /^--uses doesn't apply to --layer; it goes with --gaps, --check, --roles and --score$/],
    [{ score: true, occasion: 'Formal' }, /^--occasion doesn't apply to --score; say how often you dress for it with --uses "formal=often"$/],
    [{ score: true, top: '3' }, /^--top doesn't apply to --score; --gaps --top N lists more of the bottles that would raise it$/],
    [{ score: true, gaps: true }, /^--score doesn't apply to --gaps; ask one at a time$/],
    [{ spray: 'Liam', with: 'Terra' }, /^--with doesn't apply to --spray; it names the second bottle of a pair for --layer NAME$/],
    [{ layer: 'Liam', ideal: 'Terra' }, /^--ideal doesn't apply to --layer; ask one at a time$/],
    [{ spray: 'Liam', occasion: 'office', slot: 'night' }, /^--slot needs a place with --spray: --city NAME or --loc LAT,LON$/],
    [{ layer: 'all', date: '2026-11-05' }, /^--date needs a place with --layer/],
    [{ describe: 'Liam', city: 'Paris' }, /^--city doesn't apply to --describe$/],
    [{ find: 'vanilla', occasion: 'date' }, /^--occasion doesn't apply to --find$/],
    [{ loc: '40.7,-74', pack: true, best: true }, /^--best ranks picks by fit alone \(today's, --week, --date or --why\); a trip's few bottles take turns$/],
    [{ layer: 'all', best: true }, /^--best ranks picks by fit alone \(today's, --week, --date or --why\), not --layer$/],
    [{ loc: '40.7,-74', feel: 'fresh' }, /^--feel doesn't apply to today's picks; it goes with --layer, for the pairs that smell that way$/],
    [{ describe: 'Liam', more: 'Liam' }, /^--more doesn't apply to --describe; it names the one of a pair to go heavier on, for --layer NAME --with NAME$/],
    [{ note: 'oud', city: 'Paris' }, /^--city doesn't apply to --note$/],
    [{ note: 'oud', top: '3' }, /^--top doesn't apply to --note$/],
    [{ 'goes-with': 'oud', layer: 'Liam' }, /^--goes-with doesn't apply to --layer; ask one at a time$/],
    [{ city: 'Paris', loc: '48.9,2.3' }, /not both$/],
  ]) assert.match(misread(args) ?? 'answered', message, JSON.stringify(args));
  assert.deepEqual([modeOf({ check: 'X', style: 'skin' }), modeOf({ loc: '1,2', date: '2026-11-05' }), modeOf({ loc: '1,2' })], ['check', 'date', null]);
  // Every command the docs give reads all its flags (any optional ones taken).
  const docs = ['CLAUDE.md', '.claude/skills/buy-advice/SKILL.md', 'README.md'].map(f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
  let commands = 0;
  for (const [, rest] of docs.join('\n').matchAll(/node scripts\/recommend\.mjs([^`\n]*)/g)) {
    const args = Object.fromEntries([...rest.split(/\| jq|#/)[0].matchAll(/(?<![\w-])--([a-z][\w-]*)/g)].map(([, flag]) => [flag, 'x']));
    if (!Object.keys(args).length) continue;
    commands++;
    assert.equal(misread(args), null, rest);
  }
  assert.ok(commands >= 20, `${commands} commands`);
  // Stopped before any request, as a sentence.
  const r = offline('--gaps', '--occasion', 'formal');
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '--occasion doesn\'t apply to --gaps; say how often you dress for it with --uses "formal=often"\n');
});

test('--layer --date scores partners for that date\'s night, or its day, at the place', async () => {
  const [night, day, far] = await Promise.all([
    run('--layer', 'Liam', '--loc', '40.7,-74', '--date', dayISO(2), '--json'),
    run('--layer', 'Liam', '--loc', '40.7,-74', '--date', dayISO(2), '--slot', 'day'),
    run('--layer', 'all', '--loc', '40.7,-74', '--date', dayISO(60), '--json'),
  ]);
  for (const r of [night, day, far]) assert.equal(r.status, 0, r.stderr);
  const weekday = new Date(`${dayISO(2)}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  assert.deepEqual(JSON.parse(night.stdout).map(p => [p.window.label, p.window.date])[0], [`${weekday} night`, dayISO(2)]);
  assert.match(day.stdout, new RegExp(`^${weekday} ${dayISO(2)}: `));
  assert.ok(JSON.parse(far.stdout).every(p => p.window.typical), 'typical weather past the forecast');
});

test('--layer says what each blend smells like, what it\'s for and how much of each to spray', async () => {
  const [text, json, office, poor, itself, every] = await Promise.all([
    run('--layer', 'Liquid Brun'),
    run('--layer', 'Liquid Brun', '--json'),
    run('--layer', 'all', '--occasion', 'office', '--top', '4', '--json'),
    run('--layer', 'Cream Velvet', '--with', 'Atlantis'),
    run('--layer', 'Liam', '--with', 'Liam'),
    run('--layer', 'all', '--with', 'Liam'),
  ]);
  for (const r of [text, json, office, poor]) assert.equal(r.status, 0, r.stderr);
  // Five partners, each a block: the two and their score, then the blend label by label.
  const blocks = text.stdout.trim().split('\n\n');
  assert.equal(blocks.length, 5);
  for (const block of blocks) {
    const lines = block.split('\n');
    assert.match(lines[0], /^Liquid Brun \+ .+ \(\d+%\): (a natural pair|worth trying|a stretch|not a natural pair)$/);
    assert.deepEqual(lines.slice(1).map(l => l.trim().split(':')[0]), ['Smells', 'Wears', 'For', 'Why', 'Spray'], block);
    assert.match(block, /Smells: .+\. (Both bring|.+ leads with) /);
    assert.match(block, /For: +(Made for|Good for|An everyday blend)/);
    assert.match(block, /Spray: +\d sprays? of .+ first, then \d of .+ on top\.$/);
    assert.doesNotMatch(block, /°|undefined|NaN/);
  }
  assert.match(blocks[0], /^Liquid Brun \+ Rifaaqat \(100%\): a natural pair\n {2}Smells: Warm, sweet and spicy\. Both bring vanilla and warm spice;/);
  assert.match(blocks[0], /Why: +Parfumo voters layer these two; /);
  // The same as data: the old fields, and the description's.
  const rows = JSON.parse(json.stdout);
  assert.deepEqual(rows.map(r => r.partner), blocks.map(b => b.match(/^Liquid Brun \+ (.+) \(/)[1]));
  for (const r of rows) {
    assert.deepEqual(Object.keys(r).filter(k => !['parfumo', 'inspiredBy', 'change', 'projection'].includes(k)), ['bottle', 'partner', 'brand', 'score', 'verdict', 'sprayFirst', 'reasons', 'feel', 'smell', 'wear', 'for', 'sprays']);
    assert.ok([r.sprays.first.name, r.sprays.second.name].includes('Liquid Brun') && r.sprays.first.name === r.sprayFirst);
    assert.equal(r.for.occasions.length, OCCASIONS.length);
  }
  // For an occasion: the pairs whose blend suits it, saying so.
  const dressed = JSON.parse(office.stdout);
  assert.equal(dressed.length, 4);
  for (const r of dressed) assert.ok(r.occasion === 'office' && r.occasionFit >= 0.6 && /^(Made|Good) for the office/.test(r.for.text), JSON.stringify([r.bottle, r.partner, r.for.text]));
  // Two bottles asked about by name get their verdict, however low it ranks.
  assert.match(poor.stdout, /^Cream Velvet \+ Atlantis Extrait \(\d{1,2}%\): not a natural pair\n/);
  assert.match(poor.stdout, /Why: +Perfumers put caramel with coconut 2\.\d times as often as chance; They peak in different seasons; Airy notes fight the caramel\.\n/);
  assert.equal(poor.stdout.trim().split('\n\n').length, 1);
  assert.deepEqual([itself.status, itself.stderr], [1, '--with "Liam" names Liam itself; give the bottle to layer it with\n']);
  assert.deepEqual([every.status, every.stderr], [1, '--with names the second bottle of a pair; give the first with --layer NAME\n']);
});

test('--layer --with lays a pair open note by note, says what makes its score and goes heavier on either bottle', async () => {
  const pair = ['--layer', 'Cream Velvet', '--with', 'Liam'];
  const [text, other, json, leaned, office, neither, alone] = await Promise.all([
    run(...pair), run('--layer', 'Liam', '--with', 'Cream Velvet'), run(...pair, '--json'), run(...pair, '--more', 'Liam', '--json'),
    run(...pair, '--more', 'Liam', '--occasion', 'office'), run(...pair, '--more', 'Aristo'), run('--layer', 'Liam', '--more', 'Liam'),
  ]);
  for (const r of [text, other, json, leaned, office]) assert.equal(r.status, 0, r.stderr);
  const lines = text.stdout.trim().split('\n');
  assert.match(lines[0], /^Cream Velvet \+ Liam \(\d\d%\): (a natural pair|worth trying)$/);
  assert.deepEqual(lines.slice(1).map(l => l.trim().split(':')[0]), ['Smells', 'Wears', 'For', 'Why', 'Spray', 'Notes', 'Score']);
  assert.match(text.stdout, /Notes: +Both have vanilla and tonka bean\. Put together often: caramel with vanilla 1\.\d×/);
  assert.match(text.stdout, /Score: +Alike in scent \d+% \(weighs 30%\) · Notes that go together \d+% \(30%\) · Same time of day \d+% \(20%\) · Same seasons \d+% \(10%\)\. Parfumo’s votes add \d+ points\./);
  assert.doesNotMatch(text.stdout, /°|undefined|NaN/);
  // Asked the other way round, it's the same pair: its score, and the notes from the other side.
  const [one] = JSON.parse(json.stdout), pct = out => out.stdout.match(/\((\d+)%\)/)[1];
  assert.equal(pct(text), pct(other));
  assert.match(other.stdout, /Put together often: vanilla with caramel 1\.\d×/);
  assert.ok(one.notes.both.length && one.notes.meet.every(m => m.mine && m.theirs && m.times >= 1.15) && one.notes.rub.every(m => m.times <= 0.7));
  assert.deepEqual(one.made.parts.map(p => p.key), ['alike', 'notes', 'time', 'season']);
  assert.ok(one.verdict && one.made.moved.some(m => m.key === 'votes' && m.points > 0));
  // Heavier on one: more of it goes on and it leads; the pair is as good as it was.
  const [more] = JSON.parse(leaned.stdout), sprays = r => Object.fromEntries([r.sprays.first, r.sprays.second].map(s => [s.name, s.count]));
  assert.equal(more.score, one.score);
  assert.ok(sprays(more).Liam > sprays(one).Liam && sprays(more)['Cream Velvet'] < sprays(one)['Cream Velvet'], JSON.stringify([sprays(one), sprays(more)]));
  assert.match(more.smell, /Liam leads with/);
  assert.equal(more.more, 'Liam');
  // One spray of each is the most the office takes, so there's nothing to lean, and it says so.
  assert.equal(office.stderr, 'For the office one of each is the most, so there\'s nothing to go heavier on.\n');
  assert.match(office.stdout, /Spray: +1 spray of .+ first, then 1 of .+ on top\./);
  assert.deepEqual([neither.status, neither.stderr], [1, '--more "Aristo" names neither Cream Velvet nor Liam\n']);
  assert.deepEqual([alone.status, alone.stderr], [1, '--more names the one of a pair to go heavier on; give the pair with --layer NAME --with NAME\n']);
});

test('--layer --feel lists what takes a bottle that way, or the pairs that come out so', async () => {
  const [fresher, text, pairs, already, unknown, named] = await Promise.all([
    run('--layer', 'Cream Velvet', '--feel', 'fresher', '--json'), run('--layer', 'Cream Velvet', '--feel', 'Fresh'),
    run('--layer', 'all', '--feel', 'dark', '--json'), run('--layer', 'Cream Velvet', '--feel', 'sweeter'),
    run('--layer', 'Liam', '--feel', 'zesty'), run('--layer', 'Liam', '--with', 'Rifaaqat', '--feel', 'fresh'),
  ]);
  for (const r of [fresher, text, pairs, already]) assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(fresher.stdout);
  assert.ok(rows.length >= 2);
  for (const r of rows) {
    assert.ok(r.asked.feel === 'fresh' && r.asked.by > 0, r.partner);
    assert.match(r.change, /^Fresher .*than Cream Velvet alone/, r.partner);
  }
  // The word or what it makes a bottle: one question.
  assert.deepEqual(text.stdout.match(/^Cream Velvet \+ .+(?= \(\d)/gm).map(l => l.slice('Cream Velvet + '.length)), rows.map(r => r.partner));
  for (const r of JSON.parse(pairs.stdout)) assert.ok(r.asked.feel === 'dark' && r.feel.includes('dark'), `${r.bottle} + ${r.partner}`);
  assert.equal(already.stdout, 'Cream Velvet is sweet already, and nothing that goes with it takes it further.\n');
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /^Unknown feel "zesty"\. Pick one of: fresher, brighter, .+, darker\n$/);
  assert.deepEqual([named.status, named.stderr], [1, '--feel finds the pairs that smell that way; --with names the pair already, so leave one out\n']);
});

test('--note prints a note’s page: what it is, what goes with it, the figures and the bottles that have it', async () => {
  const [oud, json, typo, smell, smellJSON, none, every, everyJSON, demo] = await Promise.all([
    run('--note', 'oud'), run('--note', 'Agarwood', '--json'), run('--note', 'vanila'), run('--note', 'leathery'), run('--note', 'leathery', '--json'),
    run('--note', 'xyzzy'), run('--note', 'all'), run('--note', 'all', '--json'), run('--note', 'citrus', '--demo', '--json'),
  ]);
  for (const r of [oud, json, typo, smell, smellJSON, every, everyJSON, demo]) assert.equal(r.status, 0, r.stderr);
  assert.match(oud.stdout, /^Oud \(Wood, base note\): in [\d,]+ perfumes, \d+(st|nd|rd|th) most used of \d+\n {2}Smells: Dark, woody and animal/);
  for (const label of ['What it is', 'Where it comes from', 'What it does', 'Layering it', 'Worth knowing', 'How it’s listed', 'Where it sits', 'When it’s worn', 'Who it’s sold to', 'Over the years', 'How clearly it smells', 'How it wears', 'What it’s part of']) {
    assert.match(oud.stdout, new RegExp(`\\n {2}${label}: .+\\.?\\n`), label);
  }
  for (const label of ['Best known', 'Best loved', 'Houses that reach for it', 'Perfumers who do']) assert.match(oud.stdout, new RegExp(`\\n${label}: .+\\n`), label);
  assert.match(oud.stdout, /\nGoes with \(2× is twice as often as chance\): Saffron 3\.0×, /);
  assert.match(oud.stdout, /\nIn your bottles: \d+ of your \d+ bottles have oud, .+\n(?: {2}.+ \(.+\): .+\n)+Layer for it, in any weather:\n {2}.+ \+ .+ \(\d+%\): .+ brings the oud, /);
  assert.match(oud.stdout, /\nFrom Le Decanteur's Fragrantica dataset \(CC BY-NC-SA 4\.0\)\.\n$/);
  assert.doesNotMatch(oud.stdout, /undefined|NaN|null|\[object/);
  // The same as data, by another of its names.
  const data = JSON.parse(json.stdout);
  assert.deepEqual([data.id, data.name, data.shelf, data.at], ['oud', 'Oud', 'Oud, leather and smoke', 'base']);
  assert.ok(data.says.years.startsWith('On the rise') && data.known.length >= 5 && data.houses[0].has <= data.houses[0].of && data.near.includes('Saffron') && data.credit);
  assert.ok(data.goesWith[0].name === 'Saffron' && data.goesWith[0].times > 2.5 && data.goesWith[0].does && data.rarelyWith.every(r => r.times < 1));
  assert.ok(data.yours.bottles.length && data.yours.bottles.every(b => b.strength && b.listedAs) && data.yours.layer.every(l => l.score >= 0.4 && l.brings && l.smells));
  // A slip is read as the note meant, saying so; a word for a smell lists the notes that have it.
  assert.equal(typo.stderr, 'Reading "vanila" as vanilla.\n');
  assert.match(typo.stdout, /^Vanilla \(/);
  assert.match(smell.stdout, /^(Leather \(|No note goes by "leathery"; \d+ smell so)/);
  assert.ok(JSON.parse(smellJSON.stdout).credit);
  assert.deepEqual([none.status, none.stderr], [1, 'No note in the library goes by "xyzzy", or smells of it. --note all lists them.\n']);
  // Every note, by shelf.
  const all = JSON.parse(everyJSON.stdout);
  assert.equal(all.shelves.reduce((n, s) => n + s.notes.length, 0), all.notes);
  assert.match(every.stdout, new RegExp(`^${all.notes} notes on ${all.shelves.length} shelves, most used first:\\n`));
  for (const { label, notes } of all.shelves) assert.ok(every.stdout.includes(`  ${label} (${notes.length}): ${notes[0].name}`), label);
  // Over the demo's list, a bottle first-time visitors never see isn't named.
  assert.ok(!JSON.parse(demo.stdout).yours.bottles.some(b => b.name === 'Jake'));
});

test('--goes-with answers for one note or up to four put down together', async () => {
  const [one, two, json, both, five, unknown, blank] = await Promise.all([
    run('--goes-with', 'vanilla', '--top', '3'), run('--goes-with', 'oud and rose'), run('--goes-with', 'oud, rose', '--json'), run('--goes-with', 'vanilla', '--json'),
    run('--goes-with', 'oud, rose, vanilla, musk, amber'), run('--goes-with', 'oud, xyzzy'), run('--goes-with', ' , '),
  ]);
  for (const r of [one, two, json, both]) assert.equal(r.status, 0, r.stderr);
  // One note: its best partners, what each does to it, the ways to take it.
  assert.match(one.stdout, /^What goes with vanilla\n/);
  assert.equal(one.stdout.split('\nBest with it (')[1].split('\n\n')[0].split('\n').length - 1, 3, '--top 3');
  assert.match(one.stdout, /\n {2}Coconut 1\.\d× softens it: .+ \([\d,]+ perfumes have both; in \d+ of yours\)\n/);
  assert.match(one.stdout, /\nWhat you could do with it:\n(?: {2}\S.+: .+ \d\.\d×.*\n)+/);
  assert.match(one.stdout, /\nTop to bottom:\n {2}Top: .+\n {2}Heart: .+\n {2}Base: .*Vanilla/);
  // Several: how they stand with each other first, then what goes with all of them.
  assert.match(two.stdout, /^What goes with oud and rose\n {2}Oud and rose: Good friends\. [\d,]+ perfumes have both, .+ as often as chance\.\n/);
  assert.match(two.stdout, /\n {2}Saffron 2\.\d× spices them up: .+ \(with oud 3\.0×, with rose 1\.\d×; in \d+ of yours\)\n/);
  assert.match(two.stdout, /\nLayer for them, in any weather:\n {2}.+ brings the oud, .+ the rose\. /);
  for (const r of [one, two]) assert.doesNotMatch(r.stdout, /undefined|NaN|null|\[object/);
  const data = JSON.parse(json.stdout), plain = JSON.parse(both.stdout);
  assert.deepEqual(data.notes.map(n => n.id), ['oud', 'rose']);
  assert.ok(data.between.length === 1 && data.between[0].word === 'Good friends' && data.best[0].name === 'Saffron' && data.best[0].with.Oud > data.best[0].with.Rose);
  assert.ok(data.ways.every(w => w.notes.length && /them/.test(w.label)) && data.pyramid.length === 3 && data.credit);
  assert.ok(!plain.between && 'mixes' in plain && plain.ways.every(w => /it/.test(w.label)));
  assert.deepEqual([five.status, five.stderr], [1, 'Four notes is the most --goes-with takes at once; past that nearly nothing goes with all of them (got 5)\n']);
  assert.deepEqual([unknown.status, unknown.stderr], [1, 'No note in the library goes by "xyzzy". --note all lists them.\n']);
  assert.deepEqual([blank.status, blank.stderr], [1, '--goes-with takes a note, or up to four: "vanilla, tobacco"\n']);
});

test('--loc takes an optional name after the coordinates, like the app\'s ?loc=', () => {
  const named = cli('--loc', '40.71,-74.01,New York', '--slot', 'night', '--json');
  assert.equal(named.status, 0, named.stderr);
  assert.deepEqual(JSON.parse(named.stdout).place, { name: 'New York', lat: 40.71, lon: -74.01 });
  const bare = cli('--loc', '40.71, -74.01', '--slot', 'night', '--json');
  assert.equal(JSON.parse(bare.stdout).place.name, '40.71,-74.01');
});

test('no network reads as a plain message, not a stack trace', () => {
  for (const run of [offline('--loc', '40.7,-74'), offline('--city', 'Testville')]) {
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^Couldn't (get the forecast|look up "Testville")/);
    assert.doesNotMatch(run.stderr, /at .*\.mjs:\d+/);
  }
});

test('today\'s picks run in time order, plan like the app and keep every bottle unless --demo', () => {
  const run = cli('--loc', '40.7,-74', '--json', '--exclude', 'sauv,nothing like it');
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stderr, /"nothing like it" matches no bottle/);
  const out = JSON.parse(run.stdout);
  const order = out.slots.map(s => `${s.window.date} ${s.slot}`);
  assert.deepEqual(order, [...order].sort((a, b) => a.localeCompare(b) || 0));
  const names = out.slots[0].ranked.map(r => r.name);
  assert.ok(!names.includes('Sauvage'), 'part of a name excludes');
  assert.ok(names.includes('Jake'), 'David’s own bottles all count');
  if (out.slots.length === 2) assert.notEqual(out.slots[0].pick.name, out.slots[1].pick.name, 'planned together');
  const demo = JSON.parse(cli('--loc', '40.7,-74', '--json', '--demo').stdout);
  assert.ok(!demo.slots[0].ranked.some(r => r.name === 'Jake'));
});

test('--journal rotates out what was just worn, and --week --occasion plans its own slot', () => {
  const first = JSON.parse(cli('--loc', '40.7,-74', '--json', '--slot', 'night').stdout).slots[0];
  const worn = fragrances.find(f => f.name === first.pick.name);
  const dir = mkdtempSync(join(tmpdir(), 'almanac-'));
  const file = join(dir, 'journal.json');
  const yesterday = new Date(Date.parse(`${first.window.date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  writeFileSync(file, JSON.stringify({ app: 'scentcast-journal', history: [{ id: String(worn.id), date: yesterday, slot: 'night' }] }));
  const after = JSON.parse(cli('--loc', '40.7,-74', '--json', '--slot', 'night', '--journal', file).stdout).slots[0];
  assert.ok(after.ranked.find(r => r.name === worn.name).reasons.includes('- Worn yesterday'));
  assert.notEqual(after.pick.name, worn.name);

  const week = JSON.parse(cli('--loc', '40.7,-74', '--json', '--week', '--occasion', 'date night').stdout);
  const slots = week.days.flatMap(d => d.picks.map(p => p.slot));
  assert.ok(slots.length >= 6 && slots.every(s => s === 'night'), slots.join(','));
});

test('--journal takes the app’s Copy for Claude as it takes an export, and a plan without either says so', () => {
  const bare = cli('--loc', '40.7,-74', '--json', '--slot', 'night');
  const first = JSON.parse(bare.stdout);
  assert.equal(first.journal, false);
  assert.match(cli('--loc', '40.7,-74').stdout, /\n\nNot counting what you've worn lately: send the app's Copy for Claude \(Wardrobe › Worn\) to fix that\.\n$/);
  assert.match(cli('--loc', '40.7,-74', '--week').stdout, /Not counting what you've worn lately/);
  const night = first.slots[0];
  const worn = fragrances.find(f => f.name === night.pick.name);
  const runnerUp = fragrances.find(f => f.name === night.pick.runnerUp);
  const jake = fragrances.find(f => f.name === 'Jake');
  const today = night.window.date;
  const yesterday = shiftISO(today, -1);
  const history = [{ id: String(worn.id), date: yesterday, slot: 'night', occasion: 'daily' }];
  const skin = { [runnerUp.id]: { rating: 5, longevity: 0, sillage: 0 } };
  const token = journalToken(history, [String(jake.id)], skin, { todayISO: today });

  const run = cli('--loc', '40.7,-74', '--json', '--slot', 'night', '--journal', token);
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout);
  assert.deepEqual([out.journal.newest, out.journal.recent], [yesterday, 1]);
  const after = out.slots[0];
  assert.notEqual(after.pick.name, worn.name);
  assert.ok(after.ranked.find(r => r.name === worn.name).reasons.includes('- Worn yesterday'));
  assert.ok(after.ranked.find(r => r.name === runnerUp.name).reasons.includes('+ You rate it 5★'));
  assert.ok(!after.ranked.some(r => r.name === 'Jake'), 'switched off in the app');
  // The same as the export it stands for, and a file can hold the token too.
  const dir = mkdtempSync(join(tmpdir(), 'almanac-'));
  const file = join(dir, 'journal.json'), held = join(dir, 'token.txt');
  writeFileSync(file, JSON.stringify(journalExport(history, null, [String(jake.id)], { skin })));
  writeFileSync(held, `${token}\n`);
  assert.deepEqual(JSON.parse(cli('--loc', '40.7,-74', '--json', '--slot', 'night', '--journal', file).stdout).slots, out.slots);
  assert.deepEqual(JSON.parse(cli('--loc', '40.7,-74', '--json', '--slot', 'night', '--journal', held).stdout).slots, out.slots);
  assert.doesNotMatch(cli('--loc', '40.7,-74', '--journal', token).stdout, /Not counting|Newest wear/, 'a current journal goes without saying');

  // Days old, it says what it may be missing; cut short, it says so plainly.
  const old = journalToken([{ id: String(worn.id), date: shiftISO(today, -4), slot: 'night' }], [], {}, { todayISO: shiftISO(today, -3) });
  assert.match(cli('--loc', '40.7,-74', '--journal', old).stdout, /\nNewest wear in the journal: \w{3}, \w{3} \d+, \d+ days ago; anything worn since isn't counted\.\n$/);
  const cut = cli('--loc', '40.7,-74', '--journal', token.slice(0, -5));
  assert.equal(cut.status, 1);
  assert.equal(cut.stderr, 'This Copy for Claude is cut short or garbled: copy it again from Wardrobe › Worn and paste it whole.\n');
});

test('an ambiguous name says which bottle it took', () => {
  const run = cli('--ideal', 'blanc', '--json');
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stderr, /"blanc" matches .+; using /);
  const out = JSON.parse(run.stdout);
  assert.ok(out.range && out.topPick.day && out.topPick.night);
});

test('--ideal gives a lone degree once and joins spans a degree or two apart', async () => {
  const names = ['Supremacy Collector’s Edition', 'Jake', 'Amber Empire'];
  const [json, ...texts] = await Promise.all([run('--ideal', 'Amber Empire', '--json'), ...names.map(name => run('--ideal', name))]);
  for (const { stdout } of texts) {
    assert.match(stdout, /Top 3 in this collection by night: /);
    assert.doesNotMatch(stdout, /\b(\d+)–\1°F/, stdout);
  }
  const amber = JSON.parse(json.stdout).topPick.night;
  for (let i = 1; i < amber.length; i++) assert.ok(amber[i].lowF - amber[i - 1].highF > 3, JSON.stringify(amber));
});

test('a switched-off bottle still answers for --layer, --ideal and --spray, saying so', async () => {
  const flags = ['--layer', '--ideal', '--spray'];
  const runs = await Promise.all(flags.map(flag => run('--exclude', 'Sauvage', flag, 'Sauvage')));
  runs.forEach((r, i) => {
    assert.equal(r.status, 0, `${flags[i]}: ${r.stderr}`);
    assert.match(r.stderr, /^Sauvage is switched off; answering for it anyway\.\n$/);
  });
  assert.doesNotMatch(runs[0].stdout, /\+ Sauvage /, 'nor is it anyone’s partner');
});

const dayISO = days => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000 + days * 86_400_000).toISOString().slice(0, 10);

test('--events reads the plan grammar the app’s plan links share, and names the flag when it can’t', () => {
  // The grammar's cases are in test/events.test.js (parseEventText).
  const [formal, date] = parseEvents('2026-10-20 night formal; 2026-10-21 Date Night');
  assert.deepEqual([formal.dateISO, formal.slot, formal.occasion.id, date.slot, date.occasion.id], ['2026-10-20', 'night', 'formal', 'night', 'date']);
  assert.throws(() => parseEvents('tuesday formal'), /^Error: --events: "tuesday formal" doesn't start with a date/);
  assert.throws(() => parseEvents('2026-10-20 night gala'), /^Error: --events: no occasion in "2026-10-20 night gala"\. Write each as DATE \[day\|night\] OCCASION/);
  assert.throws(() => parseEvents('2026-10-17 night formal; 2026-10-17 date'), /^Error: --events: two events on the night of 2026-10-17/);
});

test('--week, --date and today\'s picks plan around --events: each takes the occasion\'s best and says so', async () => {
  const night = dayISO(2);
  const [week, best, today, onDate, weekToday] = await Promise.all([
    run('--loc', '40.7,-74', '--week', '--events', `${night} night formal`, '--json'),
    run('--loc', '40.7,-74', '--date', night, '--slot', 'night', '--occasion', 'formal', '--json'),
    run('--loc', '40.7,-74', '--events', `${night} night formal`, '--json'),
    run('--loc', '40.7,-74', '--date', night, '--events', `${night} formal night`, '--json'),
    run('--loc', '40.7,-74', '--week', '--json'),
  ]);
  for (const r of [week, best, today, onDate, weekToday]) assert.equal(r.status, 0, r.stderr);
  const top = JSON.parse(best.stdout).slots[0].pick;
  const planned = JSON.parse(week.stdout).days.find(d => d.date === night).picks.find(p => p.slot === 'night');
  assert.equal(planned.name, top.name, 'the --date --occasion top');
  assert.equal(planned.occasion, 'formal');
  assert.equal(planned.score, top.score);
  assert.ok(planned.reasons.some(r => /formal wear/.test(r)), planned.reasons.join('; '));
  assert.ok(JSON.parse(weekToday.stdout).days.flatMap(d => d.picks).every(p => !p.occasion), 'no event, no occasion');
  // Today's picks hold the event's bottle back as the week does, and name the event ahead.
  const now = JSON.parse(today.stdout);
  // Today's next two windows (tonight and tomorrow's daytime, once today's is over) are the week's first two.
  const weekNow = JSON.parse(week.stdout).days.flatMap(d => d.picks).slice(0, now.slots.length);
  assert.deepEqual(now.slots.map(s => s.pick.name), weekNow.map(p => p.name), 'today agrees with the week');
  assert.ok(now.slots.every(s => s.pick.name !== top.name));
  assert.deepEqual(now.events, [{ date: night, slot: 'night', occasion: 'formal', pick: top.name }]);
  // --date plans its day around it.
  const date = JSON.parse(onDate.stdout);
  assert.deepEqual(date.slots.map(s => [s.slot, s.pick.occasion ?? null]), [['day', null], ['night', 'formal']]);
  assert.equal(date.slots[1].pick.name, top.name);
  const text = cli('--loc', '40.7,-74', '--week', '--events', `${night} night formal`);
  assert.match(text.stdout, new RegExp(`night .+${top.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(.+\\) for formal wear(?:, or [^:]+)?: `)); // in midwinter another bottle suits it as well
  // Tonight by the place's clock (tomorrow night once tonight is over there), not this machine's.
  const tonight = JSON.parse(cli('--loc', '40.7,-74', '--json').stdout).slots.find(s => s.slot === 'night').window.date;
  const now2 = cli('--loc', '40.7,-74', '--events', `${tonight} night date; ${night} night formal`);
  assert.match(now2.stdout, /\n(Tonight|Tomorrow night), for a date: /);
  assert.match(now2.stdout, /\nFor formal wear (tomorrow night|on \w+day night): /);
  // A link to plan them in the app's Week, in time order, on every plan they're typed for.
  const link = `https://davidbeck45.github.io/almanac/#/wear/week?plan=${night}+night+formal`;
  for (const r of [week, today, onDate]) assert.equal(JSON.parse(r.stdout).planLink, link);
  assert.ok(!('planLink' in JSON.parse(best.stdout)), 'none without --events');
  assert.match(text.stdout, new RegExp(`\nTo plan it in the app's Week: ${link.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\n$`));
  assert.match(now2.stdout, new RegExp(`To plan them in the app's Week: .+\\?plan=${tonight}\\+night\\+date;${night}\\+night\\+formal\n`));
});

test('the days and nights planned in the app come with the journal and plan like --events, left out quietly where they don\'t fit', async () => {
  // Dates by the place's clock, as the CLI plans them.
  const days = JSON.parse(cli('--loc', '40.7,-74', '--week', '--json').stdout).days.map(d => d.date);
  const [night, office] = [days[2], days[3]];
  const events = [{ dateISO: night, slot: 'night', occasion: 'formal' }, { dateISO: office, slot: 'day', occasion: 'office' }, { dateISO: dayISO(-5), slot: 'night', occasion: 'date' }, { dateISO: dayISO(40), slot: 'night', occasion: 'date' }];
  const token = journalToken([], [], {}, { todayISO: dayISO(0), events });
  const [stored, typed, nights, over, today] = await Promise.all([
    run('--loc', '40.7,-74', '--week', '--journal', token, '--json'),
    run('--loc', '40.7,-74', '--week', '--events', `${night} night formal; ${office} day office`, '--json'),
    run('--loc', '40.7,-74', '--week', '--slot', 'night', '--journal', token, '--json'),
    run('--loc', '40.7,-74', '--week', '--journal', token, '--events', `${night} night date`, '--json'),
    run('--loc', '40.7,-74', '--journal', token, '--json'),
  ]);
  for (const r of [stored, typed, nights, over, today]) assert.equal(r.status, 0, r.stderr);
  const picks = r => JSON.parse(r.stdout).days.flatMap(d => d.picks.map(p => [d.date, p.slot, p.name, p.occasion ?? null]));
  assert.deepEqual(picks(stored), picks(typed), 'as if typed; the past date and the one past the week drop out');
  assert.deepEqual(picks(nights).filter(p => p[3]).map(p => p.slice(0, 2).concat(p[3])), [[night, 'night', 'formal']], 'the office day isn’t a night');
  assert.equal(picks(over).find(p => p[0] === night && p[1] === 'night')[3], 'date', '--events wins on its window');
  assert.ok(JSON.parse(today.stdout).events.some(e => e.date === night && e.occasion === 'formal'), 'today’s picks name it ahead');
  assert.ok(!('planLink' in JSON.parse(stored.stdout)), 'the app has its own plans: no link to plan them again');
  assert.match(JSON.parse(over.stdout).planLink, new RegExp(`\\?plan=${night}\\+night\\+date$`), 'only what was typed');
});

test('--events stops on a window the plan doesn\'t cover, and on a mode that doesn\'t plan', () => {
  for (const [args, message] of [
    [['--loc', '40.7,-74', '--week', '--events', `${dayISO(9)} night formal`], /^--events: \S+ is outside the week ahead \(/],
    [['--loc', '40.7,-74', '--events', `${dayISO(9)} night formal`], /is outside the week ahead/],
    [['--loc', '40.7,-74', '--week', '--slot', 'day', '--events', `${dayISO(2)} night formal`], /^--events: formal wear on \w{3}, \w{3} \d+ is at night, and --slot day plans days only/],
    [['--loc', '40.7,-74', '--week', '--occasion', 'date', '--events', `${dayISO(2)} office`], /--occasion date plans nights only/],
    [['--loc', '40.7,-74', '--date', dayISO(2), '--events', `${dayISO(3)} night formal`], /isn't the --date/],
    [['--loc', '40.7,-74', '--week', '--events', `${dayISO(-3)} night formal`], /has passed/],
    [['--loc', '40.7,-74', '--week', '--events', 'saturday formal'], /doesn't start with a date/],
    [['--ideal', 'Terra', '--events', `${dayISO(2)} night formal`], /^--events goes with a plan \(today's picks, --week, --date or --pack\), not --ideal/],
    [['--gaps', '--events', `${dayISO(2)} night formal`], /not --gaps/],
  ]) {
    const r = cli(...args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, message);
    assert.doesNotMatch(r.stderr, /at .*\.mjs:\d+/, 'no stack trace');
  }
});

test('an event tonight, once tonight is over at the place, says it’s over, not out of reach', t => {
  // A time zone where it's 23:00 or later: the plan starts tomorrow there.
  const hour = new Date().getUTCHours();
  const offset = ((23 - hour + 36) % 24) - 12;
  const placeToday = new Date(Date.now() + offset * 3_600_000).toISOString().slice(0, 10);
  const late = (...args) => spawnSync(process.execPath, ['--import', mock, script, ...args], { encoding: 'utf8', env: { ...process.env, MOCK_UTC_OFFSET: String(offset) } });
  for (const args of [['--loc', '40.7,-74'], ['--loc', '40.7,-74', '--week']]) {
    const r = late(...args, '--events', `${placeToday} night date`);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, new RegExp(`^--events: the night of ${placeToday} is over\\n$`));
  }
  // Half past midnight on Jan 1 in Auckland is 11:30 pm on Dec 30 at UTC-12,
  // two dates behind this machine's: over there, not "passed" everywhere.
  t.after(pinCLI('2026-12-31T11:30:00Z'));
  const far = spawnSync(process.execPath, ['--import', mock, script, '--loc', '40.7,-74', '--events', '2026-12-30 night date'], { encoding: 'utf8', env: { ...process.env, TZ: 'Pacific/Auckland', MOCK_UTC_OFFSET: '-12' } });
  assert.equal(far.stderr, '--events: the night of 2026-12-30 is over\n');
});

test('--pack plans a trip: few bottles, every window, events on their night', () => {
  const [from, to] = [dayISO(1), dayISO(4)];
  const run = cli('--pack', '--loc', '40.7,-74,Testville', '--from', from, '--to', to, '--events', `${dayISO(2)} night formal`, '--json');
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout);
  assert.ok(out.bottles.length >= 2 && out.bottles.length <= 3, out.text);
  assert.equal(out.plan.length, 8);
  assert.ok(out.plan.every(p => out.bottles.some(b => b.name === p.pick) && p.weather.source === 'forecast'));
  assert.equal(out.plan.find(p => p.date === dayISO(2) && p.slot === 'night').occasion, 'formal');
  assert.ok(!('planLink' in out), 'a trip’s events stay with the trip: no link to plan them at home');
  assert.match(out.text, /^Pack /);
  assert.ok(out.plan.every(p => p.spray.sprays[0] >= 1 && p.spray.text));
  // How much of each to decant: the sprays its windows take, at the generous end, in a vial that holds them.
  for (const b of out.bottles) {
    const sprays = out.plan.filter(p => p.pick === b.name).reduce((n, p) => n + p.spray.sprays[1], 0);
    assert.equal(b.decant.sprays, sprays, b.name);
    assert.ok([1, 2, 3, 5, 8, 10].includes(b.decant.ml) && b.decant.ml >= sprays * 0.1, `${b.name}: ${b.decant.text}`);
  }
  const text = cli('--pack', '--loc', '40.7,-74', '--from', from, '--to', to);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /Pack .+\./);
  assert.equal((text.stdout.match(/\. Decant \d+ ml, about \d+ sprays?\.\n/g) ?? []).length, JSON.parse(cli('--pack', '--loc', '40.7,-74', '--from', from, '--to', to, '--json').stdout).bottles.length, 'a decant on each bottle’s line');
  // The packed bottles that are worth layering, when two are: each from the bag, with what the blend is.
  assert.ok(Array.isArray(out.layers) && out.layers.length <= 2);
  for (const l of out.layers) {
    assert.ok(l.bottles.every(name => out.bottles.some(b => b.name === name)) && l.score >= 0.55 && l.smell && l.for.text && l.sprays.text, JSON.stringify(l));
  }
  assert.equal((text.stdout.match(/\n {2}Layer from the bag:\n/g) ?? []).length, JSON.parse(cli('--pack', '--loc', '40.7,-74', '--from', from, '--to', to, '--json').stdout).layers.length ? 1 : 0);
});

test('--pack takes a trip-wide occasion onto its slot, and --slot packs for days or nights only', () => {
  const [from, to] = [dayISO(1), dayISO(3)];
  const plain = JSON.parse(cli('--pack', '--loc', '40.7,-74', '--from', from, '--to', to, '--json').stdout);
  const work = cli('--pack', '--loc', '40.7,-74', '--from', from, '--to', to, '--occasion', 'office', '--events', `${dayISO(2)} night formal`, '--json');
  assert.equal(work.status, 0, work.stderr);
  const out = JSON.parse(work.stdout);
  assert.equal(out.occasion, 'office');
  for (const p of out.plan) {
    const want = p.slot === 'day' ? 'office' : p.date === dayISO(2) ? 'formal' : null;
    assert.equal(p.occasion, want, `${p.date} ${p.slot}`);
  }
  // The days are picked for the office and say so; the nights without an event aren't.
  assert.ok(out.plan.filter(p => p.slot === 'day').every(p => p.reasons.some(r => /the office/.test(r))));
  assert.ok(out.plan.filter(p => p.slot === 'night' && !p.occasion).every(p => !p.reasons.some(r => /office|formal wear/.test(r))));
  assert.ok(!plain.plan.some(p => p.occasion || p.reasons.some(r => /the office/.test(r))));
  const nights = JSON.parse(cli('--pack', '--loc', '40.7,-74', '--from', from, '--to', to, '--slot', 'night', '--json').stdout);
  assert.ok(nights.plan.length === 3 && nights.plan.every(p => p.slot === 'night'));
});

test('--pack counts the journal’s wears: one bottle for the day gives way to last night’s, as Now’s "Out all day?" does', async () => {
  const day = dayISO(1);
  const pack = (...more) => run('--pack', '--loc', '40.7,-74', '--from', day, '--to', day, '--max', '1', '--json', ...more);
  const plain = JSON.parse((await pack()).stdout);
  assert.equal(plain.bottles.length, 1, plain.text);
  const worn = fragrances.find(f => f.name === plain.bottles[0].name);
  const token = journalToken([{ id: String(worn.id), date: dayISO(0), slot: 'night', occasion: 'daily' }], [], {}, { todayISO: dayISO(0) });
  const after = await pack('--journal', token);
  assert.equal(after.status, 0, after.stderr);
  const out = JSON.parse(after.stdout);
  assert.ok(out.bottles.length === 1 && out.bottles[0].name !== worn.name, out.text);
});

test('--pack and --date stop on bad dates before any request', () => {
  for (const [args, message] of [
    [['--pack', '--loc', '40.7,-74', '--from', dayISO(1)], /--pack needs --from and --to/],
    [['--pack', '--loc', '40.7,-74', '--from', dayISO(3), '--to', dayISO(1)], /comes before --from/],
    [['--pack', '--loc', '40.7,-74', '--from', dayISO(-3), '--to', dayISO(1)], /has passed/],
    [['--pack', '--loc', '40.7,-74', '--from', dayISO(1), '--to', dayISO(40)], /up to 31 days/],
    [['--pack', '--loc', '40.7,-74', '--from', dayISO(1), '--to', dayISO(2), '--max', '9'], /--max takes 1 to 6/],
    [['--pack', '--loc', '40.7,-74', '--from', dayISO(1), '--to', dayISO(2), '--events', `${dayISO(9)} night date`], /outside the trip/],
    [['--pack', '--loc', '40.7,-74', '--from', dayISO(1), '--to', dayISO(2), '--slot', 'day', '--events', `${dayISO(1)} formal`], /^--events: formal wear on \w{3}, \w{3} \d+ is at night, and --slot day packs for days only/],
    [['--pack', '--loc', '40.7,-74', '--from', dayISO(1), '--to', dayISO(2), '--slot', 'night', '--events', `${dayISO(1)} office`], /^--events: the office on \w{3}, \w{3} \d+ is by day, and --slot night packs for nights only/],
    [['--pack', '--from', dayISO(1), '--to', dayISO(2)], /--pack needs a place/],
    [['--loc', '40.7,-74', '--date', '2026-02-30'], /--date takes a date like/],
    [['--loc', '40.7,-74', '--date', dayISO(2), '--week'], /leave out --week/],
    [['--spray', 'Terra', '--date', dayISO(2)], /--date needs a place/],
  ]) {
    const run = offline(...args);
    assert.equal(run.status, 1, args.join(' '));
    assert.match(run.stderr, message);
  }
});

test('--date and --from are checked against the place’s own date, not this machine’s', () => {
  // This machine in Chicago; the place 14 hours ahead of UTC (19 ahead of Chicago), or 12 behind (21 behind Tokyo).
  const at = (tz, hours, ...args) => spawnSync(process.execPath, ['--import', mock, script, ...args], {
    encoding: 'utf8', env: { ...process.env, TZ: tz, MOCK_UTC_OFFSET: String(hours), MOCK_ARCHIVE_STATUS: '500' },
  });
  const placeDay = (hours, days = 0) => new Date(Date.now() + hours * 3600e3 + days * 86_400_000).toISOString().slice(0, 10);
  // A day that's over there, though not here (or only just): stopped before any typical weather is asked for.
  const gone = placeDay(14, -1);
  for (const args of [['--date', gone], ['--date', gone, '--slot', 'night'], ['--pack', '--from', gone, '--to', placeDay(14, 1)], ['--spray', 'Terra', '--date', gone]]) {
    const run = at('America/Chicago', 14, '--city', 'Testville', ...args);
    assert.equal(run.status, 1, args.join(' '));
    const flag = args.includes('--pack') ? 'from' : 'date';
    assert.equal(run.stderr.trim(), `--${flag} ${gone} has passed in Testville, Test State; pick ${placeDay(14)} or later`);
  }
  // Today there, though it's already tomorrow here: answered from the forecast.
  const today = at('Asia/Tokyo', -12, '--loc', '40.7,-74', '--date', placeDay(-12), '--json');
  assert.equal(today.status, 0, today.stderr);
  assert.equal(JSON.parse(today.stdout).weather, 'forecast');
});

test('a forecast that doesn’t answer in time, or is refused, says so, not "check the connection"', () => {
  const line = weatherFailure(Object.assign(new Error('Weather request got no answer in 25 s'), { timeout: true, service: 'forecast', timeoutMs: 25_000 }));
  assert.equal(line, 'Couldn\'t get the forecast from Open-Meteo: its forecast didn\'t answer within 25 seconds. It\'s slow or down; try again in a minute.');
  assert.match(weatherFailure({ timeout: true, service: 'archive', timeoutMs: 45_000 }, 'the weather'), /^Couldn't get the weather from Open-Meteo: its weather archive didn't answer within 45 seconds/);
  assert.match(weatherFailure(new TypeError('fetch failed')), /^Couldn't get the forecast from Open-Meteo \(fetch failed\)\. Check the connection/);
  // A refusal says why, as the app does; the day's requests spent isn't the connection.
  const spent = spawnSync(process.execPath, ['--import', mock, script, '--loc', '40.7,-74'], { encoding: 'utf8',
    env: { ...process.env, MOCK_FORECAST_STATUS: '429', MOCK_REASON: 'Daily API request limit exceeded. Please try again tomorrow.' } });
  assert.equal(spent.stderr.trim(), 'Couldn\'t get the forecast from Open-Meteo: the forecast service’s daily limit is used up. Try again tomorrow.');
  assert.equal(weatherFailure({ status: 503, service: 'archive' }, 'the weather'), 'Couldn\'t get the weather from Open-Meteo: the weather archive is down for the moment. Try again soon.');
});

test('--date answers for any day: the forecast when it reaches, typical weather past it', () => {
  const near = JSON.parse(cli('--loc', '40.7,-74', '--date', dayISO(2), '--json').stdout);
  assert.equal(near.weather, 'forecast');
  assert.deepEqual(near.slots.map(s => s.slot), ['day', 'night']);
  assert.notEqual(near.slots[0].pick.name, near.slots[1].pick.name, 'planned together');
  const far = cli('--loc', '40.7,-74', '--date', dayISO(30), '--occasion', 'date', '--json');
  assert.equal(far.status, 0, far.stderr);
  const out = JSON.parse(far.stdout);
  assert.equal(out.weather, 'typical');
  assert.equal(out.slots.length, 1);
  assert.equal(out.slots[0].slot, 'night');
  assert.ok(out.slots[0].window.typical);
  assert.ok(out.slots[0].pick.spray.text);
});

test('--date nudges only today: a later date ranks its best, as the app’s Occasion pane and an event there do', async () => {
  // Dates at the mock's place (UTC-4), which late evening here is already tomorrow.
  const placeISO = days => new Date(Date.now() - 4 * 3600e3 + days * 86_400_000).toISOString().slice(0, 10);
  const day = placeISO(2);
  const [later, tonight] = await Promise.all([
    run('--loc', '40.7,-74', '--date', day, '--occasion', 'formal', '--json'),
    run('--loc', '40.7,-74', '--date', placeISO(0), '--slot', 'night', '--occasion', 'formal', '--json'),
  ]);
  const plain = JSON.parse(later.stdout).slots[0], tonightTop = JSON.parse(tonight.stdout).slots[0].ranked[0].name;
  // The bottle left idle shares the best's tier, so a month idle would nudge it, and isn't tonight's top
  // already: a top that's idle moves nothing. Formal's best two can tie (0.855 apiece on one January
  // night), and the second of them is then tonight's top.
  const [best] = plain.ranked;
  const second = plain.ranked.slice(1).find(r => r.tier === best.tier && r.name !== tonightTop);
  assert.ok(second, `a bottle in ${best.name}'s tier that isn't tonight's top (${tonightTop})`);
  // A two-month journal: every bottle worn a fortnight ago (past rotation's
  // reach) but the second, never worn, so a month neglected.
  const id = name => String(fragrances.find(f => f.name === name).id);
  const history = [{ id: id(best.name), date: dayISO(-60), slot: 'night' },
    ...fragrances.filter(f => f.name !== second.name).map(f => ({ id: String(f.id), date: dayISO(-15), slot: 'night' }))];
  const token = journalToken(history, [], {}, { todayISO: dayISO(0) });
  const [occasion, event, both, today] = await Promise.all([
    run('--loc', '40.7,-74', '--date', day, '--occasion', 'formal', '--journal', token, '--json'),
    run('--loc', '40.7,-74', '--date', day, '--events', `${day} night formal`, '--journal', token, '--json'),
    run('--loc', '40.7,-74', '--date', day, '--journal', token, '--json'),
    run('--loc', '40.7,-74', '--date', placeISO(0), '--slot', 'night', '--occasion', 'formal', '--journal', token, '--json'),
  ]);
  for (const r of [occasion, event, both, today]) assert.equal(r.status, 0, r.stderr);
  const picks = r => JSON.parse(r.stdout).slots.map(s => s.pick);
  assert.equal(picks(occasion)[0].name, best.name, 'not the neglected second');
  assert.equal(picks(event)[1].name, best.name, 'the same as planning it for formal wear');
  assert.ok(!picks(both).some(p => p.reasons.some(r => /Not worn/.test(r))), picks(both).map(p => p.reasons.join('; ')).join(' | '));
  // Tonight the nudge still brings a neglected bottle in, as Now does.
  assert.ok(JSON.parse(today.stdout).slots[0].ranked.some(r => r.reasons.some(t => /Not worn/.test(t))));
  // What the plan saves for the night is said from today, not from the date.
  const weekday = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const saved = JSON.parse(event.stdout).slots[0].ranked.find(r => r.name === best.name);
  assert.ok(saved.reasons.includes(`- Saved for formal wear on ${weekday} night`), saved.reasons.join('; '));
});

test('--journal’s freshness is counted from the place’s own date, as its picks are', () => {
  // This machine at UTC-11, the place at UTC+13: a whole day ahead there.
  const at = (...args) => spawnSync(process.execPath, ['--import', mock, script, '--loc', '40.7,-74', ...args], {
    encoding: 'utf8', env: { ...process.env, TZ: 'Pacific/Pago_Pago', MOCK_UTC_OFFSET: '13' },
  });
  const there = new Date(Date.now() + 13 * 3600e3).toISOString().slice(0, 10);
  const id = String(fragrances[0].id);
  const token = journalToken([{ id, date: shiftISO(there, -2), slot: 'night' }], [], {}, { todayISO: there });
  const json = at('--json', '--journal', token);
  assert.equal(json.status, 0, json.stderr);
  assert.deepEqual(JSON.parse(json.stdout).journal, { newest: shiftISO(there, -2), daysAgo: 2, recent: 1 });
  assert.match(at('--journal', token).stdout, /Newest wear in the journal: .*, 2 days ago/);
});

test('--date nudges the place’s own today and says "tonight" from it, not from this machine’s date', async () => {
  // This machine at UTC-11 and the place at UTC+13, a whole day ahead, or the other way round.
  const at = (tz, hours, ...args) => new Promise(resolve => {
    execFile(process.execPath, ['--import', mock, script, '--loc', '40.7,-74', '--json', ...args], { encoding: 'utf8', env: { ...process.env, TZ: tz, MOCK_UTC_OFFSET: String(hours) } },
      (err, stdout, stderr) => resolve({ status: err ? err.code ?? 1 : 0, stdout, stderr }));
  });
  const placeDay = (hours, days = 0) => new Date(Date.now() + hours * 3600e3 + days * 86_400_000).toISOString().slice(0, 10);
  const [ahead, behind] = [placeDay(13), placeDay(-11, 1)]; // the place's today; tomorrow there, though today here
  const formal = ['--slot', 'night', '--occasion', 'formal'];
  const plain = JSON.parse((await at('Pacific/Pago_Pago', 13, '--date', ahead, ...formal)).stdout).slots[0];
  const [best, second] = plain.ranked;
  assert.equal(second.tier, best.tier);
  // Every bottle worn a fortnight back but the second, never worn: a month neglected, it's nudged on the place's today.
  const id = name => String(fragrances.find(f => f.name === name).id);
  const journal = todayISO => journalToken([{ id: id(best.name), date: shiftISO(todayISO, -60), slot: 'night' },
    ...fragrances.filter(f => f.name !== second.name).map(f => ({ id: String(f.id), date: shiftISO(todayISO, -15), slot: 'night' }))], [], {}, { todayISO });
  const [there, later, tonight] = await Promise.all([
    at('Pacific/Pago_Pago', 13, '--date', ahead, ...formal, '--journal', journal(ahead)),
    at('Pacific/Tongatapu', -11, '--date', behind, ...formal, '--journal', journal(behind)),
    at('Pacific/Pago_Pago', 13, '--date', ahead, '--events', `${ahead} night formal`),
  ]);
  for (const r of [there, later, tonight]) assert.equal(r.status, 0, r.stderr);
  const nudged = r => JSON.parse(r.stdout).slots[0].ranked.some(x => x.reasons.some(t => /Not worn/.test(t)));
  assert.ok(nudged(there), 'today there, though tomorrow here');
  assert.ok(!nudged(later), 'tomorrow there, though today here');
  // The day before tonight's formal wear leaves its bottle be "tonight", not "tomorrow night".
  const [day, night] = JSON.parse(tonight.stdout).slots;
  const kept = day.ranked.find(r => r.name === night.pick.name);
  assert.ok(kept.reasons.includes('- Saved for formal wear tonight'), kept.reasons.join('; '));
});

test('--spray gives counts for three situations, or the next window at a place', () => {
  const run = cli('--spray', 'Terra', '--json');
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout);
  assert.equal(out.name, 'Terra');
  assert.deepEqual(out.situations.map(s => s.label), ['Hot, sticky day', 'Mild day', 'Cold night']);
  assert.ok(out.situations[0].sprays[1] <= out.situations[2].sprays[0], 'fewer in the heat than the cold');
  const office = JSON.parse(cli('--spray', 'Shiyaaka', '--occasion', 'office', '--json').stdout);
  assert.ok(office.situations.every(s => s.sprays[1] <= 2));
  const there = JSON.parse(cli('--spray', 'Sauvage', '--loc', '40.7,-74', '--slot', 'night', '--json').stdout);
  assert.equal(there.situations.length, 1);
  assert.equal(there.situations[0].slot, 'night');
  assert.doesNotMatch(cli('--spray', 'Sauvage').stdout, /°/, 'no temperatures without a place');
});

test('the specific occasions rank, plan, spray and describe as the broad ones do, by any of their names', async () => {
  const specific = OCCASIONS.filter(o => o.specific);
  const runs = await Promise.all(specific.map(o => run('--loc', '40.7,-74', '--occasion', o.id, '--json')));
  for (const [i, o] of specific.entries()) {
    assert.equal(runs[i].status, 0, `${o.id}: ${runs[i].stderr}`);
    const out = JSON.parse(runs[i].stdout), [slot] = out.slots;
    assert.deepEqual([out.occasion, out.slots.length, slot.slot], [o.id, 1, o.slot], 'its own slot’s next window');
    assert.equal(slot.ranked.length, fragrances.length);
    assert.match(slot.pick.spray.text, /^\d/);
    assert.match(slot.pick.smells, /^[A-Z].*\.$/);
    assert.doesNotMatch(JSON.stringify(slot.pick.reasons), /\d\s?°/);
  }
  // A calendar's words find them, and say what the pick is for.
  const [party, trip, bed, week, words, pairs] = await Promise.all([
    run('--loc', '40.7,-74', '--occasion', 'Holiday party'),
    run('--spray', 'Sauvage', '--occasion', 'road trip', '--json'),
    run('--loc', '40.7,-74', '--occasion', 'sleep', '--json'),
    run('--loc', '40.7,-74', '--week', '--events', `${dayISO(2)} job interview; ${dayISO(3)} night wedding; ${dayISO(4)} night in`, '--json'),
    run('--describe', 'Cedrus Blanc', '--occasion', 'flight'),
    run('--layer', 'all', '--occasion', 'wedding', '--top', '2', '--json'),
  ]);
  assert.match(party.stdout, /occasion: Festive\n/);
  assert.match(party.stdout, /suits? the holidays/);
  assert.ok(JSON.parse(trip.stdout).situations.every(x => x.sprays[1] === 1 && /Close seats for hours: one is plenty/.test(x.text)), trip.stdout);
  // Bedtime weighs night votes out again, so its reasons never credit or blame them.
  const { ranked } = JSON.parse(bed.stdout).slots[0];
  assert.doesNotMatch(JSON.stringify(ranked.map(r => r.reasons)), /Better in daylight|Built for nighttime|A night scent/);
  const planned = JSON.parse(week.stdout);
  assert.equal(week.status, 0, week.stderr);
  const events = planned.days.flatMap(d => d.picks).filter(pick => pick.occasion);
  assert.deepEqual(events.map(pick => [pick.slot, pick.occasion]), [['day', 'interview'], ['night', 'wedding'], ['night', 'cozy']]);
  assert.ok(events.every(pick => pick.spray.text && pick.reasons.length), 'each planned for its occasion');
  assert.match(planned.planLink, /day\+interview;.*night\+wedding;.*night\+cozy$/);
  assert.match(words.stdout, /· for a flight\n/);
  assert.match(words.stdout, /For {5}Made for a flight/);
  const layered = JSON.parse(pairs.stdout);
  assert.equal(pairs.status, 0, pairs.stderr);
  assert.ok(JSON.stringify(layered).includes('for a wedding'), 'each pair says how it does at a wedding');
});

test('--journal applies the ratings and skin nudges it carries', () => {
  const first = JSON.parse(cli('--loc', '40.7,-74', '--json', '--slot', 'day').stdout).slots[0];
  const runnerUp = fragrances.find(f => f.name === first.pick.runnerUp);
  const dir = mkdtempSync(join(tmpdir(), 'almanac-'));
  const file = join(dir, 'journal.json');
  writeFileSync(file, JSON.stringify({ app: 'scentcast-journal', history: [], skin: { [runnerUp.id]: { rating: 5, longevity: 0, sillage: 0 } } }));
  const after = JSON.parse(cli('--loc', '40.7,-74', '--json', '--slot', 'day', '--journal', file).stdout).slots[0];
  assert.ok(after.ranked.find(r => r.name === runnerUp.name).reasons.includes('+ You rate it 5★'));
});

test('--doubles names pairs that wear as one, or the closest pair', () => {
  const run = cli('--doubles', '--json');
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout);
  assert.deepEqual(out.doubles, [], 'nothing in David’s wardrobe doubles another');
  assert.ok(out.closest.alike > 50 && out.closest.alike < 85, `closest ${out.closest.a} and ${out.closest.b}`);
  assert.match(cli('--doubles').stdout, /^No doubles in \d+ bottles: every one smells its own way\.\nClosest pair: .+ and .+, \d+% alike \(/);
});

test('a pick names the bottles that suit its window just as well, each with how it differs, never one worn lately', async t => {
  // A November evening at the place: which windows are toss-ups turns with
  // the season (in May the synthetic night has no equal).
  t.after(pinCLI('2026-11-09T22:00:00Z'));
  const [single, text, plan, week, date] = await Promise.all([
    run('--loc', '40.7,-74', '--json', '--slot', 'night'),
    run('--loc', '40.7,-74', '--slot', 'night'),
    run('--loc', '40.7,-74', '--json'),
    run('--loc', '40.7,-74', '--json', '--week'),
    run('--loc', '40.7,-74', '--json', '--date', '2026-11-11', '--slot', 'day'),
  ]);
  const night = JSON.parse(single.stdout).slots[0];
  assert.equal(night.window.date, '2026-11-09', 'the pinned evening');
  assert.ok(night.pick.ties.length, 'the synthetic night is a toss-up');
  for (const t of night.pick.ties) {
    assert.notEqual(t.name, night.pick.name);
    assert.ok(Math.abs(t.score - night.pick.score) < 0.02, `${t.name} within a point of the match`);
    assert.ok(Array.isArray(t.tags) && t.tags.length <= 2 && t.brand);
  }
  // The text offers them on the pick's line: "…, or Liam (fresher, vanilla)".
  const first = night.pick.ties[0];
  assert.ok(text.stdout.includes(`), or ${first.name}${first.tags.length ? ` (${first.tags.join(', ')})` : ''}`), text.stdout);
  // A plan's picks carry them too, never the next window's pick.
  const slots = JSON.parse(plan.stdout).slots;
  for (const [i, s] of slots.entries()) {
    assert.ok(Array.isArray(s.pick.ties));
    for (const other of slots.filter((_, j) => j !== i)) assert.ok(!s.pick.ties.some(t => t.name === other.pick.name), `${s.slot} doesn’t offer ${other.pick.name}`);
  }
  assert.ok(JSON.parse(week.stdout).days.every(d => d.picks.every(p => Array.isArray(p.ties))));
  assert.ok(Array.isArray(JSON.parse(date.stdout).slots[0].pick.ties));
  // A tie is an equal choice, not the runner-up: that's the next bottle after them.
  const picks = [night.pick, ...slots.map(s => s.pick), ...JSON.parse(week.stdout).days.flatMap(d => d.picks)];
  assert.ok(picks.some(p => p.ties.length), 'some window has ties');
  for (const p of picks) {
    assert.ok(p.runnerUp && p.runnerUp !== p.name);
    assert.ok(!p.ties.some(t => t.name === p.runnerUp), `${p.name}: runner-up ${p.runnerUp} is a tie`);
  }
  // Worn last night, it isn't offered tonight.
  const worn = fragrances.find(f => f.name === first.name);
  const dir = mkdtempSync(join(tmpdir(), 'almanac-'));
  const file = join(dir, 'journal.json');
  writeFileSync(file, JSON.stringify({ app: 'scentcast-journal', history: [{ id: String(worn.id), date: new Date(Date.parse(`${night.window.date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10), slot: 'night' }] }));
  const after = JSON.parse(cli('--loc', '40.7,-74', '--json', '--slot', 'night', '--journal', file).stdout).slots[0];
  assert.ok(!after.pick.ties.some(t => t.name === worn.name));
});

test('a runner-up is never one the plan saves for a later event, nor one he rates 2★ or lower, as a tie never is', async () => {
  const event = dayISO(3);
  // Three bottles switched on, Supremacy rated 1★: second by day, but no runner-up.
  const three = ['Supremacy Collector\'s Edition Pour Homme', 'Détour Noir', 'Aristo'].map(n => fragrances.find(f => f.name === n));
  const token = journalToken([], fragrances.filter(f => !three.includes(f)).map(f => String(f.id)), { [three[0].id]: { rating: 1 } }, { todayISO: dayISO(0) });
  const [week, rated] = await Promise.all([
    run('--loc', '40.7,-74', '--json', '--week', '--events', `${event} day casual`),
    run('--loc', '40.7,-74', '--json', '--date', dayISO(2), '--slot', 'day', '--journal', token),
  ]);
  const picks = JSON.parse(week.stdout).days.flatMap(d => d.picks.map(p => ({ ...p, date: d.date })));
  const saved = picks.find(p => p.occasion === 'casual').name;
  const before = picks.filter(p => p.date < event);
  assert.ok(before.length >= 2);
  for (const p of before) assert.notEqual(p.runnerUp, saved, `${p.date} ${p.slot}: ${saved} is saved for the casual day`);
  const day = JSON.parse(rated.stdout).slots[0];
  assert.equal(day.ranked[1].name, three[0].name);
  assert.ok(day.ranked[1].reasons.includes('- You rate it 1★'));
  assert.deepEqual([day.pick.name, day.pick.ties, day.pick.runnerUp], ['Aristo', [], 'Détour Noir']);
});
