// Notes › Pairings: put a note down, or up to four, and see what goes with
// it: its best partners, what each kind of note would do to it, how the lot
// would wear from the first spray to the evening, the bottles of yours that
// have it and the pairs that would make it. What goes with what is counted
// over the dataset's pyramids (src/complements.js); the notes put down live
// in the URL (#/notes/pairings?n=oud,rose), changed in place.
import { materialById, shelfOf } from '../../note-names.js';
import { MOST_NOTES, goesWith, betweenThem, pyramidOf, mixing, bottlesWith, noteCounts } from '../../complements.js';
import { PLACE_NOTE, andList, doesTo, metText, orList, said, perfumes, them, timesKey, timesMark, mixingLine } from '../../note-words.js';
import { findNotes } from '../../note-search.js';
import { esc, dotted, plural } from '../../ui.js';
import { icon, sectionHead } from '../../ui/components.js';
import { state, rankedFragrances, listOnItsWay } from '../../app/state.js';
import { setPageQuery } from '../../app/page-query.js';
import { reducedMotion } from '../../app/sheets.js';
import { liveHTML, say, speak } from '../wardrobe/parts.js';
import {
  noteHash, pairingsHash, libraryHash, findHash, idsFrom, countedHTML, markHTML, linkChip, addChip, chipsHTML, fromLibrary, retryLibrary,
  failedHTML, skeletonHTML, switchedOff, pairsFor, yoursHTML,
} from './parts.js';

const HITS = 6; // suggestions under the field
const MINE = 12; // notes of your own bottles to start from

// Accords every perfumer learns, to start from: each a set of notes that
// makes one smell (their names are the trade's own).
const CLASSICS = [
  { ids: ['rose', 'oud'], name: 'Rose and oud', line: 'A bright flower over dark wood, the Middle East’s signature.' },
  { ids: ['lavender', 'geranium', 'oakmoss', 'tonka-bean'], name: 'Fougère', line: 'Lavender over moss and tonka: the barbershop smell.' },
  { ids: ['bergamot', 'labdanum', 'oakmoss', 'patchouli'], name: 'Chypre', line: 'Bright on top, mossy and resinous underneath.' },
  { ids: ['labdanum', 'benzoin', 'vanilla'], name: 'Amber', line: 'What perfumers mean by amber: two resins and vanilla.' },
  { ids: ['bergamot', 'lemon', 'neroli', 'rosemary'], name: 'Cologne', line: 'Citrus, herbs and orange blossom, splashed on since the 1700s.' },
  { ids: ['vanilla', 'tobacco'], name: 'Vanilla and tobacco', line: 'A pipe tin with the lid just off.' },
];

const nameOf = id => materialById(id).name;
/** The notes a route has down, by id. */
export const chosenIds = route => idsFrom(route?.query?.n, MOST_NOTES);
/** The pane's title: the tab's and the page's heading. */
export function pairingsHeading(route) {
  const ids = chosenIds(route);
  return ids.length ? `What goes with ${andList(ids.map(id => said(nameOf(id))))}` : 'What goes with a note';
}

// ---------- The bench: what's down, and the field ----------

/**
 * Suggestions under the field: findNotes' hits less what's down already, the
 * first one Enter's. `index` undefined while it loads.
 */
export function hitsHTML(query, index, ids = []) {
  if (!query.trim()) return '';
  if (!index) return '<p class="nt-hits-none muted small" aria-busy="true">Looking through the library…</p>';
  const found = findNotes(query, index), hits = found.filter(({ row }) => !ids.includes(row.id)).slice(0, HITS);
  if (!hits.length) {
    return found.length ? `<p class="nt-hits-none muted small">${esc(found[0].row.name)} is down already.</p>`
      : `<p class="nt-hits-none muted small">No note by that name. Try part of the word, or <a class="link-btn" href="${esc(libraryHash())}">look along the shelves</a>.</p>`;
  }
  return `<ul class="nt-hits" aria-label="Notes that match">${hits.map(({ row, by }) => `<li><button type="button" class="nt-hit" data-action="nt-add" data-id="${esc(row.id)}">
      ${markHTML(row)}<span class="nt-hit-text"><b>${esc(row.name)}</b><small>${by ? `Also listed as ${esc(said(by))}` : esc(`${row.at ? `${PLACE_NOTE[row.at]}, in` : 'In'} ${perfumes(row.n)}`)}</small></span>${icon.plus}</button></li>`).join('')}</ul>`;
}

