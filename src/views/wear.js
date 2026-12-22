// Wear: what to wear now (the hero and the next window), the week ahead, for
// an occasion (now, or on another date or in another place), on a trip, or
// layered two at a time.
// Templates are pure (test/ui.test.js and test/wear.test.js render them);
// the panes read src/app/state.js. The Trip pane lives in wear/trip.js, the
// Layer pane in wear/layer.js, the Occasion pane's "When and where?" in
// wear/when.js, and the place and date pickers both use in wear/pickers.js.
// Styles: src/css/wear.css.
import { renderScene, stagePoint, skyLight } from '../scene.js';
import { calendarSeason, eventPhrase, isDisliked, rotationPenalty, PLAN_MARGIN } from '../engine.js';
import { OCCASIONS, occasionById } from '../occasions.js';
import { sprayGuide } from '../spray.js';
import { blendSprays } from '../blend.js';
import { packTrip } from '../pack.js';
import { planTies, rankedTies, tieLine, contrast, whenOf } from '../contrast.js';
import { setSkin, loadSkin, loadAsked, markAsked, wasAsked } from '../skin.js';
import { theme } from '../theme.js';
import { toggleWear, wearStamp, wornIn, partnerOf, journalStats, journalFreshness, shiftISO, wearSettled, loadHistory, MAX_PRAISE } from '../history.js';
import { parseEventText, loadEvents } from '../events.js';
import { WINDOWS } from '../weather.js';
import { routeHash, go } from '../app/router.js';
import { esc, cap, temp, deg, plural, shortDate, weekdayShort, windowRange, feelWords, displayReasons, moveText, ratedText, listLabel, relativeDay, sprayLine } from '../ui.js';
import {
  icon, img, slotIcon, wxIcon, wxIconFor, messageHTML, skeletonHTML, reasonsList, chips, matchBadge, shelfHTML,
  wearButton, segHTML, starsHTML, switchHTML, sharedBannerHTML, accordColor, sectionHead, sheetFrame,
} from '../ui/components.js';
import {
  state, savePrefs, activeFragrances, sourceRecords, rankedFragrances, nowSlot, todaySlots, todayPlan, computeToday, computeWeek,
  rankContext, canWear, wornId, nowHour, readClock, findRecord, eventAt, setEvent, todayISO, firstVisit, setWelcomed,
  setBestFit, countedWears,
} from '../app/state.js';
import * as trip from './wear/trip.js';
import * as when from './wear/when.js';
import { phraseOf } from './wear/when.js';
import * as pickers from './wear/pickers.js';
import * as layer from './wear/layer.js';

// ---------- The sky ----------

// The sky before the forecast arrives (or when it can't): the phase from the
// device clock, so a loading screen at night isn't a sunny day.
export function sceneNow(wx, { error = false, date = new Date() } = {}) {
  const now = wx?.now;
  if (now) return { phase: now.phase, category: now.category, sunProgress: now.sunProgress };
  const h = date.getHours() + date.getMinutes() / 60;
  const phase = h < 5.5 || h >= 20.5 ? 'night' : h < 7.5 ? 'dawn' : h < 18.5 ? 'day' : 'dusk';
  return { phase, category: error ? 'cloudy' : 'partly', sunProgress: Math.min(1, Math.max(0, (h - 6.5) / 13)) };
}

// Where the hero's bottle stands: right of the temperature, on the middle
// hill (src/scene.js stagePoint), a little nearer the middle on wide heroes.
const stageX = aspect => (aspect < 1.6 ? 0.73 : 0.64);

// The compact band's line (temperature, condition, the rest) runs from its
// left edge: about what share of the band's width, so the scene keeps its
// trees and cabin off that ground (src/scene.js `clear`). Px per character
// as measured in the band's fonts, over the 148px it stands on phones
// (wear.css), the shorter height, so the share errs wide.
const BAND_H = 148;
function bandClear(aspect, [temp, cond, ...rest]) {
  const px = 20 + 14.5 * temp.length + 12 + 8.2 * cond.length + rest.filter(Boolean).reduce((sum, t) => sum + 8 + 6.3 * t.length, 0);
  return Math.min(1, px / (aspect * BAND_H));
}
// The full hero's words stand in its left part (at most half its width,
// wear.css): with no bottle on the hill the scene keeps that ground open,
// as it does with one (src/scene.js FOOT_W).
const FOOT_CLEAR = 0.45;
// About what one line of the hero's label holds on a phone (16px Fraunces
// italic in 168px): a longer name takes two lines there (wear.css `.long`).
const LONG_NAME = 18;
// About what two lines of it hold beside the bottle from 720px wide (20px in
// 165px): a longer name steps down a size there (wear.css `.longer`).
const LONGER_NAME = 26;

/**
 * The hero: the weather scene with the place, the temperature and, on Now,
 * the pick standing on the hill, rim-lit by the sun or moon (tap it for its
 * page). `compact` is the shorter band the other Wear panes get.
 * pick: { entry, win, worn } | null; slots: Now's windows for the Day/Night toggle.
 */
export function heroHTML({ loc, wx, loading, error, updating, slow = false }, { aspect, compact = false, pick = null, slots = [], slotOn = null }) {
  const now = wx?.now;
  const sky = sceneNow(wx, { error: Boolean(error) });
  const stage = pick && !compact ? stagePoint(aspect, stageX(aspect)) : null;
  // The words over the scene: the temperature, the condition, a line under it
  // (each reading kept to its number, should the line wrap). A saved forecast
  // standing in for one that couldn't be had says why: offline, or not
  // updated (the daily limit, no answer).
  const [big, cond, sub, status] = now
    ? [`${temp(now.tempF)}°`, now.label, `Feels\u00a0${deg(now.feelsF)} · H\u00a0${deg(now.hiF)} L\u00a0${deg(now.loF)}`, updating ? 'Updating…' : wx.stale ? (wx.offline ? 'Offline' : 'Not updated') : '']
    : error ? ['', 'Weather unavailable', loc?.name ?? '', '']
      : loading ? ['', slow ? 'Still checking the sky…' : 'Checking the sky…', slow ? 'The forecast is slow to answer.' : '', '']
        : ['', 'Where are you?', 'Set a location to get picks.', ''];
  const scene = renderScene({
    ...sky,
    season: calendarSeason(new Date(), loc?.lat ?? 1),
    cold: now ? now.feelsF < 50 : false,
    aspect,
    label: now ? `${now.label}, ${deg(now.tempF)}` : 'Weather scene',
    theme: theme(),
    stage: stage?.scene ?? null,
    clear: compact ? bandClear(aspect, [big, cond, sub, status]) : stage ? 0 : FOOT_CLEAR,
  });
  const locBtn = `<button class="loc-btn glass" data-action="location" aria-label="Change location: ${esc(loc?.name ?? 'not set')}">${icon.pin}<span>${esc(loc?.name ?? 'Set location')}</span></button>`;
  const toggle = !compact && slots.length > 1
    ? segHTML(slots.map(p => ({ value: p.win.slot, label: p.win.slot === 'day' ? 'Day' : 'Night', icon: slotIcon(p.win.slot), on: p.win.slot === slotOn })), { action: 'slot', label: 'Time of day', cls: 'glass' })
    : '';
  const body = `<div class="hero-wx">
      ${now ? `<div class="hero-temp">${temp(now.tempF)}<span class="deg">°</span></div>` : ''}
      <div class="hero-meta">
        <div class="hero-cond">${esc(cond)}</div>
        <div class="hero-sub">${sub ? esc(sub) : '&nbsp;'}</div>
        ${status ? `<span class="hero-status${updating ? ' updating' : ''}">${esc(status)}</span>` : ''}
      </div>
    </div>`;
  let bottle = '';
  if (stage) {
    const f = pick.entry.fragrance;
    const light = skyLight({ ...sky, aspect, theme: theme(), stage: stage.scene });
    // The rim catches the light on the side it comes from.
    const side = light.x >= stage.x ? 1 : -1;
    bottle = `<button class="hero-pick${f.name.length > LONG_NAME ? ' long' : ''}${f.name.length > LONGER_NAME ? ' longer' : ''}" data-action="open" data-ctx="${esc(pick.win.slot)}" data-id="${esc(f.id)}"
      style="--x:${(stage.x * 100).toFixed(2)}%;--y:${(stage.y * 100).toFixed(2)}%;--rim:${light.color};--rim-side:${side};--rim-k:${light.strength}">
      <span class="hero-bottle">${img(f, { lazy: false })}</span>
      <span class="hero-label"><small>${pick.worn ? `${icon.check}Wearing` : `${slotIcon(pick.win.slot)}${esc(pick.win.label)}`}</small><b>${esc(f.name)}</b><span>${esc(f.brand)}</span></span>
    </button>`;
  }
  return `
    <div class="hero-scene">${scene}</div>
    <div class="hero-shade"></div>
    <div class="hero-top">${locBtn}${toggle}</div>
    ${bottle}
    <div class="hero-foot">${body}</div>`;
}

// ---------- Cards ----------

// A window's head: its name (or `title`), with `aside` (markup: the Best fit
// switch) at the far end of its row, then the hours set apart from the
// weather; typical weather (a date past the forecast) says so.
export function slotHeadHTML(win, hour, { id, thumb = false, title = null, aside = '' } = {}) {
  const scene = thumb ? `<div class="slot-thumb">${renderScene({
    phase: win.slot === 'day' ? 'day' : 'night',
    category: win.category,
    sunProgress: 0.42,
    season: calendarSeason(win.date, win.lat),
    cold: win.feelsF < 50,
    aspect: 78 / 54,
    label: `${win.label}: ${win.condition}`,
    theme: theme(),
  })}</div>` : '';
  const weather = [win.condition, `feels ${deg(win.feelsF)}`, ...feelWords(win)].join(', ');
  const name = `<h2${id ? ` id="${id}"` : ''}>${slotIcon(win.slot)}<span>${esc(title ?? win.label)}</span></h2>`;
  return `<header class="slot-head">
    ${scene}
    <div class="slot-title">
      ${aside ? `<div class="slot-top">${name}${aside}</div>` : name}
      <p class="slot-line"><span class="slot-time">${esc(windowRange(win, hour))}</span><span class="slot-wx">${wxIconFor(win)}<span>${esc(weather)}</span></span>${win.typical ? '<span class="slot-typical">Typical weather</span>' : ''}</p>
    </div>
  </header>`;
}

