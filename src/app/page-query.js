// A choice made on the page on screen (a note put down, a season picked, an
// occasion to dress for) lives in its URL's query, changed in place: it isn't
// a step Back should retrace. The view draws itself again.
//
// Beside a docked bottle page the URL is the bottle's, and the page's own
// entry, one Back away, still says what the page was when the bottle opened.
// The change waits here and goes into that entry as the bottle page closes
// onto it (caughtUp, from the shell).
import { state } from './state.js';
import { routeHash, go } from './router.js';

let waiting = null; // { page: the route that changed under the bottle page, was: the hash its entry holds }

/** Gives the page on screen another query, in its URL (empty values left out). */
export function setPageQuery(query) {
  const page = state.base;
  if (!page) return;
  const was = routeHash(page);
  page.query = Object.fromEntries(Object.entries(query).filter(([, v]) => v));
  const now = routeHash(page);
  if (state.route === page) go(now, { replace: true });
  else if (waiting?.page !== page) waiting = { page, was };
  // The links the shell drew to this page (its tab, its pane) lead to it as it is now.
  for (const a of globalThis.document?.querySelectorAll?.('#nav a, .subnav a') ?? []) if (a.getAttribute('href') === was) a.setAttribute('href', now);
}

/** The route a bottle page closes onto: the page under it as it is now, when it changed meanwhile, else `next` as it came. */
export function caughtUp(next) {
  const { page, was } = waiting ?? {};
  waiting = null;
  if (!page || page !== state.base || routeHash(next) !== was) return next;
  go(routeHash(page), { replace: true });
  return page;
}
