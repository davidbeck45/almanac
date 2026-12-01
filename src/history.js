// Wear log: one entry per (date, slot), newest first. Feeds rotation, and
// (exported) shows how the engine's picks match what was actually worn, so
// it keeps a year, where each wear happened, to about a kilometer, and for a
// wear logged from a live window the weather it was logged in and the pick
// shown (wearStamp). A wear can also keep the compliments it got (`praise`,
// addPraise), which only the journal's own screens read: picks don't. One of
// two bottles layered keeps the other as `with` (toggleWear's `partner`): the
// window's wear is still one bottle, the one that went on first, and both
// count as worn wherever a bottle's wears are counted (wornIds: rotation,
// last worn, Most worn, a bottle's own history).
import { describe } from './wmo.js';

const KEY = 'scentcast.history';
export const MAX_ENTRIES = 730;
/** The most compliments one wear keeps. */
export const MAX_PRAISE = 9;

// A wear as the log keeps one: a bottle, a real date and day or night.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** The bottle a wear was layered with (its `with`), or null: never the bottle itself. */
export const partnerOf = h => (h?.with != null && h.with !== '' && String(h.with) !== String(h.id) ? String(h.with) : null);
/** The bottles a wear is of: its own, then the one layered with it. */
export const wornIds = h => (partnerOf(h) ? [String(h.id), partnerOf(h)] : [String(h.id)]);
const isWear = h => Boolean(h) && typeof h === 'object' && h.id != null && h.id !== ''
  && typeof h.date === 'string' && ISO_DATE.test(h.date) && !Number.isNaN(Date.parse(h.date)) && (h.slot === 'day' || h.slot === 'night');
// A wear's compliments as kept: a whole number from 1 to MAX_PRAISE, else none.
const praiseOf = h => (Number.isInteger(h?.praise) && h.praise >= 1 ? Math.min(h.praise, MAX_PRAISE) : 0);
const wearsOf = list => (Array.isArray(list) ? list.filter(isWear).map(({ praise, with: partner, ...h }) => ({
  ...h, id: String(h.id), ...(h.pick != null && { pick: String(h.pick) }), ...(praiseOf({ praise }) && { praise: praiseOf({ praise }) }),
  ...(partnerOf({ id: h.id, with: partner }) && { with: partnerOf({ id: h.id, with: partner }) }),
})) : []);
// A planned event as src/events.js keeps one ({ dateISO, slot, occasion id });
// whether the app has the occasion is for the reader to check.
const isEvent = e => Boolean(e) && typeof e === 'object' && typeof e.dateISO === 'string' && ISO_DATE.test(e.dateISO)
  && !Number.isNaN(Date.parse(e.dateISO)) && (e.slot === 'day' || e.slot === 'night') && typeof e.occasion === 'string' && e.occasion !== '';
const eventsOf = list => (Array.isArray(list) ? list.filter(isEvent).map(({ dateISO, slot, occasion }) => ({ dateISO, slot, occasion })) : []);