/**
 * The Best fit switch (state.js setBestFit), one setting shown on Now, the
 * Week and Occasion: off, bottles take turns, one worn lately giving way to
 * another that suits nearly as well; on, every window shows its top match,
 * worn yesterday or not. Its words are its label, so a tap on them flips it.
 */
export function bestFitHTML(on) {
  const what = 'On, picks are the top match even if you wore it lately. Off, bottles take turns.';
  return `<label class="best-fit" title="${esc(what)}"><span aria-hidden="true">Best fit</span>${switchHTML({ on, label: 'Best fit', action: 'best-fit', id: 'best-fit', describedBy: 'best-fit-note' })}<span class="visually-hidden" id="best-fit-note">${esc(what)}</span></label>`;
}

/**
 * When a pick was last worn, if rotation would have counted it: "Worn
 * yesterday", which a card says in the nudge's place with Best fit on. The
 * window's own wear isn't one (the card says Wearing). '' with none.
 */
export function wornLately(id, win, history, today) {
  const { daysAgo } = rotationPenalty(id, history, win.dateISO, win.slot);
  return daysAgo === null ? '' : `Worn ${relativeDay(shiftISO(win.dateISO, -daysAgo), today)}`;
}

/**
 * What flipping Best fit did, as a sentence. On, it's the answer the switch
 * was flipped for: "Best fit tonight: Cream Velvet.", or that the pick was
 * that already; off, whose turn it is. `where`: the window in words
 * ("tonight", "for a date on Friday night"); `pick`: the bottle its card
 * shows now, `was` the one it showed before, `best` the window's top match;
 * `worn`: he's wearing the pick, whose card stays up whatever ranks first.
 * For the Week, `changed` counts the picks that moved.
 */
export function bestFitSaid(on, { where = '', pick = null, was = null, best = pick, worn = false, changed = null } = {}) {
  if (changed !== null) {
    const moved = `${plural(changed, 'pick')} changed`;
    if (on) return changed ? `Best fit for the week: ${moved}.` : 'The week’s picks are already the best fit.';
    return `Bottles take turns again${changed ? `: ${moved}` : ''}.`;
  }
  if (!on) return `Bottles take turns again${worn ? '' : `: ${pick.name} ${where}`}.`;
  if (worn) return pick.id === best.id ? `You’re wearing the best fit ${where}: ${pick.name}.` : `Best fit ${where}: ${best.name}. You’re wearing ${pick.name}.`;
  return best.id === was?.id ? `${best.name} is already the best fit ${where}.` : `Best fit ${where}: ${best.name}.`;
}

// A bottle the rotation nudge put first (src/engine.js NUDGE_AFTER) says so
// in its own line, not among the reasons it fits: "Not worn in 34 days".
export function nudgeOf(entry) {
  if (!entry?.nudged) return null;
  return entry.parts.unworn ? 'Not worn yet' : `Not worn in ${entry.parts.idle} days`;
}
const nudgeHTML = text => (text ? `<p class="nudge">${icon.clock}<span>${esc(text)}</span></p>` : '');
// A window planned for an occasion (src/events.js) says what for, in the
// occasion's own glyph: "For a date". With `clear`, the window it's on, a
// link takes the plan off it.
export function eventTagHTML(win, { clear = false } = {}) {
  const o = win?.occasion;
  if (!o) return '';
  const what = phraseOf(o);
  const off = clear ? `<button class="link-btn" data-action="event-clear" data-date="${esc(win.dateISO)}" data-slot="${esc(win.slot)}">Clear<span class="visually-hidden">: ${esc(win.label)} isn’t for ${esc(what)}</span></button>` : '';
  return `<p class="pick-event"><span class="event-tag">${icon[o.icon] ?? icon.calendar}<span>For ${esc(what)}</span></span>${off}</p>`;
}
// The reasons a card shows, less the nudge's (it has its own line).
function reasonsOf(entry, n) {
  const nudge = nudgeOf(entry);
  return displayReasons(nudge ? { ...entry, reasons: entry.reasons.filter(r => r.text !== nudge) } : entry, n);
}

// "Legacy (fresher) and Aristo suit today just as well": the bottles that
// suit the window as well as its pick (src/contrast.js tiesFor), each name
// opening its page in the window's list. `when`: what they suit, in place
// of the window ("formal wear").
export function tiesHTML(ties, win, ctx, { when } = {}) {
  if (!ties?.length) return '';
  const name = ({ entry }) => `<button class="link-btn" data-action="open" data-ctx="${esc(ctx)}" data-id="${esc(entry.fragrance.id)}">${esc(entry.fragrance.name)}</button>`;
  return `<p class="ties">${icon.compare}<span>${tieLine(ties, win, { name, text: esc, ...(when && { when }) })}</span></p>`;
}

// The top pick. On Now the hero shows the bottle, so the card leads with why
// and how much to spray (`spray`: sprayGuide's answer; it opens the bottle
// page's spray section), for a window planned for an occasion (`event`, the
// window) what for, with a way to clear it, then the bottles that suit the
// window as well (`ties`, in `win`), the bottle it's layered with once he's
// wearing a pair (`layered`, markup) and Now's question about the pick, when
// it asks one (`ask`, markup); elsewhere (`full`) it shows the photo and name
// too, and the ties as suiting `tieWhen` ("formal wear") just as well. With
// Best fit on, `lately` says when he last wore it (wornLately).
export function pickHTML(entry, ctx, worn, { canWear = true, full = false, kicker = '', spray = null, event = null, ties = [], win = null, tieWhen, ask = '', praise = '', layered = '', lately = '' } = {}) {
  const f = entry.fragrance;
  const wash = `--accord:${accordColor(Object.keys(f.accords)[0])}`;
  const open = (cls, inner, label = '') => `<button class="${cls}" data-action="open" data-ctx="${esc(ctx)}" data-id="${esc(f.id)}"${label ? ` aria-label="${esc(label)}"` : ''}>${inner}</button>`;
  if (!full) {
    const hint = spray ? `<button class="spray-hint" data-action="spray-open" data-ctx="${esc(ctx)}" data-id="${esc(f.id)}" aria-label="${esc(`How to spray ${f.name}: ${sprayLine(spray)}`)}">${icon.spray}<span>${esc(sprayLine(spray))}</span>${icon.chevron}</button>` : '';
    return `<div class="pick" style="${wash}">
      <div class="pick-top">${matchBadge(entry)}${open('btn tertiary compact', `Details${icon.chevron}`, `Details for ${f.name}`)}</div>
      ${eventTagHTML(event, { clear: true })}
      ${nudgeHTML(nudgeOf(entry) ?? lately)}
      ${reasonsList(reasonsOf(entry, 3), 'lead')}
      ${tiesHTML(ties, win, ctx)}
      ${chips(f.accords)}
      ${canWear || hint ? `<div class="pick-actions">${hint}${canWear ? wearButton(entry, ctx, worn) : ''}</div>` : ''}
      ${layered}
      ${praise}
      ${ask}
    </div>`;
  }
  return `<div class="pick full" style="${wash}">
    ${open('pick-bottle', img(f, { lazy: false }), `Details for ${f.name}`)}
    <div class="pick-info">
      ${kicker ? `<p class="kicker">${worn === f.id ? 'Wearing' : esc(kicker)}</p>` : ''}
      <h3 class="pick-name">${open('pick-name-btn', `<span class="clamp">${esc(f.name)}</span>`)}</h3>
      <p class="brand">${esc(f.brand)}</p>
      ${nudgeHTML(nudgeOf(entry) ?? lately)}
      ${reasonsList(reasonsOf(entry, 2), 'lead')}
      ${tiesHTML(ties, win, ctx, { when: tieWhen })}
      ${chips(f.accords)}
    </div>
    <div class="pick-actions">${canWear ? wearButton(entry, ctx, worn) : ''}${matchBadge(entry)}</div>
  </div>`;
}

/**
 * Now's card once he's wearing a pair (Wear › Layer's "Wear this pair"): the
 * bottle layered with the one the card is for, which opens its page, and how
 * much of each (`sprays`, blendSprays': the card's bottle went on first), in
 * place of the card's own spray line, which counts for the bottle alone.
 */
export function pickLayeredHTML(f, ctx, sprays = null) {
  const said = ({ count, unit }) => `${count} ${unit}${count === 1 ? '' : 's'}`;
  const how = sprays ? `: ${said(sprays.first)} of this first, then ${sprays.second.unit === sprays.first.unit ? sprays.second.count : said(sprays.second)} of it on top` : '';
  return `<p class="pick-layered">${icon.plus}<span>Layered with <button class="link-btn" data-action="open" data-ctx="${esc(ctx)}" data-id="${esc(f.id)}">${esc(f.name)}</button>${esc(how)}</span></p>`;
}

/**
 * Now's card once he's wearing its pick: a quiet way to note a compliment
 * the wear got (the `praise` action, src/views/bottle-wears.js), with how
 * many it has and Undo once it has one. `wear`: the journal's entry for the
 * card's window, which its heading names.
 */
export function pickPraiseHTML(f, wear) {
  const n = wear.praise ?? 0;
  const data = `data-action="praise" data-id="${esc(f.id)}" data-date="${esc(wear.date)}" data-slot="${esc(wear.slot)}"`;
  return `<p class="pick-praise">${icon.praise}
      ${n ? `<span>${esc(plural(n, 'compliment'))}</span>` : ''}
      <button class="link-btn" ${data} data-by="1"${n >= MAX_PRAISE ? ' disabled' : ''}>${n ? 'Add another' : 'Got a compliment?'}<span class="visually-hidden"> on ${esc(f.name)}</span></button>
      ${n ? `<button class="link-btn" ${data} data-by="-1">Undo<span class="visually-hidden"> a compliment on ${esc(f.name)}</span></button>` : ''}
    </p>`;
}

