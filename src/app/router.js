// Hash routes, so deep links and Back work without a server:
//   #/wear/now | week[?plan=…] | occasion[/<id>] | trip
//   #/wear/layer[?with=<id>&for=<occasion>&feel=<feel>&pair=<id>,<id>&more=<id>] (`try` for a pair picked there)
//   #/wardrobe/owned | wishlist | worn | insights
//   #/discover[?q=…&styles=…&seeds=…&…] (a bottle's style links: ?styles=<id>,<id>)
//   #/notes/pairings[?n=<note>,<note>] | library[?q=…&shelf=…&season=…&place=…&sort=…]
//   #/note/<note>
//   #/bottle/<id>[?ctx=<context key>]
//   #/compare/<id>,<id>[,<id>]
//   #/settings
//   #/guide
// parseRoute and routeHash are pure (test/router.test.js). The shell renders;
// go() only changes the URL.

import { occasionById } from '../occasions.js';
import { materialById, materialOf } from '../note-names.js';

export const HOME = '#/wear/now';

// Old home-screen shortcuts open ?view=today|week|occasion.
const LEGACY_VIEWS = { today: '#/wear/now', week: '#/wear/week', occasion: '#/wear/occasion' };
// Discover keeps its search, its lists and their filters in the URL
// (src/views/discover/query.js reads and writes them).
const DISCOVER_KEYS = ['q', 'by', 'tab', 'styles', 'mode', 'seeds', 'season', 'time', 'lean', 'longevity', 'projection', 'safe', 'discontinued', 'mists'];
// The query keys each kind of route keeps (a pane's under 'dest/pane'): the
// Week's `plan` is a plan link's events to confirm (src/events.js parseEventText);
// the Layer pane's `with` the bottle its pairs start from, `for` the occasion
// they dress for, `feel` what the blend should be, `pair` the two bottles a link
// names, `try` two picked on the pane and `more` the one of them to spray more
// of (src/views/wear/layer.js);
// Pairings' `n` the notes put down, and Library's what it's narrowed to (src/views/notes/).
const QUERY_KEYS = {
  bottle: ['ctx'], discover: DISCOVER_KEYS, 'wear/week': ['plan'], 'wear/layer': ['with', 'for', 'feel', 'pair', 'try', 'more'],
  'notes/pairings': ['n'], 'notes/library': ['q', 'shelf', 'season', 'place', 'sort'],
};
// The panes that take an argument, and which ones they know: an unknown one
// is dropped, so the shell rewrites the URL to the pane alone.
const PANE_ARGS = { 'wear/occasion': id => Boolean(occasionById(id)) };
// Where a note's page nobody knows leads.
const LIBRARY = '#/notes/library';
/** The note an id or any of its names means ("oud", "agarwood"), or null. */
export const noteId = text => (materialById(text) ?? materialOf(text))?.id ?? null;

/**
 * '#/wear/occasion/office' -> { dest: 'wear', pane: 'occasion', arg: 'office', query: {} }.
 * `panes` maps each destination to its panes, default first ([] for a single
 * page). Anything unknown lands on HOME, a missing pane on the destination's first.
 */
export function parseRoute(hash, panes) {
  const raw = String(hash ?? '').replace(/^#\/?/, '');
  const [path, search = ''] = raw.split('?');
  const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
  const parts = path.split('/').filter(Boolean).map(decode);
  const [dest, first = null, second = null] = parts;
  const params = new URLSearchParams(search);
  const keep = key => Object.fromEntries((QUERY_KEYS[key] ?? []).filter(k => params.get(k)).map(k => [k, params.get(k)]));
  const query = keep(dest);
  if (dest === 'bottle' && first) return { dest, pane: null, arg: first, query };
  if (dest === 'settings' || dest === 'guide') return { dest, pane: null, arg: null, query: {} };
  // A note by its id; by another of its names the URL is rewritten to it.
  if (dest === 'note') return noteId(first) ? { dest, pane: null, arg: noteId(first), query: {} } : parseRoute(LIBRARY, panes);
  // Up to three bottles side by side; the order they were picked in.
  if (dest === 'compare') return { dest, pane: null, arg: compareIds(first).join(',') || null, query: {} };
  const list = panes[dest];
  if (!list) return parseRoute(HOME, panes);
  if (!list.length) return { dest, pane: null, arg: null, query };
  const pane = list.includes(first) ? first : list[0];
  const arg = pane === first && second && PANE_ARGS[`${dest}/${pane}`]?.(second) ? second : null;
  return { dest, pane, arg, query: keep(`${dest}/${pane}`) };
}

// Colons (dataset and context keys) and commas (the compare page's ids) read as they are.
const part = s => encodeURIComponent(s).replace(/%3A/gi, ':').replace(/%2C/gi, ',');

/** The compare page's ids from its argument: distinct, at most three. */
export const compareIds = arg => [...new Set(String(arg ?? '').split(',').map(s => s.trim()).filter(Boolean))].slice(0, 3);

/** The canonical hash for a route: parseRoute(routeHash(r)) gives r back. */
export function routeHash({ dest, pane = null, arg = null, query = {} }) {
  const path = [dest, pane, arg].filter(x => x !== null && x !== undefined && x !== '').map(part).join('/');
  // Lists stay readable (?styles=skin,clean, ?plan=…;…): a comma or a semicolon needs no escaping in a query.
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString().replace(/%2C/gi, ',').replace(/%3B/gi, ';');
  return `#/${path}${qs ? `?${qs}` : ''}`;
}

export const sameRoute = (a, b) => Boolean(a && b) && routeHash(a) === routeHash(b);

/** The hash a legacy ?view= link means, or null. */
export const legacyHash = params => LEGACY_VIEWS[params.get('view')] ?? null;

// Changes the URL's hash without a hashchange (the shell renders itself).
// Replacing keeps the entry's state, which an open sheet uses (src/app/sheets.js).
export function go(hash, { replace = false } = {}) {
  const url = new URL(location.href);
  url.hash = hash;
  if (replace) history.replaceState(history.state, '', url);
  else history.pushState(null, '', url);
}