// The notes put down, each a chip that opens its page, with an × to take it off.
function downHTML(ids, index) {
  if (!ids.length) return '';
  return `<ul class="nt-down" aria-label="Notes put down">${ids.map(id => {
    const { name, group } = materialById(id);
    return `<li class="nt-put">
        <a class="nt-put-name" href="${esc(noteHash(id))}" data-note="${esc(id)}">${markHTML(index?.byId.get(id) ?? { group })}<span>${esc(name)}</span></a>
        <button type="button" class="icon-btn nt-put-x" data-action="nt-take" data-id="${esc(id)}" aria-label="Take off ${esc(said(name))}">${icon.close}</button>
      </li>`;
  }).join('')}</ul>`;
}

// One note down: what it is, in a few lines. Several: how each two get along.
function aboutHTML(chosen, index) {
  if (!chosen.length) return '';
  if (chosen.length === 1) {
    const [note] = chosen, row = index.byId.get(note.id);
    return `<div class="nt-about">
        <p>${esc(row.smell)}</p>
        <p class="dots muted small">${dotted([row.at && PLACE_NOTE[row.at], esc(shelfOf(row.group).label), `in ${perfumes(row.n)}`])}</p>
        ${mixingLine(mixing(note, index)) ? `<p class="muted small">${mixingLine(mixing(note, index))}</p>` : ''}
        <a class="link-btn nt-more-link" href="${esc(noteHash(note.id))}">All about ${esc(said(row.name))}</a>
      </div>`;
  }
  const rows = betweenThem(chosen, index);
  return `<div class="nt-about">
      <h3 class="nt-sub">Between them</h3>
      <ul class="nt-between">${rows.map(met => `<li><span class="nt-between-names">${esc(met.a.name)} and ${esc(said(met.b.name))}</span>
        <b data-kind="${met.times >= 1.12 ? 'good' : met.times > 0.88 ? 'even' : 'bad'}">${esc(met.word)}</b>
        <small>${metText(met)}</small></li>`).join('')}</ul>
    </div>`;
}

/** The bench: the notes down, the field with its suggestions, and what's between them. */
export function benchHTML({ ids, index, chosen = [], draft = '', news = '' }) {
  const full = ids.length >= MOST_NOTES;
  const field = full
    ? `<p class="muted small nt-full">Four notes is the most. Take one off to try another.</p>`
    : `<search><form class="search-form" data-form="nt-find" autocomplete="off">
        <label class="filter big">${icon.search}<span class="visually-hidden">${ids.length ? 'Add another note' : 'Put a note down'}</span>
          <input type="search" id="nt-q" name="q" data-field="nt-q" value="${esc(draft)}" placeholder="${ids.length ? 'Add another note' : 'Vanilla, oud, rose…'}" enterkeyhint="done" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"></label>
      </form></search>
      <div id="nt-hits">${hitsHTML(draft, index, ids)}</div>`;
  return `<section class="card nt-bench" aria-labelledby="nt-bench-title">
      ${sectionHead('Put a note down', ids.length > 1 ? '<button type="button" class="link-btn" data-action="nt-clear">Clear</button>' : '', { id: 'nt-bench-title' })}
      ${ids.length ? '' : '<p class="muted small nt-lede">See what perfumers put with it, and which of your bottles would make the pair. Up to four at once.</p>'}
      ${downHTML(ids, index)}
      ${field}
      ${index && chosen.length ? aboutHTML(chosen, index) : ''}
      ${liveHTML('nt-status', news)}
    </section>`;
}

// ---------- Nothing down yet ----------

/**
 * Where to start: the notes most of your bottles have, and the classic
 * accords. `counts`: noteCounts of `bottles`; `waiting`: the bottles are
 * still on their way.
 */