// The other window of today, beside the first on a wide column (the hero's
// Day/Night toggle does this on phones): its pick with photo and name, and a
// button that brings its shelf up. A landmark named by its window, with no
// heading of its own: under the card's h2 ("Today") a heading here would
// file tonight's bottle, and the shelf after it, under today.
export function nextWindowHTML({ win, pick }, worn, hour, { lately = '' } = {}) {
  const f = pick.fragrance;
  const open = (cls, inner, label = '') => `<button class="${cls}" data-action="open" data-ctx="${esc(win.slot)}" data-id="${esc(f.id)}"${label ? ` aria-label="${esc(label)}"` : ''}>${inner}</button>`;
  return `<aside class="next-window" aria-labelledby="next-title" style="--accord:${accordColor(Object.keys(f.accords)[0])}">
    <p class="kicker">${slotIcon(win.slot)}<span id="next-title">${esc(win.label)}</span><span class="next-time">${esc(windowRange(win, hour))}</span></p>
    <div class="next-pick">
      ${open('pick-bottle', img(f), `Details for ${f.name}`)}
      <div class="pick-info">
        <p class="pick-name">${open('pick-name-btn', `<span class="clamp">${esc(f.name)}</span>`)}</p>
        <p class="brand">${worn === f.id ? 'Wearing · ' : ''}${esc(f.brand)}</p>
        ${matchBadge(pick)}
      </div>
    </div>
    ${eventTagHTML(win)}
    ${nudgeHTML(nudgeOf(pick) ?? lately)}
    ${reasonsList(reasonsOf(pick, 2), 'compact')}
    <button class="btn tertiary compact next-more" data-action="slot" data-value="${esc(win.slot)}">${esc(`All picks for ${win.label.toLowerCase()}`)}${icon.chevron}</button>
  </aside>`;
}

// The rest of a window's ranking on the magnitude shelf. With `tags`, a
// bottle within PLAN_MARGIN of the pick says in a word how it differs from
// it (src/contrast.js: "fresher", "white floral", "louder").
function alsoHTML(ranked, pick, ctx, worn, label, { tags = false } = {}) {
  const rest = ranked.filter(r => r !== pick);
  if (!rest.length) return '';
  const tagOf = tags ? r => (Math.abs(pick.score - r.score) <= PLAN_MARGIN ? contrast(pick.fragrance, r.fragrance)[0] ?? null : null) : null;
  return `<div class="also">
    <h3 class="also-title">Also good ${esc(label)}</h3>
    ${shelfHTML(rest, ctx, { wornId: worn, tagOf })}
  </div>`;
}

// Once the day window has rolled over (Now's Day is tomorrow's) with nothing
// logged for this morning, a quiet line that opens Worn's log sheet for it:
// a wear missed there lets the evening's and tomorrow's picks repeat it. Only
// for someone keeping the journal (a wear in rotation's reach, RECENT_DAYS),
// and after Now's own question, if it has one; not under a trip's card a
// day ahead of home, whose morning isn't home's.
export function missedHTML(todayISO) {
  return `<p class="log-missed">${icon.journal}<span>Wore something this morning?</span><button class="link-btn" data-action="journal-log" data-date="${esc(todayISO)}" data-slot="day">Log it<span class="visually-hidden">: what you wore today</span></button></p>`;
}
function missedMorning() {
  const today = state.wx?.todayISO;
  return Boolean(today && state.wx.day && state.wx.day.dateISO !== today && !wornIn(state.history, today, 'day')
    && journalFreshness(state.history, today).recent);
}

// "Out all day? Liam suits today and tonight." (allDayPick): one bottle for
// both of today's windows, its name opening its page in the window shown.
export function allDayHTML(f, ctx) {
  if (!f) return '';
  return `<p class="all-day">${icon.clock}<span>Out all day? <button class="link-btn" data-action="open" data-ctx="${esc(ctx)}" data-id="${esc(f.id)}">${esc(f.name)}</button> suits today and tonight.</span></p>`;
}

// ---------- Asking once ----------
// Stars are the strongest say he has in picks (a 5★ wins the near ties most
// days are), but rating meant opening the bottle's page. So Now asks: its
// stars once he's wearing a bottle that has none, and how it wore the day
// after (nobody knows by the morning whether it lasted). Each once per
// bottle, answered or waved off (src/skin.js loadAsked), one at a time.

/**
 * The one question Now asks, or null: { kind: 'stars', f } for `worn`, the
 * record he's wearing in the window shown, while it has no stars; else
 * { kind: 'skin', f } for the first of `yesterday` (records worn yesterday,
 * the night's first) with neither nudge of his own yet. `asked`: loadAsked().
 */
export function askFor({ worn = null, yesterday = [], asked = {} }) {
  if (worn && !Number.isFinite(worn.personal?.rating) && !wasAsked(asked, worn.id, 'stars')) return { kind: 'stars', f: worn };
  const f = yesterday.find(r => !r.personal?.longevity && !r.personal?.sillage && !wasAsked(asked, r.id, 'skin'));
  return f ? { kind: 'skin', f } : null;
}

// How it wore, in the words of the day after: the bottle page's nudges
// (src/views/bottle-skin.js), none chosen until he answers.
const LASTED = [[-1, 'Faded early'], [0, 'As expected'], [1, 'Lasted longer']];
const PROJECTED = [[-1, 'Less'], [0, 'As expected'], [1, 'More']];
const answerSeg = (items, now, opts) => segHTML(items.map(([value, label]) => ({ value, label, on: value === now })), { ...opts, cls: 'wide' });

// What the last answer did, under the question ("Rated 5★. Now 1st for
// today, was 3rd."); screen readers hear it from app.announce.
const saidHTML = said => (said ? `<p class="ask-said">${esc(said)}</p>` : '');

/**
 * Its stars, in the pick card under Wear this: five of them (the bottle
 * page's), and Not now; once rated (`rating`), the stars stay for this
 * visit with what the rating did (`said`), so arrows can still move it.
 */
export function askStarsHTML(f, { rating = null, said = '' } = {}) {
  return `<div class="ask ask-stars">
    <div class="ask-row">
      <p class="ask-title" id="ask-title">${rating ? 'Your rating' : 'Rate it'}<span class="visually-hidden">: ${esc(f.name)}</span></p>
      <div class="ask-pick">
        ${starsHTML(rating, { action: 'ask-rate', labelledby: 'ask-title', id: f.id })}
        ${said || rating ? '' : `<button class="link-btn ask-skip" data-action="ask-skip" data-kind="stars" data-id="${esc(f.id)}">Not now</button>`}
      </div>
    </div>
    ${saidHTML(said)}
  </div>`;
}

/**
 * How yesterday's bottle wore on him, under today's picks: how long it
 * lasted and how far it projected against the crowd's votes (the bottle
 * page's nudges). Nothing chosen until he answers (`answers`, this visit's);
 * then what was saved (`said`), and Done for Not now.
 */
export function askSkinHTML(f, { answers = {}, said = '' } = {}) {
  const id = f.id;
  const answered = 'longevity' in answers || 'sillage' in answers;
  return `<div class="ask ask-skin" role="group" aria-labelledby="ask-title">
    <div class="ask-head">${img(f)}<p class="ask-title" id="ask-title">How did <b>${esc(f.name)}</b> wear yesterday?</p></div>
    <div class="ask-row stacked"><span class="ask-label">It lasted</span>${answerSeg(LASTED, answers.longevity, { action: 'ask-lasts', label: 'How long it lasted', id })}</div>
    <div class="ask-row stacked"><span class="ask-label">It projected</span>${answerSeg(PROJECTED, answers.sillage, { action: 'ask-projects', label: 'How far it projected', id })}</div>
    ${saidHTML(said)}
    <div class="ask-actions"><button class="btn tertiary compact" data-action="ask-skip" data-kind="skin" data-id="${esc(id)}">${answered ? 'Done' : 'Not now'}</button></div>
  </div>`;
}

// The question answered on this visit to Now (a visit is state.base: the
// next starts afresh), so it stays put while he answers: its kind, bottle,
// the answers so far (the stars as `rating`) and what the last one did. The
// bottle page can change the same bottle meanwhile (it docks beside Now from
// 1100px), so what's pressed reads the saved ratings, and `said` shows only
// while they're still what it was written for.
let held = null; // { kind, id, base, rating?, answers?, said }
const heldNow = () => (held && held.base === state.base ? held : null);
const sameAnswers = (a, b) => Object.keys(a).every(k => a[k] === b[k]);

/** Forget the question held on screen (tests; a new visit does it itself). */
export function forgetAsked() {
  held = null;
}

// Now's question as markup: { inPick } for the pick's stars, { below } for
// how yesterday's bottle wore. One at a time; one being answered holds its
// place.
function nowQuestion(pick, worn) {
  const records = rankedFragrances();
  const byId = id => records.find(f => f.id === id) ?? null;
  const wearing = worn && pick.fragrance.id === worn ? pick.fragrance : null;
  const h = heldNow();
  if (h?.kind === 'stars' && wearing?.id === h.id) {
    const rating = wearing.personal?.rating ?? null;
    return { inPick: askStarsHTML(wearing, { rating, said: rating === h.rating ? h.said : '' }), below: '' };
  }
  if (h?.kind === 'skin' && byId(h.id)) {
    const saved = loadSkin()[h.id] ?? {};
    const answers = Object.fromEntries(Object.keys(h.answers).map(k => [k, saved[k] ?? 0]));
    return { inPick: '', below: askSkinHTML(byId(h.id), { answers, said: sameAnswers(h.answers, answers) ? h.said : '' }) };
  }
  const day = shiftISO(state.wx.todayISO, -1);
  const yesterday = [...new Set(['night', 'day'].map(slot => wornIn(state.history, day, slot)?.id).filter(Boolean))].map(byId).filter(Boolean);
  const ask = askFor({ worn: wearing, yesterday, asked: loadAsked() });
  if (ask?.kind === 'stars') return { inPick: askStarsHTML(ask.f), below: '' };
  return { inPick: '', below: ask ? askSkinHTML(ask.f) : '' };
}

// ---------- Week ----------

