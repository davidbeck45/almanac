// Wear › Layer: the wardrobe's best pairs for the window Now shows (or, for
// an occasion, the next window of its own slot), or one bottle's best
// partners, asked for a feel when there is one (fresher, darker), each with
// what the blend smells like and is for (src/blend.js) and the two note by
// note (src/views/pair-depth.js); and any two bottles tried against each
// other, wherever they'd rank, with more of one or the other. What's chosen
// lives in the URL (#/wear/layer?with=<id>&for=date&feel=fresh&try=<id>,<id>&more=<id>),
// so Back, a reload and a link keep it. Two that a link names (?pair=<id>,<id>:
// from a note's page, Compare, Worn) are what whoever follows it came for, so
// they stand first, over the list. Without a forecast the pairs are for any
// weather, and say so: which bottles go together doesn't wait on the sky.
import { bestPairs, blendPicks, checkPair, canLean, smellOf, listedWord, verdictWord, FEELS, feelById } from '../../blend.js';
import { OCCASIONS, occasionById } from '../../occasions.js';
import { routeHash } from '../../app/router.js';
import { setPageQuery } from '../../app/page-query.js';
import { esc, cap, plural, deg, feelWords, windowRange } from '../../ui.js';
import { icon, img, sectionHead, pairBodyHTML, slotIcon, wxIconFor } from '../../ui/components.js';
import { state, rankedFragrances, nowSlot, todaySlots, nowHour, canWear } from '../../app/state.js';
import { toggleWear, wearStamp, wornIn, wearSettled, loadHistory, partnerOf } from '../../history.js';
import { pairDepthHTML } from '../pair-depth.js';

/** How many pairs the pane lists. */
export const PAIRS_SHOWN = 6;
// A list this long works its pairs out (n² of them) after the pane paints.
const INLINE_BOTTLES = 40;

// ---------- What's asked ----------

/**
 * The route's choices: { base: the id of the bottle to start with, or '',
 * occasion and feel (a FEELS entry), or null, pair: [id, id] (either may be
 * ''), named: whether a link named the two (`pair`), who come first then, or
 * they were picked in Try any two (`try`), more: the id of the one of them to
 * go heavier on, or '' }.
 */
export function layerQuery(route) {
  const q = route?.query ?? {}, named = Boolean(q.pair), [a = '', b = ''] = String(q.pair || q.try || '').split(',');
  return { base: q.with ?? '', occasion: occasionById(q.for) ?? null, feel: feelById(q.feel), pair: [a, b], named, more: q.more ?? '' };
}
// The other way round. Two named stay so with both taken off, or their card would leave from under the finger.
const paramsOf = ({ base = '', occasion = null, feel = null, pair = ['', ''], named, more = '' }) => ({
  with: base, for: occasion?.id ?? '', feel: feel?.id ?? '', [named === false ? 'try' : 'pair']: pair.some(Boolean) || named ? pair.join(',') : '', more,
});

/** The pane's hash for what layerQuery reads: any of them left out is none, and a pair is one a link names. */
export const layerHash = (asked = {}) => routeHash({ dest: 'wear', pane: 'layer', query: paramsOf(asked) });

// The window the pairs are for: the next one of an occasion's own slot (of
// the two Now plans: tonight's, or tomorrow's daytime once today's is over),
// else the one Now shows; null before the forecast.
function layerWindow(occasion) {
  if (!state.wx) return null;
  return (occasion && todaySlots().find(p => p.win.slot === occasion.slot)?.win) ?? nowSlot()?.win ?? null;
}

// ---------- Templates ----------

// "tonight", "today", "Tomorrow night": a window's name inside a sentence.
const inWords = win => win.label.replace(/^(Today|Tonight|Tomorrow)\b/, w => w.toLowerCase());