export function startersHTML(index, counts, bottles, { waiting = false } = {}) {
  const mine = [...counts].map(([id, n]) => ({ row: index.byId.get(id), n })).filter(({ row }) => row && !row.general)
    .sort((a, b) => b.n - a.n || b.row.n - a.row.n).slice(0, MINE);
  const common = index.notes.filter(row => !row.general).slice(0, MINE);
  const start = (row, tail) => `<a class="nt-chip" href="${esc(pairingsHash([row.id]))}">${markHTML(row)}<span>${esc(row.name)}</span>${tail}</a>`;
  return `${waiting ? skeletonHTML(2) : `<section class="card" aria-labelledby="nt-start-title">
      ${mine.length ? sectionHead('Start from a note you own', `<p>The ones most of your ${plural(bottles, 'bottle')} have.</p>`, { id: 'nt-start-title' })
        : sectionHead('Start from a common one', '<p>The notes perfumers reach for most.</p>', { id: 'nt-start-title' })}
      ${chipsHTML(mine.length ? mine : common.map(row => ({ row })), ({ row, n }) => start(row, n ? `<small aria-hidden="true">${n}</small><span class="visually-hidden">, in ${plural(n, 'bottle')}</span>` : ''))}
    </section>`}
    <section class="card" aria-labelledby="nt-classics-title">
      ${sectionHead('Or from a classic', '<p>Accords every perfumer learns, a few notes each.</p>', { id: 'nt-classics-title' })}
      <ul class="nt-classics">${CLASSICS.map(({ ids, name, line }) => `<li><a class="nt-classic" href="${esc(pairingsHash(ids))}">
          <span class="nt-classic-marks" aria-hidden="true">${ids.map(id => markHTML(index.byId.get(id))).join('')}</span>
          <b>${esc(name)}</b><span class="nt-classic-line">${esc(line)}</span>
          <small>${esc(ids.map(nameOf).map((n, i) => (i ? said(n) : n)).join(', '))}</small></a></li>`).join('')}</ul>
    </section>
    ${countedHTML(index)}`;
}

// ---------- What goes with them ----------

// One partner: what it is and does, how many perfumes have both, how many
// times as often as chance, and a + to put it down too.
function partnerHTML(pick, { names, counts, canAdd, top }) {
  const mine = counts.get(pick.id) ?? 0, many = names.length > 1;
  const both = many ? pick.bonds.map(b => `with ${esc(said(b.name))} ${timesMark(b.times)}`) : [`${perfumes(pick.joint)} ${pick.joint === 1 ? 'has' : 'have'} both`];
  return `<li class="nt-goes">
      ${markHTML(pick)}
      <div class="nt-goes-text">
        <h3><a href="${esc(noteHash(pick.id))}">${esc(pick.name)}</a> <span class="nt-does">${esc(doesTo(pick, many))}</span></h3>
        <p class="nt-goes-smell">${esc(pick.smell)}</p>
        <p class="dots nt-goes-facts">${dotted([...both, mine && `in ${mine} of yours`])}</p>
      </div>
      <span class="nt-times" style="--w:${Math.round(100 * pick.strength / top)}%"><b>${timesMark(pick.times)}</b><i aria-hidden="true"></i></span>
      ${canAdd ? `<button type="button" class="icon-btn nt-plus" data-action="nt-add" data-id="${esc(pick.id)}" aria-label="Put ${esc(said(pick.name))} down too">${icon.plus}</button>` : ''}
    </li>`;
}

function bestHTML(goes, ctx) {
  const who = andList(ctx.names), find = findHash(ctx.ids);
  const body = goes.best.length
    ? `<ul class="nt-goes-list">${goes.best.map(pick => partnerHTML(pick, { ...ctx, top: goes.best[0].strength })).join('')}</ul>`
    : `<p class="muted">${ctx.names.length > 1 ? `Nothing goes with ${esc(who)} all at once. Take one off to see more.` : `Too few perfumes have ${esc(who)} to say.`}</p>`;
  return `<section class="card" aria-labelledby="nt-best-title">
      ${sectionHead(`Goes best with ${esc(ctx.names.length > 1 ? (ctx.names.length === 2 ? 'both' : `all ${ctx.names.length}`) : who)}`, goes.best.length ? `<p>${timesKey(ctx.names.length > 1)}</p>` : '', { id: 'nt-best-title' })}
      ${body}
      ${find ? `<p class="nt-foot"><a class="link-btn" href="${esc(find)}">Find perfumes with ${esc(who)}</a></p>` : ''}
    </section>`;
}

// ---------- What to do with it ----------

function waysHTML(goes, { names, canAdd }) {
  if (!goes.ways.length) return '';
  const many = names.length > 1;
  const verbs = goes.seldom.map(way => them(way.label.charAt(0).toLowerCase() + way.label.slice(1), many));
  return `<section class="card" aria-labelledby="nt-ways-title">
      ${sectionHead(`What you could do with ${many ? 'them' : 'it'}`, '', { id: 'nt-ways-title' })}
      <ul class="nt-ways">${goes.ways.map(way => `<li><h3>${esc(them(way.label, many))}</h3><p>${esc(them(way.why, many))}</p>
        ${chipsHTML(way.picks, pick => (canAdd ? addChip : linkChip)(pick, timesMark(pick.times)))}</li>`).join('')}</ul>
      ${verbs.length ? `<p class="muted small">Perfumers seldom ${esc(orList(verbs))}.</p>` : ''}
    </section>`;
}