// A window's pick: the bottle with its time of day as a badge on the photo,
// how the window feels (what the plan picked for, as Trip's day by day
// shows it: the day's high and low are the air's, and a windy afternoon
// feels well under its high), and marks for a logged wear, for a window
// planned for an occasion ("For formal wear" in a row, "Formal" in the
// board's narrow columns) and for a bottle the rotation nudge brought back
// ("Not worn in 34 days" in a row, "34 days" under the clock in the
// columns), else for one that has equals (`ties`, planTies'): "+2 as good"
// in a row and in the columns alike (a name kept four letters in the
// columns, so the count is the one wording both hold, and the columns and a
// 320px phone's rows drop its glyph for the room); the board's note
// explains them, the tooltip and label name them with their tags, and the
// pick's page leads its shelf with them (shelfOf). An occasion in the
// board's narrow columns, where "Date Night" and "Night Out" didn't fit
// beside their glyphs (the cell's tooltip says it whole).
const COLUMN_LABEL = { date: 'Date', nightout: 'Out' };
export function weekPick(p, slot, dayName) {
  if (!p) return `<span class="wk-pick empty"><span class="wk-slot">${slotIcon(slot)}</span><span class="wk-none">Done for today</span></span>`;
  const f = p.pick.fragrance;
  const o = p.win?.occasion;
  const nudge = nudgeOf(p.pick);
  const ties = p.ties ?? [];
  const short = p.pick.parts?.unworn ? 'Unworn' : plural(p.pick.parts?.idle ?? 0, 'day');
  const names = ties.map(t => t.entry.fragrance.name);
  const equals = names.length ? `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} suit${names.length > 1 ? '' : 's'} it as well` : '';
  const feels = p.win?.feelsF;
  const felt = Number.isFinite(feels) ? `<span class="wk-feels">${deg(feels)}</span>` : '';
  const spoken = [`${dayName} ${slot === 'day' ? 'daytime' : 'night'}: ${f.name}`, felt && `feels ${deg(feels)}`, o && `for ${phraseOf(o)}`, p.worn && 'wearing', nudge, equals].filter(Boolean).join(', ');
  const mark = o ? `<small class="wk-mark wk-event">${icon[o.icon] ?? icon.calendar}<span class="wk-long">${esc(`For ${phraseOf(o)}`)}</span><span class="wk-short">${esc(COLUMN_LABEL[o.id] ?? o.label)}</span></small>`
    : nudge ? `<small class="wk-mark wk-nudge">${icon.clock}<span class="wk-long">${esc(nudge)}</span><span class="wk-short">${esc(short)}</span></small>`
      : ties.length ? `<small class="wk-mark wk-tie">${icon.compare}<span>+${names.length} as good</span></small>` : '';
  const tip = o ? `For ${phraseOf(o)}` : nudge || (ties.length ? tieLine(ties, p.win) : '');
  return `<button class="wk-pick${p.worn ? ' worn' : ''}${o ? ' event' : ''}" data-action="open" data-ctx="${esc(p.ctx)}" data-id="${esc(f.id)}" aria-label="${esc(spoken)}"${tip ? ` title="${esc(tip)}"` : ''}>
    ${img(f)}
    <span class="wk-slot">${p.worn ? icon.check : slotIcon(slot)}</span>
    <span class="wk-text"><b>${esc(f.name)}</b>${mark}</span>${felt}
  </button>`;
}

// Whether one bottle is planned for two windows in a row (a list of one or
// two can't avoid it, nor can wears already logged).
function repeats(days) {
  const picks = days.flatMap(d => [d.day, d.night]).filter(Boolean).map(p => p.pick.fragrance.id);
  return picks.some((id, i) => i > 0 && id === picks[i - 1]);
}

// `bestFit`: whether the Best fit switch is on, which the head then draws and
// its line follows; null draws none.
export function weekHTML(days, { bestFit = null } = {}) {
  const nudged = days.some(d => d.day?.pick.nudged || d.night?.pick.nudged);
  const planned = days.some(d => d.day?.win?.occasion || d.night?.win?.occasion);
  // Only where the mark shows: an event's says what it's for instead.
  const tied = days.some(d => [d.day, d.night].some(p => p?.ties?.length && !p.win?.occasion));
  const rows = days.map(d => `
    <li class="wk-day${d.isToday ? ' today' : ''}${d.day?.win?.occasion || d.night?.win?.occasion ? ' event' : ''}">
      <div class="wk-date"><b>${esc(d.isToday ? 'Today' : weekdayShort(d.dateISO))}</b><small>${esc(shortDate(d.dateISO))}</small></div>
      <div class="wk-wx">${wxIcon(d.category, d.condition)}<span class="wk-temps"><b>${deg(d.hiF)}</b><small>${deg(d.loF)}</small></span>${d.pop >= 30 ? `<span class="wk-pop">${d.pop}%<span class="visually-hidden"> chance of</span> rain</span>` : '<span class="wk-pop" aria-hidden="true">&nbsp;</span>'}</div>
      <div class="wk-picks">${weekPick(d.day, 'day', d.name)}${weekPick(d.night, 'night', d.name)}</div>
    </li>`).join('');
  const how = bestFit ? 'The best fit for each day and night, repeats and all.'
    : repeats(days) ? 'Planned by how each day and night will feel.' : 'Planned by how each day and night will feel, so nothing repeats back to back.';
  const line = bestFit === null ? `<p>${how}</p>` : `<div class="wk-how"><p>${how}</p>${bestFitHTML(bestFit)}</div>`;
  return `<section class="card week" aria-labelledby="week-title">
    ${sectionHead(`${icon.calendar}The week ahead`, `${weekPlanButton}${line}`, { id: 'week-title' })}
    <ol class="wk-list${nudged || planned || tied ? ' marked' : ''}" style="--days:${days.length}">${rows}</ol>
    ${weekLegendHTML({ nudged, tied, planned, saves: !bestFit })}
  </section>`;
}

/**
 * What the rows' marks mean, in one line under the list, each with the glyph
 * its rows use and only when a row has it: the clock of a bottle the
 * rotation nudge brought back, the scales of a window with equals, and what
 * a plan does to the days around it (nothing with Best fit on: `saves`
 * false). Over the list, a line a mark, they stood between the heading and
 * today on a phone.
 */
export function weekLegendHTML({ nudged = false, tied = false, planned = false, saves = true }) {
  const keys = [
    nudged && `<span>${icon.clock}due a turn</span>`,
    tied && `<span>${icon.compare}others suit as well</span>`,
    planned && `<span>${icon.calendar}a plan gets its best bottle${saves ? ', saved until then' : ''}</span>`,
  ].filter(Boolean);
  return keys.length ? `<p class="wk-legend">${keys.join('')}</p>` : '';
}

// ---------- Planning the week ----------
// The Week's own way to say what a day or night is for. The Occasion pane's
// "Plan it" plans one window, a pane away from where the plan shows, and
// only Now could clear one (today's): here a sheet holds a choice for every
// window the Week shows, saved as it's made (src/app/state.js setEvent, one
// event a window), so a plan is made, changed and cleared where it's seen.

const weekPlanButton = `<button class="btn tertiary compact wk-plan" data-action="week-plan" aria-label="Plan a day or night for an occasion">${icon.plus}Plan</button>`;

/**
 * The Week's days as the plan sheet lists them: { dateISO, name, isToday,
 * day, night }, a slot being the id of the occasion planned there, '' with
 * none, or null once the window is over (the Week shows it no longer). A
 * day with both over is left out. `planned`: win => the event on it.
 */
export function weekPlanRows(days, planned) {
  const at = (d, slot) => (d[slot] ? planned({ dateISO: d.dateISO, slot })?.occasion ?? '' : null);
  return days.filter(d => d.day || d.night)
    .map(d => ({ dateISO: d.dateISO, name: d.name, isToday: !!d.isToday, day: at(d, 'day'), night: at(d, 'night') }));
}

/**
 * The plans made for dates past the Week's last day (from Occasion's "When
 * and where?", or a plan link), soonest first: [{ dateISO, slot, occasion }],
 * `occasion` the occasion itself. The sheet lists them under Later, each
 * with Clear: before, a plan further out showed nowhere but on its own date
 * in the Occasion pane.
 */
export function laterPlans(events, rows) {
  const last = rows.at(-1)?.dateISO ?? '';
  return events.filter(e => e.dateISO > last && occasionById(e.occasion))
    .map(e => ({ dateISO: e.dateISO, slot: e.slot, occasion: occasionById(e.occasion) }))
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO) || (a.slot === 'day' ? -1 : 1) - (b.slot === 'day' ? -1 : 1));
}

/**
 * "Plan the week": a choice per day and night, then the plans further out
 * (`later`: laterPlans'). `said`: what the last choice did. `saves`: the days
 * before a plan leave its bottle be, as they do unless Best fit is on.
 */
