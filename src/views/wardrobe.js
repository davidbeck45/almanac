// Wardrobe: the bottles you own (rotation switches, which list is ranked,
// adding and sharing), the ones you want (src/views/wardrobe/wishlist.js),
// what you wore (the journal), and Insights: what the wardrobe still needs
// (src/views/wardrobe/insights.js). Also the add, paste, add-it-yourself and
// log-a-wear sheets. Styles: src/css/wardrobe.css.
import { ACCORDS } from '../accords.js';
import { SEASONS } from '../engine.js';
import { setHidden } from '../hidden.js';
import { matchPct } from '../ui.js';
import { nowSlot, savePrefs } from '../app/state.js';
import { rank } from '../engine.js';
import { applySkin } from '../skin.js';
import { foundBy } from '../find.js';
import { saveMine, shareURL, localMatches, nameMatches, importLines, MAX_IMPORT_LINES } from '../collections.js';
import { customRecord, MAX_CUSTOM_ACCORDS } from '../custom.js';
import { clearHistory, journalExport, journalToken, journalStats, praiseStats, pairStats, wearStreak, wearGrid, toggleWear, wornIn, wornIds, partnerOf, shiftISO, loadHistory, MAX_PRAISE } from '../history.js';
import { routeHash } from '../app/router.js';
import { backupExport, deviceStores } from '../backup.js';
import { loadSkin } from '../skin.js';
import { esc, plural, shortDate, weekdayShort, relativeDay, accordLabel, toastName, loggedWhen, wearPhrase, praiseSaid } from '../ui.js';
import {
  icon, img, slotIcon, messageHTML, rowHTML, switchHTML, segHTML, sheetFrame, sharedBannerHTML, accordColor, sectionHead,
} from '../ui/components.js';
import {
  state, activeFragrances, hiddenIn, viewingDemo, knownBottles, findRecord, journalData, library, findBottles,
  fullRecords, collectionLabel, deviceToday, todayISO, sourceRecords, updateMine, countedWears,
} from '../app/state.js';
import { warmPool } from '../app/pool.js';
import { whenPhrase } from './wear/when.js';
import { setWornSpan, notePraise } from '../app/state.js';
import { loadTrip, wornToday } from './wear/trip.js';
import { liveHTML, say, speak } from './wardrobe/parts.js';
import * as insights from './wardrobe/insights.js';
import * as wishlist from './wardrobe/wishlist.js';

// ---------- Owned ----------

/**
 * The orders Owned shows a list in (the device remembers one,
 * state.ownedSort): by brand, by how each bottle ranks for the window Now
 * shows, most recently worn first (Worn's Gathering dust has the idle ones;
 * "Worn lately" says which end leads),
 * or your stars, highest first. `said` is the status line's word for it.
 */
export const OWNED_SORTS = [
  { id: 'brand', label: 'Brand A–Z', said: 'Sorted by brand' },
  { id: 'fit', label: 'Fits now', said: 'Sorted by how they fit now' },
  { id: 'worn', label: 'Worn lately', said: 'Sorted by most recently worn' },
  { id: 'stars', label: 'Your stars', said: 'Sorted by your stars' },
];

const byBrandName = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const starsOf = (skin, f) => skin?.[String(f.id)]?.rating ?? null;
// "today", "tonight", "tomorrow night": the window as Now's lists say it.
const windowWord = win => win.label.toLowerCase();

/**
 * What a list has to sort by: `fit`, Now's window as planned ({ win, ranked,
 * pick }, with `out`, the bottles switched off as they'd rank there; null
 * without a forecast), `lastWorn` (id -> date, the journal's) and `skin`
 * (your ratings). -> the sorts to offer, each { id, label, said,
 * off }: Brand and Fits now always, Fits now `off` with why when it can't
 * rank (no forecast, or no bottle switched on), Worn lately and Your stars
 * only when a bottle in the list has a wear or stars.
 */
export function ownedSorts(list, { fit = null, lastWorn = new Map(), skin = {}, hidden = new Set() } = {}) {
  const why = fit ? null : list.some(f => !hidden.has(f.id)) ? 'needs the forecast' : 'no bottles in picks';
  return OWNED_SORTS.filter(s => s.id === 'brand' || s.id === 'fit'
    || (s.id === 'worn' ? list.some(f => lastWorn.has(String(f.id))) : list.some(f => starsOf(skin, f))))
    .map(s => ({ ...s, off: s.id === 'fit' ? why : null, ...(s.id === 'fit' && fit && { said: `Sorted by how they fit ${windowWord(fit.win)}` }) }));
}

/**
 * The list in a sort's order, a new array. Brand order (brand, then name)
 * breaks every tie, and is what a sort the list can't offer falls back on.
 * Fits now: Now's pick, then the window's ranking, a bottle switched off
 * standing where its own score would put it (`fit.out`; under the pick, and
 * last without one), so a switch leaves its row where it was. Worn lately:
 * the newest wear first, never worn last. Your stars: rated first, highest
 * first.
 */
