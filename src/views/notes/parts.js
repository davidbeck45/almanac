// What the Notes screens share (Pairings, Library and a note's page): the
// notes library's files as they load, a note's mark and chips, and its
// bottles and pairs in the list being ranked. What its figures say in words
// is src/note-words.js, and finding a note by name src/note-search.js.
// Styles: src/css/notes.css.
import { cleanName, materialById, shelfOf } from '../../note-names.js';
import { bottlesWith, holdingAll, layersFor } from '../../complements.js';
import { PLACES, loadNoteIndex, loadNote, noteIndexNow, noteNow } from '../../note-data.js';
import { andList, bringsText, perfumes, said, strengthWord, yoursText } from '../../note-words.js';
import { rankedPairs, describePair, scentWords } from '../../blend.js';
import { warmPairing } from '../../layering.js';
import { esc, cap } from '../../ui.js';
import { icon, accordColor, messageHTML, rowHTML, img, sectionHead } from '../../ui/components.js';
import { routeHash, noteId } from '../../app/router.js';
import { state, sourceRecords } from '../../app/state.js';
import { repaint } from '../wardrobe/parts.js';

// ---------- Where things are ----------

export const noteHash = id => routeHash({ dest: 'note', arg: id });
export const pairingsHash = (ids = []) => routeHash({ dest: 'notes', pane: 'pairings', query: { n: ids.join(',') } });
export const libraryHash = (query = {}) => routeHash({ dest: 'notes', pane: 'library', query });
// Notes Discover's search finds nothing for: the few perfumes in its pool that
// list them rate too low to suggest.
const UNFOUND = new Set(['boronia', 'hyssop', 'indole', 'spikenard']);
/** Discover's notes search for perfumes with all of these notes, or '' when it holds none for one of them. */
export const findHash = ids => (ids.some(id => UNFOUND.has(id)) ? ''
  : routeHash({ dest: 'discover', query: { q: ids.map(id => said(materialById(id).name)).join(' and '), by: 'notes' } }));
/** Wear › Layer with two bottles tried against each other. */
export const layerPairHash = (a, b) => routeHash({ dest: 'wear', pane: 'layer', query: { pair: `${a},${b}` } });

/** Ids from a route's list, by id or by any name a note goes by: known ones, once each, at most `most`. */
export const idsFrom = (text, most) => [...new Set(String(text ?? '').split(',').map(part => noteId(part.trim())).filter(Boolean))].slice(0, most);

/** A shelf's color: the accord's that stands for it. */
export const shelfColor = id => accordColor(shelfOf(id)?.accord);

/** What the figures are, under them. */
export const countedHTML = index => `<p class="muted small nt-counted">Counted over ${perfumes(index.totals.bottles)}: how many list both notes, beside how many would by chance.</p>`;

// ---------- The mark ----------

// A perfume's pyramid in three bands. The one the note mostly sits in is lit
// in its shelf's color; on its own page each is lit by how much it's there.
const BANDS = { top: 'M12 1.4 15.3 7.6H8.7Z', heart: 'M8 9h8l3 5.6H5Z', base: 'M4.3 16h15.4l3 5.6H1.3Z' };
const DIM = 0.2;
/** A note's mark, decoration beside its name. `shares`: how much of it sits in each place (0..1), else its `at` alone (a place, or several). */
export function markHTML({ group, at }, { shares = null, cls = '' } = {}) {
  const lit = PLACES.map((place, i) => (shares ? DIM + (1 - DIM) * shares[i] : [at].flat().includes(place) ? 1 : DIM));
  return `<span class="nt-mark${cls ? ` ${cls}` : ''}" style="--c:${shelfColor(group)}" aria-hidden="true"><svg viewBox="0 0 24 23">${PLACES.map((place, i) => `<path d="${BANDS[place]}" fill-opacity="${lit[i].toFixed(2)}"/>`).join('')}</svg></span>`;
}

// ---------- Chips ----------