// Entries stored in another shape (a date as a number, an unknown slot) are left out.
export function loadHistory() {
  try {
    return wearsOf(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return [];
  }
}

function save(history) {
  try { localStorage.setItem(KEY, JSON.stringify(history.slice(0, MAX_ENTRIES))); } catch {}
}

/** Saves a whole log (a restored backup's, src/backup.js), newest first; returns it as stored. */
export function saveHistory(history) {
  save(wearsOf(history));
  return loadHistory();
}

export function wornIn(history, dateISO, slot) {
  return history.find(h => h.date === dateISO && h.slot === slot) ?? null;
}

const round1 = x => Math.round(x * 10) / 10;
const round2 = x => Math.round(x * 100) / 100;

/**
 * What a wear logged from a live window keeps of it (toggleWear's `stamp`),
 * so a check reads the weather and pick he saw rather than rebuilding them
 * from the archive: `wx`, the window's feels-like and dew point (°F, to a
 * tenth), humidity and rain chance (whole percents) and WMO code, and
 * `pick`, the id of the bottle the list showed as its pick (none for a
 * trip's). About 60 characters a wear. A window of typical weather (a
 * trip's day past the forecast, its weather not yet fetched again) is an
 * average of past years, not the weather it was worn in: no `wx`, so the
 * check reads the archive's.
 */
export function wearStamp(win, pickId = null) {
  return {
    ...(!win.typical && { wx: { f: round1(win.feelsF), d: round1(win.dewF), h: Math.round(win.humidity), p: Math.round(win.pop ?? 0), c: win.code } }),
    ...(pickId != null && { pick: String(pickId) }),
  };
}

/**
 * The window a stamped wear was logged in, as the engine reads one (the
 * fields src/weather.js's windows rank on), at latitude `lat` (where it was
 * worn); null for a wear without a stamp, or with one in another shape.
 */
export function stampedWindow(h, lat = null) {
  const wx = h?.wx;
  if (!wx || ![wx.f, wx.d, wx.h].every(Number.isFinite) || !Number.isInteger(wx.c)) return null;
  const { code, label, category } = describe(wx.c);
  return {
    slot: h.slot, dateISO: h.date, date: new Date(`${h.date}T12:00:00`), lat,
    feelsF: wx.f, dewF: wx.d, humidity: wx.h, pop: Number.isFinite(wx.p) ? wx.p : 0, code, condition: label, category,
  };
}

// Toggle: logging the same bottle again for the same slot clears it. A wear
// keeps the use it was logged for, for occasionCounts: an occasion id from
// the Occasion tab, 'daily' from Today and the Week, none for one logged
// after the fact (Worn's calendar), and its `stamp` (wearStamp) when it was
// logged from a live window. One that replaces another in its window keeps
// that one's pick (once a wear is logged, the window's pick is that wear,
// planWindows, no longer the one shown) and, logged after the fact, its
// place, weather and use, which were the same window's (a bottle corrected
// for Saturday's formal night was still worn for it, and where the trip's
// card logged it). The log stays newest first, so a wear logged for an
// earlier day goes in its place.
// `partner`: the bottle layered with it (Wear › Layer's "Wear this pair"),
// kept as the wear's `with`. Given one, the toggle is the pair's: the same
// two again clear the wear, and the bottle alone (or with another) becomes
// the pair. Without one it's the bottle's, as ever: logged again it clears,
// partner and all.
export function toggleWear(id, dateISO, slot, where = null, occasion = null, stamp = null, partner = undefined) {
  const history = loadHistory();
  const current = wornIn(history, dateISO, slot);
  const layered = partner === undefined ? null : partnerOf({ id, with: partner });
  const rest = history.filter(h => !(h.date === dateISO && h.slot === slot));
  const place = !stamp && Number.isFinite(current?.lat) && Number.isFinite(current.lon) ? current : where;
  // A live window's own stamp, even one with no weather (typical weather on
  // a trip): only a wear logged after the fact keeps the replaced one's.
  const wx = stamp ? stamp.wx : current?.wx;
  const pick = current ? current.pick : stamp?.pick;
  const use = occasion ?? current?.occasion;
  const entry = {
    id, date: dateISO, slot,
    ...(place && { lat: round2(place.lat), lon: round2(place.lon) }),
    ...(use && { occasion: String(use) }),
    ...(wx && { wx }),
    ...(pick != null && { pick }),
    ...(layered && { with: layered }),
    // The bottle already logged, now layered (under this one, or over it) or
    // no longer: it's still being worn, so its compliments stay.
    ...(partner !== undefined && current?.praise && [id, layered].includes(current.id) && { praise: current.praise }),
  };
  const at = rest.findIndex(h => h.date < dateISO || (h.date === dateISO && slot === 'night'));
  const same = current?.id === id && (partner === undefined || partnerOf(current) === layered);
  const next = same ? rest : at < 0 ? [...rest, entry] : [...rest.slice(0, at), entry, ...rest.slice(at)];
  save(next);
  return next;
}

/**
 * Adds `by` compliments to the wear logged for a window (takes them off for
 * a negative), when that wear is still `id`'s (its own, or one it was
 * layered in): another tab may have changed or cleared it since the page
 * was drawn, and a compliment is the bottle's.
 * Saves and returns { history, praise: the wear's count now, changed }, or
 * null when the wear isn't there. A wear keeps up to MAX_PRAISE, and none
 * at 0; one logged again for another bottle starts without any (toggleWear).
 */
export function addPraise(id, dateISO, slot, by = 1) {
  const history = loadHistory();
  const at = history.findIndex(h => h.date === dateISO && h.slot === slot && wornIds(h).includes(String(id)));
  if (at < 0) return null;
  const { praise: had = 0, ...wear } = history[at];
  const praise = Math.max(0, Math.min(MAX_PRAISE, had + by));
  if (praise === had) return { history, praise, changed: false };
  const next = history.map((h, i) => (i === at ? { ...wear, ...(praise && { praise }) } : h));
  save(next);
  return { history: next, praise, changed: true };
}

/**
 * Compliments by bottle over the last `days` days up to today (the whole log
 * without `days`): [{ id, praise, wears, praised }] for the bottles with one,
 * most complimented first, then the better share of wears that got one, then
 * the one worn more recently. `wears` are its wears in the span, `praised`
 * those with a compliment.
 */
export function praiseStats(history, todayISO, days = null) {
  const since = days ? shiftISO(todayISO, -(days - 1)) : '';
  const by = new Map();
  for (const h of history) {
    if (h.planned || h.date > todayISO || h.date < since) continue;
    // A compliment on two bottles layered is both's.
    for (const id of wornIds(h)) {
      const row = by.get(id) ?? { id, praise: 0, wears: 0, praised: 0, latest: '' };
      row.wears++;
      if (praiseOf(h)) { row.praise += praiseOf(h); row.praised++; }
      if (h.date > row.latest) row.latest = h.date;
      by.set(id, row);
    }
  }
  return [...by.values()].filter(r => r.praise)
    .sort((a, b) => b.praise - a.praise || b.praised / b.wears - a.praised / a.wears || b.latest.localeCompare(a.latest))
    .map(({ latest, ...row }) => row);
}

/**
 * The pairs worn layered over the last `days` days up to today (the whole
 * log without `days`): [{ ids: [the one that usually went on first, the
 * other], wears, latest }], most worn first, then the one worn more
 * recently. The same two are one pair whichever went on first.
 */
export function pairStats(history, todayISO, days = null) {
  const since = days ? shiftISO(todayISO, -(days - 1)) : '';
  const by = new Map();
  for (const h of history) {
    if (h.planned || h.date > todayISO || h.date < since || !partnerOf(h)) continue;
    const key = wornIds(h).sort().join('\n');
    const row = by.get(key) ?? { firsts: new Map(), wears: 0, latest: '' };
    row.wears++;
    row.firsts.set(String(h.id), (row.firsts.get(String(h.id)) ?? 0) + 1);
    if (h.date > row.latest) row.latest = h.date;
    by.set(key, row);
  }
  return [...by].map(([key, { firsts, wears, latest }]) => {
    const [a, b] = key.split('\n');
    const first = (firsts.get(b) ?? 0) > (firsts.get(a) ?? 0) ? b : a;
    return { ids: [first, first === a ? b : a], wears, latest };
  }).sort((x, y) => y.wears - x.wears || y.latest.localeCompare(x.latest));
}

/**
 * Whether a wear button drawn from `shown` (the journal as the page had it)
 * finds its work done: another open tab logged that bottle for the window
 * since (a "Wear this"), or cleared it (a "Wearing"). Toggling then would
 * undo that tab's wear, so the page only reads the journal again. With a
 * `partner`, the button is a pair's: done when the window holds those two.
 */
export function wearSettled(shown, id, dateISO, slot, partner = undefined) {
  const wore = history => {
    const h = wornIn(history, dateISO, slot);
    return h?.id === id && (partner === undefined || partnerOf(h) === partnerOf({ id, with: partner }));
  };
  return wore(shown) !== wore(loadHistory());
}

// The journal as a file: the wears, plus the device's place and hidden bottles
// so a check can rebuild what the app was choosing from, your own ratings
// and skin nudges (`skin`, src/skin.js's loadSkin()) and the days and nights
// planned for an occasion (`events`, src/events.js's loadEvents()) when
// there are any. The Export button's file is this with the rest of what the
// device holds beside it (src/backup.js backupExport, `version: 2`), which
// every reader of a journal skips.
export function journalExport(history, loc, hidden, { nowISO = new Date().toISOString(), skin = null, events = [] } = {}) {
  const planned = eventsOf(events);
  return {
    app: 'scentcast-journal', // the app's name until October 2026: old and new exports read alike
    version: 1,
    exported: nowISO,
    location: loc ? { name: loc.name ?? null, lat: round2(loc.lat), lon: round2(loc.lon) } : null,
    hidden: [...hidden].map(String),
    history,
    ...(skin && Object.keys(skin).length && { skin }),
    ...(planned.length && { events: planned }),
  };
}

// A journal file read back (scripts/journal-check.mjs, recommend.mjs --journal),
// ids as strings like the app keeps them. Null when it isn't one, whatever
// its `version` (2 added a backup's keys beside these, which Settings'
// Restore reads: src/backup.js). Files from
// before ratings were exported read with an empty `skin`. Wears without an
// ISO date and day or night, and a `hidden` that isn't a list, are left out.
// `counts` is a Copy for Claude's wears per use (occasionCounts over the
// whole log, which its wears are only part of); null from a file, whose
// wears are all there to count. `events` are the plans made in the app
// ({ dateISO, slot, occasion id }, [] from files made before they were
// carried), for a plan to put on its windows (src/events.js withStoredEvents).
export function parseJournal(data) {
  if (data?.app !== 'scentcast-journal' || !Array.isArray(data.history)) return null;
  const skin = data.skin && typeof data.skin === 'object' && !Array.isArray(data.skin) ? data.skin : {};
  const loc = data.location;
  const counts = data.counts && typeof data.counts === 'object' && !Array.isArray(data.counts)
    && Object.values(data.counts).every(n => Number.isInteger(n) && n >= 0) ? { ...data.counts } : null;
  return {
    location: loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lon) ? loc : null,
    hidden: Array.isArray(data.hidden) ? data.hidden.map(String) : [],
    history: wearsOf(data.history),
    skin: Object.fromEntries(Object.entries(skin).map(([id, e]) => [String(id), e])),
    counts,
    events: eventsOf(data.events),
  };
}