export function sortOwned(list, sort, { fit = null, lastWorn = new Map(), skin = {} } = {}) {
  const out = [...list].sort((a, b) => byBrandName.compare(a.brand ?? '', b.brand ?? '') || byBrandName.compare(a.name ?? '', b.name ?? ''));
  const by = key => out.map((f, i) => [key(f), i, f]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(e => e[2]);
  if (sort === 'fit' && fit) {
    const pick = fit.pick ? String(fit.pick.fragrance.id) : null;
    const shown = [...(fit.pick ? [fit.pick] : []), ...fit.ranked.filter(r => String(r.fragrance.id) !== pick)];
    const place = new Map(shown.map((r, i) => [String(r.fragrance.id), i]));
    for (const o of fit.out ?? []) {
      const under = shown.findIndex((r, i) => i > 0 && r.score < o.score);
      // Just above the first bottle it outscores; the better of two there first.
      place.set(String(o.fragrance.id), (under < 0 ? shown.length : under) - 0.5 - 0.4 * Math.max(0, Math.min(1, o.score)));
    }
    return by(f => place.get(String(f.id)) ?? Infinity);
  }
  if (sort === 'worn') return by(f => (lastWorn.has(String(f.id)) ? -Date.parse(lastWorn.get(String(f.id))) : Infinity));
  if (sort === 'stars') return by(f => -(starsOf(skin, f) ?? 0));
  return out;
}

/**
 * The fact a row shows beside its brand, matching the sort: { text, tone }
 * or null. Fits now: its match for the window in Now's words ("87%
 * tonight"), a bottle switched off saying so beside the match it would have
 * ("84% tonight · left out"; "Left out of picks" without one). Worn lately:
 * "Worn 3 days ago", "Not worn yet". Your stars: "4★", "Not rated". In brand
 * order only your stars, where you gave some.
 */
export function ownedFact(f, sort, { fit = null, lastWorn = new Map(), skin = {}, todayISO = null } = {}) {
  const stars = starsOf(skin, f);
  if (sort === 'fit' && fit) {
    const of = list => list?.find(r => String(r.fragrance.id) === String(f.id));
    const pick = of(fit.pick ? [fit.pick] : []);
    const entry = pick ?? of(fit.ranked);
    if (entry) return { text: `${matchPct(entry)}% ${windowWord(fit.win)}${pick ? ' · Now’s pick' : ''}`, tone: pick ? 'lead' : '' };
    const out = of(fit.out);
    return { text: out ? `${matchPct(out)}% ${windowWord(fit.win)} · left out` : 'Left out of picks', tone: 'none' };
  }
  if (sort === 'worn') {
    const last = lastWorn.get(String(f.id));
    return last && todayISO ? { text: `Worn ${relativeDay(last, todayISO)}`, tone: '' } : { text: 'Not worn yet', tone: 'none' };
  }
  if (stars) return { text: `${stars}★`, tone: 'stars', spoken: `You rate it ${plural(stars, 'star')}` };
  return sort === 'stars' ? { text: 'Not rated', tone: 'none' } : null;
}

function ownedRow(f, { hidden, removable, fact = null }) {
  const on = !hidden.has(f.id);
  const trailing = `${removable ? `<button class="icon-btn ghosted" data-action="remove" data-id="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">${icon.remove}</button>` : ''}
    ${switchHTML({ on, label: `Include ${f.name} in picks`, action: 'rotation', id: f.id })}`;
  // The brand gives way before the fact does: one line, whatever the sort.
  // A fact's aside ("87% today · Now’s pick") is a part of its own, which a phone's row leaves out.
  const [main, ...aside] = (fact?.text ?? '').split(' · ');
  const shown = `${esc(main)}${aside.length ? `<span class="own-more"> · ${esc(aside.join(' · '))}</span>` : ''}`;
  const said = fact?.spoken ? `<span aria-hidden="true">${shown}</span><span class="visually-hidden">${esc(fact.spoken)}</span>` : shown;
  const meta = fact ? `<span class="own-brand">${esc(f.brand)}</span><span class="own-fact${fact.tone ? ` ${fact.tone}` : ''}">${said}</span>` : esc(f.brand);
  return rowHTML(f, { meta, open: { ctx: '' }, trailing, cls: `${on ? '' : 'off'}${fact ? ' has-fact' : ''}`, attrs: ` data-name="${esc(`${f.name} ${f.brand}`.toLowerCase())}" data-bottle="${esc(f.id)}"` });
}

/**
 * The owned list. tab: 'demo' | 'mine' | null (a shared link is open, and
 * its list shows). hidden: the ids switched off in that list. confirm: Save
 * as mine is waiting for its second tap. sort: the order asked for (an id of
 * OWNED_SORTS; one the list can't offer shows brand order), read with `fit`,
 * `lastWorn`, `skin` and `todayISO` (ownedSorts, sortOwned, ownedFact).
 */
export function ownedHTML({ tab, demo, mine, shared, hidden, filter = '', confirm = false, sort = 'brand', fit = null, lastWorn = new Map(), skin = {}, todayISO = null }) {
  const list = shared ? shared.records : tab === 'mine' ? mine.records : demo;
  const on = list.filter(f => !hidden.has(f.id)).length;
  const by = { fit, lastWorn, skin, todayISO, hidden };
  const sorts = list.length > 1 ? ownedSorts(list, by) : [];
  const shown = sorts.find(s => s.id === sort && !s.off)?.id ?? 'brand';
  const switcher = segHTML([
    { value: 'demo', label: 'David’s wardrobe', on: tab === 'demo' },
    { value: 'mine', label: `Mine · ${mine.records.length}`, on: tab === 'mine' },
  ], { action: 'collection', label: 'Collection', cls: 'wide' });
  const actions = shared ? ''
    : tab === 'mine'
    ? `<div class="action-row">
        <button class="btn primary" data-action="add">${icon.plus}<span>Add bottles</span></button>
        <button class="btn secondary" data-action="import">${icon.paste}Paste a list</button>
        <button class="btn tertiary" data-action="custom">${icon.pen}Add it yourself</button>
      </div>`
    : '<p class="muted small">David’s own shelf. Switch to Mine to add yours.</p>';
  const share = list.length && !shared
    ? `<button class="btn tertiary compact" data-action="share" aria-label="Share ${tab === 'mine' ? 'Mine' : 'David’s wardrobe'}">${icon.share}Share</button>`
    : '';
  // Named once there's something to share.
  const name = tab === 'mine' && !shared && mine.records.length
    ? `<label class="name-field">Name on share links
        <input type="text" data-field="mine-name" value="${esc(mine.name)}" placeholder="e.g. Alex" maxlength="40" autocomplete="off">
      </label>`
    : '';
  // The filter and the sort stick under the sub-navigation while the list
  // scrolls. A sort that can't rank yet says why in its own option.
  const search = list.length > 8
    ? `<label class="filter">${icon.search}<input type="search" data-field="collection-filter" placeholder="Name or note" value="${esc(filter)}" autocomplete="off" aria-label="Filter ${list.length} bottles by name, note, style or season"></label>`
    : '';
  const sorter = sorts.length
    ? `<label class="owned-sort"><span class="visually-hidden">Sort bottles</span><select data-field="owned-sort">${sorts.map(s => `<option value="${s.id}"${s.id === shown ? ' selected' : ''}${s.off ? ' disabled' : ''}>${esc(s.off ? `${s.label} (${s.off})` : s.label)}</option>`).join('')}</select>${icon.chevron}</label>`
    : '';
  const bar = search || sorter ? `<div class="owned-filter">${search}${sorter}</div>` : '';
  const body = list.length
    ? `<p class="muted list-note">${on} of ${list.length} in rotation. Switch a bottle off to leave it out of picks on this device.</p>${bar}
       <ul class="rows owned-list">${sortOwned(list, shown, by).map(f => ownedRow(f, { hidden, removable: tab === 'mine' && !shared, fact: ownedFact(f, shown, by) })).join('')}</ul>
       <p class="muted small filter-empty" hidden>No bottles match.</p>${bar ? '<p class="visually-hidden" role="status" id="owned-live"></p>' : ''}`
    : messageHTML({ glyph: icon.bottle, title: 'No bottles yet', body: 'Search for what you own, or paste a list.' });
  return `${shared ? sharedBannerHTML(shared, mine.records.length, { confirm }) : ''}
    <section class="card owned" aria-labelledby="owned-title">
      ${sectionHead(shared ? 'In this link' : 'Ranking from', share, { id: 'owned-title' })}
      ${shared ? '<p class="notice">Picking a list below closes the shared one you’re viewing.</p>' : ''}
      ${switcher}
      ${actions}
      ${name}
      ${body}
    </section>`;
}

// What the list on screen has to sort by: Now's window as planned, the
// journal's last wears up to Worn's today, and the device's ratings. The
// bottles switched off are scored for that window as rank() scores any
// bottle there (their stars counted, and their recent wears as Now counts
// them, no plan around them),
// so Fits now can stand each where it would rank; not for a window planned
// for an occasion, which ranks its own way (rankEvent).
const ownedBy = () => {
  const today = wornToday(), skin = loadSkin(), now = nowSlot();
  const hidden = hiddenIn(viewingDemo());
  const off = now && !now.win.occasion ? sourceRecords().filter(f => hidden.has(f.id)) : [];
  const out = off.length ? rank(applySkin(off, skin), now.win, now.win.slot, { history: countedWears(), todayISO: now.win.dateISO, holdBack: false }) : [];
  return { fit: now && { win: now.win, ranked: now.ranked, pick: now.pick, out }, lastWorn: journalStats(state.history, today).lastWorn, skin, todayISO: today };
};

function ownedPane() {
  return ownedHTML({
    tab: state.shared ? null : state.active,
    demo: state.demo?.fragrances ?? [],
    mine: state.mine,
    shared: state.shared,
    hidden: hiddenIn(viewingDemo()),
    filter: state.ownedFilter ?? '',
    confirm: state.armed === 'shared-save',
    sort: state.ownedSort,
    ...ownedBy(),
  });
}

// Filters the owned rows in place, so typing keeps focus: by name and brand,
// and by what a bottle is (foundBy in src/find.js: its accords, notes, styles,
// seasons and day or night), a row found that way saying by what on its
// brand's line, where its fact was ("vanilla, summer"), when that says more
// than what was typed (whyShown). Typing (`spoken`) also tells screen readers
// how many are left, once it pauses.
let filterSaid = null;
const wordsOf = text => String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/**
 * What a row found by the filter says it was found by: `why` (foundBy's), or
 * nothing when every word of it was typed. "van" shows "vanilla" and "cozy"
 * shows "night in", which say how the filter read them; "vanilla winter"
 * would only repeat itself on every row, where each row's own fact (its
 * match, last wear or stars) tells them apart.
 */
export function whyShown(why, query) {
  const typed = new Set(wordsOf(query));
  return why.some(w => wordsOf(w).some(word => !typed.has(word))) ? why : [];
}
function showWhy(li, why) {
  const small = li.querySelector('.row-text small');
  if (!small) return;
  let el = small.querySelector('.own-why');
  li.classList.toggle('has-why', why.length > 0);
  if (!why.length) return void el?.remove();
  if (!small.querySelector('.own-brand')) {
    const brand = document.createElement('span');
    brand.className = 'own-brand';
    brand.append(...small.childNodes);
    small.append(brand);
  }
  if (!el) {
    el = document.createElement('span');
    el.className = 'own-why';
    small.append(el);
  }
  el.textContent = why.join(', ');
}
function applyFilter({ spoken = false } = {}) {
  const q = (state.ownedFilter ?? '').trim().toLowerCase();
  const rows = document.querySelectorAll('.owned-list li[data-name]');
  const byId = q ? new Map(sourceRecords().map(f => [String(f.id), f])) : null;
  let shown = 0;
  rows.forEach(li => {
    const record = byId?.get(li.dataset.bottle);
    const found = !q ? { hit: true, why: [] } : record ? foundBy(record, q) : { hit: li.dataset.name.includes(q), why: [] };
    li.hidden = !found.hit;
    showWhy(li, found.hit ? whyShown(found.why, q) : []);
    if (found.hit) shown++;
  });
  const empty = document.querySelector('.owned .filter-empty');
  if (empty) empty.hidden = shown > 0 || !rows.length;
  if (!spoken) return;
  clearTimeout(filterSaid);
  filterSaid = setTimeout(() => say('owned-live', shown ? plural(shown, 'bottle') : 'No bottles match'), 400);
}

// The sticky filter draws a band up behind the sub-navigation once it's
// stuck there (.stuck), so the rows scrolling by don't show around it.
let filterWatch = null; // { io, el }
function watchFilter() {
  const el = document.querySelector('#main .owned-filter');
  if (!el || filterWatch?.el === el || !('IntersectionObserver' in window)) return;
  filterWatch?.io.disconnect();
  const top = parseFloat(getComputedStyle(el).top) || 0;
  const stuck = (rect = el.getBoundingClientRect()) => el.classList.toggle('stuck', rect.top <= top + 1);
  stuck();
  const io = new IntersectionObserver(([e]) => stuck(e.boundingClientRect), { rootMargin: `${-Math.ceil(top + 2)}px 0px 0px 0px`, threshold: [0, 1] });
  io.observe(el);
  filterWatch = { io, el };
}

// ---------- Worn (the journal) ----------

// How far back the tiles and Most worn read (state.wornSpan, saved with the
// prefs): its days, its segment's label, the card's heading and how many
// bottles Most worn lists, a few more for a longer span.
export const SPANS = [
  { days: 30, label: '30 days', title: 'Last 30 days', rows: 5 },
  { days: 90, label: '90 days', title: 'Last 90 days', rows: 6 },
  { days: 365, label: 'Year', title: 'Last 12 months', rows: 8 },
];
export const spanOf = days => SPANS.find(s => s.days === days) ?? SPANS[0];

const MONTH_NAME = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });
const andList = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/**
 * The span's wears in a few sentences to send someone, from what Worn shows
 * (wornHTML's model): how many wears of how many bottles, the three most
 * worn, a longer span's busiest month, the most complimented bottle and the
 * pair worn together most. '' with nothing logged in the span. No places, no
 * dates of single wears.
 */
export function wornSummary({ stats, span = 30, months = null, praise = [], pairs = [] }, resolve, todayISO) {
  if (!stats.wears) return '';
  const top = stats.top.map(([id, n]) => [resolve(id), n]).filter(([f]) => f).slice(0, 3);
  const lines = [`My ${spanOf(span).title.toLowerCase()} in scent: ${plural(stats.wears, 'wear')} of ${plural(stats.bottles, 'bottle')}.`];
  if (top.length) lines.push(`Most worn: ${andList(top.map(([f, n]) => `${f.name} (${n}×)`))}.`);
  const busiest = (months ?? []).length > 1 ? [...months].sort((a, b) => b.wears - a.wears)[0] : null;
  if (busiest?.wears) {
    const year = busiest.month.slice(0, 4);
    lines.push(`Busiest month: ${MONTH_NAME.format(new Date(`${busiest.month}-01T12:00:00Z`))}${year < todayISO.slice(0, 4) ? ` ${year}` : ''}, with ${plural(busiest.wears, 'wear')} of ${plural(busiest.bottles, 'bottle')}.`);
  }
  const praised = praise.map(p => ({ ...p, f: resolve(p.id) })).find(p => p.f);
  if (praised) lines.push(`Most complimented: ${praised.f.name} (${plural(praised.praise, 'compliment')}).`);
  const pair = pairs.map(p => ({ ...p, bottles: p.ids.map(resolve) })).find(p => p.bottles.every(Boolean));
  if (pair) lines.push(`Worn together most: ${pair.bottles[0].name} + ${pair.bottles[1].name} (${pair.wears}×).`);
  return lines.join(' ');
}

/**
 * A run of days with a wear logged (wearStreak in src/history.js) in a few
 * words: { lead ("6 days in a row"), tail ("Longest run: 14 days.") }, or
 * null with no run going and none of two days or more behind it. A run that
 * ends yesterday is still going until today is over, and says what today
 * would make it.
 */
export function streakWords(streak) {
  if (!streak) return null;
  const { current, today, longest } = streak;
  const best = longest > current && longest >= 2 ? `Longest run: ${longest} days.` : '';
  if (current >= 2 && today) return { lead: `${current} days in a row`, tail: best || (current >= 3 ? 'Your longest run yet.' : '') };
  if (current >= 1 && !today) return { lead: `${plural(current, 'day')} in a row`, tail: `Log today to make it ${current + 1}.` };
  if (current === 1) return { lead: 'Logged today', tail: best };
  return longest >= 2 ? { lead: 'No run going', tail: `Longest: ${longest} days in a row.` } : null;
}

/**
 * The year at a glance: a square a day over the weeks up to this one
 * (wearGrid in src/history.js), a column a week, shaded by its wears (none,
 * one, day and night), with the months along the top. A picture: what it
 * shows is said once in words (its label), and the calendar under it is
 * where a day is opened. '' with nothing in the grid.
 */
export function yearGridHTML(grid, todayISO, streak = null) {
  const days = (grid ?? []).flat().filter(c => !c.future);
  const wears = days.reduce((sum, c) => sum + c.wears, 0);
  if (!wears) return '';
  const on = days.filter(c => c.wears).length;
  const label = `Wears a day over the last 12 months: ${plural(wears, 'wear')} on ${plural(on, 'day')}.${streak?.longest >= 2 ? ` Longest run: ${streak.longest} days in a row.` : ''}`;
  // A month is named over the week its 1st falls in (the first column takes
  // the month it starts in, unless the next one's 1st is a week away).
  const months = grid.map((week, w) => {
    const first = week.find(c => c.dateISO.slice(8) === '01');
    const starts = first ?? (w === 0 && !grid[1]?.some(c => c.dateISO.slice(8) === '01') ? week[0] : null);
    if (!starts) return '';
    const name = shortDate(`${starts.dateISO.slice(0, 7)}-01`).split(' ')[0];
    // In the last columns a name reads leftward, so it stays inside the grid.
    return `<span${w >= grid.length - 2 ? ' class="end"' : ''} style="grid-column:${w + 1}">${esc(name[0])}<span>${esc(name.slice(1))}</span></span>`;
  }).join('');
  const cells = grid.flat().map(c => `<span${c.future ? ' class="ahead"' : ` data-n="${c.wears}"`}${c.dateISO === todayISO ? ' data-today' : ''}></span>`).join('');
  return `<section aria-labelledby="worn-year-title"><h3 id="worn-year-title">Day by day</h3>
    <div class="year-grid" role="img" aria-label="${esc(label)}" style="--weeks:${grid.length}">
      <div class="year-months" aria-hidden="true">${months}</div>
      <div class="year-cells" aria-hidden="true">${cells}</div>
    </div>
    <p class="year-key" aria-hidden="true"><span data-n="0"></span>None<span data-n="1"></span>One wear<span data-n="2"></span>Day and night</p>
  </section>`;
}

