// Wear › Layer: the wardrobe's best pairs for the window Now shows (or, for
// an occasion, the next window of its own slot), each with what the blend smells
// like and is for (src/blend.js), and any two bottles tried against each
// other, wherever they'd rank. The occasion and the two tried live in the URL
// (#/wear/layer?for=date&pair=<id>,<id>), so Back, a reload and a link keep
// them. Without a forecast the pairs are for any weather, and say so: which
// bottles go together doesn't wait on the sky.
import { bestPairs, checkPair, WORTH_TRYING } from '../../blend.js';
import { OCCASIONS, occasionById } from '../../occasions.js';
import { routeHash, go } from '../../app/router.js';
import { esc, plural, deg, feelWords, windowRange } from '../../ui.js';
import { icon, img, sectionHead, pairBodyHTML, slotIcon, wxIconFor } from '../../ui/components.js';
import { state, rankedFragrances, nowSlot, todaySlots, nowHour, canWear } from '../../app/state.js';
import { toggleWear, wearStamp, wornIn, wearSettled, loadHistory, partnerOf } from '../../history.js';

/** How many pairs the pane lists. */
export const PAIRS_SHOWN = 6;
// A list this long works its pairs out (n² of them) after the pane paints.
const INLINE_BOTTLES = 40;

// ---------- What's asked ----------

/** The route's choices: { occasion (or null), pair: [id, id] (either may be '') }. */
export function layerQuery(route) {
  const [a = '', b = ''] = String(route?.query?.pair ?? '').split(',');
  return { occasion: occasionById(route?.query?.for) ?? null, pair: [a, b] };
}

/** The pane's hash for an occasion (or none) and two bottles (either may be ''). */
export const layerHash = ({ occasion = null, pair = ['', ''] } = {}) => routeHash({
  dest: 'wear', pane: 'layer', query: { for: occasion?.id ?? '', pair: pair.some(Boolean) ? pair.join(',') : '' },
});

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

/** The pairs' heading: "Pairs for a date tonight", "Pairs for today", "Pairs for any weather". */
export const pairsTitle = (win, occasion) => `Pairs for ${occasion ? `${occasion.phrase}${win ? ` ${inWords(win)}` : ''}` : win ? inWords(win) : 'any weather'}`;

// One bottle of a pair: its photo and name open its page.
const bottleHTML = (f, ctx) => `<button class="pair-bottle" data-action="open" data-ctx="${esc(ctx ?? '')}" data-id="${esc(f.id)}">
    ${img(f)}<span><b>${esc(f.name)}</b><small>${esc(f.brand)}</small></span></button>`;

/** Whether a window's wear (the journal's entry, or null) is these two bottles layered, whichever went on first. */
export const wearingPair = (wear, a, b) => Boolean(wear) && partnerOf(wear) !== null
  && [wear.id, partnerOf(wear)].sort().join('\n') === [String(a), String(b)].sort().join('\n');

/**
 * A pair as a card: the bottle sprayed first, then the one on top, how well
 * they pair, and the blend in words. `pair`: blendPicks' (its `fragrance` the
 * other bottle of `base`); `word`: what the score reads as, for a pair asked
 * about by name; `wear`: { win, worn: the window's wear } where the window
 * can still take one, for Wear this pair (pressed while it's these two).
 */