// "for a date tonight", "tonight", "for a date", '': what the pairs are asked for, at the end of a sentence.
const askedFor = (win, occasion) => [occasion && `for ${occasion.phrase}`, win && inWords(win)].filter(Boolean).join(' ');

/**
 * The pairs' heading: "Pairs for a date tonight", "Fresh pairs for today",
 * "Pairs for any weather"; from a bottle, "What goes with Cream Velvet
 * tonight", "What makes Cream Velvet fresher for a date tonight".
 */
export function pairsTitle(win, occasion = null, { base = null, feel = null } = {}) {
  const asked = askedFor(win, occasion);
  if (base) return `What ${feel ? `makes ${base.name} ${feel.more}` : `goes with ${base.name}`}${asked ? ` ${asked}` : ''}`;
  return `${feel ? `${cap(feel.id)} pairs` : 'Pairs'} ${occasion ? asked : `for ${asked || 'any weather'}`}`;
}

// One bottle of a pair: its photo and name open its page.
const bottleHTML = (f, ctx) => `<button class="pair-bottle" data-action="open" data-ctx="${esc(ctx ?? '')}" data-id="${esc(f.id)}">
    ${img(f)}<span><b>${esc(f.name)}</b><small>${esc(f.brand)}</small></span></button>`;

/** Whether a window's wear (the journal's entry, or null) is these two bottles layered, whichever went on first. */
export const wearingPair = (wear, a, b) => Boolean(wear) && partnerOf(wear) !== null
  && [wear.id, partnerOf(wear)].sort().join('\n') === [String(a), String(b)].sort().join('\n');

/**
 * A pair as a card: the bottle sprayed first, then the one on top, how well
 * they pair, the blend in words and, folded under it, the two note by note.
 * `pair`: blendPicks' (its `fragrance` the other bottle of `base`); `word`:
 * what the score reads as, for a pair asked about by name; `occasion`: the
 * one it was scored for; `open`: the notes drawn unfolded; `wear`: { win,
 * worn: the window's wear } where the window can still take one, for Wear
 * this pair (pressed while it's these two).
 */
export function pairCardHTML({ base, pair }, ctx, { word = '', occasion = null, open = false, wear = null } = {}) {
  const other = pair.fragrance, [first, second] = pair.first.id === base.id ? [base, other] : [other, base];
  const pct = Math.round(pair.score * 100);
  const on = wear ? wearingPair(wear.worn, first.id, second.id) : false;
  const button = wear ? `<div class="pair-actions"><button class="btn secondary compact wear-btn${on ? ' on' : ''}" data-action="layer-wear" data-first="${esc(first.id)}" data-second="${esc(second.id)}"
        data-date="${esc(wear.win.dateISO)}" data-slot="${esc(wear.win.slot)}" aria-pressed="${on}">${on ? icon.check : icon.spray}<span>${on ? 'Wearing' : 'Wear this pair'}<span class="visually-hidden">: ${esc(first.name)} with ${esc(second.name)}</span></span></button></div>` : '';
  return `<li class="pair">
      <div class="pair-head">
        ${bottleHTML(first, ctx)}<span class="pair-plus" aria-hidden="true">+</span>${bottleHTML(second, ctx)}
        <span class="pair-score"><b>${pct}%</b><span class="visually-hidden"> as a pair</span>${word ? `<small>${esc(word)}</small>` : ''}</span>
      </div>
      ${pairBodyHTML(pair)}
      ${pairDepthHTML(first, second, pair, { occasion, open })}
      ${button}
    </li>`;
}

// A choice over the pairs: its name, and a select of [value, label]s.
const choiceHTML = (field, label, options, chosen) => `<label class="choice"><span>${label}</span><span class="trip-select"><select data-field="${field}">${options
  .map(([value, name]) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>${icon.chevron}</span></label>`;