// ---------- Copy for Claude ----------
// A short token (Wardrobe › Worn's Copy for Claude) that carries what the
// CLI's and the Omarchy widget's plans read to agree with the app's:
// "scj1." then base64url of { t: the device's date, i: the bottle ids the
// rest point into, w: wears as [bottle, days before t, 0 day | 1 night,
// use?, the bottle layered with it?], h: switched-off bottles, s: stars and skin nudges as [bottle,
// stars or 0, longevity, sillage], c: wears per use, e: the days and nights
// planned for an occasion as [days after t, 0 day | 1 night, occasion id]
// }. A wear's use is left out for 'daily' and 0 when it was logged without
// one (and written out, 'daily' too, before a partner); readers from before
// `e` skip it, and ones from before layered wears read the bottle alone. The wears are the
// last RECENT_DAYS days' (rotation), each other bottle's latest and the
// journal's first (the nudge counts idle days from them), so a plan reads
// them as it reads the whole log. No places: Claude and the widget are
// told where. Under a kilobyte for David's wardrobe, about 1.1 KB with every
// bottle rated.
const TOKEN = /^scj(\d+)\.([\w-]*)$/;
const TOKEN_VERSION = 1;
// How far back rotation reaches (ROTATION_PENALTY's length in src/engine.js).
export const RECENT_DAYS = 10;