export function weekPlanSheetHTML(rows, { said = '', later = [], saves = true } = {}) {
  const choice = (r, slot) => {
    const now = r[slot];
    if (now === null) return '<span class="wkp-over">Over</span>';
    const label = `${r.isToday ? 'Today' : r.name}, ${slot === 'day' ? 'daytime' : 'night'}`;
    const options = [{ id: '', label: 'No plan' }, ...OCCASIONS].map(o => `<option value="${esc(o.id)}"${o.id === now ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<label class="trip-select"><span class="visually-hidden">${esc(label)}</span><select class="${now ? 'on' : ''}" data-field="week-plan-set" data-date="${esc(r.dateISO)}" data-slot="${slot}">${options}</select>${icon.chevron}</label>`;
  };
  const list = rows.map(r => `<div class="wkp-row${r.isToday ? ' today' : ''}">
      <div class="wkp-date"><b>${esc(r.isToday ? 'Today' : weekdayShort(r.dateISO))}</b><small>${esc(shortDate(r.dateISO))}</small></div>
      ${choice(r, 'day')}${choice(r, 'night')}
    </div>`).join('');
  return sheetFrame('week-plan-title', `
    <h2 id="week-plan-title" class="sheet-title">Plan the week</h2>
    <p class="muted small">Say what a day or night is for. It gets that occasion’s best bottle${saves ? ', and the days before leave the bottle be' : ''}.</p>
    <div class="wkp" role="group" aria-labelledby="week-plan-title">
      <div class="wkp-head" aria-hidden="true"><span></span><span>${icon.sun}Day</span><span>${icon.moon}Night</span></div>
      ${list}
    </div>
    <p class="wkp-said" role="status" id="week-plan-live">${esc(said)}</p>
    ${later.length ? `<p class="list-title" id="week-later-title">Later</p>
    <ul class="wkp-later" aria-labelledby="week-later-title">${later.map(e => `<li>
      <span class="wkp-when"><b>${esc(`${weekdayShort(e.dateISO)}, ${shortDate(e.dateISO)}`)}</b><small>${esc(`${e.occasion.label} · ${e.slot === 'night' ? 'night' : 'day'}`)}</small></span>
      <button class="btn tertiary compact" data-action="week-plan-clear" data-date="${esc(e.dateISO)}" data-slot="${e.slot}">Clear<span class="visually-hidden">: ${esc(`${e.occasion.phrase} on ${e.slot === 'night' ? 'the night of ' : ''}${shortDate(e.dateISO)}`)}</span></button>
    </li>`).join('')}</ul>` : ''}
    <p class="muted small">A date further out is planned from Occasion, under “When and where?”.</p>
    <div class="sheet-bar"><button class="btn primary" data-action="close-sheet">Done</button></div>`);
}

/**
 * What a choice in the sheet did, as a sentence: "Planned: a date on Friday
 * night, with Infini Rose." (`pick`: the bottle the Week now gives the
 * window), or "No plan for a date on Friday night any more." `was`: the
 * occasion planned there before, if any. '' when nothing changed.
 */
export function weekPlanSaid({ dateISO, slot }, occasion, was, todayISO, pick = null) {
  if ((occasion?.id ?? null) === (was?.id ?? null)) return '';
  if (!occasion) return `No plan for ${eventPhrase({ dateISO, slot, occasion: was }, todayISO)} any more.`;
  return `Planned: ${eventPhrase({ dateISO, slot, occasion }, todayISO)}${pick ? `, with ${pick.name}` : ''}.`;
}

// ---------- A plan from a link ----------
// After reading David's calendar, Claude sends a link that opens the Week
// with the plans it found (#/wear/week?plan=2026-11-07+night+formal;…, the
// CLI's --events grammar: src/events.js parseEventText). Nothing is planned
// until he says so: a card over the Week lists them in the plan's own words,
// marking one that would take the place of a plan he made, with Plan them
// and Not now. Either takes the plan out of the URL.

/**
 * The route's plan link as the card lists it: { items: [{ dateISO, slot,
 * occasion, past, was: the occasion planned on that window already, or
 * null }] } in time order, { error: true } when it doesn't read, or null
 * when there's none. `past`: the window has ended, by the clock the Week is
 * read with (state.wx; the device's before a forecast is in), so tonight is
 * gone by at 11:30 pm, when the Week starts tomorrow.
 */
export function linkedPlan(route, today = todayISO(), hour = state.wx ? nowHour() : new Date().getHours()) {
  const text = route?.query?.plan;
  if (!text || text === answeredUnder) return null;
  let events;
  try {
    events = parseEventText(text);
  } catch {
    return { error: true, items: [] };
  }
  if (!events.length) return null;
  const past = e => e.dateISO < today || (e.dateISO === today && hour >= WINDOWS[e.slot][1]);
  const items = events.map(e => ({ ...e, past: past(e), was: occasionById(eventAt(e)?.occasion) ?? null }))
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO) || (a.slot === 'night') - (b.slot === 'night'));
  return { items };
}

// The events a plan link would set: not gone by, not planned so already.
export const planToSet = plan => plan.items.filter(i => !i.past && i.was?.id !== i.occasion.id);

/** The card over the Week that asks before a plan link plans anything (linkedPlan's answer). */
export function planLinkHTML(plan, today) {
  const card = (title, sub, body, actions) => `<section class="card plan-link" aria-labelledby="plan-link-title">
    ${sectionHead(`${icon.calendar}${esc(title)}`, `<p>${esc(sub)}</p>`, { id: 'plan-link-title' })}
    ${body}
    <div class="plan-link-actions">${actions}</div>
  </section>`;
  const ok = '<button class="btn secondary compact" data-action="plan-link-skip">OK</button>';
  if (plan.error) return card('Couldn’t read this plan', 'The link’s plan doesn’t make sense, so nothing was planned.', '', ok);
  const fresh = planToSet(plan);
  const rows = plan.items.map(i => {
    const mark = i.past ? 'Gone by' : i.was?.id === i.occasion.id ? 'Planned already' : i.was ? `In place of ${phraseOf(i.was)}` : '';
    const done = i.past || i.was?.id === i.occasion.id;
    // One gone by in eventPhrase's words for a far date ("tonight" is today's).
    const said = i.past ? `${phraseOf(i.occasion)} on ${i.slot === 'night' ? 'the night of ' : ''}${shortDate(i.dateISO)}` : eventPhrase(i, today);
    return `<li class="plan-link-item${done ? ' done' : ''}${i.was && !done ? ' replaces' : ''}"><span class="plan-link-icon">${icon[i.occasion.icon] ?? icon.calendar}</span><span class="plan-link-text"><b>${esc(cap(said))}</b>${mark ? `<small>${esc(mark)}</small>` : ''}</span></li>`;
  }).join('');
  const list = `<ul class="plan-link-list">${rows}</ul>`;
  if (!fresh.length) return card('Nothing new to plan', 'Everything in this link is planned already or has gone by.', list, ok);
  const one = fresh.length === 1;
  return card(one ? 'Plan this?' : `Plan these ${fresh.length}?`, 'From a link you opened. Nothing is planned until you say so.', list,
    `<button class="btn primary compact" data-action="plan-link-apply">${icon.check}Plan ${one ? 'it' : 'them'}</button><button class="btn tertiary compact" data-action="plan-link-skip">Not now</button>`);
}

// The link's plan, answered: out of the Week's URL (in place, as Discover
// keeps its lists' queries), so a reload or Back doesn't ask again. Answered
// with a bottle page docked beside the Week, the URL is the bottle's and the
// Week's entry under it keeps the plan: it goes once Back comes onto it
// (the Week's `after`), unasked.
let answeredUnder = null;
function dropPlan() {
  const page = state.base;
  if (!page?.query?.plan) return;
  if (state.route !== page) answeredUnder = page.query.plan;
  page.query = {};
  if (state.route === page && globalThis.location) go(routeHash(page), { replace: true });
}

/** The Week drawn: a plan answered under a bottle page leaves the URL once the Week's is back. */
export function weekAfter(app, route) {
  if (!answeredUnder || route?.query?.plan !== answeredUnder || state.route !== route) return;
  answeredUnder = null;
  dropPlan();
}

// ---------- Occasion controls ----------

// A radio group: one tab stop, arrow keys move the choice (the shell's
// roving keys). Compact tiles, a glyph over a name, so the picks below lead
// the page; each blurb is the tile's tooltip, which screen readers give as
// its description (its name is the label alone). Wide, they stand in two
// rows, the broad occasions over the specific ones (--n a row); on a phone
// one strip that scrolls sideways.
export function occasionPickerHTML(activeId) {
  return `<div class="occasions" role="radiogroup" aria-label="Occasion" data-keep-scroll="occasions" style="--n:${Math.ceil(OCCASIONS.length / 2)}">
    ${OCCASIONS.map(o => `<button class="occ${o.id === activeId ? ' on' : ''}" role="radio" aria-checked="${o.id === activeId}" tabindex="${o.id === activeId ? 0 : -1}" data-action="occasion" data-value="${o.id}" title="${esc(o.blurb)}">
      <span class="occ-icon">${icon[o.icon] ?? icon.sparkle}</span>
      <span class="occ-label">${esc(o.label)}</span>
    </button>`).join('')}
  </div>`;
}

// ---------- Journal teaser ----------

export function journalTeaserHTML({ strip, stats }, resolve) {
  const cells = strip.map(c => {
    const worn = [c.day, c.night].map(h => h && resolve(h.id)).filter(Boolean);
    return `<span class="jt-cell${c.isToday ? ' today' : ''}"${c.isToday ? ' aria-current="date"' : ''}>
      <small>${esc(c.label)}</small>
      <span class="jt-bottles">${worn.length ? worn.map(f => img(f)).join('') : '<i></i>'}</span>
    </span>`;
  }).join('');
  return `<section class="card journal-teaser" aria-labelledby="jt-title">
    ${sectionHead(`${icon.journal}Wear journal`, `<a class="btn secondary compact" href="#/wardrobe/worn">Open ${icon.chevron}</a><p>${plural(stats.wears, 'wear')} of ${plural(stats.bottles, 'bottle')} in 30 days</p>`, { id: 'jt-title' })}
    <div class="jt-strip">${cells}</div>
  </section>`;
}

function journalTeaser() {
  if (!state.history.length || !state.wx) return '';
  const today = state.wx.todayISO;
  const strip = Array.from({ length: 7 }, (_, i) => {
    const dateISO = shiftISO(today, i - 6);
    const isToday = dateISO === today;
    return {
      dateISO,
      isToday,
      label: shortDate(dateISO).split(' ')[1],
      day: wornIn(state.history, dateISO, 'day'),
      night: wornIn(state.history, dateISO, 'night'),
    };
  });
  return journalTeaserHTML({ strip, stats: journalStats(state.history, today) }, findRecord);
}

// ---------- Panes ----------

const banner = () => (state.shared ? sharedBannerHTML(state.shared, state.mine.records.length, { slim: true, confirm: state.armed === 'shared-save' }) : '');

// The Best fit switch, where there are bottles to take turns, and when a
// pick was last worn, said while it's on.
const bestFitSwitch = () => (rankedFragrances().length > 1 ? bestFitHTML(state.bestFit) : '');
const latelyFor = (pick, win) => (state.bestFit ? wornLately(pick.fragrance.id, win, state.history, todayISO()) : '');

// Now's welcome to a first visit (state.js firstVisit): whose bottles the
// picks come from, the way to one's own and to the guide. Add yours switches
// to Mine, whose empty state has the ways to fill it; answered or waved
// off, it doesn't come back on this device.
export const welcomeHTML = () => `<aside class="banner welcome" aria-labelledby="welcome-title">
    <span class="banner-icon">${icon.sparkle}</span>
    <span class="banner-text"><b id="welcome-title">These picks are from David’s wardrobe</b><small>Add the bottles you own and Almanac picks from yours.</small></span>
    <button class="icon-btn" data-action="welcome-close" aria-label="Dismiss the welcome">${icon.close}</button>
    <span class="welcome-actions">
      <button class="btn primary compact" data-action="welcome-add">${icon.plus}Add yours</button>
      <a class="btn tertiary compact" href="#/guide">How Almanac works</a>
    </span>
  </aside>`;