/** A note as a chip that opens its page. */
export const linkChip = (row, tail = '') => `<a class="nt-chip" href="${esc(noteHash(row.id))}">${markHTML(row)}<span>${esc(row.name)}</span>${tail ? `<small>${esc(tail)}</small>` : ''}</a>`;
/** A note as a chip that puts it down beside the ones already there. */
export const addChip = (row, tail = '') => `<button type="button" class="nt-chip" data-action="nt-add" data-id="${esc(row.id)}">${markHTML(row)}<span><span class="visually-hidden">Add </span>${esc(row.name)}</span>${tail ? `<small>${esc(tail)}</small>` : ''}</button>`;
export const chipsHTML = (rows, chip) => `<ul class="nt-chips">${rows.map(row => `<li>${chip(row)}</li>`).join('')}</ul>`;

// ---------- The library's files ----------

let failure = null; // why the last ask failed, until Try again
const asked = new Set();

/**
 * The index and these notes' files, as far as they're in: { index, notes
 * (undefined for one still on its way), ready, error }. What isn't here is
 * asked for, and the page drawn again once all of it has come.
 */
export function fromLibrary(app, ids = []) {
  const index = noteIndexNow(), notes = ids.map(id => noteNow(id));
  const missing = [...(index ? [] : [null]), ...ids.filter((_, i) => notes[i] === undefined)];
  const ask = app && !failure ? missing.filter(id => !asked.has(id)) : [];
  if (ask.length) {
    for (const id of ask) asked.add(id);
    Promise.all(ask.map(id => (id === null ? loadNoteIndex() : loadNote(id)))).catch(err => { failure = err; }).then(() => {
      for (const id of ask) asked.delete(id);
      redraw(app);
    });
  }
  return { index, notes, ready: !missing.length, error: missing.length ? failure?.message ?? '' : '' };
}

/** Asks again after a failure (Try again, or the connection coming back). */
export function retryLibrary(app) {
  if (!failure) return;
  failure = null;
  redraw(app);
}

const onNotes = () => state.base?.dest === 'notes' || state.base?.dest === 'note';
function redraw(app) {
  if (onNotes()) repaint(app);
}

export const failedHTML = error => messageHTML({
  glyph: icon.cloud, title: 'The notes library didn’t load', body: error, action: '<button class="btn primary" data-action="nt-retry">Try again</button>',
});
export const skeletonHTML = (lines = 4) => `<div class="card nt-sk" aria-busy="true"><span class="visually-hidden">Loading the notes library</span>${'<span class="sk sk-line w40"></span><span class="sk sk-line"></span><span class="sk sk-line w70"></span>'.repeat(lines)}</div>`;

// ---------- Your bottles ----------

/** The bottles of the list ranked that this device switched off (never the demo's own, src/hidden.js DEFAULT_HIDDEN). */
export const switchedOff = () => sourceRecords().filter(f => state.hiding.hidden.has(f.id));

/**
 * A list's bottles as rows that open their pages, `most` of them and the rest
 * folded away: for a note (`name`), bottlesWith's, each saying how much of it
 * the note is; for several, holdingAll's, saying what it smells like.
 */
export function bottleRowsHTML(found, name, most = 6) {
  const row = ({ frag, share, note }) => {
    const as = note && cleanName(note) !== cleanName(name) ? `, as ${esc(said(note))}` : '';
    return rowHTML(frag, { meta: name ? `${strengthWord(share)}${as}` : esc(cap(scentWords(frag))), open: { ctx: '' }, cls: 'wrap' });
  };
  const more = found.slice(most);
  return `<ul class="rows nt-bottles">${found.slice(0, most).map(row).join('')}</ul>${more.length
    ? `<details class="fold" data-keep-open="nt-bottles-${esc(name ?? '')}"><summary>Show ${more.length} more</summary><ul class="rows nt-bottles">${more.map(row).join('')}</ul></details>` : ''}`;
}

// Every pair of a list for any weather (rankedPairs), kept for the last list
// asked about: a tenth of a second for 34 bottles on a desktop and several
// times that on a phone, so it's worked out once the page has painted.
let kept = { list: null, rows: undefined }, working = null;
function pairsOf(app, list) {
  if (kept.list === list) return kept.rows;
  if (app && working !== list) {
    working = list;
    setTimeout(async () => {
      await warmPairing(list);
      if (working !== list) return; // another list was asked about meanwhile
      kept = { list, rows: rankedPairs(list) };
      working = null;
      redraw(app);
    });
  }
  return undefined;
}

