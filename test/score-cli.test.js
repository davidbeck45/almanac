// The wardrobe's score in the terminal (scripts/recommend.mjs --score). Each
// run is a process of its own, so they run side by side, and this file
// apart from score.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { journalToken, shiftISO } from '../src/history.js';
import { PARTS } from '../src/score.js';
import { pinCLI } from './at.mjs';

const script = fileURLToPath(new URL('../scripts/recommend.mjs', import.meta.url));
const cli = (...args) => new Promise(resolve => {
  execFile(process.execPath, [script, ...args], { encoding: 'utf8' }, (err, stdout, stderr) => resolve({ status: err ? err.code ?? 1 : 0, stdout, stderr }));
});
const wardrobe = JSON.parse(readFileSync(new URL('../data/collection.json', import.meta.url))).fragrances.map(f => ({ ...f, id: String(f.id) }));

test('--score gives the number, how it stands, each part with its weakest spot, and what would raise it', async () => {
  const [text, json, never, demo, both] = await Promise.all([
    cli('--score'),
    cli('--score', '--json'),
    cli('--score', '--uses', 'office=never,formal=often', '--no-value'),
    cli('--score', '--demo', '--exclude', 'Cream Velvet'),
    cli('--score', '--value', '--no-value'),
  ]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, new RegExp(`^${wardrobe.length} bottles · climate: the ten temperate cities \\(default\\) · prefer great value: on`));
  assert.match(text.stdout, /\nWardrobe score: \d+ of 100 · (Excellent|Strong)\nCovers more than 99% of \d+-bottle wardrobes picked from what Fragrantica members own\.\n/);
  // A line a part, its score and word, then what it read and its weakest spot.
  for (const id of ['Weather', 'Occasions', 'Depth', 'Range']) assert.match(text.stdout, new RegExp(`\\n {2}${id} +\\d+ {2}(Excellent|Strong|Good|Fair|Thin)\\n {4}[A-Z][^\\n]+\\.\\n`), id);
  assert.match(text.stdout, /\n {2}Occasions +\d+ {2}\w+\n {4}A strong pick for every occasion you dress for\. Weakest for [A-Z][\w ]+ on \w+ (days|nights): your best is [^\n]+\n {4}[^\n]+ would lift it to \d+%\.\n/);
  assert.match(text.stdout, /\n {2}Rotation +—\n {4}Not scored without the journal: send the app's Copy for Claude \(Wardrobe › Worn\) with --journal\.\n/);
  assert.match(text.stdout, /\nTo raise it: .+ would take it to \d+\. --gaps says what each fills\.\nFrom Le Decanteur's Fragrantica dataset \(CC BY-NC-SA 4\.0\)\.\n$/);
  assert.doesNotMatch(text.stdout, /\d\s?°|undefined|NaN/);

  assert.equal(json.status, 0, json.stderr);
  const out = JSON.parse(json.stdout);
  assert.deepEqual(out.parts.map(p => p.id), PARTS.map(p => p.id));
  assert.ok(out.total >= 85 && out.total <= 100 && out.word && out.standing.beats > 0.9 && out.after.total > out.total);
  assert.deepEqual([out.owned, out.bottles, out.journal, out.preferValue], [wardrobe.length, wardrobe.length, false, true]);
  assert.ok(!('lift' in out), 'what totals it again stays in');
  assert.match(text.stdout, new RegExp(`Wardrobe score: ${out.total} of 100 · ${out.word}\\n`), 'the text and the JSON agree');
  for (const p of out.parts.slice(0, 4)) assert.match(text.stdout, new RegExp(`\\n {2}${p.label} +${p.score} {2}${p.word}\\n`), p.label);

  // "How you wear" moves it as it moves the gap finder, and the value setting moves what would raise it.
  assert.equal(never.status, 0, never.stderr);
  assert.match(never.stdout, /How you wear: Daily \d+%.*Office 0%/);
  assert.doesNotMatch(never.stdout, /Office on/);
  assert.match(never.stdout, /prefer great value: off/);
  // The wardrobe's flags apply: the demo's defaults and a bottle named are left out.
  assert.equal(demo.status, 0, demo.stderr);
  assert.match(demo.stdout, new RegExp(`^${wardrobe.length - 2} bottles · `));
  assert.match(both.stderr, /not both/);
});

test('--score with the journal scores Rotation from its wears', async t => {
  // The token's date and the CLI's are one day, whatever the zone and the day
  // the suite runs: noon there, read in the zone the CLI runs in (no Z: at
  // noon UTC it's already the next day in Auckland).
  const today = '2026-11-30';
  t.after(pinCLI(`${today}T12:00`));
  const history = Array.from({ length: 40 }, (_, d) => ({ id: wardrobe[d % 12].id, date: shiftISO(today, -d), slot: 'night', occasion: 'daily' }));
  const token = journalToken(history, [], { [wardrobe[0].id]: { rating: 5 } }, { todayISO: today });
  const [text, json] = await Promise.all([cli('--score', '--journal', token), cli('--score', '--journal', token, '--json')]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, new RegExp(`\\n {2}Rotation +\\d+ {2}\\w+\\n {4}You wore 12 of your ${wardrobe.length} bottles in the \\d+ days since your first logged wear; a wear a day of Now’s picks would wear about \\d+\\. \\d+ haven’t been worn since the journal began, .+ among them\\.\\n {4}Gathering dust says when each would suit this week\\.\\n`));
  const out = JSON.parse(json.stdout), rotation = out.parts.find(p => p.id === 'rotation');
  assert.ok(rotation.score > 0 && rotation.score < 100, `rotation ${rotation.score}`);
  assert.equal(out.journal.recent, 10, 'the journal’s freshness, as plans carry it');
  assert.equal(out.parts.filter(p => p.score != null).length, 5);
});
