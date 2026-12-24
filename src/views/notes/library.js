// Notes › Library: every note there is a page for, along sixteen shelves
// (Woods, White flowers…), or as a list once it's searched, sorted or
// narrowed to a shelf, a season or a place in the pyramid. What it's
// narrowed to lives in the URL (#/notes/library?shelf=wood&season=fall),
// changed in place; a shelf's card is a link, so Back comes back to them all.
import { GROUPS, shelfOf } from '../../note-names.js';
import { noteCounts } from '../../complements.js';
import { PLACE_NOTE, SEASON_LEAN, said, count, perfumes } from '../../note-words.js';
import { findNotes } from '../../note-search.js';
import { esc, dotted, plural } from '../../ui.js';
import { icon } from '../../ui/components.js';
import { state, rankedFragrances } from '../../app/state.js';
import { setPageQuery } from '../../app/page-query.js';
import { liveHTML, say, speak } from '../wardrobe/parts.js';
import { noteHash, libraryHash, shelfColor, markHTML, linkChip, chipsHTML, fromLibrary, failedHTML } from './parts.js';

// What each shelf is like, on its card.
const SHELF_LINE = {
  citrus: 'Bright, sharp and first to go: what you smell in the opening minutes.',
  fruit: 'Juice and a little sugar, from tart berries to ripe peach.',
  white: 'Jasmine, tuberose and their kin: rich, creamy and heady.',
  flower: 'Rose, iris, violet and the rest of the garden. Most hearts are built on them.',
  green: 'Leaves, stems, grass and tea: fresh without the citrus.',
  herb: 'Lavender, sage, mint and rosemary: clean, cool and a little bitter.',
  spice: 'Pepper and ginger for a lift, cinnamon and clove for warmth.',
  sweet: 'Vanilla, tonka, caramel and nuts: the dessert end of perfumery.',
  drink: 'Rum, whisky, cognac and champagne: warm, sweet and a little tipsy.',
  wood: 'Sandalwood, cedar and guaiac: dry, steady, and what most bases stand on.',
  earth: 'Patchouli, vetiver and oakmoss: damp, dark and long lasting.',
  resin: 'Amber, incense, myrrh and benzoin: tree resins, warm, sweet or smoky.',
  dark: 'Oud, leather, tobacco and smoke: the heaviest notes there are.',
  musk: 'Musk, ambergris and ambroxan: skin, warmth, and what’s left at the end of the day.',
  water: 'Sea, rain and clean air: salt and space.',
  effect: 'Things no plant gives: powder, aldehydes, clean cotton, hot metal.',
};
const ON_CARD = 6; // a shelf's commonest notes, on its card

const SEASONS = [['winter', 'Winter'], ['spring', 'Spring'], ['summer', 'Summer'], ['fall', 'Fall']];
const PLACES = [['top', 'Top notes'], ['heart', 'Heart notes'], ['base', 'Base notes']];
const SORTS = [['', 'Most used'], ['az', 'A to Z'], ['mine', 'Most in your bottles']];
const known = (options, value) => (options.some(([id]) => id === value) ? value : '');

/** What a route narrows the library to: { q, shelf, season, place, sort }, '' for each one left alone. */
export function libraryQuery(route) {
  const { q = '', shelf = '', season = '', place = '', sort = '' } = route?.query ?? {};
  return { q: q.trim(), shelf: shelfOf(shelf) ? shelf : '', season: known(SEASONS, season), place: known(PLACES, place), sort: known(SORTS, sort) };
}
const narrowed = query => Object.values(query).some(Boolean);

/** The pane's title: a shelf's name, or the library's. */
export const libraryHeading = route => shelfOf(libraryQuery(route).shelf)?.label ?? 'Notes library';

/** Whether a note is worn in a season more than most (its index row's season shares beside `totals`'). */
export const suitsSeason = (row, season, totals) => {
  const i = SEASONS.findIndex(([id]) => id === season);
  return Boolean(row.season) && row.season[i] / 100 >= SEASON_LEAN * totals.season[i];
};

/**
 * The notes a query leaves, in its order: [{ row, by }] (findNotes').
 * `counts`: noteCounts of your bottles, which the sort by them keeps to.
 */
export function filterNotes(index, query, counts = new Map()) {
  const found = (query.q ? findNotes(query.q, index) : index.notes.map(row => ({ row, by: '' }))).filter(({ row }) =>
    (!query.shelf || row.group === query.shelf) && (!query.place || row.at === query.place) && (!query.season || suitsSeason(row, query.season, index.totals)));
  if (query.sort === 'az') return found.sort((a, b) => a.row.name.localeCompare(b.row.name));
  if (query.sort === 'mine') return found.filter(({ row }) => counts.has(row.id)).sort((a, b) => counts.get(b.row.id) - counts.get(a.row.id) || a.row.rank - b.row.rank);
  return found;
}