export function pairCardHTML({ base, pair }, ctx, { word = '', wear = null } = {}) {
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
      ${button}
    </li>`;
}

// The occasion to dress the pairs for.
function forHTML(occasion) {
  const options = [{ id: '', label: 'Any occasion' }, ...OCCASIONS]
    .map(o => `<option value="${esc(o.id)}"${o.id === (occasion?.id ?? '') ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  return `<label class="pairs-for"><span>Dressing for</span><span class="trip-select"><select data-field="layer-for">${options}</select>${icon.chevron}</span></label>`;
}

/** The pairs card. rows: bestPairs' (undefined while they're worked out); `wear`: pairCardHTML's, for Wear this pair. */
export function pairsHTML(rows, { win = null, occasion = null, hour = -1, count = 0, wear = null } = {}) {
  const title = pairsTitle(win, occasion);
  const weather = win ? [win.condition, `feels ${deg(win.feelsF)}`, ...feelWords(win)].join(', ') : '';
  const line = win
    ? `<p class="slot-line"><span class="slot-time">${esc(windowRange(win, hour))}</span><span class="slot-wx">${wxIconFor(win)}<span>${esc(weather)}</span></span></p>`
    : '<p class="slot-line"><span class="slot-wx"><span>No forecast yet, so these are for any weather.</span></span></p>';
  const head = `<header class="slot-head"><div class="slot-title">
      <h2 id="layer-title">${win ? slotIcon(win.slot) : icon.sparkle}<span>${esc(title)}</span></h2>${line}
    </div></header>`;
  const intro = `<p class="pairs-intro">Two of your ${plural(count, 'bottle')} worn together: the one that goes on first, then the one on top.</p>`;
  let body;
  if (rows === undefined) {
    body = `<ol class="pairs" aria-busy="true"><span class="visually-hidden">Finding your best pairs</span>${'<li class="pair"><span class="sk sk-line w70"></span><span class="sk sk-line w40"></span><span class="sk sk-line w70"></span></li>'.repeat(3)}</ol>`;
  } else if (!rows.length) {
    body = `<p class="muted pairs-none">${count < 2 ? 'Layering takes two bottles: add another to see what goes with it.'
      : `No two of your bottles layer well${occasion ? ` for ${esc(occasion.phrase)}` : ''}${win ? ` ${esc(inWords(win))}` : ''}.`}</p>`;
  } else {
    body = `<ol class="pairs">${rows.map(row => pairCardHTML(row, win?.slot ?? '', { wear })).join('')}</ol>`;
  }
  return `<section class="card slot pairs-card" aria-labelledby="layer-title">${head}${forHTML(occasion)}${intro}${body}</section>`;
}

// What a pair's score reads as, for two bottles someone asked about: what
// holds it back first (this weather, the occasion asked for, two that are
// nearly one scent twice, whose score says they'd blend, not that the blend
// adds anything), else how well the two go together.
export function verdictWord(pair, occasion = null) {
  if (pair.offWeather) return 'Not for this weather';
  if (pair.offOccasion && occasion) return `Not one for ${occasion.phrase}`;
  if (pair.tooAlike) return 'Too alike to add much';
  return pair.score >= 0.75 ? 'A natural pair' : pair.score >= WORTH_TRYING ? 'Worth trying' : pair.score >= 0.4 ? 'A stretch' : 'Not a natural pair';
}

/**
 * "Try any two": two bottles to choose, and their verdict once both are.
 * `verdict`: { row: { base, pair: checkPair's }, occasion } or null; `wear`:
 * pairCardHTML's; `busy`: both are chosen and a long list's pairs are still
 * being worked out (a verdict reads each bottle's pairing across the list).
 */
export function tryHTML(bottles, [a, b], verdict, ctx = '', wear = null, { busy = false } = {}) {
  const word = verdict ? verdictWord(verdict.row.pair, verdict.occasion) : '';
  const select = (field, chosen, label, skip) => `<label class="trip-select"><span class="visually-hidden">${label}</span><select data-field="${field}">
      <option value="">${label}</option>
      ${bottles.filter(f => f.id !== skip).map(f => `<option value="${esc(f.id)}"${f.id === chosen ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}
    </select>${icon.chevron}</label>`;
  const said = verdict ? `<ol class="pairs">${pairCardHTML(verdict.row, ctx, { word, wear })}</ol>`
    : busy ? '<p class="muted pairs-none" aria-busy="true">Working out what the two make…</p>'
    : `<p class="muted pairs-none">${a || b ? 'Pick the other bottle to see what the two make.' : 'Any two of your bottles, whether or not they’d make the list above.'}</p>`;
  return `<section class="card pairs-try" aria-labelledby="layer-try-title">
      ${sectionHead(`${icon.compare}Try any two`, '<p>What would these make together?</p>', { id: 'layer-try-title' })}
      <div class="pairs-pick">${select('layer-a', a, 'First bottle', b)}<span class="pair-plus" aria-hidden="true">+</span>${select('layer-b', b, 'Second bottle', a)}</div>
      <div id="layer-live" class="visually-hidden" role="status">${verdict ? esc(`${word}: ${verdict.row.base.name} and ${verdict.row.pair.fragrance.name}, ${Math.round(verdict.row.pair.score * 100)}%.`) : ''}</div>
      ${said}
    </section>`;
}

// ---------- The pane ----------

// The last pairs worked out, for the same bottles, weather and occasion. The
// window counts by what it holds: one planned for an occasion is a new
// object every draw (withEvents), and its pairs are the same.
let kept = { key: [], rows: undefined };
let working = false;
const weatherOf = win => (win ? [win.dateISO, win.slot, win.feelsF, win.dewF, win.humidity, win.category].join('|') : '');

function pairsFor(list, win, occasion, app) {
  const key = [list, weatherOf(win), occasion];
  if (key.every((k, i) => k === kept.key[i])) return kept.rows;
  const work = () => { kept = { key, rows: bestPairs(list, PAIRS_SHOWN, win, { occasion }) }; };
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
      if (state.route?.dest === 'wear' && state.route.pane === 'layer') app.renderPage();
    });
  }
  return undefined;
}

/** The pane's title: the tab's and the page's heading. */
export const layerHeading = route => pairsTitle(layerWindow(layerQuery(route).occasion), layerQuery(route).occasion);

export function renderLayer(app, route) {
  const { occasion, pair } = layerQuery(route);
  const list = rankedFragrances(), win = layerWindow(occasion);
  const rows = pairsFor(list, win, occasion, app);
  const byName = [...list].sort((x, y) => x.name.localeCompare(y.name));
  const [a, b] = pair.map(id => list.find(f => f.id === id) ?? null);
  // A verdict reads each bottle's pairing across the list (layerPicks), so on
  // a long list it waits for the pairs above, which work that out.
  const asked = Boolean(a && b && a !== b);
  const verdict = asked && rows !== undefined ? { row: { base: a, pair: checkPair(a, b, win, { occasion, collection: list }) }, occasion } : null;
  // A window still open takes the pair as its wear (the journal keeps both bottles).
  const wear = win && canWear(win) ? { win, worn: wornIn(state.history, win.dateISO, win.slot) } : null;
  return pairsHTML(rows, { win, occasion, hour: state.wx ? nowHour() : -1, count: list.length, wear })
    + (list.length >= 2 ? tryHTML(byName, [a?.id ?? '', b?.id ?? ''], verdict, win?.slot ?? '', wear, { busy: asked && !verdict }) : '');
}

export const actions = {
  // Wear this pair: the bottle that goes on first is the window's wear, the
  // other rides with it (`with`), so both rest in the days after. The same
  // two again clear it. For the window the button was drawn for: one that
  // ended since takes no wear, and the pane draws again for the hour it is.
  'layer-wear'(el, app) {
    const { first, second, date, slot } = el.dataset;
    const { occasion } = layerQuery(state.route), win = layerWindow(occasion);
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

// A choice goes into the URL in place and the pane draws again, focus kept on the select.
function choose(el, app, change) {
  const route = state.route;
  if (route?.dest !== 'wear' || route.pane !== 'layer') return;
  const next = change(layerQuery(route));
  go(layerHash(next), { replace: true });
  route.query = { ...(next.occasion && { for: next.occasion.id }), ...(next.pair.some(Boolean) && { pair: next.pair.join(',') }) };
  app.keepingFocus(el, '#app', app.renderPage);
}

export const changes = {
  'layer-for'(el, app) {
    choose(el, app, q => ({ ...q, occasion: occasionById(el.value) ?? null }));
  },
  'layer-a'(el, app) {
    choose(el, app, q => ({ ...q, pair: [el.value, q.pair[1]] }));
  },
  'layer-b'(el, app) {
    choose(el, app, q => ({ ...q, pair: [q.pair[0], el.value] }));
  },
};