function emptyState() {
  if (state.shared) {
    // Closing the link ranks the list under it again: name that one.
    const under = state.active === 'mine' ? 'Mine' : 'David’s wardrobe';
    return state.shared.loading
      ? skeletonHTML(1)
      : messageHTML({ glyph: icon.share, title: 'Nothing to show', body: 'None of the bottles in this link could be loaded.',
        action: `<button class="btn primary" data-action="shared-close"><span>Back to ${under}</span></button>` });
  }
  if (!sourceRecords().length) {
    return messageHTML({ glyph: icon.bottle, title: 'Your collection is empty', body: 'Add the bottles you own and picks start right away.',
      action: `<div class="message-actions">
        <a class="btn primary" href="#/discover">${icon.search}<span>Find your bottles</span></a>
        <button class="btn secondary" data-action="import">${icon.paste}Paste a list</button>
        <button class="btn tertiary" data-action="collection" data-value="demo">Use David’s wardrobe</button>
      </div>` });
  }
  return messageHTML({ glyph: icon.hide, title: 'Every bottle is switched off', body: 'Turn some back on to get picks.',
    action: '<a class="btn primary" href="#/wardrobe/owned"><span>Open your wardrobe</span></a>' });
}

// A forecast with no hours for the windows ahead (a model gap): said, with
// Try again, rather than a skeleton nothing will fill.
export const noHoursHTML = () => messageHTML({ glyph: icon.cloud, title: 'No forecast for the hours ahead', body: 'The forecast that came back doesn’t cover them yet.',
  action: `<button class="btn primary" data-action="refresh">${icon.refresh}<span>Try again</span></button>` });

// What a pane shows before it can rank: no place, no forecast, no bottles.
function guard() {
  if (!state.loc) {
    return messageHTML({ glyph: icon.pin, title: 'Set your location', body: 'Picks are based on your local forecast.',
      action: `<button class="btn primary" data-action="location">${icon.pin}<span>Choose location</span></button>` });
  }
  if (!state.wx) {
    return state.error
      ? messageHTML({ glyph: icon.cloud, title: 'Couldn’t load the weather', body: state.error,
        action: `<button class="btn primary" data-action="refresh">${icon.refresh}<span>Try again</span></button>` })
      : skeletonHTML(1);
  }
  if (!activeFragrances().length) return banner() + emptyState();
  return null;
}

/**
 * One bottle for the whole of today, or null: while both of today's windows
 * are still today's, neither has a wear logged, neither is planned for an
 * occasion (an event takes its own best) and their picks differ, the bottle
 * packTrip packs alone for the two (as the CLI's --pack --max 1 does), when
 * it suits both within PLAN_MARGIN of their best. Recent wears count as Now
 * counts them, a bottle the plan saves for an event later on sits out (with
 * Best fit on neither does, as on Now), and the best is what Now ranks first
 * (`holdBack`: never a 1★). Never one he
 * rates DISLIKED or lower, which Now never offers as a free choice (a
 * toss-up): packed alone, no bottle he likes suits both, so it says nothing.
 * Kept while its windows, bottles, wears and saved bottles stay the same: it
 * ranks every bottle twice (8 ms the first time for David's in Node, 1.4
 * after), and Now draws often.
 */
let allDayKept = null; // { key, pick }
export function allDayPick() {
  const slots = todaySlots();
  if (slots.length !== 2 || slots.some(p => p.win.dateISO !== state.wx.todayISO || p.win.occasion || wornId(p.win))) return null;
  if (slots[0].pick.fragrance.id === slots[1].pick.fragrance.id) return null;
  const saved = new Set(state.bestFit ? [] : state.ahead.map(p => p.pick.fragrance.id));
  const key = [slots[0].win, slots[1].win, rankedFragrances(), state.history, state.bestFit, [...saved].join('\n')];
  if (allDayKept?.key.every((k, i) => k === key[i])) return allDayKept.pick;
  const { bottles: [packed], uncovered } = packTrip(rankedFragrances().filter(f => !saved.has(f.id)), slots.map(p => p.win), { max: 1, history: countedWears(), holdBack: true });
  allDayKept = { key, pick: packed && !uncovered.length && !isDisliked(packed.record) ? packed.record : null };
  return allDayKept.pick;
}

function nowPane(app) {
  // A trip under way: its day above, from the bottles packed (wear/trip.js),
  // which answers "Out all day?" from what's in the bag. Its weather is
  // saved, so it shows while home's forecast can't (offline, the daily limit).
  const away = trip.tripToday(app);
  const awayHTML = away ? trip.tripNowHTML(away, { worn: wornId }) : '';
  const blocked = guard();
  if (blocked) return awayHTML + blocked;
  // A forecast without hours for either window (a model gap): nothing to
  // rank until a new one lands.
  if (!nowSlot()) return awayHTML + (state.loading ? skeletonHTML(1) : noHoursHTML());
  const { win, ranked, pick } = nowSlot();
  const worn = wornId(win);
  const slots = todaySlots();
  const other = slots.find(p => p.win.slot !== win.slot);
  // Ties as the CLI finds them for the same plan, the week's later events
  // with it: none once he's wearing one.
  const ties = planTies(todayPlan(), { history: state.history, rotate: !state.bestFit })[slots.findIndex(p => p.win === win)] ?? [];
  const ask = nowQuestion(pick, worn);
  // Wearing the pick, with no question in its place: a compliment can be noted on the wear.
  const logged = worn === pick.fragrance.id ? wornIn(state.history, win.dateISO, win.slot) : null;
  const wear = ask.inPick ? null : logged;
  const praise = wear ? pickPraiseHTML(pick.fragrance, wear) : '';
  // Two bottles layered: the card's is the one that went on first.
  const partner = logged && partnerOf(logged) ? findRecord(partnerOf(logged)) : null;
  return `${banner()}${firstVisit() ? welcomeHTML() : ''}
    ${awayHTML}
    <section class="card slot" aria-labelledby="slot-title">
      ${slotHeadHTML(win, nowHour(), { id: 'slot-title', aside: bestFitSwitch() })}
      <div class="now-picks">
        ${pickHTML(pick, win.slot, worn, {
    canWear: canWear(win), spray: partner ? null : sprayGuide(pick.fragrance, win, win.occasion ?? null), event: win, ties, win, ask: ask.inPick, praise, lately: latelyFor(pick, win),
    layered: partner ? pickLayeredHTML(partner, win.slot, blendSprays(pick.fragrance, partner, win, win.occasion ?? null)) : '',
  })}
        ${other ? nextWindowHTML(other, wornId(other.win), nowHour(), { lately: latelyFor(other.pick, other.win) }) : ''}
      </div>
      ${away ? '' : allDayHTML(allDayPick(), win.slot)}
      ${ask.below}
      ${!ask.inPick && !ask.below && missedMorning() && (!away || away.today === state.wx.todayISO) ? missedHTML(state.wx.todayISO) : ''}
      ${alsoHTML(ranked, pick, win.slot, worn, whenOf(win), { tags: true })}
    </section>
    ${journalTeaser()}`;
}

const occasionOf = route => occasionById(route.arg ?? state.occasion) ?? occasionById('casual');

// "Formal · Sat night in Chicago": the window's once it's known, before that
// (or when its weather didn't come) the date and time asked for.
function occasionHeading(route, ev = state.wx ? when.eventWindow(state.occasionSlot ?? occasionOf(route).slot) : null) {
  const occasion = occasionOf(route);
  const { dateISO, place } = when.when;
  const today = state.wx && when.todayThere();
  if (ev?.status === 'ready') return when.occasionTitle(occasion, ev.win, { today, place });
  if (today && (dateISO || place)) return when.occasionTitle(occasion, { dateISO: dateISO ?? today, slot: state.occasionSlot ?? occasion.slot }, { today, place });
  return `Picks for ${phraseOf(occasion)}${place ? ` in ${place.name}` : ''}`;
}

function occasionPane(app, route) {
  const blocked = guard();
  const occasion = occasionOf(route);
  if (blocked) return occasionPickerHTML(occasion.id) + blocked;
  const slot = state.occasionSlot ?? occasion.slot;
  const ev = when.eventWindow(slot, app);
  // At home, the window shown can be planned for the occasion (src/events.js).
  const plan = ev.win && !when.when.place ? { occasion, win: ev.win, event: eventAt(ev.win) } : null;
  const bar = when.whenBarHTML({ ...when.when, home: state.loc, today: when.todayThere(), slot: ev.win?.slot ?? slot, wx: state.wx });
  const head = `${banner()}${occasionPickerHTML(occasion.id)}${bar}`;
  if (ev.status === 'loading') return head + skeletonHTML(1);
  if (ev.status === 'error' && ev.here) return head + (state.loading ? skeletonHTML(1) : noHoursHTML());
  if (ev.status === 'error') {
    const where = when.when.place ? `in ${when.when.place.name}` : 'for that date';
    return head + messageHTML({ glyph: icon.cloud, title: `Couldn’t get the weather ${where}`, body: ev.error,
      action: `<button class="btn primary" data-action="occ-when-retry">${icon.refresh}<span>Try again</span></button>` });
  }
  const { win } = ev;
  // The rotation nudge only for today here: on another date the journal
  // can't say what will have been worn by then, and a wedding wants the best.
  // A window here planned for this occasion ranks as the plan ranks it (the best for it).
  const planned = !when.when.place && eventAt(win)?.occasion === occasion.id;
  const ranked = rankContext('occ', win, occasion, { nudge: Boolean(ev.here), event: planned, place: when.when.place });
  const worn = wornId(win);
  // The bottles that suit it as well: none once he's wearing one, and only
  // for an occasion where a tie is news (TIE_OCCASIONS: formal wear, the
  // office, a night in, the beach, bedtime and the holidays).
  const ties = rankedTies(ranked, win, { history: state.history, event: planned, occasion, rotate: !state.bestFit });
  return `${head}
    <section class="card slot" aria-labelledby="occ-title">
      ${slotHeadHTML(win, ev.here ? nowHour() : -1, { id: 'occ-title', thumb: true, title: occasionHeading(route, ev), aside: bestFitSwitch() })}
      ${pickHTML(ranked[0], 'occ', worn, {
    canWear: canWear(win, when.when.place), full: true, kicker: occasionKicker(ranked, occasion), ties, win, tieWhen: phraseOf(occasion), lately: latelyFor(ranked[0], win),
  })}
      ${occasionMoreHTML({ plan: plan ? when.planHTML(plan, when.todayThere()) : '', layer: ev.here && ranked.length > 1 ? occasionLayerHTML(occasion) : '' })}
      ${alsoHTML(ranked, ranked[0], 'occ', worn, `for ${phraseOf(occasion)}`)}
    </section>`;
}

/**
 * What the pane calls its pick: "Best for a date", or "Pick for a date" when
 * a better bottle gives way to it for having been worn lately (the one Best
 * fit shows); one the nudge brought back is "Due a wear", as the best for it
 * leads Also good.
 */