const STAGES = {
  top: ['Top', 'The first minutes'],
  heart: ['Heart', 'Once it settles'],
  base: ['Base', 'What’s left by evening'],
};

function shapeHTML(chosen, goes, index, { canAdd }) {
  const parts = pyramidOf(chosen, goes, index);
  const loose = chosen.map(note => index.byId.get(note.id)).filter(row => !row.at);
  return `<section class="card" aria-labelledby="nt-shape-title">
      ${sectionHead('Top to bottom', '<p>Where each sits as a scent wears, and what would fill the gaps.</p>', { id: 'nt-shape-title' })}
      <ol class="nt-shape">${parts.map(({ at, notes, add }) => `<li data-at="${at}"${notes.length ? '' : ' class="gap"'}>
          <div class="nt-stage"><b>${STAGES[at][0]}</b><small>${STAGES[at][1]}</small></div>
          <div class="nt-stage-notes">${notes.length ? chipsHTML(notes, row => linkChip(row))
            : `<p class="muted small">Nothing yet.${add.length ? ' Try:' : ''}</p>${add.length ? chipsHTML(add, row => (canAdd ? addChip : linkChip)(row)) : ''}`}</div>
        </li>`).join('')}</ol>
      ${loose.length ? `<p class="muted small">${esc(andList(loose.map((row, i) => (i ? said(row.name) : row.name))))} can sit anywhere.</p>` : ''}
    </section>`;
}

function restHTML(goes, { names, canAdd }) {
  const who = andList(names);
  const own = goes.own.slice(0, 8), rare = goes.rare;
  if (!own.length && !rare.length) return '';
  return `<section class="card nt-rest" aria-labelledby="nt-rest-title">
      <h2 class="visually-hidden" id="nt-rest-title">More of the same, and what stays away</h2>
      ${own.length ? `<div><h3 class="nt-sub">More of the same</h3><p class="muted small">From ${names.length > 1 ? 'their' : 'its'} own shelf: these double ${names.length > 1 ? 'them' : 'it'} up rather than change ${names.length > 1 ? 'them' : 'it'}.</p>
        ${chipsHTML(own, row => (canAdd ? addChip : linkChip)(row, timesMark(row.times)))}</div>` : ''}
      ${rare.length ? `<div><h3 class="nt-sub">Rarely together</h3><p class="muted small">Perfumers mostly keep these away from ${esc(who)}, so go gently.</p>
        ${chipsHTML(rare, row => linkChip(row, timesMark(row.times)))}</div>` : ''}
    </section>`;
}

/**
 * Everything under the notes put down. `chosen`: their files; `bottles`: the
 * list ranked; `pairs`: its pairs (undefined while they're worked out);
 * `off`: how many switched-off bottles have the one note.
 */
export function resultsHTML({ chosen, index, bottles, pairs, off = 0 }) {
  const goes = goesWith(chosen, index), names = chosen.map(note => said(nameOf(note.id)));
  const ctx = { ids: chosen.map(note => note.id), names, counts: noteCounts(bottles), canAdd: chosen.length < MOST_NOTES, off };
  return bestHTML(goes, ctx) + yoursHTML(chosen, goes, bottles, pairs, ctx) + waysHTML(goes, ctx) + shapeHTML(chosen, goes, index, ctx)
    + restHTML(goes, ctx) + countedHTML(index);
}

// ---------- The pane ----------

let draft = ''; // what's typed in the field
let news = null; // { n: the notes down when it happened, lead: "Oud is down." }, for the status line
let held = null; // the last results drawn, which stand, dimmed, while a note's file is on its way

const here = () => (state.base?.dest === 'notes' && state.base.pane === 'pairings' ? state.base : null);

// "Oud is down. Goes best with saffron, incense and rose."
function newsText(ids, chosen, index) {
  if (!news || news.n !== ids.join()) return '';
  if (!ids.length) return news.lead;
  if (!chosen) return '';
  const best = goesWith(chosen, index).best.slice(0, 3).map(row => said(row.name));
  return `${news.lead} ${best.length ? `${ids.length > 1 ? 'Together they go' : 'It goes'} best with ${andList(best)}.` : 'Nothing goes with them all.'}`;
}

