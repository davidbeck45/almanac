---
name: buy-advice
description: Fragrance buying advice for David's wardrobe, answered with scripts/recommend.mjs. Use whenever he's shopping: what to buy or what's missing ("I need a formal winter scent"), whether a bottle is worth it, more of a style he likes ("more skin scents"), more like a bottle, bottles with given notes ("iris and leather for winter nights"), dupes ("cheaper alternative to X", "does X smell like Y"), what's new and popular ("what's trending", "any new releases worth it"), and what each bottle he owns is for before he sells or swaps one ("what could I sell", "which bottles don't I need").
---

# Buy advice

Every bottle, number and verdict in the reply comes from `node scripts/recommend.mjs` output. The CLI knows what David owns, which of his bottles are clones of what, his hidden bottles and the crowd's votes; memory of perfumes gets clone links, ratings and concentrations wrong, and it can't know his wardrobe. When the tool has nothing, say that.

Run from the repo root. The flags are documented in CLAUDE.md's "Gap finder and buy check" and "Discover" sections; this skill is the order to use them in.

## 1. Pick the command

| He asks | Run |
|---|---|
| "What should I buy", "what am I missing", "fill the gaps" | `--gaps` |
| "I have lots of X, I need a Y for Z" (a use and a weather) | `--gaps --uses "<use>=often" --json`, then step 3's "Need a Y" chain |
| "Is X a good buy", "should I get X", "is X worth it" | `--check "X" --json` |
| "I like skin / clean / intimate scents, more of those" | `--style "skin,clean,intimate"`; `--all` when every style must hold at once |
| "More like Liquid Brun" | `--more-like "Liquid Brun"` (several, comma separated; `favorites` with `--journal`) |
| "Something with iris and leather for winter nights" | `--notes "iris leather" --season winter --slot night` |
| "Dupes of X", "a cheaper X" | `--dupes "X"` |
| "Does X smell like Y" | `--dupes "X"`, then step 3's "Smells like" chain |
| "What's trending", "what's new", "any new releases worth it" | `--trending` (the last two years' releases by recent popularity; never one he owns), then `--check` the ones you'd name |
| "What could I sell", "which bottles don't I need", "what is X for" | `--roles` (with `--city` and `--uses` as for `--gaps`) |

Names take part of a name in any case, with or without accents; add the brand when a name is common. `--check` also takes a Fragrantica id (the number ending its URL) as `id:<number>`, which is exact: a bare number is a name first when a well-voted bottle has it (CLAUDE.md's "Gap finder and buy check"). Uses are `casual, office, date, nightout, formal, outdoors, cozy` at `never`, `sometimes` or `often`.

## 2. Set who's asking

These change the answer, so settle them before running. A flag the command doesn't read stops it with a sentence saying what to do instead ("--occasion doesn't apply to --gaps; say how often you dress for it with --uses …"): do that, rather than dropping the flag.

- **Wardrobe.** His is the default; `--demo` only when he asks what a first-time visitor would see.
- **Switched-off bottles.** Pass the ones he mentions with `--exclude "Name,Name"`.
- **Journal.** When he pastes the app's Copy for Claude (a token starting `scj1.`) or sends his export (`almanac-journal-<date>.json`), add `--journal <token or file>` to every command: it carries his stars, switched-off bottles and the occasions he wears.
- **How he wears.** When he names an occasion, or the answer hinges on one, pass `--uses` (to `--check` too): Formal and Date Night settle most of `--gaps`' list. Ask when you can't tell.
- **Climate.** Pass `--city "<city>"` to `--gaps` and `--check` when he gives a place (the lists don't read the weather: use `--season` and `--slot`). `climate` in the JSON (in `--gaps`' text, its first line) names the climate the answer is for; when it isn't his place (Open-Meteo's archive failed, and stderr says "using the default climate"), tell him.
- **Value.** Keep "Prefer great value" on: he buys clones. `--no-value` when he says money's no object or asks for designer or niche picks.
- **Taste.** `--check` judges against his liked styles; add `--style "<styles>"` when he names others.
- **Lean and mists.** `--lean masculine|unisex|feminine` (the lists only) when he asks for one; `--mists` when he asks for body mists.
- **Filters** for `--style`, `--more-like`, `--notes` and `--trending`: `--season` and `--slot` as he asks; `--min-value 3.8` for value picks only; `--min-rating 4.2` for crowd favorites, or lower to let in a classic. `--top N` sets how many (default 10; `--gaps` 5).

## 3. Chain commands

A list says what a bottle is like; `--check` says whether it earns a place in his wardrobe. Check the two or three you're about to recommend from any list (ids come from `--json`):

```bash
ids=$(node scripts/recommend.mjs --style "vanilla,powdery" --all --min-value 3.8 --top 4 --json | jq -r '.results[].id')
for id in $ids; do node scripts/recommend.mjs --check "id:$id" --json | jq -r '"\(.name): \(.verdict), value \(.value // "unknown"). \(.reasons[0])"'; done
```

- **Widen a gap.** `--gaps` gives the best picks for its gaps and stops there ("Nothing else would fill these gaps by enough" is an answer). For more options for one gap: `--styles "<a pick>"` (plural: one bottle's style scores) shows the pick's styles, `--style "<those>"` (with `--season` or `--slot` matching the gap) lists more, and `--check` keeps the ones whose verdict is Strong fit or Good with that gap in `fills`.
- **Need a Y.** For "I need a formal cold-weather bottle", read that use's cells and the gaps:

  ```bash
  node scripts/recommend.mjs --gaps --uses "formal=often" --json | jq -c '.climate, (.coverage[] | select(.use == "formal") | {cell, status, text}), (.gaps[] | {title, status})'
  ```

  Cells are `<use>:<day|night>:<band>`; "cold weather" or winter means the cold and cool bands, "summer" or hot weather the warm and hot ones, by day and by night unless he names one. `plenty` or `covered` means he already has it, and its `text` names the bottle that leads. Say so, then name what is actually short (the `gaps` lines). If he still wants one, `--more-like "<the leader>"` with `--season`/`--slot`, then `--check` each: Covered means it adds nothing he lacks.
- **Smells like.** `--dupes "X"` lists X's original, cheaper look-alikes and the bottles voters link it with, each with how alike they are and, when X's page has the votes, "N say it smells like it, M not". Find Y there; else run `--dupes "Y"` and look for X. If neither lists the other, voters don't link them: say that, and give the compare page (step 5; ids from `--check "<name>" --json`) for how alike they read.
- **What it's like to wear.** `--describe "<pick>"` adds how it opens and dries down, how far it carries and the occasions and seasons it's for ("Made for the office or formal wear, at its best in fall"), for any bottle in the dataset; use it when he asks what a pick smells like or what he'd wear it for.
- **A cheaper one.** For any pick, `--dupes "<pick>"` gives cheaper look-alikes; `--gaps` and `--check` already give a `twin` when voters name one. For a wider net than the votes, `--more-like "<pick>" --min-value 3.8`.

## 4. Read the output

Text output is enough for `--gaps`, `--check` and the lists, and shows a list pick's medium or high risk; use `--json` for ids, risk reasons and loops (a check is 2 to 5 KB). `--check`'s text gives the verdict, its reasons, what it fills, the owned bottle it's closest to (`Linked:` when voters tie it to one, which needn't be the nearest by notes), its risk, twin and value.

`--check` verdicts:

| Verdict | Means | Say |
|---|---|---|
| Redundant | He owns it, its original, a twin, or something 80%+ alike | Don't buy; name what he owns |
| Risky | High blind-buy risk, voters rate it under 3.8, or a style he likes with a warning that counts double (`risk.major`: not a safe blind buy, divisive; its text says "Risk: medium, with a warning that counts double") | Sample first; give the reason |
| Covered | Nothing it adds matters, and it isn't a liked style he's thin on | Not needed; name who covers it |
| Strong fit | Fills his listed gaps a lot, at the pool's usual quality or better, low risk | Recommend |
| Good | Fills something, or is more of a style he likes and owns under 3 of | A fair buy; say which reason |

Verdicts ignore "Prefer great value". When `value` is under 3.8, say so beside the verdict and look for a cheaper one (step 3); null means nobody has voted on it (`quality.value` reads the pool's median then, so don't quote it).

Fields worth reading:

- `--gaps`: `gaps[]` (`title`, `status`: gap, then thin, then room to grow; `text`), `strengths[].text`, `coverage[]` per use × day or night × weather band (`status`: plenty, covered, room, thin, gap, off), and `picks[]`: `rating`, `ratingVotes`, `quality.value`, `fills[]` (`title`, `from` → `to`, `beats.name`), `nearest` (closest owned; `via` when it's an owned dupe's original), `twin.text`, `risk`, `smells`.
- `--roles`: `bottles[]` grouped by `role` (workhorse, specialist, backup, bench), each with `leadShare` (the share of what he wears it's his best for), `mixShare` (within reach of the best), `leads[]` and `mix[]` (`title`, `weight`, `next.name`), `closest` and `text`; `out[]` lists bottles that cover nothing (rated 2★ or lower, switched off). For "what could I sell", name the bench and the first backups (they're listed least called for first) with each one's `text`, and for "what is X for" its own entry. A role reads fit, not what he enjoys or what a bottle is worth: say so, and never tell him to sell a bottle he loves.
- `--check`: `verdict`, `reasons[]`, `smells` (what it smells like, a sentence; `Smells:` in the text), `fills[]`, `overlap` (the owned bottle it's closest to, or with `link` the one voters tie it to; `via` when it's an owned dupe's original), `risk`, `twin`, `value`.
- `--style`, `--more-like`, `--notes`, `--trending`: `results[]` with `rating`, `votes`, `value`, `styles`, `popularity` (`--trending` only: its percentile for recent popularity, 90 to 100; `since` is the first release year counted), `wearsClose`, `leansOnly` (under `--all`, the chosen styles a pick only leans toward; the text says how many are all of them), `smellsLike` (what a clone copies, with votes), `closestOwned` (`through` an owned dupe's original; `shares`), `risk`, `cheaperTwin`, `why`, `smells`.
- `--dupes`: `original` (`built: true` is the original of a dupe he owns; otherwise "going by the votes"), `cheaper[]` (`why: "notes"`: alike by notes, no votes; `notesDiffer`: voted alike but the notes differ), `siblings[]`, `smellsLikeVotes` [yes, no], `owned`, `mist`.
- `risk.level`: low, medium (a reason to mention), high (sample first) or unknown (no crowd data yet).

Stderr matters: "matches N bottles (…); using the most voted" (confirm the brand or pass `id:<number>`), `Reading "1881" as a name (…); give id:1881 for …` (pass `id:1881` if he meant that bottle; with no such clause, no bottle has the id), "Reading X as Y" (a typo it fixed), "Few bottles list X; did you mean Y?" (run again with Y), "--exclude ... matches no bottle".

## 5. Reply

- Lead with the answer in one line: the verdict, or the two or three gaps that matter, saying "room to grow" when that's all the report finds ("nothing's missing; the office on cold days has the most room to grow").
- Then two to four bottles in the tool's order, each with what it smells like (the line under it in the text, `smells` in the JSON: "Powdery, floral and woody. Leads with Tuscan iris and sandalwood…"; say it in a few words of your own, from that line only), why (what it fills, or the style, from the output) and one caveat: value score, blind-buy risk and its reason, a body mist, "a clone of X" (from `smellsLike`), or few votes.
- For a `--check`, relay the verdict and its reasons, then add what the numbers can't know: price, and whether he likes the notes.
- Name the closest bottle he already owns for each, and when it's Covered or Redundant, say plainly that he has it covered.
- Lead with value picks and name a cheaper twin when the output has one: David buys clones.
- The data has no prices. "Value" is voters' value for money (1–5); say so if he asks about price.
- The suggestion pool doesn't say where a bottle is sold (CLAUDE.md's "Discover"); mention it when he wants something from a US store.
- Credit Le Decanteur's Fragrantica dataset (CC BY-NC-SA 4.0) once, as the output's last line does.
- Offer the app for a closer look: `https://davidbeck45.github.io/almanac/#/bottle/<id>`, `#/compare/<id>,<id>`, `#/discover?styles=skin,clean,intimate`, `#/discover?q=iris%20leather` or `#/discover?tab=trending`.

The shape, from a `--gaps` run of December 2026 (the bottles and figures change as the data does: quote the run, not this):

> Nothing's missing: you're covered everywhere, with the most room to grow for the office on cold days, Date Night on warm nights, a night in on mild nights and formal cool nights.
> 1. **Kayaan Classic** (Al Wataniah, 4.5★ from 1,746 votes, value 4.4, low risk): an iris that lasts and keeps close, for the office in the cold (82% against Détour Noir's 79%) and formal cool nights (90% against Sticky Fingers' 87%). Closest you own is Meant To Be Seen (59% alike, iris and powder).
> 2. **Zenith** (Riiffs, 4.5★ from 1,055 votes, value 4.1, low risk): your best date-night bottle on warm nights, 83% against Supremacy Collector's Edition Pour Homme's 77%. Closest you own is Cream Velvet (63% alike, vanilla and powdery), so it's your lane, not a copy.
> 3. **Infinity For Men** (Armaf, 4.6★ from 613 votes, value 4.1, low risk): for casual mild nights (80% against Sauvage's 78%) and hot nights (81% against Jake's 79%). Closest is Absolu Aventus, the original of your Supremacy (60% alike), so it's near your lane.
> 4. **Vanilla Musk** (Sand + Fog, 4.3★ from 416 votes, value 4.4, low risk): a vanilla musk that keeps close, for a night in on mild nights, 84% against Cream Velvet's 80%. It's 73% alike to Cream Velvet, so it's the same lane worn softer, not a new direction.
>
> Nothing else would fill these gaps by enough. (Le Decanteur's Fragrantica dataset)