// What to start with, dress for and make of it. A bottle is made fresher; a
// pair of any two smells fresh.
const choicesHTML = (bottles, { base, occasion, feel }) => `<div class="choices">
    ${choiceHTML('layer-with', 'Start with', [['', 'Any bottle'], ...bottles.map(f => [f.id, f.name])], base?.id ?? '')}
    ${choiceHTML('layer-for', 'Dressing for', [['', 'Any occasion'], ...OCCASIONS.map(o => [o.id, o.label])], occasion?.id ?? '')}
    ${choiceHTML('layer-feel', base ? 'Make it' : 'Smelling', [['', 'Any feel'], ...FEELS.map(f => [f.id, cap(base ? f.more : f.id)])], feel?.id ?? '')}
  </div>`;

// A line over the pairs: what they are.
function introOf(count, { base, feel }) {
  if (count === 2) return 'Your two bottles worn together: the one that goes on first, then the one on top.';
  const others = `your other ${plural(count - 1, 'bottle')}`, order = 'The one named first goes on first.';
  if (base && feel) return `${cap(others)}, by how well they go with it and how much ${feel.more} they make it. ${order}`;
  if (base) return `Its best partners among ${others}. ${order}`;
  if (feel) return `Two of your ${plural(count, 'bottle')}, by how well they go together and how ${feel.id} they come out. ${order}`;
  return `Two of your ${plural(count, 'bottle')} worn together: the one that goes on first, then the one on top.`;
}

// And when there are none.
function noneOf(count, win, { base, occasion, feel }) {
  const asked = askedFor(win, occasion), end = `${asked ? ` ${asked}` : ''}.`;
  if (count < 2) return 'Layering takes two bottles: add another to see what goes with it.';
  if (base && feel) {
    return smellOf(base).feel.includes(feel.id) ? `${base.name} is ${feel.id} already, and nothing that goes with it takes it further${end}`
      : `Nothing of yours that goes with ${base.name} makes it ${feel.more}${end}`;
  }
  if (base) return `Nothing else of yours layers well with ${base.name}${end}`;
  return feel ? `No two of your bottles that go together come out ${feel.id}${end}` : `No two of your bottles layer well${end}`;
}

/** The pairs card in a line, for whoever doesn't see it change: "What goes with Cream Velvet tonight: 6, Liquid Brun first." */
export function pairsSaid(rows, { win = null, count = 0, ...asked } = {}) {
  if (!rows) return 'Finding your best pairs.';
  if (!rows.length) return noneOf(count, win, asked);
  const [{ base, pair }] = rows, first = asked.base ? pair.fragrance.name : `${base.name} with ${pair.fragrance.name}`;
  return `${pairsTitle(win, asked.occasion, asked)}: ${rows.length === 1 ? `only ${first}` : `${rows.length}, ${first} first`}.`;
}

/**
 * The pairs card. rows: bestPairs', or a bottle's blendPicks as rows
 * (undefined while they're worked out); `base` (its record), `occasion` and
 * `feel`: what was asked, over `bottles`, the ones to start with; `wear`:
 * pairCardHTML's, for Wear this pair.
 */