export function occasionKicker(ranked, occasion) {
  const [top] = ranked;
  if (top.nudged) return 'Due a wear';
  const rested = r => r.score + r.parts.rotation;
  return `${ranked.some(r => rested(r) > rested(top)) ? 'Pick' : 'Best'} for ${phraseOf(occasion)}`;
}

/** The way from an occasion's picks to the pairs that suit it (Wear › Layer with Dressing for set): today here only, as the pane's pairs are. */
export const occasionLayerHTML = occasion => `<p class="occ-layer"><a class="link-btn" href="${esc(layer.layerHash({ occasion }))}" data-focus="occ-layer">Or layer two for ${esc(phraseOf(occasion))}${icon.chevron}</a></p>`;

/**
 * What else the window can take, in a row under its pick: planning it for
 * the occasion (when.js planHTML, at home) and the way to its pairs
 * (occasionLayerHTML, today here). Above the card, as it was, the plan put
 * the pick's Wear this under a phone's tab bar; under the pick it's beside
 * the bottle it would plan. '' with neither.
 */
export const occasionMoreHTML = ({ plan = '', layer: pairs = '' }) => (plan || pairs ? `<div class="occ-more">${plan}${pairs}</div>` : '');

// Keeps the chosen occasion in view in the sideways strip on phones, with a
// whole tile before it (a tile cut at the edge read as one of its own:
// "Night" beside "Night Out"), so the ones after it peek out at the far edge
// and the strip reads as one that scrolls. The tiles snap to that edge too
// (wear.css). Only when it's cut off, so a tap doesn't jolt the strip.
function showChosenOccasion() {
  const strip = document.querySelector('.occasions');
  const card = strip?.querySelector('[aria-checked="true"]');
  if (!card || strip.scrollWidth <= strip.clientWidth) return;
  const s = strip.getBoundingClientRect(), c = card.getBoundingClientRect(), pad = 16, fade = 28;
  if (c.left >= s.left + pad && c.right <= s.right - fade) return;
  const lead = card.previousElementSibling ?? card;
  let by = lead.getBoundingClientRect().left - (s.left + pad);
  if (c.right - by > s.right - fade) by = c.left - (s.left + pad);
  strip.scrollLeft += by;
}

function weekPane(app, route) {
  const plan = linkedPlan(route);
  const card = plan ? planLinkHTML(plan, todayISO()) : '';
  const blocked = guard();
  if (blocked) return card + blocked;
  const days = computeWeek();
  return banner() + card + (days.length ? weekHTML(days, { bestFit: rankedFragrances().length > 1 ? state.bestFit : null }) : state.loading ? skeletonHTML(1) : noHoursHTML());
}

// Packing for a trip (wear/trip.js): no forecast of your own needed, only bottles.
function tripPane(app) {
  if (!state.demo && !state.shared && state.active === 'demo') return skeletonHTML(1);
  if (!activeFragrances().length) return banner() + emptyState();
  return banner() + trip.renderTrip(app);
}

// Pairs to layer (wear/layer.js): the forecast when there is one, bottles either way.
function layerPane(app, route) {
  if (!state.demo && !state.shared && state.active === 'demo') return skeletonHTML(1);
  if (!activeFragrances().length) return banner() + emptyState();
  return banner() + layer.renderLayer(app, route);
}

const place = () => state.loc?.name ?? 'your area';

export const wear = {
  id: 'wear',
  label: 'Wear',
  icon: 'wear',
  panes: [
    { id: 'now', label: 'Now', title: () => 'Now', heading: () => `What to wear in ${place()}`, render: nowPane, after: app => trip.freshenTripToday(app) },
    { id: 'week', label: 'Week', title: () => 'Week', heading: () => `The week ahead in ${place()}`, render: weekPane, after: weekAfter },
    {
      id: 'occasion',
      label: 'Occasion',
      title: route => occasionOf(route).label,
      heading: route => occasionHeading(route),
      render: occasionPane,
      after: showChosenOccasion,
    },
    { id: 'trip', label: 'Trip', title: () => 'Trip', heading: trip.tripHeading, render: tripPane, after: app => trip.freshenTrip(app) },
    { id: 'layer', label: 'Layer', title: () => 'Layer', heading: layer.layerHeading, render: layerPane },
  ],
  // The headings are for screen readers and the tab title: the hero says it.
  hiddenHeading: true,
  hero: {
    compact: route => route.pane !== 'now',
    render(route, aspect) {
      const now = route.pane === 'now' && state.wx ? nowSlot() : null;
      const pick = now?.pick ? { entry: now.pick, win: now.win, worn: wornId(now.win) === now.pick.fragrance.id } : null;
      return heroHTML(state, { aspect, compact: route.pane !== 'now', pick, slots: todaySlots(), slotOn: now?.win.slot });
    },
  },
};

// ---------- Actions ----------

// The bottle page's spray section, once the page is in (the bottle page's
// owner draws it at order 250; this looks for #bp-spray, else a section
// headed about spraying). Its heading takes focus, so a keyboard lands there.
function showSpraySection(tries = 0) {
  const panel = document.querySelector('#bottle .bp-panel');
  const section = panel?.querySelector('#bp-spray, [data-section="spray"]')
    ?? [...(panel?.querySelectorAll('.bp-section') ?? [])].find(s => /spray/i.test(s.querySelector('h3')?.textContent ?? ''));
  if (!section) {
    if (tries < 40) requestAnimationFrame(() => showSpraySection(tries + 1));
    return;
  }
  const top = panel.scrollTop + section.getBoundingClientRect().top - panel.getBoundingClientRect().top - 16;
  panel.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const head = section.querySelector('h3') ?? section;
  if (!head.hasAttribute('tabindex')) head.setAttribute('tabindex', '-1');
  head.focus({ preventScroll: true });
}

// What a nudge of his own says once saved: "Saved: it lasts longer and
// sits closer on you."
const LASTS_WORDS = { 1: 'lasts longer', [-1]: 'fades faster' };
const PROJECTS_WORDS = { 1: 'projects more', [-1]: 'sits closer' };
export function skinSaid({ longevity = 0, sillage = 0 }) {
  const words = [LASTS_WORDS[longevity], PROJECTS_WORDS[sillage]].filter(Boolean);
  return words.length ? `Saved: it ${words.join(' and ')} on you.` : 'Saved: it wears as voters say.';
}

// On a phone Now's question lands at the foot of the screen: Wear this draws
// the stars there, and a star the line saying where the bottle moved, under
// the floating tab bar. A tap doesn't scroll, so once the redraw settles the
// question comes up just far enough to show whole (scrollIntoView keeps to
// the page's scroll padding, which clears the bar); where it shows already,
// nothing moves.
export function showAsk(app, sel = '#app .ask') {
  const frame = globalThis.requestAnimationFrame ?? (fn => fn());
  frame(() => {
    const ask = globalThis.document?.querySelector(sel);
    if (!ask || !app.inSight || app.inSight(ask)) return;
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    ask.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  });
}

function answerSkin(el, app, key) {
  const { id } = el.dataset;
  const value = Number(el.dataset.value);
  setSkin(id, { [key]: value });
  markAsked(id, 'skin');
  const h = heldNow()?.kind === 'skin' && held.id === id ? held : null;
  const answers = { ...h?.answers, [key]: value };
  held = { kind: 'skin', id, base: state.base, answers, said: skinSaid(answers) };
  app.keepingFocus(el, '#app', app.render);
  showAsk(app);
  app.announce?.(held.said);
}

