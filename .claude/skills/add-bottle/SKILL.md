---
name: add-bottle
description: Add a bottle to David's wardrobe (data/collection.jsonl), refresh one, or add one for a friend's list (data/catalog.jsonl) or as a dupe's original, then bring every figure pinned on the wardrobe back in line. Use when he says he bought, got or wants a bottle added to his collection, or a bottle's votes need refreshing.
---

# Add a bottle

A new bottle changes what every pinned figure says about the wardrobe, so the job isn't done when the line is in: it's done when the suite, the date matrix and CLAUDE.md's figures agree with the new wardrobe again. The reasoning behind each step is in CLAUDE.md's "Collection data", "Fragrantica dataset", "Engine" and "The notes library" sections; this is the order to do it in.

## 1. Get its line

- **In the Fragrantica dataset** (most bottles): find its id with `python3 scripts/decant.py similar "<name brand>"`, then `python3 scripts/decant.py add collection <id>` (use `catalog` for a friend's bottle, `originals` for a dupe's original). It appends or replaces the line. No browser.
- **Newer than the dataset**: open its page with Claude in Chrome (David is logged in), run `scripts/fragrantica-extract.js` on the rendered page with the javascript tool, and append or replace that one JSON line in `data/collection.jsonl`. CLAUDE.md's Fragrantica gotchas apply (Cloudflare's check: ask David to click it).
- Any accord the line has that `src/accords.js` lacks needs a row there and a `FAMILY_ALIAS` in `src/layering.js`; `test/accords.test.js` names them.
- Any note no material names reads by its family alone, and counts for nothing in how the bottle layers: `test/notes.test.js` and `test/layering.test.js` name the ones that matter, and CLAUDE.md's "The notes library" says how to add one.

## 2. Its dupe and original

- If it's a dupe, find its original: `python3 scripts/decant.py similar <id>` lists the smells-like votes, and the top bottle from another brand released no later is nearly always it. When its list holds only fellow clones, run `similar` on one of them or read the reviews. **Ask David when the votes are split.**
- Pair them in `data/dupes.json` (dupe slug → original slug), add the original with `decant.py add originals <id>`, and run `python3 scripts/decant.py dupes`, which checks every pair against the votes.

## 3. Its Parfumo line

- `python3 scripts/parfumo.py --search "<name brand>"`, check the match (brand slugs, names and concentrations differ), then `python3 scripts/parfumo.py --add <fragrantica id> <path>`. Do the original's too: its votes hold most of the layering lists.
- Parfumo's Cloudflare can refuse every page for an hour or more (HTTP 403). The script saves after each bottle and prints the command that resumes. A bottle with no Parfumo page reads its longevity and sillage from Fragrantica's votes alone; say so in the commit.

## 4. Build and fit

Before anything else, save the backtest: `node scripts/backtest.mjs --gaps --save "$S/before.json"` (S: the session scratchpad). Then:

```bash
python3 scripts/decant.py extras
npm run build:data
npm run fit                 # accord weights; a weight moves only past its band
node scripts/fit-layering.mjs   # the layering fit still at 71% and rho 0.1 or better
npm test
node scripts/backtest.mjs --gaps --against "$S/before.json"
```

Give the bottle a range in `scripts/backtest.mjs`'s `CONSENSUS` (what a collector would say its comfortable feels-like span is).

## 5. The round of pinned figures

Expect failures. For each, check it's the bottle's doing (or the accord refit's) before changing the expectation: a figure that moved for no reason the bottle explains is a bug.

| What | Where it's pinned | What to compare |
|---|---|---|
| The gap finder's answer | `test/gaps.test.js`, `test/gaps-cli.test.js`, CLAUDE.md's "Gap finder and buy check" figures paragraph, `.claude/skills/buy-advice/SKILL.md`'s sample reply | `node scripts/recommend.mjs --gaps` before and after: cells, picks, strengths |
| The roles | `test/roles.test.js`, the paragraph under `--roles` | `--roles` before and after |
| The score | `test/score.test.js` (ranges), `test/score-cli.test.js`, the paragraph closing CLAUDE.md's "The wardrobe's score" | `--score` before and after |
| Insights and the Wishlist | `test/wardrobe-screens.test.js` | the report's picks and titles |
| Near ties a refit tipped | `test/nudge.test.js`, `test/contrast.test.js`, `test/engine.test.js`, `test/pack.test.js` | which two bottles swapped, and by how much |
| The backtest's figures | the figures paragraph in CLAUDE.md's "Checking picks against real wears" | `--against`'s summary |
| Layering | `test/layering.test.js`, `test/layering-fit.test.js`, `test/blend.test.js` | the fit's two numbers, voted pairs |

Write each changed figure in CLAUDE.md as what it is now, with the bottle that moved it named once; don't narrate every earlier value.

## Done

- `npm test` passes and `npm run test:dates` passes (a rerun of a timing test on its own is fine).
- CLAUDE.md's figures paragraphs say what the code now says.
- Nothing committed: tell David what moved and why, and wait for his go-ahead (the `publish` skill).