export function pairsHTML(rows, { win = null, base = null, occasion = null, feel = null, bottles = [], hour = -1, count = 0, wear = null } = {}) {
  const asked = { base, occasion, feel }, title = pairsTitle(win, occasion, asked);
  const weather = win ? [win.condition, `feels ${deg(win.feelsF)}`, ...feelWords(win)].join(', ') : '';
  const line = win
    ? `<p class="slot-line"><span class="slot-time">${esc(windowRange(win, hour))}</span><span class="slot-wx">${wxIconFor(win)}<span>${esc(weather)}</span></span></p>`
    : '<p class="slot-line"><span class="slot-wx"><span>No forecast yet, so these are for any weather.</span></span></p>';
  const head = `<header class="slot-head"><div class="slot-title">
      <h2 id="layer-title">${win ? slotIcon(win.slot) : icon.sparkle}<span>${esc(title)}</span></h2>${line}
    </div></header>`;
  let body;
  if (rows === undefined) {
    body = `<ol class="pairs" aria-busy="true"><span class="visually-hidden">Finding your best pairs</span>${'<li class="pair"><span class="sk sk-line w70"></span><span class="sk sk-line w40"></span><span class="sk sk-line w70"></span></li>'.repeat(3)}</ol>`;
  } else if (!rows.length) {
    body = `<p class="muted pairs-none">${esc(noneOf(count, win, asked))}</p>`;
  } else {
    const word = pair => listedWord(pair, occasion, Boolean(base || feel));
    body = `<ol class="pairs">${rows.map(row => pairCardHTML(row, win?.slot ?? '', { word: word(row.pair), occasion, wear })).join('')}</ol>`;
  }
  const intro = rows?.length === 0 ? '' : `<p class="pairs-intro">${esc(introOf(count, asked))}</p>`;
  return `<section class="card slot pairs-card" aria-labelledby="layer-title">${head}${count < 2 ? '' : choicesHTML(bottles, asked)}${intro}${body}</section>`;
}

// Under the two selects until there's a verdict.
const tryLine = ([a, b], busy) => (busy ? 'Working out what the two make…'
  : a || b ? 'Pick the other bottle to see what the two make.' : 'Any two of your bottles, whether or not they’d make the list.');

/** The two tried in a line (tryHTML's arguments): "Worth trying: Cream Velvet and Aristo, 55%.", with how much of each when one is gone heavier on. */
export function triedSaid(chosen, verdict, { busy = false, more = '' } = {}) {
  if (!verdict) return tryLine(chosen, busy);
  const { row: { base, pair }, occasion } = verdict;
  return `${verdictWord(pair, occasion)}: ${base.name} and ${pair.fragrance.name}, ${Math.round(pair.score * 100)}%.${more ? ` ${pair.blend.sprays.text}` : ''}`;
}

/**
 * "Try any two": two bottles to choose, and their verdict once both are, with
 * how much of each to go for. `verdict`: { row: { base, pair: checkPair's },
 * occasion } or null; `wear`: pairCardHTML's; `more`: the id of the one gone
 * heavier on, or ''; `busy`: both are chosen and a long list's pairs are still
 * being worked out (a verdict reads each bottle's pairing across the list);
 * `asked`: what they're for, as the pairs' heading says it ("for a date tonight").
 */