export const actions = {
  ...layer.actions,
  ...trip.actions,
  ...when.actions,
  ...pickers.actions,
  // Now's welcome: Add yours ranks from Mine (empty, so its ways to add
  // bottles show), the close button only puts it away. Either is an answer.
  'welcome-add'(el, app) {
    setWelcomed();
    app.setActive('mine');
    app.render();
  },
  'welcome-close'(el, app) {
    setWelcomed();
    app.render();
  },
  // Logs (or clears) a wear for the window of the list it's in, where that
  // window is (a trip's place or the Occasion pane's other city, else home),
  // with the use it was for (the Occasion pane's occasion, an event's on a
  // trip, else 'daily'), which the gap finder's "How you wear" counts, and the
  // window's weather (unless it's typical weather) and the pick the list
  // showed (wearStamp), which journal-check reads in place of the archive's.
  wear(el, app) {
    const ctx = state.contexts[el.dataset.ctx];
    if (!ctx) return;
    // A window that ended since the page was drawn (by the clock where it
    // is) takes no wear: drawn again for the hour it is, the page shows the
    // next one.
    if (!canWear(ctx.win, ctx.place)) return app.render();
    // Another tab logged or cleared this very wear since the button was
    // drawn: it's done, and toggling would undo it.
    if (wearSettled(state.history, el.dataset.id, ctx.win.dateISO, ctx.win.slot)) {
      state.history = loadHistory();
      return app.keepingFocus(el, '#app', app.render);
    }
    const onNow = Boolean(el.closest?.('#app .pick'));
    state.history = toggleWear(el.dataset.id, ctx.win.dateISO, ctx.win.slot, ctx.place ?? state.loc, ctx.occasion?.id ?? 'daily', wearStamp(ctx.win, ctx.pick?.fragrance.id));
    const worn = wornIn(state.history, ctx.win.dateISO, ctx.win.slot);
    if (worn) navigator.vibrate?.(12);
    app.keepingFocus(el, '#app', app.render);
    // Wearing it asks for stars beside Wear this (askFor), maybe under the tab bar.
    if (worn && onNow) showAsk(app, '#app .pick .ask');
  },
  // Best fit, on Now, the Week and Occasion: the pane draws again by fit
  // alone, or with bottles taking turns, and what that did is said. A toast
  // says it only when it went on and nothing on screen shows it did: the pick
  // is the one it was, or Now's hero, which names it, is scrolled away. (The
  // toast lands over Wear this on a phone.)
  'best-fit'(el, app) {
    const pane = state.base?.pane;
    const shown = () => state.contexts[pane === 'occasion' ? 'occ' : nowSlot()?.win.slot];
    const weekPicks = () => Object.entries(state.contexts).filter(([key]) => key.startsWith('w:')).map(([key, c]) => [key, c.pick?.fragrance.id]);
    const was = shown()?.pick?.fragrance, before = new Map(weekPicks());
    setBestFit(!state.bestFit);
    // A bottle page docked beside the page can be in one of the Week's
    // lists, which only the Week and its own plan write again.
    if (state.route?.dest === 'bottle' && state.forecast && state.wx) computeWeek();
    app.keepingFocus(el, '#app', app.render);
    const ctx = shown();
    if (pane !== 'week' && !ctx?.pick) return;
    if (pane === 'week') return app.announce(bestFitSaid(state.bestFit, { changed: weekPicks().filter(([key, id]) => before.get(key) !== id).length }));
    const pick = ctx.pick.fragrance;
    const said = bestFitSaid(state.bestFit, {
      where: ctx.occasion ? `for ${eventPhrase({ ...ctx.win, occasion: ctx.occasion }, pane === 'occasion' ? when.todayThere() : todayISO())}` : whenOf(ctx.win),
      pick, was, best: ctx.ranked[0].fragrance, worn: pane === 'now' && wornId(ctx.win) === pick.id,
    });
    const shows = pick.id !== was?.id && (pane !== 'now' || app.inSight(globalThis.document?.querySelector('.hero-pick')));
    if (state.bestFit && !shows) app.showToast(`<span class="note">${esc(said)}</span>`);
    else app.announce(said);
  },
  // The pick card's spray line: its bottle page, at the spray section. The
  // bottle flies from the hero when it's in view.
  'spray-open'(el, app) {
    app.openBottle(el.dataset.id, el.dataset.ctx, document.querySelector('.hero-pick'));
    setTimeout(() => showSpraySection(), 120);
  },
  // Now's "For a date · Clear": the window back to everyday picks. Focus
  // goes on to the card's Details.
  // The Week's Plan: a sheet with a choice for each day and night it shows.
  // `live`: it holds no typing, so it draws again when another tab changes
  // the plans (src/app/shell.js), where a sheet otherwise stays as drawn.
  'week-plan'(el, app) {
    app.openSheet({ kind: 'week-plan', live: true });
  },
  // Clear a plan further out than the Week shows, from the sheet's Later
  // list. Read as stored first, so one another tab cleared or changed since
  // isn't cleared twice or under another name; the sheet draws again, focus
  // going to the next plan's Clear, else Done.
  'week-plan-clear'(el, app) {
    const { date: dateISO, slot } = el.dataset;
    state.events = loadEvents();
    const was = occasionById(eventAt({ dateISO, slot })?.occasion) ?? null;
    if (was) setEvent(dateISO, slot, null);
    const said = was ? `No plan for ${eventPhrase({ dateISO, slot, occasion: was }, state.wx?.todayISO ?? todayISO())} any more.` : 'That plan was already cleared.';
    if (state.sheet?.kind === 'week-plan') state.sheet.said = said;
    app.render();
    const sheet = globalThis.document?.getElementById('sheet');
    (sheet?.querySelector('[data-action="week-plan-clear"]') ?? sheet?.querySelector('.sheet-bar .btn'))?.focus({ preventScroll: true });
    app.announce(said);
  },
  'event-clear'(el, app) {
    const { date: dateISO, slot } = el.dataset;
    const win = todaySlots().find(p => p.win.dateISO === dateISO && p.win.slot === slot)?.win;
    if (!eventAt({ dateISO, slot })) return;
    setEvent(dateISO, slot, null);
    app.render();
    globalThis.document?.querySelector('.now-picks .pick-top [data-action="open"]')?.focus({ preventScroll: true });
    if (win) app.showToast(`<span>${esc(`${win.label} is back to everyday picks.`)}</span>`);
  },
  // Now's "Rate it": the stars save as the bottle page's do and stay for
  // this visit, saying where the bottle moved in the window's list. The same
  // star tapped again takes the rating off; keys only ever choose.
  'ask-rate'(el, app, event) {
    const id = el.dataset.id;
    const ctx = state.contexts[nowSlot()?.win.slot];
    if (!ctx) return;
    const again = el.getAttribute('aria-checked') === 'true';
    if (again && !(event?.detail > 0)) return;
    const stars = again ? null : Number(el.dataset.value);
    const placeOf = () => { const i = state.contexts[ctx.win.slot]?.ranked.findIndex(r => r.fragrance.id === id) ?? -1; return i >= 0 ? i + 1 : null; };
    const before = placeOf();
    setSkin(id, { rating: stars });
    markAsked(id, 'stars');
    computeToday();
    const moved = moveText(before, placeOf(), listLabel(ctx.win, ctx.occasion));
    held = { kind: 'stars', id, base: state.base, rating: stars, said: ratedText(stars, moved) };
    app.keepingFocus(el, '#app', app.render);
    showAsk(app);
    app.announce?.(held.said);
  },
  // How yesterday's bottle wore: each answer saves at once (asked from the
  // first), and the question stays for the other until Done.
  'ask-lasts'(el, app) {
    answerSkin(el, app, 'longevity');
  },
  'ask-projects'(el, app) {
    answerSkin(el, app, 'sillage');
  },
  // Not now (or Done): never asked again about this bottle. Focus goes on to
  // what follows the question: Wear this after the stars, the shelf after
  // how yesterday's wore.
  'ask-skip'(el, app) {
    const { id, kind } = el.dataset;
    markAsked(id, kind);
    held = null;
    const seen = app.inSight?.(el) ?? false;
    app.render();
    if (!globalThis.document || el.isConnected) return;
    const next = document.querySelector(kind === 'stars' ? '#app .pick .wear-btn' : '#app .also .shelf-item') ?? document.querySelector('#app .pick .wear-btn');
    if (next) app.refocus(next, '#app', { reveal: seen });
  },
  // A plan link's Plan them: each event still to come on its window (one
  // there already gives way), then the Week shows them, focus on the first
  // (the page's heading when it's past the forecast, or the Week's still
  // loading). Read by the clock as it is: a window that ended since the card
  // was drawn isn't planned, and with nothing left the card says so.
  'plan-link-apply'(el, app) {
    readClock();
    const plan = linkedPlan(state.base);
    if (!plan || plan.error) return;
    const today = todayISO();
    const set = planToSet(plan);
    if (!set.length) return app.render();
    for (const e of set) setEvent(e.dateISO, e.slot, e.occasion.id);
    dropPlan();
    app.render();
    const doc = globalThis.document;
    const first = (set[0] && doc?.querySelector(`#app .wk-pick[data-ctx="w:${set[0].dateISO}:${set[0].slot}"]`)) ?? doc?.querySelector('#page-title');
    first?.focus({ preventScroll: true });
    first?.scrollIntoView?.({ block: 'nearest' });
    const said = set.map(e => eventPhrase(e, today));
    app.showToast(`<span class="note">${esc(`Planned ${said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0]}.`)}</span>`);
  },
  // Not now (or OK): nothing planned, and the card goes.
  'plan-link-skip'(el, app) {
    dropPlan();
    app.render();
  },
  // Now's Day/Night toggle in the hero: the window as shown, so the choice
  // ends with it (nowSlot).
  slot(el, app) {
    const p = todaySlots().find(x => x.win.slot === el.dataset.value);
    state.slot = p ? { slot: p.win.slot, dateISO: p.win.dateISO } : null;
    app.keepingFocus(el, '#app', app.renderPage);
  },
  occasion(el, app) {
    const id = el.dataset.value;
    state.occasion = id;
    state.occasionSlot = null;
    savePrefs();
    app.keepingFocus(el, '#app', () => app.navigate(routeHash({ dest: 'wear', pane: 'occasion', arg: id }), { replace: true, quiet: true }));
  },
  'occ-slot'(el, app) {
    state.occasionSlot = el.dataset.value;
    app.keepingFocus(el, '#app', app.renderPage);
  },
};

export const forms = { ...trip.forms, ...pickers.forms };
export const fields = { ...pickers.fields };
export const changes = {
  ...trip.changes,
  ...when.changes,
  ...layer.changes,
  // Plan the week: a choice saves as it's made and the Week behind the sheet
  // plans around it. The sheet stays as drawn, so its select keeps focus,
  // and its status line says what the choice did.
  'week-plan-set'(el, app) {
    const { date: dateISO, slot } = el.dataset;
    const say = said => {
      if (state.sheet?.kind === 'week-plan') state.sheet.said = said;
      const live = globalThis.document?.querySelector('#week-plan-live');
      if (live) live.textContent = said;
    };
    // By the clock as it is now: a window that ended since the sheet was
    // drawn (tonight, chosen just after 11) isn't planned, and the sheet
    // draws again without it, as a plan link's Plan them reads the clock first.
    readClock();
    if (!computeWeek().find(d => d.dateISO === dateISO)?.[slot]) {
      const over = `${slot === 'night' ? 'That night' : 'That day'} is over, so nothing was planned.`;
      if (state.sheet?.kind === 'week-plan') state.sheet.said = over;
      app.render();
      return app.announce(over);
    }
    const occasion = occasionById(el.value) ?? null;
    const was = occasionById(eventAt({ dateISO, slot })?.occasion) ?? null;
    setEvent(dateISO, slot, occasion?.id ?? null);
    // A browser that can't store (full, or blocked) keeps no plan, and the
    // next one made would start from what's stored and drop this one unsaid:
    // show what is stored, and say so.
    const stored = loadEvents().find(e => e.dateISO === dateISO && e.slot === slot)?.occasion ?? null;
    if (stored !== (occasion?.id ?? null)) {
      state.events = loadEvents();
      el.value = stored ?? '';
      el.classList.toggle('on', !!stored);
      app.render({ sheet: false });
      return say('This browser couldn’t save that plan: its storage is full or blocked.');
    }
    el.classList.toggle('on', !!occasion);
    app.render({ sheet: false });
    const pick = occasion && computeWeek().find(d => d.dateISO === dateISO)?.[slot]?.pick.fragrance;
    say(weekPlanSaid({ dateISO, slot }, occasion, was, state.wx?.todayISO ?? todayISO(), pick || null));
  },
};
export const sheets = {
  ...pickers.sheets,
  'week-plan': s => {
    if (!state.forecast || !state.wx) return null;
    const rows = weekPlanRows(computeWeek(), eventAt);
    return weekPlanSheetHTML(rows, { said: s.said ?? '', later: laterPlans(state.events, rows), saves: !state.bestFit });
  },
};

// Whether a pane holds a form not saved yet (the Trip form): the shell then
// waits for the next page change to reload into a new version, as it does
// for an open sheet.
export const unsaved = () => trip.tripUnsaved();
