// Formatting shared by every template (src/ui/components.js, src/views/) and
// the Omarchy widget: escaping, units, dates, match percentages and the order
// reasons read in. Pure; imports cleanly in Node.
import { WINDOWS } from './weather.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Temperatures stay in °F everywhere else; only display converts.
let units = 'F';
export const setUnits = u => { units = u === 'C' ? 'C' : 'F'; };
export const temp = f => Math.round(units === 'C' ? ((f - 32) * 5) / 9 : f);
export const deg = f => `${temp(f)}°`;

export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
// A bottle's name in a toast's two-line message, cut short so what happened
// to it ("… hidden from picks", "… added to Mine") always shows. Escape after.
export const toastName = name => {
  const n = String(name ?? '');
  return n.length > 36 ? `${n.slice(0, 34).trimEnd()}…` : n;
};
export const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Facts for one line with a dot between them ("Rasasi · ★ 4.12 · Great
 * value"), as the children of a `.dots` element (src/css/components.css):
 * the stylesheet draws each dot before its fact and clips the one that
 * starts a line, so a line that wraps never starts or ends with a dot, and
 * each fact stays whole. `items`: HTML, already escaped. Screen readers hear
 * a comma between them.
 */
export const dotted = items => items.filter(Boolean).map(t => `<span>${t}</span>`).join('<span class="visually-hidden">, </span>');
// An accord's key as a label: "Fresh spicy", "Champagne" (the data keeps its keys).
export const accordLabel = a => a.charAt(0).toUpperCase() + a.slice(1).toLowerCase();

// ---------- What voters say, in the same words on every screen ----------

/**
 * Voters' value for money (1–5) in words, or null: Great from 3.8, where
 * "Prefer great value" draws its line (PREFER_VALUE in src/candidates.js,
 * test/ui.test.js keeps them together), Good from 3.4, Fair price from 2.4
 * (about the pool's bottom tenth is under it), else Pricey.
 */
export function valueWord(value) {
  if (value == null || !Number.isFinite(value)) return null;
  return value >= 3.8 ? 'Great value' : value >= 3.4 ? 'Good value' : value >= 2.4 ? 'Fair price' : 'Pricey';
}

/**
 * A blind buy's risk in one word, or null with no crowd data: Risky (high),
 * Some risk (medium), and a low risk a Safe bet from the 50th safety
 * percentile (safer than half the pool's popular bottles), else a Fair bet.
 */
export function riskWord(level, safe = null) {
  if (level === 'high') return 'Risky';
  if (level === 'medium') return 'Some risk';
  if (level === 'low') return safe != null && safe >= 50 ? 'Safe bet' : 'Fair bet';
  return null;
}

/** "★ 4.49 · 10,377 votes" ("★ 4.49" without votes), or null without a rating. */
export function ratingMark(rating, votes = 0) {
  if (!(rating > 0)) return null;
  const n = Number(votes) || 0;
  return `★ ${rating.toFixed(2)}${n ? ` · ${n.toLocaleString('en-US')} ${n === 1 ? 'vote' : 'votes'}` : ''}`;
}

const MONTH_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const WEEKDAY_SHORT = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
const utcDate = iso => new Date(`${iso}T12:00:00Z`);
export const shortDate = iso => MONTH_DAY.format(utcDate(iso));
export const weekdayShort = iso => WEEKDAY_SHORT.format(utcDate(iso));

export function relativeDay(iso, todayISO) {
  const days = Math.round((Date.parse(todayISO) - Date.parse(iso)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return shortDate(iso);
}

/** A window gone by in a sentence: "today", "tonight", "yesterday", "last night", "Sat, Oct 31", "Sat night, Oct 31". */
export function loggedWhen(dateISO, slot, todayISO) {
  const night = slot === 'night';
  const ago = Math.round((Date.parse(todayISO) - Date.parse(dateISO)) / 86_400_000);
  if (ago === 0) return night ? 'tonight' : 'today';
  if (ago === 1) return night ? 'last night' : 'yesterday';
  return `${weekdayShort(dateISO)}${night ? ' night' : ''}, ${shortDate(dateISO)}`;
}

// A wear gone by in a sentence about it: "today", "last night", "on Sat night, Oct 31".
export const wearPhrase = (dateISO, slot, todayISO) => {
  const when = loggedWhen(dateISO, slot, todayISO);
  return /^(today|tonight|yesterday|last night)$/.test(when) ? when : `on ${when}`;
};

/**
 * What noting a compliment did, for a status line: `done` is addPraise's
 * answer (src/history.js; null when the wear changed since the page was
 * drawn), `by` what was asked (1, or -1 to take one off), `wear` the wear in
 * wearPhrase's words, `most` the most a wear keeps.
 */
export function praiseSaid(done, by, wear, most) {
  if (!done) return 'That wear was changed since, so nothing was noted.';
  if (!done.changed) return by > 0 ? `That wear has ${most} compliments, the most one keeps.` : `No compliments on your wear ${wear}.`;
  if (by > 0) return done.praise === 1 ? `Compliment noted for your wear ${wear}.` : `Compliment noted: ${done.praise} on your wear ${wear}.`;
  return done.praise ? `One taken off: ${plural(done.praise, 'compliment')} on your wear ${wear}.` : `Compliment taken off your wear ${wear}.`;
}

export const matchPct = entry => Math.max(1, Math.min(99, Math.round(entry.score * 100)));

export const ordinal = n => {
  const tens = n % 100, ones = n % 10;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ones === 1 ? 'st' : ones === 2 ? 'nd' : ones === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
};

/**
 * Where a bottle moved in a list once he rated it (the bottle page's "On
 * your skin", Now's "Rate it"): "Now 3rd for tonight, was 1st." (places
 * 1-based, null when it isn't in the list). `label` names the list.
 */
export function moveText(before, after, label) {
  if (!after) return '';
  if (!before || before === after) return `Still ${ordinal(after)} ${label}.`;
  return `Now ${ordinal(after)} ${label}, was ${ordinal(before)}.`;
}

/** What a save of his stars did, said alike wherever he rates: "Rated 4★. Still 10th for tonight.", "Rating cleared. Now 2nd…". */
export const ratedText = (stars, moved = '') => `${stars ? `Rated ${stars}★.` : 'Rating cleared.'} ${moved}`.trim();

// "for tonight", "for date night tonight", "for Friday night".
export function listLabel(win, occasion) {
  if (!win) return '';
  const when = /^(Today|Tonight|Tomorrow)\b/.test(win.label) ? win.label.toLowerCase() : `on ${win.label}`;
  return occasion ? `for ${occasion.label.toLowerCase()} ${when}` : `for ${when.replace(/^on /, '')}`;
}

// Good reasons first for a bottle that ranks well, the catch first for one
// that doesn't.
export function displayReasons(entry, n) {
  const good = entry.reasons.filter(r => r.tone === 'good');
  const bad = entry.reasons.filter(r => r.tone === 'bad');
  const ordered = entry.tier === 'S' || entry.tier === 'A' ? [...good, ...bad] : [...bad, ...good];
  return ordered.slice(0, n);
}

// "10a–5p", or "Now–5p" once today's window is under way.
export function windowRange(win, nowHour) {
  const [start, end] = WINDOWS[win.slot];
  const fmt = h => (h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`);
  const today = win.label === 'Today' || win.label === 'Tonight';
  return `${today && nowHour > start ? 'Now' : fmt(start)}–${fmt(end)}`;
}

// Words for how a window feels beyond its temperature.
export function feelWords(win) {
  const words = [];
  if (win.feelsF >= 65 && win.dewF >= 65) words.push('muggy');
  else if (win.feelsF >= 65 && win.dewF >= 60) words.push('humid');
  else if (win.humidity < 35) words.push('dry');
  if (win.pop >= 30) words.push(`${win.pop}% rain`);
  return words;
}

// "2 sprays · neck, chest", from src/spray.js's guide: Now's pick card and
// the Omarchy panel say how much to spray in the same few words.
const SPOT_WORDS = { 'collar or scarf': 'collar', 'back of the neck': 'nape' };
export function sprayLine({ sprays: [lo, hi], where, unit = 'spray' }) {
  const count = lo === hi ? plural(lo, unit) : `${lo}–${hi} ${unit}s`;
  return `${count} · ${where.map(w => SPOT_WORDS[w] ?? w).join(', ')}`;
}