const CAL_WEEKS = 5;
const YEAR_DAYS = 365; // what the journal keeps
const weekdayOf = iso => new Date(`${iso}T12:00:00Z`).getUTCDay();
const daysFrom = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/**
 * The calendar `page` pages back from the one today is on (0, the journal's
 * journalCalendar): five weeks, Sunday first, each day { dateISO, future,
 * day, night } with its wears.
 */
export function calendarPage(history, todayISO, page = 0) {
  const start = shiftISO(todayISO, -weekdayOf(todayISO) - 7 * (CAL_WEEKS * (page + 1) - 1));
  return Array.from({ length: CAL_WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const dateISO = shiftISO(start, w * 7 + d);
    return { dateISO, future: dateISO > todayISO, day: wornIn(history, dateISO, 'day'), night: wornIn(history, dateISO, 'night') };
  }));
}

/**
 * How many pages back the calendar turns: to the page the journal's first
 * wear is on, at most the one a year back (what the journal keeps); 0 when
 * every wear is on today's page.
 */
export function calendarPages(history, todayISO) {
  const floor = shiftISO(todayISO, -(YEAR_DAYS - 1));
  let first = todayISO;
  for (const h of history) if (h.date < first) first = h.date;
  const lastDay = shiftISO(todayISO, 6 - weekdayOf(todayISO));
  return Math.floor(daysFrom(first < floor ? floor : first, lastDay) / (7 * CAL_WEEKS));
}

/**
 * A calendar page's days in words ("Sep 6 – Oct 10"), up to today on the
 * page it's on, with its year once the page ends in an earlier one
 * ("Oct 26 – Nov 29, 2025": a year back, the months come round again).
 */
export function calendarRange(calendar, todayISO) {
  const days = calendar.flat();
  if (!days.length) return '';
  const last = days.at(-1).dateISO;
  const year = last.slice(0, 4) < todayISO.slice(0, 4) ? `, ${last.slice(0, 4)}` : '';
  return `${shortDate(days[0].dateISO)} – ${shortDate(last > todayISO ? todayISO : last)}${year}`;
}

/** What turning to a page says to screen readers: its days and how much they hold. */
export function calendarSaid(calendar, todayISO) {
  // Up to today, as the range it names: a wear dated ahead (a clock set wrong, another zone) isn't in it.
  const wears = calendar.flat().filter(c => !c.future).reduce((n, c) => n + (c.day ? 1 : 0) + (c.night ? 1 : 0), 0);
  return `Calendar, ${calendarRange(calendar, todayISO)}: ${wears ? `${plural(wears, 'wear')} logged` : 'nothing logged'}.`;
}

/**
 * Wears a calendar month over the last `days` days up to today, oldest
 * first: [{ month: 'YYYY-MM', wears, bottles: distinct ones }], a month with
 * none included. The first and last are the part of theirs the span covers.
 */
export function wearsByMonth(history, todayISO, days) {
  const since = shiftISO(todayISO, -(days - 1));
  const months = new Map();
  for (let m = since.slice(0, 7); m <= todayISO.slice(0, 7);) {
    months.set(m, { month: m, wears: 0, ids: new Set() });
    const [y, mo] = m.split('-').map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  }
  for (const h of history) {
    if (h.date > todayISO || h.date < since) continue;
    const at = months.get(h.date.slice(0, 7));
    at.wears++;
    for (const id of wornIds(h)) at.ids.add(id);
  }
  return [...months.values()].map(({ month, wears, ids }) => ({ month, wears, bottles: ids.size }));
}

/**
 * A calendar day as its button names it: the day, and what was worn when
 * ("Sat, Oct 31: Mango Sticky Rice by day, Aventus at night"; "Yesterday,
 * Nov 1: nothing logged"), two bottles layered as "Liquid Brun with
 * Rifaaqat at night". A day ahead says only its date.
 */
export function calendarLabel(c, resolve, todayISO) {
  if (c.future) return shortDate(c.dateISO);
  const nameOf = id => resolve(id)?.name ?? 'a bottle from another list';
  const worn = ['day', 'night'].filter(k => c[k]).map(k => `${nameOf(c[k].id)}${partnerOf(c[k]) ? ` with ${nameOf(partnerOf(c[k]))}` : ''} ${SLOT_WORDS[k]}`);
  return `${logDayTitle(c.dateISO, todayISO)}: ${worn.length ? worn.join(', ') : 'nothing logged'}`;
}

// Arrow keys move between the calendar's days, a week up or down, Home and
// End to the ends of its row; never past today. -> the cell's index, or
// null for a key it doesn't take. `last`: today's index.
const CAL_STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
export function calendarStep(key, i, last) {
  const to = key in CAL_STEPS ? i + CAL_STEPS[key] : key === 'Home' ? i - (i % 7) : key === 'End' ? i - (i % 7) + 6 : null;
  return to === null ? null : Math.max(0, Math.min(last, to));
}

/**
 * The calendar's one stop in the tab order: `day`, of the calendar's `days`.
 * Each draw makes today the stop, so a day focus comes back to (a wear just
 * logged there, a redraw while it had focus) takes it over, and Tab leaves
 * the calendar from there.
 */
export function calendarStop(days, day) {
  for (const d of days) d.tabIndex = d === day ? 0 : -1;
}