// ---------- Templates ----------

const fieldHTML = value => `<search><form class="search-form nt-lib-search" data-form="lib-find" autocomplete="off">
    <label class="filter big">${icon.search}<span class="visually-hidden">Search the notes library</span>
      <input type="search" id="lib-q" name="q" data-field="lib-q" value="${esc(value)}" placeholder="A note, or a smell: smoky, sweet…" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"></label>
  </form></search>`;

const selectHTML = (field, label, options, chosen) => `<label class="choice"><span>${label}</span><span class="trip-select"><select data-field="${field}">${options
  .map(([id, name]) => `<option value="${id}"${id === chosen ? ' selected' : ''}>${name}</option>`).join('')}</select>${icon.chevron}</span></label>`;

function picksHTML(query) {
  return `<div class="choices">
      ${selectHTML('lib-season', 'Season', [['', 'Any season'], ...SEASONS], query.season)}
      ${selectHTML('lib-place', 'Where it sits', [['', 'Anywhere'], ...PLACES], query.place)}
      ${selectHTML('lib-sort', 'Sort', SORTS, query.sort)}
    </div>`;
}

/** The shelves, a card each with its commonest notes. */
export function shelvesHTML(index) {
  return `<ul class="nt-shelves">${GROUPS.map(({ id, label }) => {
    const notes = index.notes.filter(row => row.group === id);
    return `<li class="card nt-shelf" style="--c:${shelfColor(id)}">
        <h2><a href="${esc(libraryHash({ shelf: id }))}">${esc(label)}</a><small>${plural(notes.length, 'note')}</small></h2>
        <p>${esc(SHELF_LINE[id])}</p>
        ${chipsHTML(notes.slice(0, ON_CARD), row => linkChip(row))}
      </li>`;
  }).join('')}</ul>`;
}

function shelfStripHTML(chosen) {
  return `<div class="style-chips nt-strip" role="group" aria-label="Shelves" data-keep-scroll="nt-strip">${GROUPS.map(({ id, label }) => {
    const on = id === chosen;
    return `<button type="button" class="style-chip${on ? ' on' : ''}" style="--c:${shelfColor(id)}" data-action="lib-shelf" data-id="${id}" aria-pressed="${on}">${icon.check}${esc(label)}</button>`;
  }).join('')}</div>`;
}

function noteRowHTML({ row, by }, mine) {
  return `<li class="nt-row">${markHTML(row)}<div class="nt-row-text">
      <a href="${esc(noteHash(row.id))}">${esc(row.name)}</a>${by ? ` <small class="nt-by">also ${esc(said(by))}</small>` : ''}
      <p>${esc(row.smell)}</p>
      <small class="dots">${dotted([row.at && PLACE_NOTE[row.at], perfumes(row.n), mine && `in ${mine} of yours`])}</small>
    </div></li>`;
}

/**
 * "14 notes for winter": how many are left, as the page and its status line
 * say it; "Showing lavender for “lavendar”: 1 note" for a search `read` as
 * the name it misspells.
 */
export function countLine(n, query, read = '') {
  const of = [
    query.place && `${PLACE_NOTE[query.place].toLowerCase()}${n === 1 ? '' : 's'}`, query.season && `for ${query.season}`,
    query.shelf && `on the ${shelfOf(query.shelf).label} shelf`, query.q && !read && `matching “${query.q}”`, query.sort === 'mine' && 'in your bottles',
  ].filter(Boolean);
  return `${read ? `Showing ${read} for “${query.q}”: ` : ''}${count(n)} ${query.place ? '' : `${n === 1 ? 'note' : 'notes'} `}${of.join(' ')}`.trim();
}
// And when none are: by what there is to take off.
function noneLine({ q, shelf, season, place, sort }) {
  if (q && !shelf && !season && !place && sort !== 'mine') return 'No note goes by that name, or smells like that. Try another word.';
  return `Nothing here has all of that. Take something off${q ? ', or try another word' : ' to see more'}.`;
}
// The same for the notes a query leaves (filterNotes').
const foundLine = (found, query) => countLine(found.length, query, found[0]?.read);