export function tryHTML(bottles, [a, b], verdict, ctx = '', wear = null, { busy = false, more = '', asked = '' } = {}) {
  const pair = verdict?.row.pair, word = verdict ? verdictWord(pair, verdict.occasion) : '';
  const select = (field, chosen, label, skip) => `<label class="trip-select"><span class="visually-hidden">${label}</span><select data-field="${field}">
      <option value="">${label}</option>
      ${bottles.filter(f => f.id !== skip).map(f => `<option value="${esc(f.id)}"${f.id === chosen ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}
    </select>${icon.chevron}</label>`;
  // Where the occasion takes one spray of each, there's nothing to lean.
  const lean = verdict && canLean(verdict.occasion)
    ? `<div class="pairs-lean">${choiceHTML('layer-more', 'How much of each', [['', 'As suggested'], ...[verdict.row.base, pair.fragrance].map(f => [f.id, `More ${f.name}`])], more)}</div>` : '';
  const said = verdict ? `${lean}<ol class="pairs">${pairCardHTML(verdict.row, ctx, { word, occasion: verdict.occasion, open: true, wear })}</ol>`
    : `<p class="muted pairs-none"${busy ? ' aria-busy="true"' : ''}>${tryLine([a, b], busy)}</p>`;
  return `<section class="card pairs-try" aria-labelledby="layer-try-title">
      ${sectionHead(`${icon.compare}Try any two`, `<p>What would these make together${asked ? ` ${esc(asked)}` : ''}?</p>`, { id: 'layer-try-title' })}
      <div class="pairs-pick">${select('layer-a', a, 'First bottle', b)}<span class="pair-plus" aria-hidden="true">+</span>${select('layer-b', b, 'Second bottle', a)}</div>
      ${said}
    </section>`;
}

// ---------- The pane ----------

// The page showing the pane, which stays there under a bottle's page and beside a docked one.
const here = () => (state.base?.dest === 'wear' && state.base.pane === 'layer' ? state.base : null);

// The last pairs worked out, for the same bottles, weather and choices. The
// window counts by what it holds: one planned for an occasion is a new
// object every draw (withEvents), and its pairs are the same.
let kept = { key: [], rows: undefined };
let working = false;
// What the last draw comes to in a line (pairsSaid's and triedSaid's), and
// which of the two a choice still has to say, once a long list's pairs are in.
let told = { pairs: '', tried: '', ready: true }, owed = '';
const weatherOf = win => (win ? [win.dateISO, win.slot, win.feelsF, win.dewF, win.humidity, win.category].join('|') : '');

function pairsFor(list, win, { base, occasion, feel }, app) {
  const key = [list, weatherOf(win), base, occasion, feel];
  if (key.every((k, i) => k === kept.key[i])) return kept.rows;
  const asked = { occasion, feel: feel?.id ?? null };
  const work = () => {
    kept = { key, rows: base ? blendPicks(base, list, PAIRS_SHOWN, win, asked).map(pair => ({ base, pair })) : bestPairs(list, PAIRS_SHOWN, win, asked) };
  };
  if (list.length <= INLINE_BOTTLES || !app) {
    work();
    return kept.rows;
  }
  // A long list: after the pane paints, then the pane draws again with them.
  if (!working) {
    working = true;
    setTimeout(() => {
      working = false;
      work();
      if (here()) {
        app.renderPage();
        if (owed) tell(app, owed);
      } else owed = '';
    });
  }
  return undefined;
}

// Says what a choice did, for whoever can't see the pane draw again.
function tell(app, which) {
  owed = told.ready ? '' : which;
  app.announce?.(told[which]);
}

// What's asked, with the bottle to start with as its record in the list (null for one it lacks).
const askedOf = (route, list) => {
  const query = layerQuery(route);
  return { ...query, base: list.find(f => f.id === query.base) ?? null };
};

/** The page's heading: the pairs' own, or for two a link named "Layering Liam and Cream Velvet tonight" (neither goes on first by it). */
export function layerHeading(route) {
  const list = rankedFragrances(), asked = askedOf(route, list), win = layerWindow(asked.occasion);
  const two = asked.named ? asked.pair.map(id => list.find(f => f.id === id)).filter(Boolean) : [];
  if (two.length < 2 || two[0] === two[1]) return pairsTitle(win, asked.occasion, asked);
  return [`Layering ${two[0].name} and ${two[1].name}`, askedFor(win, asked.occasion)].filter(Boolean).join(' ');
}

export function renderLayer(app, route) {
  const list = rankedFragrances(), asked = askedOf(route, list), { base, occasion, feel, named, more } = asked;
  const win = layerWindow(occasion), rows = pairsFor(list, win, asked, app);
  const byName = [...list].sort((x, y) => x.name.localeCompare(y.name));
  // The bottle started with is the first of the two to try, until another is.
  const [a, b] = (asked.pair.some(Boolean) ? asked.pair : [base?.id]).map(id => list.find(f => f.id === id) ?? null);
  // A verdict reads each bottle's pairing across the list (layerPicks), so on
  // a long list it waits for the pairs above, which work that out.
  const two = Boolean(a && b && a !== b), leaned = two && [a.id, b.id].includes(more) ? more : '';
  const verdict = two && rows !== undefined ? { row: { base: a, pair: checkPair(a, b, win, { occasion, collection: list, more: leaned || null }) }, occasion } : null;
  // A window still open takes the pair as its wear (the journal keeps both bottles).
  const wear = win && canWear(win) ? { win, worn: wornIn(state.history, win.dateISO, win.slot) } : null;
  const chosen = [a?.id ?? '', b?.id ?? ''], trying = { busy: two && !verdict, more: leaned, asked: askedFor(win, occasion) };
  told = { pairs: pairsSaid(rows, { win, base, occasion, feel, count: list.length }), tried: triedSaid(chosen, verdict, trying), ready: rows !== undefined };
  const pairs = pairsHTML(rows, { win, base, occasion, feel, bottles: byName, hour: state.wx ? nowHour() : -1, count: list.length, wear });
  const tried = list.length >= 2 ? tryHTML(byName, chosen, verdict, win?.slot ?? '', wear, trying) : '';
  return named ? tried + pairs : pairs + tried;
}

export const actions = {
  // Wear this pair: the bottle that goes on first is the window's wear, the
  // other rides with it (`with`), so both rest in the days after. The same
  // two again clear it. For the window the button was drawn for: one that
  // ended since takes no wear, and the pane draws again for the hour it is.
  'layer-wear'(el, app) {
    const { first, second, date, slot } = el.dataset;
    const { occasion } = layerQuery(here()), win = layerWindow(occasion);
    if (!win || win.dateISO !== date || win.slot !== slot || !canWear(win)) return app.render();
    // Another tab logged or cleared this very pair since the button was drawn: it's done.
    if (wearSettled(state.history, first, date, slot, second)) {
      state.history = loadHistory();
      return app.keepingFocus(el, '#app', app.render);
    }
    const name = id => rankedFragrances().find(f => f.id === id)?.name ?? 'a bottle';
    // Worn for the occasion dressed for, else what the window is planned for (as Wear this logs it), else a daily wear.
    const use = occasion?.id ?? win.occasion?.id ?? 'daily';
    state.history = toggleWear(first, date, slot, state.loc, use, wearStamp(win, state.contexts[slot]?.pick?.fragrance.id), second);
    const on = wearingPair(wornIn(state.history, date, slot), first, second);
    if (on) globalThis.navigator?.vibrate?.(12);
    app.keepingFocus(el, '#app', app.render);
    const when = inWords(win);
    app.announce?.(on ? `Wearing ${name(first)} with ${name(second)} ${when}.` : `Nothing logged for ${when} now.`);
  },
};

// A choice goes into the URL in place and the pane draws again, focus kept on
// the select, and says what that did: to the `pairs`, or to the two being `tried`.
function choose(el, app, which, change) {
  const page = here();
  if (!page) return;
  const asked = layerQuery(page), next = { ...asked, ...change(asked) };
  // More of a bottle that isn't one of the two any longer means nothing.
  if (!next.pair.includes(next.more)) next.more = '';
  setPageQuery(paramsOf(next));
  app.keepingFocus(el, '#app', app.renderPage);
  tell(app, which);
}
// The two being tried, the bottle started with standing in for the first.
const triedIn = ({ pair, base }) => (pair.some(Boolean) ? pair : [base, '']);

export const changes = {
  'layer-with': (el, app) => choose(el, app, 'pairs', () => ({ base: el.value })),
  'layer-for': (el, app) => choose(el, app, 'pairs', () => ({ occasion: occasionById(el.value) ?? null })),
  'layer-feel': (el, app) => choose(el, app, 'pairs', () => ({ feel: feelById(el.value) })),
  'layer-a': (el, app) => choose(el, app, 'tried', asked => ({ pair: [el.value, triedIn(asked)[1]] })),
  'layer-b': (el, app) => choose(el, app, 'tried', asked => ({ pair: [triedIn(asked)[0], el.value] })),
  'layer-more': (el, app) => choose(el, app, 'tried', asked => ({ pair: triedIn(asked), more: el.value })),
};