export function renderPairings(app, route) {
  const ids = chosenIds(route), { index, notes, ready, error } = fromLibrary(app, ids);
  const bottles = rankedFragrances();
  let results;
  if (error) results = failedHTML(error);
  else if (!ready) results = held && ids.length ? `<div class="nt-waiting" aria-busy="true" inert>${held}</div>` : skeletonHTML();
  else if (!ids.length) results = startersHTML(index, noteCounts(bottles), bottles.length, { waiting: listOnItsWay() });
  else {
    const off = ids.length === 1 ? bottlesWith(switchedOff(), ids[0]).length : 0;
    results = held = resultsHTML({ chosen: notes, index, bottles, pairs: pairsFor(app, bottles, ids), off });
  }
  return `<div class="nt-layout">
      ${benchHTML({ ids, index, chosen: ready ? notes : [], draft, news: newsText(ids, ready && ids.length ? notes : null, index) })}
      <div class="nt-main">${results}</div>
    </div>`;
}

export const afterPairings = () => speak(document.getElementById('main'));

// Puts the notes down that `change` makes of the ones there, in the URL and on the page.
function lay(app, change, lead) {
  const page = here();
  if (!page) return false;
  const was = chosenIds(page), ids = change(was);
  if (ids.join() === was.join()) return false;
  draft = '';
  news = { n: ids.join(), lead };
  setPageQuery({ n: ids.join(',') });
  app.renderPage();
  return true;
}

const chip = id => document.querySelector(`.nt-put-name[data-note="${CSS.escape(id)}"]`);
const field = () => document.getElementById('nt-q');
// Without a mouse the keyboard covers what the notes just changed.
const touch = () => matchMedia('(hover: none)').matches;

function put(app, added, { typing = false } = {}) {
  const page = here();
  if (!page) return;
  const fresh = added.filter(id => !chosenIds(page).includes(id)).slice(0, MOST_NOTES - chosenIds(page).length);
  if (!fresh.length) return;
  const names = fresh.map((id, i) => (i ? said(nameOf(id)) : nameOf(id)));
  if (!lay(app, ids => [...ids, ...fresh], `${andList(names)} ${fresh.length > 1 ? 'are' : 'is'} down.`)) return;
  // Typed, the field keeps focus for the next one; from a list under it, the
  // page goes back to the bench, where the note went.
  if (typing && field() && !touch()) return field().focus({ preventScroll: true });
  chip(fresh.at(-1))?.focus({ preventScroll: true });
  scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

export const actions = {
  'nt-add'(el, app) {
    // A suggestion's: typed, but tapped, so the chip takes focus as from any list.
    put(app, [el.dataset.id]);
  },
  'nt-take'(el, app) {
    const { id } = el.dataset, page = here(), ids = page ? chosenIds(page) : [], at = ids.indexOf(id);
    if (!lay(app, was => was.filter(other => other !== id), `${nameOf(id)} is off.`)) return;
    const next = chosenIds(here());
    const x = next.length && document.querySelector(`.nt-put-x[data-id="${CSS.escape(next[Math.min(at, next.length - 1)])}"]`);
    (x || field())?.focus({ preventScroll: true });
  },
  'nt-clear'(el, app) {
    if (lay(app, () => [], 'Nothing is down now.')) field()?.focus({ preventScroll: true });
  },
  'nt-retry'(el, app) {
    retryLibrary(app);
  },
};

export const forms = {
  // Enter: every note named, when the words are a list of them ("rose, oud"), else the first suggestion.
  'nt-find'(data, app) {
    const page = here(), { index } = fromLibrary(app), query = String(data.get('q') ?? '');
    if (!page || !index || !query.trim()) return;
    const parts = query.split(/[,+&]|\band\b/i).map(part => part.trim()).filter(Boolean), listed = parts.map(part => idsFrom(part, 1)[0]);
    if (parts.length > 1 && listed.every(Boolean)) return put(app, [...new Set(listed)], { typing: true });
    const first = findNotes(query, index).find(({ row }) => !chosenIds(page).includes(row.id));
    if (first) put(app, [first.row.id], { typing: true });
  },
};

export const fields = {
  // Only the suggestions redraw, so the field keeps its focus, caret and a word being composed.
  'nt-q'(el, app) {
    draft = el.value;
    const box = document.getElementById('nt-hits'), page = here();
    if (!box || !page) return;
    const { index } = fromLibrary(app);
    box.innerHTML = hitsHTML(draft, index, chosenIds(page));
    const names = [...box.querySelectorAll('.nt-hit b')].map(b => b.textContent), status = document.getElementById('nt-status');
    if (!status) return;
    status.dataset.say = names.length ? `${plural(names.length, 'note')}. Enter puts ${said(names[0])} down.` : box.textContent.trim();
    say('nt-status', status.dataset.say);
  },
};