/** The library under its search field: the shelves, or the notes left. `mine`: whether there are bottles to count them in. */
export function libraryHTML(index, query, counts = new Map()) {
  if (!narrowed(query)) {
    return `<p class="nt-lib-lede">${count(index.notes.length)} notes, what each one smells like and what it does, worked out from ${perfumes(index.totals.bottles)}.</p>
      ${picksHTML(query)}${shelvesHTML(index)}`;
  }
  const found = filterNotes(index, query, counts);
  return `${shelfStripHTML(query.shelf)}${picksHTML(query)}
    <div class="nt-lib-head"><p>${esc(foundLine(found, query))}</p><button type="button" class="link-btn" data-action="lib-clear">All shelves</button></div>
    ${query.shelf ? `<p class="nt-lib-lede">${esc(SHELF_LINE[query.shelf])}</p>` : ''}
    ${found.length ? `<ul class="card nt-rows">${found.map(hit => noteRowHTML(hit, counts.get(hit.row.id) ?? 0)).join('')}</ul>`
      : `<p class="card muted">${noneLine(query)}</p>`}`;
}

const skeletonShelves = () => `<ul class="nt-shelves" aria-busy="true"><li class="visually-hidden">Loading the notes library</li>${'<li class="card nt-shelf"><span class="sk sk-line w40"></span><span class="sk sk-line"></span><span class="sk sk-line w70"></span></li>'.repeat(8)}</ul>`;

// ---------- The pane ----------

const TYPING_MS = 300;
let typed = null; // { text: the field as typed, q: what it searches, page: the route it's on, waiting: its timer until the URL has it }
let news = null; // the count line to say, after a change made here

const here = () => (state.base?.dest === 'notes' && state.base.pane === 'library' ? state.base : null);
// What the page shows: the URL's, and what was typed since.
function shown(route) {
  const query = libraryQuery(route);
  return typed?.waiting && typed.page === route ? { ...query, q: typed.q } : query;
}

function bodyOf(app, route) {
  const { index, error } = fromLibrary(app);
  if (error) return failedHTML(error);
  if (!index) return skeletonShelves();
  return libraryHTML(index, shown(route), noteCounts(rankedFragrances()));
}

export function renderLibrary(app, route) {
  const q = libraryQuery(route).q;
  const value = typed && typed.page === route && (typed.waiting || typed.q === q) ? typed.text : q;
  return `${fieldHTML(value)}${liveHTML('nt-lib-status', news ?? '')}<div id="nt-lib-body" class="nt-lib">${bodyOf(app, route)}</div>`;
}

export const afterLibrary = () => speak(document.getElementById('main'));

const lineFor = (index, query) => foundLine(filterNotes(index, query, noteCounts(rankedFragrances())), query);

// Narrows the library to `change` over what it shows, focus kept on the control used.
function narrow(el, app, change, { said: line = null } = {}) {
  const page = here();
  if (!page) return;
  clearTimeout(typed?.waiting);
  const query = { ...shown(page), ...change };
  if (typed) typed.waiting = null;
  const { index } = fromLibrary(app);
  if (index) news = line ? line(query) : lineFor(index, query);
  setPageQuery(query);
  app.keepingFocus(el, '#app', app.renderPage);
}

export const actions = {
  'lib-shelf'(el, app) {
    const page = here();
    if (page) narrow(el, app, { shelf: shown(page).shelf === el.dataset.id ? '' : el.dataset.id });
  },
  'lib-clear'(el, app) {
    narrow(el, app, { q: '', shelf: '', season: '', place: '', sort: '' }, { said: () => 'All sixteen shelves.' });
    typed = null;
    document.getElementById('page-title')?.focus({ preventScroll: true });
    scrollTo(0, 0);
  },
};

export const changes = {
  'lib-season': (el, app) => narrow(el, app, { season: el.value }),
  'lib-place': (el, app) => narrow(el, app, { place: el.value }),
  'lib-sort': (el, app) => narrow(el, app, { sort: el.value }, {
    said: query => `Sorted by ${{ az: 'name', mine: 'how many of your bottles have it' }[query.sort] ?? 'how much they’re used'}.`,
  }),
};

export const fields = {
  // The list under the field redraws as it's typed; the URL follows once the typing pauses.
  'lib-q'(el, app) {
    const page = here(), body = document.getElementById('nt-lib-body');
    if (!page || !body) return;
    clearTimeout(typed?.waiting);
    typed = { text: el.value, q: el.value.trim(), page };
    typed.waiting = setTimeout(() => {
      typed.waiting = null;
      if (here() === page) setPageQuery({ ...libraryQuery(page), q: typed.q });
    }, TYPING_MS);
    body.innerHTML = bodyOf(app, page);
    const { index } = fromLibrary(app), status = document.getElementById('nt-lib-status');
    if (!index || !status) return;
    news = typed.q ? lineFor(index, shown(page)) : '';
    status.dataset.say = news;
    say('nt-lib-status', news);
  },
};

export const forms = {
  // The list is there already: Enter puts a phone's keyboard away to show it.
  'lib-find'(data, app, form) {
    if (matchMedia('(hover: none)').matches) form.querySelector('input')?.blur();
  },
};