// Whether there's any layering to say for these notes: it takes two bottles, and for one note a bottle that has it.
const canLayer = (bottles, ids) => bottles.length > 1 && (ids.length > 1 || bottlesWith(bottles, ids[0]).length > 0);
/** The pairs yoursHTML layers these notes with (undefined while they're worked out; [] when there's nothing to layer). */
export const pairsFor = (app, bottles, ids) => (canLayer(bottles, ids) ? pairsOf(app, bottles) : []);

/** One bottle of a pair; the second carries the plus, so a line that breaks between the two starts with it. */
const bottleHTML = (f, plus = '') => `<span class="nt-pair-bottle">${plus}${img(f)}<b>${esc(f.name)}</b></span>`;
const PLUS = '<span class="pair-plus" aria-hidden="true">+</span><span class="visually-hidden"> with </span>';
/** Pairs to layer for a note (layersFor's), each saying who brings what and what the two smell like, opening in Wear › Layer. */
export const layersHTML = found => `<ul class="nt-pairs">${found.map(({ base, pair, brings }) => {
  const { blend } = describePair({ base, pair }).pair;
  return `<li><a class="nt-pair" href="${esc(layerPairHash(base.id, pair.fragrance.id))}">
      <span class="nt-pair-head"><span class="nt-pair-two">${bottleHTML(base)}${bottleHTML(pair.fragrance, PLUS)}</span><span class="nt-pair-score">${Math.round(pair.score * 100)}%<span class="visually-hidden"> as a pair. </span></span></span>
      <span class="nt-pair-text">${esc(bringsText(brings))} ${esc(blend.smell)}</span>
    </a></li>`;
}).join('')}</ul>`;

/**
 * "In your bottles": the ones of the list ranked that have the notes, and the
 * pairs to layer for them (layersFor's, a skeleton while `pairs` is undefined,
 * nothing when no bottle has the one note), scored for any weather and saying
 * so: the pane they open reads today's.
 * `chosen`: the notes' files; `goes`: goesWith's answer for them; `off`: how
 * many switched-off bottles have the one note.
 */
export function yoursHTML(chosen, goes, bottles, pairs, { names, off = 0 }) {
  const ids = chosen.map(note => note.id), who = andList(names), many = ids.length > 1;
  if (!bottles.length) return '';
  const found = many ? holdingAll(bottles, ids) : bottlesWith(bottles, ids[0]);
  let layers;
  if (!canLayer(bottles, ids)) layers = '';
  else if (!pairs) layers = `<div class="nt-layer" aria-busy="true"><h3 class="nt-sub">${icon.similar}Layer for ${many ? 'them' : 'it'}</h3><span class="sk sk-line w70"></span><span class="sk sk-line"></span></div>`;
  else {
    const rows = layersFor(chosen, goes, pairs);
    const lede = many ? `Two bottles that bring ${esc(who)} between them.` : `${esc(who.charAt(0).toUpperCase() + who.slice(1))} from one, a note it goes with from the other.`;
    layers = `<div class="nt-layer"><h3 class="nt-sub">${icon.similar}Layer for ${many ? 'them' : 'it'}</h3>${rows.length
      ? `<p class="muted small">${lede} Scored for any weather.</p>${layersHTML(rows)}`
      : `<p class="muted small">No two of your bottles make a good pair ${many ? `that brings ${esc(who)} between them` : `around ${esc(who)}`}.</p>`}</div>`;
  }
  return `<section class="card" aria-labelledby="nt-mine-title">
      ${sectionHead(`${icon.bottle}In your bottles`, `<p>${esc(yoursText(found, bottles.length, names, off))}</p>`, { id: 'nt-mine-title' })}
      ${found.length ? bottleRowsHTML(found, many ? null : materialById(ids[0]).name, 4) : ''}
      ${layers}
    </section>`;
}