let calendarWatched = false;
function watchCalendar() {
  if (calendarWatched || typeof document === 'undefined') return;
  calendarWatched = true;
  document.addEventListener('keydown', calendarKeys);
  document.addEventListener('focusin', e => {
    const day = e.target.closest?.('.calendar button.cal-cell');
    if (day) calendarStop(day.parentElement.querySelectorAll('button.cal-cell'), day);
  });
}
function calendarKeys(e) {
  const from = e.target.closest?.('.calendar button.cal-cell');
  if (!from || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const days = [...from.parentElement.querySelectorAll('.cal-cell')];
  const last = days.findLastIndex(d => d.matches('button'));
  const to = calendarStep(e.key, days.indexOf(from), last);
  if (to === null) return;
  e.preventDefault();
  calendarStop(days.filter(d => d.matches('button')), days[to]);
  days[to].focus();
}

/** When this week a bottle gathering dust would suit (src/app/state.js dustWhen), in a few words. */
export function dustWhenText(when, todayISO) {
  if (when.kind === 'none') return 'Not this week’s weather';
  const at = whenPhrase(when.win, todayISO);
  return when.kind === 'planned' ? `Week’s pick for ${at}` : `Would suit ${at}`;
}

/**
 * The journal. It keeps every wear on this device, whichever list was ranked;
 * Gathering dust reads the ranked list's rotation, and once the forecast is
 * in says when this week each bottle would suit (`when`), opening its page in
 * that window's list. `list`: that list's name, given when the span's wears
 * include bottles outside it, so both say so. The tiles and Most worn read
 * `stats` over `span` days (SPANS; `months`, wearsByMonth's, for a longer
 * one's By month), Gathering dust stays the last 30 days', and the calendar
 * is page `page` of `pages` back (calendarPage), with Earlier and Later
 * once the journal reaches past today's. `praise` (praiseStats' over the
 * span) lists the bottles that got compliments, once any did. `streak`
 * (wearStreak's) says under the tiles how many days in a row have a wear,
 * and `year` (wearGrid's, with the longest span) draws them day by day.
 */
export function wornHTML({ stats, calendar, dusty, todayISO, span = 30, page = 0, pages = 0, months = null, praise = [], pairs = [], streak = null, year = null }, resolve, { confirmClear = false, list = null } = {}) {
  if (!stats.wears && !stats.lastWorn.size) {
    return messageHTML({ glyph: icon.journal, title: 'Nothing logged yet', body: 'Choose Wear this on a pick and it shows up here, on a calendar with your most-worn bottles.',
      action: `<div class="message-actions">
        <a class="btn primary" href="#/wear/now"><span>See today’s picks</span></a>
        <button class="btn secondary" data-action="journal-log" data-date="${esc(todayISO)}">${icon.plus}Log a wear</button>
      </div>` });
  }
  const { title, rows } = spanOf(span);
  const top = stats.top.map(([id, n]) => [resolve(id), n]).filter(([f]) => f).slice(0, rows);
  const most = top[0];
  const peak = most?.[1] ?? 1;
  const tiles = `<div class="stat-tiles">
    <div class="stat"><b>${stats.wears}</b><span>wears</span></div>
    <div class="stat"><b>${stats.bottles}</b><span>bottles</span></div>
    <div class="stat wide">${most ? `${img(most[0])}<span><b class="name">${esc(most[0].name)}</b><span>most worn · ${most[1]}×</span></span>` : '<span><b class="name">—</b><span>most worn</span></span>'}</div>
  </div>`;
  // Days in a row with a wear, whatever the span: the run going now.
  const run = streakWords(streak);
  const streakLine = run ? `<p class="streak">${icon.calendar}<b>${esc(run.lead)}</b>${run.tail ? `<span>${esc(run.tail)}</span>` : ''}</p>` : '';
  // A longer span by month: a bar a month, its wears over it, said in full
  // (with its distinct bottles) for screen readers and on hover.
  const busiest = Math.max(1, ...(months ?? []).map(m => m.wears));
  const monthBars = months?.length > 1
    ? `<section aria-labelledby="worn-months-title"><h3 id="worn-months-title">By month</h3><ul class="month-bars${months.length > 6 ? ' long' : ''}" role="list">${months.map(m => {
      // A month of an earlier year says which, in its label and under its bar
      // where names fit ("Nov ’25"): a year's span has two Novembers.
      const name = shortDate(`${m.month}-01`).split(' ')[0], year = m.month.slice(0, 4);
      const earlier = year < todayISO.slice(0, 4);
      const label = `${name}${earlier ? ` ${year}` : ''}: ${m.wears ? `${plural(m.wears, 'wear')}, ${plural(m.bottles, 'bottle')}` : 'nothing logged'}`;
      return `<li title="${esc(label)}"><span class="visually-hidden">${esc(label)}</span><b aria-hidden="true">${m.wears || ''}</b><span class="month-bar" aria-hidden="true"><span style="height:${((m.wears / busiest) * 100).toFixed(0)}%"></span></span><small aria-hidden="true">${esc(name[0])}<span>${esc(name.slice(1))}${earlier ? ` ’${year.slice(2)}` : ''}</span></small></li>`;
    }).join('')}</ul></section>`
    : '';
  const spans = segHTML(SPANS.map(s => ({ value: s.days, label: s.label, on: s.days === span })), { action: 'journal-span', label: 'Look back', cls: 'journal-span' });
  const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<span class="cal-dow" aria-hidden="true">${d}</span>`).join('');
  // The calendar's one stop in the tab order: today, or on an earlier page
  // its last day.
  const stop = calendar.flat().findLast(c => !c.future)?.dateISO;
  const range = calendarRange(calendar, todayISO);
  const turn = (to, label, on) => `<button class="btn secondary compact" data-action="journal-page" data-value="${to}"${on ? '' : ' disabled'}>${to === 'earlier' ? `${icon.back}${label}` : `${label}${icon.chevron}`}</button>`;
  const pager = pages > 0
    ? `<div class="cal-pager" role="group" aria-label="Calendar pages">${turn('earlier', 'Earlier', page < pages)}${turn('later', 'Later', page > 0)}</div>`
    : '';
  const cells = calendar.flat().map(c => {
    const worn = [c.day, c.night].map(h => h && resolve(h.id)).filter(Boolean);
    const day = +c.dateISO.slice(8, 10);
    // The day and what was worn, said in full for screen readers (the grid
    // shows a number and photos).
    const label = calendarLabel(c, resolve, todayISO);
    // The 1st names its month ("Oct 1"; "Oct" alone in a phone's narrowest cells).
    const date = day === 1 ? `<span class="cal-mon">${esc(shortDate(c.dateISO).split(' ')[0])}</span><span class="cal-day"> 1</span>` : day;
    const today = c.dateISO === todayISO;
    const cls = `cal-cell${c.future ? ' future' : ''}${today ? ' today' : ''}${worn.length ? ' has' : ''}${day === 1 ? ' first' : ''}`;
    const inner = `<small aria-hidden="true">${date}</small><span class="visually-hidden">${esc(label)}</span>
      <span class="cal-bottles">${worn.map(f => img(f)).join('')}</span>`;
    // Today and the days gone by open the log sheet, for a wear not logged at
    // the time; days ahead can't be worn yet. One stop in the tab order
    // (`stop`), and arrow keys move between the days (calendarKeys).
    return c.future ? `<span class="${cls}" title="${esc(label)}">${inner}</span>`
      : `<button type="button" class="${cls}" data-action="journal-log" data-date="${esc(c.dateISO)}" title="${esc(label)}" tabindex="${c.dateISO === stop ? 0 : -1}"${today ? ' aria-current="date"' : ''}>${inner}</button>`;
  }).join('');
  const mostList = top.length
    ? `<ul class="rank-list">${top.map(([f, n]) => `<li>${img(f)}<span class="row-text"><b>${esc(f.name)}</b><small>${esc(f.brand)}</small></span>
        <span class="rank-bar"><span style="width:${((n / peak) * 100).toFixed(0)}%"></span></span><span class="rank-n">${n}×</span></li>`).join('')}</ul>`
    : `<p class="muted small">Nothing logged in the ${title.toLowerCase()}.</p>`;
  // Compliments noted on wears in the span (Now's card, a bottle's page or
  // the log sheet): the count at the row's end, over how many wears.
  const praised = praise.map(p => ({ ...p, f: resolve(p.id) })).filter(p => p.f).slice(0, rows);
  const mostPraise = praised[0]?.praise ?? 1;
  const praiseList = praised.length
    ? `<section aria-labelledby="worn-praise-title"><h3 id="worn-praise-title">Most complimented</h3>
      <ul class="rank-list">${praised.map(p => `<li>${img(p.f)}<span class="row-text"><b>${esc(p.f.name)}</b><small>over ${esc(plural(p.wears, 'wear'))}</small></span>
        <span class="rank-bar"><span style="width:${((p.praise / mostPraise) * 100).toFixed(0)}%"></span></span><span class="rank-n">${p.praise}<span class="visually-hidden"> ${p.praise === 1 ? 'compliment' : 'compliments'}</span></span></li>`).join('')}</ul></section>`
    : '';
  // The pairs worn layered in the span (Wear › Layer's Wear this pair), each
  // opening the pane with the two chosen, where it says again what they make.
  const layered = pairs.map(p => ({ ...p, bottles: p.ids.map(resolve) })).filter(p => p.bottles.every(Boolean)).slice(0, rows);
  const pairList = layered.length
    ? `<section aria-labelledby="worn-pairs-title"><h3 id="worn-pairs-title">Worn together</h3>
      <ul class="pair-list">${layered.map(({ bottles: [a, b], wears, latest }) => `<li><a href="${esc(routeHash({ dest: 'wear', pane: 'layer', query: { pair: `${a.id},${b.id}` } }))}">
        <span class="pair-thumbs">${img(a)}${img(b)}</span><span class="row-text"><b>${esc(a.name)} + ${esc(b.name)}</b><small>Last ${esc(relativeDay(latest, todayISO))}</small></span>
        <span class="rank-n">${wears}×<span class="visually-hidden"> worn together</span></span></a></li>`).join('')}</ul></section>`
    : '';
  const dustList = dusty.length
    ? `<ul class="dust-list">${dusty.map(({ f, last, when }) => `<li><button data-action="open" data-ctx="${esc(when?.ctx ?? '')}" data-id="${esc(f.id)}">${img(f)}<span><b>${esc(f.name)}</b><small>${last ? `Last worn ${esc(relativeDay(last, todayISO))}` : 'Not worn yet'}</small>${when ? `<small class="dust-when${when.kind === 'none' ? '' : ' on'}">${esc(dustWhenText(when, todayISO))}</small>` : ''}</span></button></li>`).join('')}</ul>`
    : '<p class="muted small">Every bottle in rotation got worn this month. Nice.</p>';
  // Copy for Claude heads the card: a token goes stale in a day, so it's
  // asked for often, and at the foot it was a phone screen and a half down.
  // What it copies is said when it's pressed (the toast) and in Settings ›
  // Wear journal: a standing line here read as the heading's description.
  const claude = `<button class="btn secondary compact" data-action="journal-claude">${icon.paste}Copy for Claude</button>`;
  return `<section class="card journal" aria-labelledby="journal-title">
    ${sectionHead(title, claude, { id: 'journal-title' })}
    ${list ? '<p class="muted small journal-scope">Every wear logged on this device, from any list.</p>' : ''}
    ${spans}
    ${tiles}
    ${streakLine}
    ${stats.wears ? `<p class="journal-share"><button class="btn tertiary compact" data-action="journal-summary">${icon.share}Share this summary</button></p>` : ''}
    ${monthBars}
    ${yearGridHTML(year, todayISO, streak)}
    <section aria-labelledby="worn-cal-title">
      <header class="cal-head"><h3 id="worn-cal-title">Calendar${range ? `<small class="cal-range"><span class="visually-hidden">, </span>${esc(range)}</small>` : ''}</h3>${pager}</header>
      <p class="muted small cal-hint">Choose a day to log a wear you didn’t at the time.</p><div class="calendar">${weekdays}${cells}</div>
    </section>
    <section><h3>Most worn</h3>${mostList}</section>
    ${praiseList}
    ${pairList}
    <section><h3>Gathering dust</h3>${list ? `<p class="muted small journal-scope">From ${esc(list)}: in rotation, not worn in 30 days.</p>` : ''}${dustList}</section>
    <div class="action-row end">
      <button class="btn secondary" data-action="journal-export">${icon.download}Export</button>
      <button class="btn ${confirmClear ? 'secondary danger' : 'tertiary'}" data-action="journal-clear">${icon.remove}${confirmClear ? 'Press again to clear' : 'Clear history'}</button>
    </div>
    <p class="muted small">Logged with “Wear this”, or on the calendar. History stays on this device; Export saves it, with everything else you’ve added, as a file Settings can restore.</p>
  </section>`;
}

// How many pages back the calendar is turned, for the visit: re-renders and
// Back keep it, a new visit starts on today's.
let wornPage = 0;

// Worn as its pane draws it: the span's stats over journalData's (whose own
// are Gathering dust's 30 days), the calendar's page, and the list being
// ranked, named when the span's wears reach past it.
function wornData() {
  const today = wornToday();
  const data = journalData(today);
  const { days } = spanOf(state.wornSpan);
  const stats = days === 30 ? data.stats : journalStats(state.history, today, days);
  const pages = calendarPages(state.history, today);
  wornPage = Math.min(wornPage, pages);
  return {
    ...data, stats, span: days, pages, page: wornPage,
    calendar: wornPage ? calendarPage(state.history, today, wornPage) : data.calendar,
    months: days > 30 ? wearsByMonth(state.history, today, days) : null,
    streak: wearStreak(state.history, today),
    year: days === 365 ? wearGrid(state.history, today) : null,
    praise: praiseStats(state.history, today, days),
    pairs: pairStats(state.history, today, days),
  };
}

function wornPane() {
  const data = wornData();
  const ranked = new Set(sourceRecords().map(f => f.id));
  const mixed = data.stats.top.some(([id]) => !ranked.has(id));
  const list = !mixed ? null : state.shared ? collectionLabel() : state.active === 'mine' ? 'Mine' : 'David’s wardrobe';
  return wornHTML(data, findRecord, { confirmClear: state.armed === 'journal-clear', list });
}

// Each pane has its own heading, so a screen reader landing on it hears where
// it is. Every pane starts the suggestion pool loading (warmPool), so it's in
// by the time Insights or the Wishlist asks.
export const wardrobe = {
  id: 'wardrobe',
  label: 'Wardrobe',
  icon: 'wardrobe',
  panes: [
    {
      // The list goes by the switch's name: David's wardrobe, Mine, or the shared one's.
      id: 'owned', label: 'Owned', title: () => 'Owned', heading: () => (!state.shared && state.active === 'mine' ? 'Mine' : collectionLabel()), render: ownedPane,
      after() { applyFilter(); watchFilter(); warmPool(); },
    },
    wishlist.wishlistPaneDef,
    {
      id: 'worn', label: 'Worn', title: () => 'Worn', heading: () => 'Wear journal',
      render: wornPane, after() { watchCalendar(); warmPool(); },
    },
    insights.insightsPaneDef,
  ],
};

// ---------- Sheets ----------

// "Aventus by Creed": two results can share a name.
const byBrand = r => (r.brand ? `${r.name} by ${r.brand}` : r.name);

function resultRow(r, i, added) {
  const meta = [r.brand, r.year].filter(Boolean).map(esc).join(' · ');
  const trailing = `<button class="btn secondary compact${added ? ' on' : ''}" data-action="add-result" data-value="${i}" ${added ? 'disabled' : ''} aria-label="${added ? 'Added' : 'Add'} ${esc(byBrand(r))}">${added ? `${icon.check}Added` : `${icon.plus}Add`}</button>`;
  return rowHTML(r, { meta, trailing });
}

const handAdd = label => `<button class="link-btn" data-action="custom">${label}</button>`;

/** What the Add sheet's status line says: searching, how many matched, or what went wrong. */
export function addSheetStatus({ query = '', results = null, busy = false, error = '' }) {
  if (busy) return 'Searching…';
  const found = results === null ? '' : results.length ? `${plural(results.length, 'match', 'matches')} for “${query}”.` : `No matches for “${query}”.`;
  return [found, error].filter(Boolean).join(' ');
}

/**
 * Add bottles. `query`: what was searched; `draft`: the field as typed since
 * (kept on every keystroke, so a render, like coming back to the tab, keeps it).
 */
export function addSheetHTML({ query = '', draft = null, results = null, busy = false, error = '' }, ownedIds) {
  const list = results === null ? ''
    : results.length === 0 ? `<p class="muted small">No matches for “${esc(query)}”. Check the spelling, or ${handAdd('add it yourself')}.</p>`
    : `<ul class="rows results">${results.map((r, i) => resultRow(r, i, ownedIds.has(r.id))).join('')}</ul>`;
  return sheetFrame('add-title', `
      <h2 id="add-title" class="sheet-title">Add bottles</h2>
      <p class="muted lede">Search every fragrance on Fragrantica. Brand plus name works best.</p>
      <form class="search-form" data-form="search">
        <label class="filter big">${icon.search}<input type="search" id="add-q" name="q" data-field="add-q" placeholder="e.g. Dior Sauvage" autocomplete="off" value="${esc(draft ?? query)}" aria-label="Fragrance" enterkeyhint="search"></label>
        <button type="submit" class="btn primary" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner small" aria-hidden="true"></span>Searching' : 'Search'}</button>
      </form>
      ${liveHTML('add-live', addSheetStatus({ query, results, busy, error }))}
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      ${list}
      <div class="sheet-bar${results?.length ? ' spread' : ''}">
        ${results?.length && !busy ? `<span class="muted">Not listed? ${handAdd('Add it yourself')}</span>` : ''}
        <button class="btn secondary" data-action="close-sheet">Done</button>
      </div>`);
}

/** The pasted lines' bottles to add: ticked, not in Mine already, each once. */
export const importPicks = rows => [...new Map(rows.filter(r => r.match && r.checked && !r.owned).map(r => [r.match.id, r.match])).values()];

/**
 * What Paste a list's status line says: looking, what it found, or what went
 * wrong, and how many lines past the first ones wait for another round (`more`).
 */
export function importSheetStatus({ rows = null, busy = false, error = '', more = 0 }) {
  if (!rows) return error;
  const left = more ? `${plural(more, 'more line')} left for the next round.` : '';
  if (busy) return [`Looking up ${plural(rows.length, 'line')}…`, left].filter(Boolean).join(' ');
  const found = rows.filter(r => r.match).length, owned = rows.filter(r => r.match && r.owned).length;
  return [`Found ${found} of ${plural(rows.length, 'line')}.`, owned ? `${owned} already in Mine.` : '', left, error].filter(Boolean).join(' ');
}

/**
 * Paste a list: the text box, then a row per line with its match. More lines
 * than `maxLines`: the first ones are looked up and the rest (`more` of them)
 * come back in the box once those are added; `carried` says the box holds them.
 */
export function importSheetHTML({ text = '', rows = null, busy = false, error = '', more = 0, carried = 0 }, maxLines) {
  let body;
  if (!rows) {
    body = `${carried ? `<p class="notice">The last ${plural(carried, 'line')} of your list, ready for another round.</p>` : ''}
      <form class="import-form" data-form="import">
        <textarea id="import-text" name="text" data-field="import-text" rows="8" placeholder="Dior Sauvage&#10;Liquid Brun&#10;Khadlaj Cream Velvet" aria-label="Fragrance list">${esc(text)}</textarea>
        <button class="btn primary block" type="submit">Find matches</button>
      </form>`;
  } else {
    const picked = importPicks(rows).length;
    // Each row's controls name its line: "Add it yourself" alone, said
    // twelve times, wouldn't say which.
    const yourself = (i, line, cls) => `<button class="${cls}" data-action="custom-row" data-value="${i}">${cls === 'link-btn' ? '' : icon.plus}Add it yourself<span class="visually-hidden">: ${esc(line)}</span></button>`;
    body = `${more ? `<p class="notice">Only the first ${maxLines} lines. Add these, and ${more === 1 ? 'the last line comes' : `the other ${more} come`} back here for another round.</p>` : ''}
    <ul class="rows import-rows">${rows.map((r, i) => {
      if (r.status === 'pending') return `<li class="row pending"><span class="row-main"><span class="spinner" aria-hidden="true"></span><span class="row-text"><b>${esc(r.line)}</b><small>Looking…</small></span></span></li>`;
      if (!r.match) return `<li class="row"><span class="row-main"><span class="miss">?</span><span class="row-text"><b>${esc(r.line)}</b><small>${esc(r.note || 'Not found')}</small></span></span>
        ${yourself(i, r.line, 'btn secondary compact')}</li>`;
      const meta = r.weak
        ? `${esc(r.match.brand)} · Closest match for “${esc(r.line)}”. Not it? ${yourself(i, r.line, 'link-btn')}`
        : [r.match.brand, `for “${r.line}”`].filter(Boolean).map(esc).join(' · ');
      // One you have already is marked, not ticked: adding it again adds nothing.
      const trailing = r.owned ? `<span class="owned-tag">${icon.check}In Mine</span>`
        : `<button class="check${r.checked ? ' on' : ''}" role="checkbox" aria-checked="${r.checked}" data-action="import-toggle" data-value="${i}" aria-label="Add ${esc(byBrand(r.match))}, for “${esc(r.line)}”">${icon.check}</button>`;
      return rowHTML(r.match, { meta, trailing, cls: r.weak ? 'wrap' : '' });
    }).join('')}</ul>
    <div class="sheet-bar">
      <button class="btn tertiary" data-action="import" ${busy ? 'disabled' : ''}>Start over</button>
      <button class="btn primary" data-action="import-confirm" ${busy || !picked ? 'disabled' : ''}>${icon.plus}<span>Add ${plural(picked, 'bottle')}</span></button>
    </div>`;
  }
  return sheetFrame('import-title', `
      <h2 id="import-title" class="sheet-title" tabindex="-1">Paste a list</h2>
      <p class="muted lede">One fragrance per line, up to ${maxLines} at a time. Copy it from your notes or your Fragrantica wardrobe page.</p>
      ${liveHTML('import-live', importSheetStatus({ rows, busy, error, more }))}
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      ${body}`);
}

const TIMES = [['day', 'Day'], ['night', 'Night'], ['both', 'Day & night']];

const ORDINAL = ['strongest', '2nd', '3rd', '4th', '5th', '6th'];

/**
 * A bottle no database has. Chips run from rich to fresh, as in ACCORDS, and
 * are one Tab stop: arrow keys move between them (chipKeys), and `chip` is
 * the one Tab lands on (the last one moved to, else the strongest chosen,
 * else the first). `invalid`: the field the error is about ('name' or
 * 'accords').
 */
export function customSheetHTML({ name = '', brand = '', accords = [], seasons = [], time = null, error = '', invalid = null, chip = null, back = null }, maxAccords) {
  const all = Object.keys(ACCORDS);
  const full = a => !accords.includes(a) && accords.length >= maxAccords;
  const stop = [chip, accords[0], all[0]].find(a => a && all.includes(a) && !full(a));
  const accordChip = a => {
    const rank = accords.indexOf(a);
    // The badge's number, said as a word after the name: "cacao, strongest".
    const badge = rank >= 0 ? `<b aria-hidden="true">${rank + 1}</b>` : '';
    return `<button type="button" class="pick-chip${rank >= 0 ? ' on' : ''}" style="--c:${accordColor(a)}" data-action="accord" data-value="${esc(a)}" aria-pressed="${rank >= 0}" tabindex="${a === stop ? 0 : -1}"${full(a) ? ' disabled' : ''}>${badge}${esc(accordLabel(a))}${rank >= 0 ? `<span class="visually-hidden">, ${ORDINAL[rank] ?? rank + 1}</span>` : ''}</button>`;
  };
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const described = what => (error && invalid === what ? ' aria-invalid="true" aria-describedby="custom-error"' : '');
  // The error sits by the field it's about, else above the buttons.
  const errorAt = where => (error && (invalid ?? 'end') === where ? `<p class="error" id="custom-error">${esc(error)}</p>` : '');
  return sheetFrame('custom-title', `
      <h2 id="custom-title" class="sheet-title">Add it yourself</h2>
      <p class="muted lede">For bottles no database has. Picks work from the accords you choose. Fragrantica or the brand’s site usually lists them.</p>
      <form class="custom-form" data-form="custom" novalidate>
        <label class="name-field">Name
          <input type="text" id="custom-name" name="name" data-field="custom-name" value="${esc(name)}" maxlength="80" autocomplete="off" enterkeyhint="next"${described('name')}>
        </label>
        ${errorAt('name')}
        <label class="name-field">Brand
          <input type="text" name="brand" data-field="custom-brand" value="${esc(brand)}" maxlength="80" autocomplete="off" placeholder="Optional">
        </label>
        <fieldset${error && invalid === 'accords' ? ' aria-describedby="custom-error"' : ''}>
          <legend>Main accords, strongest first <span>${accords.length} of ${maxAccords}</span><span class="visually-hidden">. Arrow keys move between them.</span></legend>
          ${errorAt('accords')}
          <div class="pick-chips">${all.map(accordChip).join('')}</div>
        </fieldset>
        <fieldset>
          <legend>When do you wear it? <span>Optional</span></legend>
          <div class="when">
            ${segHTML(SEASONS.map(s => ({ value: s, label: cap(s), on: seasons.includes(s) })), { action: 'season', label: 'Seasons' })}
            ${segHTML(TIMES.map(([t, label]) => ({ value: t, label, on: time === t })), { action: 'time', label: 'Time of day' })}
          </div>
        </fieldset>
        ${errorAt('end')}
        ${liveHTML('custom-live', error && invalid !== 'name' ? error : '')}
        <div class="sheet-bar">
          ${back ? '<button class="btn secondary" type="button" data-action="custom-back">Back</button>' : ''}
          <button class="btn primary" type="submit">${icon.plus}<span>${back?.kind === 'import' ? 'Use for this line' : 'Add to Mine'}</span></button>
        </div>
      </form>`);
}

/**
 * A share link to copy by hand, where neither the share sheet nor the
 * clipboard took it: the whole link in a field, selected, and Copy. With
 * `claude`, the wear journal's Copy for Claude token the same way; with
 * `bottle` (its name), the link to one bottle's page; with `summary`,
 * Worn's summary in words; with `score`, Insights' score in words.
 */
export function shareSheetHTML({ url, name = '', copied = false, claude = false, bottle = '', summary = false, score = false }) {
  const words = claude
    ? { title: 'Copy for Claude', lede: 'Paste it to Claude so its picks know what you’ve worn: your last ten days of wears, your stars and the bottles you switched off. No places.', field: 'For Claude', copy: 'Copy', done: 'Copied' }
    : summary
    ? { title: 'Share your summary', lede: 'Your wears in a few sentences, to paste anywhere. No places or dates.', field: 'Summary', copy: 'Copy', done: 'Copied' }
    : score
    ? { title: 'Share your score', lede: 'Your wardrobe’s score in a sentence or two, to paste anywhere. No bottle names.', field: 'Score', copy: 'Copy', done: 'Copied' }
    : bottle
    ? { title: 'Share link', lede: `Send it to anyone: it opens ${esc(bottle)} in Almanac, with what it smells like and how it would suit their own bottles.`, field: 'Link', copy: 'Copy link', done: 'Link copied' }
    : { title: 'Share link', lede: `Send it to anyone: it opens ${name ? `${esc(name)}’s` : 'these'} bottles in Almanac, ranked for their weather.`, field: 'Link', copy: 'Copy link', done: 'Link copied' };
  return sheetFrame('share-title', `
      <h2 id="share-title" class="sheet-title">${words.title}</h2>
      <p class="muted lede">${words.lede}</p>
      <label class="name-field">${words.field}
        <input type="text" id="share-url" data-action="share-select" value="${esc(url)}" readonly autocomplete="off" spellcheck="false">
      </label>
      ${liveHTML('share-live', copied === true ? words.done : copied || '')}
      ${typeof copied === 'string' ? `<p class="muted small">${esc(copied)}</p>` : ''}
      <div class="sheet-bar">
        <button class="btn secondary" data-action="close-sheet">Done</button>
        <button class="btn primary${copied === true ? ' on' : ''}" data-action="share-copy">${copied === true ? `${icon.check}<span>Copied</span>` : `${icon.paste}<span>${words.copy}</span>`}</button>
      </div>`);
}

// ---------- Logging a wear after the fact ----------

const SLOT_WORDS = { day: 'by day', night: 'at night' };

/** A day gone by as the log names it: "Today, Nov 2", "Yesterday, Nov 1", "Sat, Oct 31". */
export function logDayTitle(dateISO, todayISO) {
  const day = dateISO === todayISO ? 'Today' : dateISO === shiftISO(todayISO, -1) ? 'Yesterday' : weekdayShort(dateISO);
  return `${day}, ${shortDate(dateISO)}`;
}

// A window gone by in a sentence ("last night", "Sat night, Oct 31"): src/ui.js's, which a bottle's page says too.
export { loggedWhen };

// The bottles to log, most recently worn first (then by name), as the sheet
// lists them. `lastWorn`: id -> the date of its latest wear.
export function logOrder(bottles, lastWorn) {
  return [...bottles].sort((a, b) => (lastWorn.get(b.id) ?? '').localeCompare(lastWorn.get(a.id) ?? '') || a.name.localeCompare(b.name));
}

/**
 * Log a wear on a day gone by or today, for one not logged at the time
 * (Worn's calendar; Now's "Wore something this morning?"): which window, the
 * day's wears with Clear, and the switched-on bottles to choose from with a
 * filter. s = { dateISO, slot, filter, said: what the status line last
 * said }. `bottles` in logOrder; `worn`: { day, night }, each { id, f: its
 * record or null, praise: its compliments } or null; `lastWorn`: id ->
 * date; `todayISO`. Each wear logged can take a compliment, or give one
 * back (`journal-log-praise`).
 */
export function logSheetHTML({ dateISO, slot, filter = '', said = '' }, { bottles, worn, lastWorn, todayISO }) {
  const seg = segHTML(['day', 'night'].map(k => ({ value: k, label: k === 'day' ? 'Day' : 'Night', icon: slotIcon(k), on: k === slot })), { action: 'journal-log-slot', label: 'When you wore it', cls: 'wide' });
  const nameOf = w => w.f?.name ?? 'A bottle from another list';
  const logged = ['day', 'night'].filter(k => worn[k]).map(k => {
    const n = worn[k].praise ?? 0, whose = `: ${esc(nameOf(worn[k]))} ${SLOT_WORDS[k]}`;
    const praise = `data-action="journal-log-praise" data-id="${esc(worn[k].id)}" data-slot="${k}"`;
    return `<li class="log-worn-item">
      <span class="log-slot">${slotIcon(k)}</span><span class="row-text"><b>${esc(nameOf(worn[k]))}</b><small>${k === 'day' ? 'Day' : 'Night'}${worn[k].with ? ` · with ${esc(worn[k].with)}` : ''}${n ? ` · ${esc(plural(n, 'compliment'))}` : ''}</small></span>
      <button class="btn tertiary compact" data-action="journal-log-clear" data-slot="${k}" data-id="${esc(worn[k].id)}">Clear<span class="visually-hidden">${whose}</span></button>
      <span class="log-praise">
        <button class="btn tertiary compact" ${praise} data-by="1"${n >= MAX_PRAISE ? ' disabled' : ''}>${icon.praise}<span>${n ? 'Another compliment' : 'Got a compliment'}<span class="visually-hidden">${whose}</span></span></button>
        ${n ? `<button class="btn tertiary compact" ${praise} data-by="-1">Take one off<span class="visually-hidden">${whose}</span></button>` : ''}
      </span>
    </li>`;
  }).join('');
  const q = filter.trim().toLowerCase();
  let shown = 0;
  const rows = bottles.map(f => {
    const name = `${f.name} ${f.brand}`.toLowerCase();
    const hit = !q || name.includes(q);
    if (hit) shown++;
    const on = worn[slot]?.id === f.id;
    const last = lastWorn.get(f.id);
    const meta = on ? `Logged ${SLOT_WORDS[slot]}` : [f.brand, last && `worn ${relativeDay(last, todayISO)}`].filter(Boolean).join(' · ');
    return `<li class="row" data-name="${esc(name)}"${hit ? '' : ' hidden'}><button class="row-main log-pick" data-action="journal-log-pick" data-id="${esc(f.id)}"${on ? ' aria-disabled="true"' : ''}>
        ${img(f)}<span class="row-text"><b>${esc(f.name)}</b><small>${esc(meta)}</small></span>${on ? `<span class="check on" aria-hidden="true">${icon.check}</span>` : ''}
      </button></li>`;
  }).join('');
  const search = bottles.length > 8
    ? `<label class="filter">${icon.search}<input type="search" id="log-filter" data-field="journal-log-filter" placeholder="Filter ${bottles.length} bottles" value="${esc(filter)}" autocomplete="off" aria-label="Filter bottles"></label>`
    : '';
  return sheetFrame('log-title', `
      <h2 id="log-title" class="sheet-title">${esc(logDayTitle(dateISO, todayISO))}</h2>
      <p class="muted lede">Log what you wore that you didn’t at the time, and picks give it a rest.</p>
      ${seg}
      ${logged ? `<ul class="log-worn" aria-label="Logged">${logged}</ul>` : ''}
      <p class="list-title" id="log-list-title">What you wore ${SLOT_WORDS[slot]}</p>
      ${search}
      ${bottles.length ? `<ul class="rows log-rows" aria-labelledby="log-list-title">${rows}</ul><p class="muted small log-empty"${shown || !q ? ' hidden' : ''}>No bottles match.</p>`
        : '<p class="muted small">Every bottle is switched off. Turn some back on in Owned to log them.</p>'}
      ${liveHTML('log-live', said)}
      <div class="sheet-bar">
        <button class="btn secondary" data-action="close-sheet">Done</button>
      </div>`);
}

// The log sheet from the journal: the bottles switched on in the list being
// ranked, and what the day has logged from any list.
function logSheet(s) {
  const today = todayISO();
  const { lastWorn } = journalStats(state.history, today);
  const wearOn = k => {
    const h = wornIn(state.history, s.dateISO, k);
    // Two bottles layered: the one that went on first is the wear, the other its `with`.
    const partner = h && partnerOf(h);
    return h ? { id: h.id, f: findRecord(h.id), praise: h.praise ?? 0, ...(partner && { with: findRecord(partner)?.name ?? 'a bottle from another list' }) } : null;
  };
  return logSheetHTML(s, { bottles: logOrder(activeFragrances(), lastWorn), worn: { day: wearOn('day'), night: wearOn('night') }, lastWorn, todayISO: today });
}


// Where a wear logged after the fact was worn: on the saved trip's place on
// a day the trip covers (Now's "Wore something this morning?" sits under its
// card while it's under way), else at home.
function wornAt(dateISO) {
  const trip = loadTrip();
  return trip && trip.fromISO <= dateISO && dateISO <= trip.toISO ? trip.place : state.loc;
}

// Filters the log sheet's rows in place, so typing keeps focus, and says how
// many are left once typing pauses, in the sheet's status line: the count
// becomes its message (data-say, and the sheet's `said` for a redraw), or
// say() would leave the line to the one it was drawn with (none, or a
// Clear's).
let logSaid = null;
function filterLog() {
  const q = (state.sheet?.filter ?? '').trim().toLowerCase();
  const rows = document.querySelectorAll('#sheet .log-rows li[data-name]');
  let shown = 0;
  rows.forEach(li => {
    li.hidden = Boolean(q) && !li.dataset.name.includes(q);
    if (!li.hidden) shown++;
  });
  const empty = document.querySelector('#sheet .log-empty');
  if (empty) empty.hidden = shown > 0 || !q;
  clearTimeout(logSaid);
  logSaid = setTimeout(() => {
    const live = document.getElementById('log-live');
    if (!live || state.sheet?.kind !== 'journal-log') return;
    const text = shown ? plural(shown, 'bottle') : 'No bottles match';
    state.sheet.said = live.dataset.say = text;
    say('log-live', text);
  }, 400);
}

// A form not saved yet (the shell holds an out-of-sight version reload for it): a want's note being written.
export const unsaved = () => wishlist.noteUnsaved();

export const sheets = {
  add: s => addSheetHTML(s, new Set(state.mine.records.map(r => r.id))),
  'share-link': shareSheetHTML,
  import: s => importSheetHTML(s, MAX_IMPORT_LINES),
  custom: s => customSheetHTML(s, MAX_CUSTOM_ACCORDS),
  'journal-log': logSheet,
  ...insights.sheets,
};

// ---------- Search, paste, enter by hand ----------

// Sheets redraw whole on every change. This keeps focus on the control that
// had it (its successor by id or data attributes), else on `fallback` in the
// sheet, never on <body>, where the next Tab would start the page over; then
// the sheet's status line says what changed (speak, parts.js).
function redrawSheet(app, patch, fallback = '.sheet-close') {
  const el = document.activeElement;
  const id = el?.id;
  const caret = typeof el?.selectionStart === 'number' ? [el.selectionStart, el.selectionEnd] : null;
  app.keepingFocus(el, '#sheet', () => app.updateSheet(patch));
  // A control that went with nothing in its place leaves focus on Close
  // (renderSheet's last resort): the fallback is nearer where it was, and
  // Enter pressed again shouldn't close the sheet.
  const lost = el && !el.isConnected && !el.matches('.sheet-close') && document.activeElement?.matches('#sheet .sheet-close');
  const now = focusInSheet({ force: lost }, id && `#${CSS.escape(id)}`, fallback);
  // A text field drawn again keeps its caret where it was.
  if (caret && now && now.id === id) {
    try { now.setSelectionRange(...caret); } catch {} // not every input type has a caret
  }
  speak(document.getElementById('sheet'));
}

// Focus stays in the sheet: where it is (unless `force`), else on the first
// of `targets` there that can take it. Returns the element it landed on.
function focusInSheet({ force = false }, ...targets) {
  const sheet = document.getElementById('sheet');
  if (!state.sheet || !sheet || (!force && sheet.contains(document.activeElement))) return null;
  for (const sel of targets.filter(Boolean)) {
    const el = sheet.querySelector(sel);
    if (el && !el.disabled) {
      el.focus();
      return el;
    }
  }
  return null;
}

// After the await, the answer goes only to the Add sheet that asked.
async function runSearch(app, query) {
  redrawSheet(app, { query, busy: true, error: '' }, '#add-q');
  const current = () => state.sheet?.kind === 'add' && state.sheet.query === query;
  try {
    // Offline, the bottles on this device still answer, with the error.
    const { results, error } = await findBottles(query);
    if (current()) redrawSheet(app, { results: results.length || !error ? results : null, busy: false, error }, '#add-q');
  } catch (err) {
    if (current()) redrawSheet(app, { busy: false, error: err.message }, '#add-q');
  }
}

/**
 * The bottle a pasted line gets, and whether it's ticked: one whose every
 * name word was typed (`nameMatches`), the wardrobe's and catalog's (`local`)
 * before the library's (`hits`); else the closest guess, unticked (`weak`).
 * "Hawas" doesn't tick Hawas Elixir, though every word typed is in it, and
 * search answers with near misses too ("Caramello" for "Caramellino").
 */
export function lineMatch(line, local = null, hits = []) {
  if (local && nameMatches(line, local)) return { match: local, checked: true, weak: false };
  const hit = hits.find(r => nameMatches(line, r));
  if (hit) return { match: hit, checked: true, weak: false };
  const guess = hits[0] ?? local ?? null;
  return { match: guess, checked: false, weak: Boolean(guess) };
}

async function runImport(app, text) {
  // Past the first MAX_IMPORT_LINES, the lines wait (`rest`) for another
  // round, tidied as importLines reads them ("Name by Brand" kept).
  const all = importLines(text, Infinity);
  const lines = all.slice(0, MAX_IMPORT_LINES);
  const rest = all.slice(MAX_IMPORT_LINES).map(l => (l.brand ? `${l.name} by ${l.brand}` : l.name)).join('\n');
  if (!lines.length) {
    redrawSheet(app, { text, error: 'Paste at least one fragrance name.' }, '#import-text');
    return document.getElementById('import-text')?.focus();
  }
  const job = {};
  const rows = lines.map(l => ({ ...l, status: 'pending', match: null, checked: false, weak: false }));
  // The text box makes way for the list: focus goes to the sheet's title,
  // just above it, while the status line says how the lookup goes.
  redrawSheet(app, { text, job, rows, busy: true, error: '', more: all.length - lines.length, rest, carried: 0 }, '#import-title');
  // Bottles in Mine already come marked, not ticked: adding one adds nothing.
  const mine = new Set(state.mine.records.map(r => r.id));
  const mark = (match, checked) => ({ match, owned: Boolean(match && mine.has(match.id)), checked: checked && !(match && mine.has(match.id)) });
  let stopped = '';
  for (const [i, { line }] of lines.entries()) {
    // The wardrobe and catalog first; the library unless one of them is it.
    const local = localMatches(line, knownBottles(), 1)[0];
    let hits = null;
    if (!(local && nameMatches(line, local)) && !stopped) {
      try {
        hits = await library.search(line);
      } catch (err) {
        stopped = err.message; // offline: the rest go unasked
      }
    }
    const { match, checked, weak } = lineMatch(line, local, hits ?? []);
    const found = match ? { ...mark(match, checked), weak } : { ...mark(null, false), note: hits ? '' : stopped };
    if (!patchImport(app, job, { row: i, patch: { ...found, status: 'done' } })) return;
  }
  patchImport(app, job, { busy: false });
}

// The list keeps filling in while "Add it yourself" is open over it: each
// result lands in whichever copy of this import sheet is current (the open
// one, or the one the custom sheet returns to), one row at a time, so ticks
// and hand-entered rows made meanwhile stay. False once the list is gone.
function patchImport(app, job, { row = -1, patch = {}, busy }) {
  const s = state.sheet;
  const target = s?.kind === 'import' && s.job === job ? s
    : s?.kind === 'custom' && s.back?.kind === 'import' && s.back.job === job ? s.back
    : null;
  if (!target) return false;
  const next = { rows: target.rows.map((r, i) => (i === row ? { ...r, ...patch } : r)) };
  if (busy !== undefined) next.busy = busy;
  if (target === s) redrawSheet(app, next, '#import-title');
  else s.back = { ...target, ...next };
  return true;
}

// A bottle entered by hand, opened from Owned, Add bottles or an unmatched
// row of a pasted list (`row`); `back` is the sheet to return to.
function customSheet({ name = '', brand = '', row = null }) {
  watchChips();
  return { kind: 'custom', name, brand, accords: [], seasons: [], time: null, error: '', invalid: null, chip: null, back: state.sheet, row };
}

// A field that's wrong takes focus, marked invalid and described by the
// error (customSheetHTML); the accords' error is also said aloud, since
// landing on a chip doesn't read the group's description.
function markInvalid(app, patch, field) {
  const at = field === 'name' ? '#custom-name' : '.pick-chip[tabindex="0"]';
  redrawSheet(app, { ...patch, invalid: field }, at);
  document.querySelector(`#sheet ${at}`)?.focus();
}

function saveCustom(app, name, brand) {
  const s = state.sheet;
  if (!name) return markInvalid(app, { name, brand, error: 'Give it a name.' }, 'name');
  if (!s.accords.length) return markInvalid(app, { name, brand, error: 'Pick at least one accord.' }, 'accords');
  const record = customRecord({ name, brand, accords: s.accords, seasons: s.seasons, time: s.time });
  if (!record) return markInvalid(app, { name, brand, error: 'Pick at least one accord.' }, 'accords');
  if (s.back?.kind === 'import') {
    // Fills that row of the pasted list, ticked; the list's Add button saves
    // it. Focus goes to that row's tick.
    const rows = s.back.rows.map((r, i) => (i === s.row ? { ...r, match: record, checked: true, owned: false, weak: false, note: '' } : r));
    app.openSheet({ ...s.back, rows });
    return document.querySelector(`#sheet [data-action="import-toggle"][data-value="${s.row}"]`)?.focus();
  }
  app.addToMine(record);
  if (s.back) app.openSheet(s.back);
  else app.closeSheet();
  app.render();
  app.showToast(`<span>${esc(toastName(record.name))} added to Mine</span>`);
}

// The accord chips are one Tab stop (customSheetHTML): arrow keys move
// along them, Up and Down to the nearest chip in the row above or below
// (they wrap), Home and End to the ends. Listens once, from the first
// custom sheet.
const CHIP_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
let chipsWatched = false;
function watchChips() {
  if (chipsWatched || typeof document === 'undefined') return;
  chipsWatched = true;
  document.addEventListener('keydown', chipKeys);
}
function chipKeys(e) {
  const from = e.target.closest?.('.pick-chips .pick-chip');
  if (!from || !CHIP_KEYS.includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  const chips = [...from.parentElement.querySelectorAll('.pick-chip:not(:disabled)')];
  const i = chips.indexOf(from);
  let next = { Home: chips[0], End: chips.at(-1), ArrowLeft: chips[i - 1], ArrowRight: chips[i + 1] }[e.key];
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const at = from.getBoundingClientRect(), x = at.left + at.width / 2;
    const down = e.key === 'ArrowDown';
    const rows = chips.map(c => [c, c.getBoundingClientRect()]).filter(([, r]) => (down ? r.top > at.bottom - 2 : r.bottom < at.top + 2));
    const top = down ? Math.min(...rows.map(([, r]) => r.top)) : Math.max(...rows.map(([, r]) => r.top));
    const dist = r => Math.abs(r.left + r.width / 2 - x);
    next = rows.filter(([, r]) => r.top === top).sort((a, b) => dist(a[1]) - dist(b[1]))[0]?.[0];
  }
  if (!next) return;
  from.tabIndex = -1;
  next.tabIndex = 0;
  next.focus();
  if (state.sheet?.kind === 'custom') state.sheet.chip = next.dataset.value;
}

async function share(app) {
  const records = activeFragrances();
  if (!records.length) return;
  const name = state.shared?.name ?? (state.active === 'mine' ? state.mine.name.trim() : 'David');
  let url;
  try {
    url = shareURL(records, name);
    if (navigator.share) {
      await navigator.share({ title: 'Almanac', text: name ? `${name}’s fragrance picks` : 'Fragrance picks', url });
      return;
    }
    await navigator.clipboard.writeText(url);
    app.showToast('<span>Share link copied</span>');
  } catch (err) {
    if (!url) return app.showToast('<span>Couldn’t make a share link</span>', { tone: 'error' });
    // Too long for a toast: the link goes in a sheet, selected, to copy by hand.
    if (err?.name === 'AbortError') return;
    app.openSheet({ kind: 'share-link', url, name });
    document.getElementById('share-url')?.select();
  }
}

// Copy, from the share sheet: the clipboard, else the browser's copy of the
// selected field, else a line saying to copy it by hand. Focus stays on Copy
// (selecting the field takes it there) unless it's down to copying by hand,
// when the field, selected, has it.
async function copyShare(el, app) {
  const s = state.sheet;
  const field = document.getElementById('share-url');
  let copied;
  try {
    await navigator.clipboard.writeText(s.url);
    copied = true;
  } catch {
    const had = document.activeElement === el;
    field?.select();
    try { copied = document.execCommand('copy'); } catch { copied = false; }
    if (had && el.isConnected) el.focus({ preventScroll: true });
  }
  if (state.sheet !== s) return;
  app.keepingFocus(el, '#sheet', () => app.updateSheet({ copied: copied || `Couldn’t copy from here. ${s.claude ? 'It’s' : 'The link is'} selected: copy it yourself.` }));
  if (!copied) document.getElementById('share-url')?.select();
  speak(document.getElementById('sheet'));
}

// ---------- Actions ----------

// The Mine that Save as Mine replaced, until its toast's Undo.
let replaced = null; // { mine, active, shared, search }

// An owned bottle's row (its name, which opens it) when it's shown, else Add
// bottles, else the page's heading.
function focusOwned(id) {
  const row = id && document.querySelector(`.owned-list .row-main[data-id="${CSS.escape(id)}"]`);
  const target = (row && !row.closest('li').hidden && row) || document.querySelector('#main [data-action="add"]') || document.getElementById('page-title');
  target?.focus();
}

export const actions = {
  // A rotation switch: in or out of picks, in the list on screen.
  rotation(el, app) {
    const id = el.dataset.id;
    const isDemo = viewingDemo();
    setHidden(state.hiding, id, !hiddenIn(isDemo).has(id), isDemo);
    app.keepingFocus(el, '#app', app.render);
  },
  // Focus moves on to the next bottle in the list (else the one before,
  // else Add bottles), so Tab carries on from where it was. It comes out of
  // Mine as stored (updateMine), so a bottle another tab added stays.
  remove(el, app) {
    if (!state.mine.records.some(r => r.id === el.dataset.id)) return;
    const rows = [...document.querySelectorAll('.owned-list li[data-name]')].filter(li => !li.hidden);
    const at = rows.indexOf(el.closest('li'));
    const next = (rows[at + 1] ?? rows[at - 1])?.querySelector('.row-main')?.dataset.id;
    let removed = null, index = -1;
    updateMine(mine => {
      index = mine.records.findIndex(r => r.id === el.dataset.id);
      if (index >= 0) [removed] = mine.records.splice(index, 1);
    });
    app.render();
    focusOwned(next);
    if (!removed) return; // another tab took it out first: nothing to undo
    state.lastRemoved = { record: removed, index };
    app.showToast(`<span>${esc(toastName(removed.name))} removed</span><button class="btn primary compact" data-action="undo-remove">Undo</button>`);
  },
  // The Undo button goes with its toast: focus goes to the bottle that came back.
  'undo-remove'(el, app) {
    if (!state.lastRemoved) return;
    const { record, index } = state.lastRemoved;
    updateMine(mine => {
      if (!mine.records.some(r => r.id === record.id)) mine.records.splice(index, 0, record);
    });
    state.lastRemoved = null;
    app.render();
    focusOwned(record.id);
    app.hideToast();
  },
  // Which list is ranked: David's wardrobe or Mine.
  collection(el, app) {
    app.setActive(el.dataset.value);
    app.keepingFocus(el, '#app', app.render);
  },
  add(el, app) {
    app.openSheet({ kind: 'add' });
  },
  async 'add-result'(el, app) {
    const i = +el.dataset.value;
    const hit = state.sheet?.results?.[i];
    if (!hit) return;
    let record;
    try {
      [record] = await fullRecords([hit]);
    } catch (err) {
      return redrawSheet(app, { error: err.message }, '#add-q');
    }
    if (!record) return redrawSheet(app, { error: `Couldn’t load ${hit.name}. Try again.` }, '#add-q');
    app.addToMine(record);
    app.render();
    // Its button is now a disabled "Added": focus goes on to the next
    // bottle still to add (else the last one before it), else the search.
    if (state.sheet?.kind === 'add') {
      const open = [...document.querySelectorAll('#sheet [data-action="add-result"]:not(:disabled)')];
      (open.find(b => +b.dataset.value > i) ?? open.at(-1) ?? document.getElementById('add-q'))?.focus();
    }
    app.showToast(`<span>${esc(toastName(record.name))} added to Mine</span>`);
  },
  import(el, app) {
    const again = state.sheet?.kind === 'import';
    app.openSheet({ kind: 'import', text: again ? state.sheet.text : '' });
    // Start over: back to the text, as it was.
    if (again) document.getElementById('import-text')?.focus();
  },
  'import-toggle'(el, app) {
    const rows = state.sheet.rows.map((r, i) => (i === +el.dataset.value ? { ...r, checked: !r.checked } : r));
    app.keepingFocus(el, '#sheet', () => app.updateSheet({ rows }));
  },
  async 'import-confirm'(el, app) {
    const { rest = '', more = 0 } = state.sheet;
    let picked;
    try {
      picked = await fullRecords(importPicks(state.sheet.rows));
    } catch (err) {
      return redrawSheet(app, { error: err.message }, '#import-title');
    }
    // Counts what went in, not what was ticked (nor what another tab added).
    const added = picked.filter(record => app.addToMine(record)).length;
    const said = added ? `Added ${plural(added, 'bottle')}` : 'Nothing new to add';
    // Lines past the first round come back in the box for the next.
    if (rest) {
      app.openSheet({ kind: 'import', text: rest, carried: more });
      app.render();
      document.getElementById('import-text')?.focus();
      return app.showToast(`<span>${said}. The other ${plural(more, 'line')} wait in the box.</span>`, { tone: added ? 'success' : 'info' });
    }
    // Navigating waits for the sheet's history entry to go (src/app/sheets.js).
    app.closeSheet({ then: () => app.navigate('#/wardrobe/owned') });
    app.render();
    app.showToast(`<span>${said}</span>`, { tone: added ? 'success' : 'info' });
  },
  custom(el, app) {
    const s = state.sheet;
    app.openSheet(customSheet({ name: (s?.draft ?? s?.query ?? '').trim() }));
  },
  'custom-row'(el, app) {
    const row = state.sheet.rows[+el.dataset.value];
    app.openSheet(customSheet({ name: row.name, brand: row.brand, row: +el.dataset.value }));
  },
  'custom-back'(el, app) {
    app.openSheet(state.sheet.back);
  },
  accord(el, app) {
    const s = state.sheet;
    const a = el.dataset.value;
    const accords = s.accords.includes(a) ? s.accords.filter(x => x !== a) : [...s.accords, a].slice(0, MAX_CUSTOM_ACCORDS);
    redrawSheet(app, { accords, chip: a, error: '', invalid: null });
  },
  season(el, app) {
    const s = state.sheet;
    const v = el.dataset.value;
    app.keepingFocus(el, '#sheet', () => app.updateSheet({ seasons: s.seasons.includes(v) ? s.seasons.filter(x => x !== v) : [...s.seasons, v] }));
  },
  time(el, app) {
    app.keepingFocus(el, '#sheet', () => app.updateSheet({ time: state.sheet.time === el.dataset.value ? null : el.dataset.value }));
  },
  share: (el, app) => share(app),
  'share-copy': copyShare,
  'share-select': el => el.select(),
  'shared-save'(el, app) {
    const s = state.shared;
    if (!s || s.loading) return;
    if (state.mine.records.length && state.armed !== 'shared-save') {
      state.armed = 'shared-save';
      app.keepingFocus(el, '#app', app.renderPage);
      return;
    }
    state.armed = null;
    // A Mine with bottles in it can come back (Undo): the bottles, the list
    // that was ranked and the link on screen, as they were.
    replaced = state.mine.records.length ? { mine: state.mine, active: state.active, shared: s, search: location.search } : null;
    // The link's name goes with its bottles (Brooke's, saved by Brooke), so
    // her own share links carry it; an unnamed link keeps Mine's.
    state.mine = { name: s.name || state.mine.name || '', records: s.records };
    saveMine(state.mine);
    app.setActive('mine');
    app.render();
    app.showToast(`<span>Saved as Mine</span>${replaced ? '<button class="btn primary compact" data-action="shared-save-undo">Undo</button>' : ''}`);
  },
  // Mine back as it was, ranked as it was, under the link it replaced.
  'shared-save-undo'(el, app) {
    if (!replaced) return;
    const { mine, active, shared, search } = replaced;
    replaced = null;
    state.mine = mine;
    saveMine(state.mine);
    app.setActive(active);
    state.shared = shared;
    const url = new URL(location.href);
    url.search = search;
    history.replaceState(history.state, '', url.href);
    app.render();
    (document.querySelector('#main [data-action="shared-save"]') ?? document.getElementById('page-title'))?.focus();
    app.hideToast();
  },
  'shared-close'(el, app) {
    app.closeShared();
    app.render();
  },
  // With your own ratings and skin nudges (src/skin.js) and the plans made at home (src/events.js), for journal-check.
  'journal-export'() {
    const data = backupExport(journalExport(state.history, state.loc, hiddenIn(true), { skin: loadSkin(), events: state.events }), deviceStores());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    // Named by the device's date: an evening export in the Americas is already tomorrow in UTC.
    a.download = `almanac-journal-${deviceToday()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  // The last ten days, stars, switched-off bottles and planned days and
  // nights as a short token (journalToken) for Claude's picks and the
  // Omarchy widget: the clipboard, else the share sheet's field, selected,
  // to copy by hand.
  async 'journal-claude'(el, app) {
    const token = journalToken(state.history, hiddenIn(true), loadSkin(), { todayISO: deviceToday(), events: state.events });
    try {
      await navigator.clipboard.writeText(token);
      app.showToast('<span>Copied your last ten days, stars and switched-off bottles (no places). Paste it to Claude.</span>');
    } catch {
      app.openSheet({ kind: 'share-link', url: token, claude: true });
      document.getElementById('share-url')?.select();
    }
  },
  // The span's wears in a few sentences (wornSummary), to send someone: the
  // share sheet, else the clipboard, else the sheet to copy it by hand.
  async 'journal-summary'(el, app) {
    const text = wornSummary(wornData(), findRecord, wornToday());
    if (!text) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Almanac', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      app.showToast('<span>Summary copied</span>');
    } catch (err) {
      if (err?.name === 'AbortError') return;
      app.openSheet({ kind: 'share-link', url: text, summary: true });
      document.getElementById('share-url')?.select();
    }
  },
  // A day on Worn's calendar, or Now's "Wore something this morning?": the
  // log sheet for it, on the window asked for, else the first with nothing
  // logged. Never a day ahead.
  'journal-log'(el, app) {
    const { date: dateISO, slot } = el.dataset;
    if (!dateISO || dateISO > wornToday()) return;
    const empty = ['day', 'night'].find(k => !wornIn(state.history, dateISO, k)) ?? 'day';
    app.openSheet({ kind: 'journal-log', dateISO, slot: slot === 'day' || slot === 'night' ? slot : empty, filter: '', said: '' });
    // Its status line starts afresh, so a filter's count said the last time
    // it was open is said again.
    const sheet = globalThis.document?.getElementById('sheet');
    if (sheet) speak(sheet);
  },
  'journal-log-slot'(el, app) {
    redrawSheet(app, { slot: el.dataset.value, said: '' });
  },
  // Logged after the fact: no live window, so no weather or pick to stamp
  // and no use (it counts as untagged), on the place it was worn (wornAt;
  // one that replaces a wear keeps that one's, toggleWear). It sets the
  // window's wear to the bottle chosen, read from the journal as stored:
  // another tab may have logged it since the sheet was drawn (a storage
  // event leaves an open sheet as it is), and toggling would clear it, as
  // Wear this checks (wearSettled). The sheet closes on the calendar, now
  // showing it, and the toast says what changed.
  'journal-log-pick'(el, app) {
    const s = state.sheet;
    if (s?.kind !== 'journal-log') return;
    const id = el.dataset.id;
    state.history = loadHistory();
    const was = wornIn(state.history, s.dateISO, s.slot);
    // Drawn as the window's wear, and still it.
    if (was?.id === id && el.getAttribute('aria-disabled') === 'true') return;
    if (was?.id !== id) state.history = toggleWear(id, s.dateISO, s.slot, wornAt(s.dateISO));
    app.render();
    app.closeSheet();
    const name = toastName(findRecord(id)?.name ?? '');
    const when = loggedWhen(s.dateISO, s.slot, todayISO());
    const text = was?.id === id ? `${name || 'It'} was already logged for ${when}.`
      : `Logged ${name || 'it'} for ${when}${was ? `, in place of ${toastName(findRecord(was.id)?.name ?? 'a bottle from another list')}` : ''}.`;
    app.showToast(`<span>${esc(text)}</span>`);
  },
  // Clear stays in the sheet, to log another in its place. It clears only
  // the wear it was drawn for, as the journal stores it: another tab may
  // have cleared the window or logged another bottle since, which the sheet
  // then shows and says. Focus goes to the other wear's Clear, else to the
  // window's toggle; with another bottle left in the window, to its Clear.
  'journal-log-clear'(el, app) {
    const s = state.sheet;
    if (s?.kind !== 'journal-log') return;
    const { slot, id } = el.dataset;
    state.history = loadHistory();
    const h = wornIn(state.history, s.dateISO, slot);
    const other = h && h.id !== id;
    const when = loggedWhen(s.dateISO, slot, todayISO());
    if (h && !other) {
      state.history = toggleWear(id, s.dateISO, slot);
      s.said = `Cleared ${findRecord(id)?.name ?? 'it'} from ${when}.`;
    } else {
      s.said = other ? `Nothing cleared: ${findRecord(h.id)?.name ?? 'a bottle from another list'} is logged for ${when} now.`
        : `${findRecord(id)?.name ?? 'That wear'} was already cleared from ${when}.`;
    }
    app.render();
    focusInSheet({ force: other || document.activeElement?.matches('#sheet .sheet-close') },
      other && `[data-action="journal-log-clear"][data-slot="${slot}"]`, '[data-action="journal-log-slot"][aria-pressed="true"]');
    speak(document.getElementById('sheet'));
  },
  // A compliment on a wear the sheet lists, or one taken back (data-by), as
  // a bottle's page and Now's card note them (notePraise). The sheet stays,
  // its status line saying what happened, and Worn behind it counts it.
  'journal-log-praise'(el, app) {
    const s = state.sheet;
    if (s?.kind !== 'journal-log') return;
    const { id, slot } = el.dataset, by = Number(el.dataset.by) < 0 ? -1 : 1;
    s.said = praiseSaid(notePraise(id, s.dateISO, slot, by), by, wearPhrase(s.dateISO, slot, todayISO()), MAX_PRAISE);
    app.render();
    focusInSheet({}, `[data-action="journal-log-praise"][data-slot="${slot}"]`, '[data-action="journal-log-slot"][aria-pressed="true"]');
    speak(document.getElementById('sheet'));
  },
  // 30 days, 90 days or a year for Worn's tiles, By month and Most worn,
  // kept on the device. Focus stays on the segment chosen, and the status
  // line says what the span holds.
  'journal-span'(el, app) {
    setWornSpan(Number(el.dataset.value));
    app.keepingFocus(el, '#app', app.renderPage);
    const { days, title } = spanOf(state.wornSpan);
    const { wears, bottles } = journalStats(state.history, wornToday(), days);
    app.announce(`${title}: ${wears ? `${plural(wears, 'wear')}, ${plural(bottles, 'bottle')}` : 'nothing logged'}.`);
  },
  // Earlier and Later turn Worn's calendar a page (five weeks) through the
  // journal, as far back as its first wear and never ahead of today's page.
  // Focus stays on the one used; at its end, where it's switched off, the
  // other takes it rather than the body.
  'journal-page'(el, app) {
    const today = wornToday();
    const to = Math.max(0, Math.min(calendarPages(state.history, today), wornPage + (el.dataset.value === 'earlier' ? 1 : -1)));
    if (to === wornPage) return;
    wornPage = to;
    const held = document.activeElement === el;
    app.keepingFocus(el, '#app', app.renderPage);
    if (held && !document.activeElement?.closest?.('.cal-pager')) document.querySelector('#main .cal-pager button:not(:disabled)')?.focus({ preventScroll: true });
    app.announce(calendarSaid(calendarPage(state.history, today, wornPage), today));
  },
  'journal-clear'(el, app) {
    if (state.armed !== 'journal-clear') {
      state.armed = 'journal-clear';
      return app.keepingFocus(el, '#app', app.renderPage);
    }
    state.armed = null;
    state.history = clearHistory();
    app.render();
    app.showToast('<span>Wear history cleared</span>');
  },
  ...insights.actions,
  ...wishlist.actions,
};

export const forms = {
  async search(data, app) {
    const query = String(data.get('q') ?? '').trim();
    if (query.length < 3) return redrawSheet(app, { query, results: null, error: 'Type at least 3 letters.' }, '#add-q');
    await runSearch(app, query);
  },
  import: (data, app) => runImport(app, String(data.get('text') ?? '')),
  custom: (data, app) => saveCustom(app, String(data.get('name') ?? '').trim(), String(data.get('brand') ?? '').trim()),
};

export const fields = {
  'collection-filter'(el) {
    state.ownedFilter = el.value;
    applyFilter({ spoken: true });
  },
  // Kept as typed, so a render mid-word (the forecast landing) keeps it.
  'mine-name'(el) {
    updateMine(mine => { mine.name = el.value.slice(0, 40); });
  },
  // Kept in state as typed, so a render (coming back to the tab, the forecast
  // landing, tapping an accord) redraws the sheet without wiping it.
  'add-q'(el) { if (state.sheet?.kind === 'add') state.sheet.draft = el.value; },
  'import-text'(el) { if (state.sheet?.kind === 'import') state.sheet.text = el.value; },
  'custom-name'(el) { if (state.sheet?.kind === 'custom') state.sheet.name = el.value; },
  'custom-brand'(el) { if (state.sheet?.kind === 'custom') state.sheet.brand = el.value; },
  'journal-log-filter'(el) {
    if (state.sheet?.kind !== 'journal-log') return;
    state.sheet.filter = el.value;
    filterLog();
  },
};

// Once it's typed: without the spaces at its ends.
export const changes = {
  'mine-name'(el) {
    updateMine(mine => { mine.name = el.value.trim().slice(0, 40); });
  },
  // Owned's order, remembered on the device. Focus stays on the select, and
  // the status line says the new order.
  'owned-sort'(el, app) {
    const sort = OWNED_SORTS.find(s => s.id === el.value);
    if (!sort || el.selectedOptions[0]?.disabled) return;
    state.ownedSort = sort.id;
    savePrefs();
    app.keepingFocus(el, '#app', app.renderPage);
    const said = ownedSorts(sourceRecords(), { ...ownedBy(), hidden: hiddenIn(viewingDemo()) }).find(s => s.id === sort.id)?.said ?? sort.said;
    clearTimeout(filterSaid);
    say('owned-live', said);
  },
};