const toBase64Url = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = s => new TextDecoder('utf-8', { fatal: true }).decode(
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
// Numeric ids (Fragrantica's) go as numbers, two characters shorter each.
const packId = id => (/^[1-9]\d{0,14}$/.test(id) ? Number(id) : id);

/** The Copy for Claude token for a log, the device's hidden bottles, its ratings (loadSkin()) and its plans (loadEvents()). */
export function journalToken(history, hidden = [], skin = {}, { todayISO, events = [] }) {
  const logged = wearsOf(history).filter(h => !h.planned)
    .sort((a, b) => b.date.localeCompare(a.date) || (a.slot === b.slot ? 0 : a.slot === 'night' ? -1 : 1));
  const since = shiftISO(todayISO, -(RECENT_DAYS - 1));
  const kept = logged.filter(h => h.date >= since);
  // Each other bottle's latest wear, layered ones counting for both.
  const seen = new Set(kept.flatMap(wornIds));
  for (const h of logged) {
    if (wornIds(h).every(id => seen.has(id))) continue;
    for (const id of wornIds(h)) seen.add(id);
    kept.push(h);
  }
  const first = logged.at(-1);
  if (first && !kept.includes(first)) kept.push(first);
  const ids = [], at = new Map();
  const ref = id => {
    const key = String(id);
    if (!at.has(key)) { at.set(key, ids.length); ids.push(packId(key)); }
    return at.get(key);
  };
  const w = kept.map(h => {
    const use = !h.occasion ? 0 : h.occasion === 'daily' ? undefined : String(h.occasion);
    const partner = partnerOf(h);
    return [ref(h.id), daysBetweenISO(h.date, todayISO), h.slot === 'night' ? 1 : 0,
      ...(partner ? [use ?? 'daily', ref(partner)] : use === undefined ? [] : [use])];
  });
  const h = [...hidden].map(ref);
  // Stars and nudges only: a bottle with just a note (src/skin.js) says nothing a plan reads.
  const s = Object.entries(skin ?? {}).filter(([, e]) => e?.rating || e?.longevity || e?.sillage).map(([id, e]) => {
    const row = [ref(id), e.rating ?? 0, e.longevity ?? 0, e.sillage ?? 0];
    while (row.length > 2 && !row.at(-1)) row.pop();
    return row;
  });
  const e = eventsOf(events).map(ev => [daysBetweenISO(todayISO, ev.dateISO), ev.slot === 'night' ? 1 : 0, ev.occasion]);
  const body = { t: todayISO, i: ids, w, ...(h.length && { h }), ...(s.length && { s }), c: occasionCounts(logged), ...(e.length && { e }) };
  return `scj${TOKEN_VERSION}.${toBase64Url(JSON.stringify(body))}`;
}

// A token as pasted from a chat: quotes or a full stop around it aren't part of it.
const unwrap = text => String(text ?? '').trim().replace(/^[`'"“‘]+|[`'"”’.,;]+$/g, '');

/** Whether text reads as a Copy for Claude token (any version), not a file name. */
export const isJournalToken = text => /^scj\d+\./.test(unwrap(text));

/**
 * A Copy for Claude token as the journal file it stands for, for
 * parseJournal. Throws an Error whose message is a sentence for the user.
 */
export function journalFromToken(token) {
  const m = unwrap(token).match(TOKEN);
  if (m && Number(m[1]) > TOKEN_VERSION) throw new Error(`This Copy for Claude comes from a newer Almanac (scj${m[1]}) than this checkout reads; update it.`);
  const need = ok => {
    if (!ok) throw new Error('This Copy for Claude is cut short or garbled: copy it again from Wardrobe › Worn and paste it whole.');
  };
  need(m && Number(m[1]) === TOKEN_VERSION);
  let body = null;
  try { body = JSON.parse(fromBase64Url(m[2])); } catch {}
  const { t, i: ids, w = [], h = [], s = [], c = null, e = [] } = body ?? {};
  need(ISO_DATE.test(t ?? '') && !Number.isNaN(Date.parse(t)) && Array.isArray(ids) && ids.every(id => typeof id === 'string' || Number.isInteger(id)));
  need([w, h, s, e].every(Array.isArray));
  const bottle = k => {
    need(Number.isInteger(k) && k >= 0 && k < ids.length);
    return String(ids[k]);
  };
  const history = w.map(e => {
    need(Array.isArray(e) && Number.isInteger(e[1]) && [0, 1].includes(e[2]));
    const use = e.length < 4 ? 'daily' : e[3];
    need(use === 0 || typeof use === 'string');
    return { id: bottle(e[0]), date: shiftISO(t, -e[1]), slot: e[2] ? 'night' : 'day', ...(use && { occasion: use }), ...(e.length > 4 && { with: bottle(e[4]) }) };
  });
  const skin = Object.fromEntries(s.map(e => {
    need(Array.isArray(e));
    const [k, rating = 0, longevity = 0, sillage = 0] = e;
    return [bottle(k), { rating: rating || null, longevity, sillage }];
  }));
  const events = e.map(ev => {
    need(Array.isArray(ev) && Number.isInteger(ev[0]) && [0, 1].includes(ev[1]) && typeof ev[2] === 'string');
    return { dateISO: shiftISO(t, ev[0]), slot: ev[1] ? 'night' : 'day', occasion: ev[2] };
  });
  return { app: 'scentcast-journal', version: 1, exported: t, location: null, hidden: h.map(bottle), history, skin, counts: c, events };
}

/**
 * A journal as given to the CLI or the widget: a Copy for Claude token, or
 * the text of a file holding an export or a token. parseJournal's shape, or
 * null when it's neither; a bad token throws with a sentence.
 */
export function readJournal(text) {
  if (isJournalToken(text)) return parseJournal(journalFromToken(text));
  try { return parseJournal(JSON.parse(text)); } catch { return null; }
}

/**
 * How current a journal's wears are on `todayISO`: the newest logged wear
 * on or before it, how many days ago that was, and how many wears fall in
 * the last RECENT_DAYS days (what rotation reads).
 */
export function journalFreshness(history, todayISO) {
  const logged = history.filter(h => !h.planned && h.date <= todayISO);
  const newest = logged.reduce((a, h) => (a === null || h.date > a ? h.date : a), null);
  const since = shiftISO(todayISO, -(RECENT_DAYS - 1));
  return { newest, daysAgo: newest && daysBetweenISO(newest, todayISO), recent: logged.filter(h => h.date >= since).length };
}

/**
 * Logged wears per use, for the gap finder's use shares: { daily, office,
 * date, …, untagged } (only keys worn). A wear logged without a use (before
 * wears recorded one) counts as `untagged`, not daily: a year of those would
 * swamp the shares. Plans don't count. `since` (YYYY-MM-DD) leaves out
 * older wears.
 */
export function occasionCounts(history, since = null) {
  const counts = {};
  for (const h of history) {
    if (h.planned || (since && h.date < since)) continue;
    const use = h.occasion ?? 'untagged';
    counts[use] = (counts[use] ?? 0) + 1;
  }
  return counts;
}

export function clearHistory() {
  save([]);
  return [];
}

const shiftISO = (iso, days) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const daysBetweenISO = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

// Wear counts and last-worn dates for the journal. `days` is the look-back
// window for counts; last-worn dates cover the whole log.
export function journalStats(history, todayISO, days = 30) {
  const since = shiftISO(todayISO, -(days - 1));
  const counts = new Map();
  const lastWorn = new Map();
  let wears = 0;
  for (const h of history) {
    if (h.date > todayISO) continue;
    // A window is one wear, of two bottles when they were layered.
    for (const id of wornIds(h)) if (!lastWorn.has(id) || h.date > lastWorn.get(id)) lastWorn.set(id, h.date);
    if (h.date < since) continue;
    wears++;
    for (const id of wornIds(h)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1] || (lastWorn.get(b[0]) > lastWorn.get(a[0]) ? 1 : -1));
  return { wears, bottles: counts.size, top, lastWorn, since };
}

/**
 * Days in a row with a wear logged, up to today: { current (the run that
 * ends today, or yesterday while today has nothing logged yet: it's still
 * alive until today is over), today (whether today has a wear), longest (the
 * longest run the log holds), longestEnd (its last day, the latest of equal
 * runs), days (how many days have a wear) }. A day counts once, with a wear
 * by day, at night or both; days ahead of today don't.
 */
export function wearStreak(history, todayISO) {
  const days = new Set();
  for (const h of history) if (!h.planned && h.date <= todayISO) days.add(h.date);
  const today = days.has(todayISO);
  let current = 0;
  for (let d = today ? todayISO : shiftISO(todayISO, -1); days.has(d); d = shiftISO(d, -1)) current++;
  let longest = 0, longestEnd = null, run = 0, prev = null;
  for (const d of [...days].sort()) {
    run = prev && shiftISO(prev, 1) === d ? run + 1 : 1;
    if (run >= longest) [longest, longestEnd] = [run, d];
    prev = d;
  }
  return { current, today, longest, longestEnd, days: days.size };
}

/**
 * Wears a day over the `weeks` calendar weeks up to the one today is in,
 * Sunday first, for a year at a glance: [[{ dateISO, wears (0, 1 or 2: by
 * day, at night), future }…7]…], oldest week first.
 */
export function wearGrid(history, todayISO, weeks = 53) {
  const counts = new Map();
  for (const h of history) if (!h.planned) counts.set(h.date, (counts.get(h.date) ?? 0) + 1);
  const weekday = new Date(`${todayISO}T12:00:00Z`).getUTCDay();
  const start = shiftISO(todayISO, -weekday - 7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const dateISO = shiftISO(start, w * 7 + d), future = dateISO > todayISO;
    return { dateISO, wears: future ? 0 : Math.min(2, counts.get(dateISO) ?? 0), future };
  }));
}

/**
 * How much of a list of bottles (`ids`) has been worn lately, from each
 * one's latest wear, a bottle layered with another counting too: { wears
 * (logged up to today), first (the log's earliest wear, null with none), age
 * (days from it to today, today included), span (the days read: `days`, or
 * the log's age when it's younger), total, worn (how many were worn within
 * `days`), idle: [{ id, last, days }] for the rest, never worn first (last
 * and days null), then the longest idle }. A Copy for Claude's wears read
 * the same as the whole log's: it keeps each bottle's latest and the log's
 * first, though not how many there were (its `counts` add up to that).
 */
export function rotationFacts(history, ids, todayISO, days = 90) {
  const last = new Map();
  let first = null, wears = 0;
  for (const h of history) {
    if (h.planned || h.date > todayISO) continue;
    wears++;
    if (!first || h.date < first) first = h.date;
    for (const id of wornIds(h)) if (!last.has(id) || h.date > last.get(id)) last.set(id, h.date);
  }
  const age = first ? daysBetweenISO(first, todayISO) + 1 : 0;
  const since = shiftISO(todayISO, -(days - 1));
  const rows = [...new Set(ids.map(String))].map(id => ({ id, last: last.get(id) ?? null, days: last.has(id) ? daysBetweenISO(last.get(id), todayISO) : null }));
  const idle = rows.filter(r => !r.last || r.last < since)
    .sort((a, b) => (a.last === null) === (b.last === null) ? (b.days ?? 0) - (a.days ?? 0) : a.last === null ? -1 : 1);
  return { wears, first, age, span: Math.min(days, age), total: rows.length, worn: rows.length - idle.length, idle };
}

// The last `weeks` calendar weeks up to today, Sunday first:
// [[{ dateISO, day: entry|null, night: entry|null, future }...7], ...]
export function journalCalendar(history, todayISO, weeks = 5) {
  const weekday = new Date(`${todayISO}T12:00:00Z`).getUTCDay();
  const start = shiftISO(todayISO, -weekday - 7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const dateISO = shiftISO(start, w * 7 + d);
    return {
      dateISO,
      future: dateISO > todayISO,
      day: wornIn(history, dateISO, 'day'),
      night: wornIn(history, dateISO, 'night'),
    };
  }));
}

export { shiftISO };
