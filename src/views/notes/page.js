// A note's own page (#/note/oud), with all the library has on it. What it is
// and smells like, where it comes from, what it does in a blend and how to
// layer it is written (data/notes.jsonl); what goes with it and which of
// your bottles have it comes from src/complements.js; and the numbers, the
// perfumes, the houses and the perfumers to know it by are counted over the
// dataset (scripts/notes.mjs). A share of votes says little on its own (35%
// for winter, is that a lot?), so each figure stands beside the average
// perfume's, and a sentence says what the two come to.
import { materialById, shelfOf } from '../../note-names.js';
import { goesWith, mixing, bottlesWith } from '../../complements.js';
import { thumbOf } from '../../fragrantica.js';
import {
  PLACE_NOTE, NOTE_DEPTH, SEASON_KEYS, andList, said, count, perfumes, timesKey, timesMark, mixingLine,
  sharesOf, percent, isPlaced, placeText, seasonText, soldText, yearsText, clearText, wearText, partOfText,
} from '../../note-words.js';
import { esc, dotted, ordinal, ratingMark } from '../../ui.js';
import { icon, chips, messageHTML, rowHTML, sectionHead, SEASON_COLORS } from '../../ui/components.js';
import { paint } from '../../theme.js';
import { rankedFragrances } from '../../app/state.js';
import {
  pairingsHash, libraryHash, findHash, shelfColor, countedHTML, markHTML, linkChip, chipsHTML, fromLibrary, failedHTML, skeletonHTML,
  switchedOff, pairsFor, yoursHTML,
} from './parts.js';

// ---------- The numbers, drawn ----------
// What each says is src/note-words.js'.

// Bars with a tick where the average perfume stands. rows: [{ label, value,
// average, color }], shares of one whole; the longest of them all fills its track.
function meterHTML(rows) {
  const most = Math.max(...rows.flatMap(r => [r.value, r.average ?? 0]), 0.01);
  return `<div class="bars nt-meter">${rows.map(({ label, value, average, color }) => `<div class="bar"><span class="bar-label">${label}</span>
      <span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${(100 * value / most).toFixed(1)}%;--c:${color}"></span>${average === undefined ? '' : `<i style="left:${(100 * average / most).toFixed(1)}%"></i>`}</span>
      <span class="bar-value">${percent(value)}</span>${average === undefined ? '' : `<span class="visually-hidden">, ${percent(average)} for the average perfume</span>`}</div>`).join('')}</div>`;
}

const DECADE_LABELS = [['Before 1970', 'to ’69'], ['1970s', '’70s'], ['1980s', '’80s'], ['1990s', '’90s'], ['2000s', '’00s'], ['2010s', '’10s'], ['Since 2020', '’20s']];
function decadesHTML(decades, totals, color) {
  const shares = decades.map((n, i) => n / totals.decades[i]), most = Math.max(...shares);
  return `<ol class="nt-decades" style="--c:${color}">${shares.map((x, i) => {
    const [name, short] = DECADE_LABELS[i];
    const line = `${name}: in ${percent(x)} of perfumes, ${count(decades[i])} of ${count(totals.decades[i])}`;
    return `<li title="${line}"><span class="visually-hidden">${line}</span><b aria-hidden="true">${x ? percent(x).replace('under ', '<') : ''}</b>
        <span class="nt-column" aria-hidden="true"><span style="height:${(100 * x / most).toFixed(0)}%"></span></span><small aria-hidden="true">${short}</small></li>`;
  }).join('')}</ol>`;
}

const statHTML = (title, line, chart = '') => (line || chart ? `<div class="nt-stat"><h3 class="nt-sub">${title}</h3>${line ? `<p>${esc(line)}</p>` : ''}${chart}</div>` : '');

function numbersHTML(note, { totals }) {
  const color = shelfColor(note.group), placed = sharesOf(note.tiers), sold = sharesOf(note.gender), usual = sharesOf(totals.gender);
  const worn = [[1, 'Spring'], [2, 'Summer'], [3, 'Fall'], [0, 'Winter']].map(([i, label]) => ({ label, value: note.season?.[i], average: totals.season[i], color: paint(SEASON_COLORS[SEASON_KEYS[i]]) }));
  const night = note.night && { label: 'At night', value: note.night, average: totals.night, color: paint(SEASON_COLORS.night) };
  return `<section class="card nt-numbers" aria-labelledby="nt-num-title">
      ${sectionHead('By the numbers', `<p>From the ${perfumes(note.n)} that list it. The mark on a bar is the average perfume.</p>`, { id: 'nt-num-title' })}
      ${placeText(note.tiers) && statHTML('Where it sits', placeText(note.tiers), meterHTML(['Top', 'Heart', 'Base'].map((label, i) => ({ label, value: placed[i], color }))))}
      ${note.season ? statHTML('When it’s worn', seasonText(note, totals), meterHTML([...worn, ...(night ? [night] : [])])) : ''}
      ${statHTML('Who it’s sold to', soldText(note.gender, totals), meterHTML(['Women', 'Everyone', 'Men'].map((label, i) => ({ label, value: sold[i], average: usual[i], color }))))}
      ${statHTML('Over the years', yearsText(note.decades, totals), decadesHTML(note.decades, totals, color))}
      ${statHTML('How clearly it smells', clearText(note))}
      ${statHTML('How it wears', wearText(note), note.lasting ? `<p class="muted small dots">${dotted([
        `Lasting ${note.lasting[0].toFixed(1)} of 5, average ${totals.lasting[0].toFixed(1)}`, `Reach ${note.lasting[1].toFixed(1)} of 4, average ${totals.lasting[1].toFixed(1)}`])}</p>` : '')}
      ${note.accords.length ? statHTML('What it’s part of', partOfText(note.accords), chips(Object.fromEntries(note.accords), 6)) : ''}
    </section>`;
}

// ---------- What it is ----------

function heroHTML(note, row, index, mine) {
  const placed = isPlaced(note.tiers) ? note.tiers.map(n => n / Math.max(...note.tiers)) : null, find = findHash([note.id]);
  return `<section class="card nt-hero" aria-labelledby="page-title" style="--c:${shelfColor(note.group)}">
      ${markHTML(row, { shares: placed, cls: 'big' })}
      <div class="nt-hero-text">
        <p class="nt-kind dots">${dotted([esc(note.kind), row.at && PLACE_NOTE[row.at]])}</p>
        <p class="nt-smell">${esc(note.smell)}</p>
        <p class="nt-what">${esc(note.what)}</p>
        <p class="dots muted small">${dotted([`In ${perfumes(note.n)}`, `${ordinal(note.rank)} most used of ${index.notes.length}`, mine && `in ${mine} of yours`])}</p>
      </div>
      <div class="action-row">
        <a class="btn primary" href="${esc(pairingsHash([note.id]))}">${icon.similar}<span>What goes with it</span></a>
        ${find ? `<a class="btn secondary" href="${esc(find)}">${icon.search}<span>Find perfumes with it</span></a>` : ''}
      </div>
    </section>`;
}

function depthHTML(note) {
  const listed = note.kinds.length > 1 ? `<div><dt>How it’s listed</dt><dd><ul class="nt-kinds">${note.kinds.map(([name, n]) => `<li>${esc(name)} <small>${count(n)}</small></li>`).join('')}</ul>${note.kindCount > note.kinds.length
    ? `<p class="muted small">And ${note.kindCount - note.kinds.length} more.</p>` : ''}</dd></div>` : '';
  return `<section class="card" aria-labelledby="nt-depth-title">
      ${sectionHead('In depth', '', { id: 'nt-depth-title' })}
      <dl class="nt-depth">${NOTE_DEPTH.filter(([key]) => note[key]).map(([key, label]) => `<div><dt>${label}</dt><dd>${esc(note[key])}</dd></div>`).join('')}${listed}</dl>
    </section>`;
}

function withHTML(note, goes, index) {
  const line = mixingLine(mixing(note, index));
  return `<section class="card" aria-labelledby="nt-with-title">
      ${sectionHead('Goes with', goes.best.length ? `<p>${timesKey()}</p>` : '', { id: 'nt-with-title' })}
      ${goes.best.length ? chipsHTML(goes.best, row => linkChip(row, timesMark(row.times))) : '<p class="muted">Too few perfumes have it to say.</p>'}
      ${line ? `<p class="nt-mixes">${line}</p>` : ''}
      ${goes.rare.length ? `<h3 class="nt-sub">Rarely with</h3>${chipsHTML(goes.rare, row => linkChip(row, timesMark(row.times)))}` : ''}
      ${goes.best.length ? `<p class="nt-foot"><a class="link-btn" href="${esc(pairingsHash([note.id]))}">All that goes with it, and what each does</a></p>` : ''}
    </section>`;
}

// ---------- The perfumes, houses and perfumers ----------

const SHOWN = 5;
function perfumeRowsHTML(list, owned, key) {
  const row = ([id, name, brand, year, rating]) => rowHTML({ id: String(id), name, thumb: thumbOf(id) }, {
    meta: `<span class="dots">${dotted([esc(brand), year, ratingMark(rating)])}</span>`, open: { ctx: '' }, trailing: owned.has(String(id)) ? '<span class="nt-owned">Yours</span>' : '',
  });
  const more = list.slice(SHOWN);
  return `<ul class="rows nt-bottles">${list.slice(0, SHOWN).map(row).join('')}</ul>${more.length
    ? `<details class="fold" data-keep-open="${esc(key)}"><summary>Show ${more.length} more</summary><ul class="rows nt-bottles">${more.map(row).join('')}</ul></details>` : ''}`;
}

function perfumesHTML(note, owned) {
  if (!note.known.length && !note.loved.length) return '';
  return `<section class="card" aria-labelledby="nt-known-title">
      ${sectionHead('Perfumes to know it by', '', { id: 'nt-known-title' })}
      ${note.known.length ? `<h3 class="nt-sub">Best known</h3><p class="muted small">The most talked about of the ones it leads.</p>${perfumeRowsHTML(note.known, owned, `nt-known-${note.id}`)}` : ''}
      ${note.loved.length ? `<h3 class="nt-sub">Best loved</h3><p class="muted small">The best rated of the ones where it’s strong.</p>${perfumeRowsHTML(note.loved, owned, `nt-loved-${note.id}`)}` : ''}
    </section>`;
}

const reachHTML = (title, rows) => (rows.length ? `<h3 class="nt-sub">${title}</h3>
      <ul class="nt-reach">${rows.map(([name, n, of]) => `<li><span>${esc(name)}</span> <small>${n === of ? `all ${count(of)}` : `${count(n)} of ${count(of)}`} perfumes</small></li>`).join('')}</ul>` : '');

function reachesHTML(note) {
  if (!note.houses.length && !note.noses.length) return '';
  return `<section class="card" aria-labelledby="nt-who-title">
      ${sectionHead('Who reaches for it', '<p>Far more often than the rest do.</p>', { id: 'nt-who-title' })}
      ${reachHTML('Houses', note.houses)}${reachHTML('Perfumers', note.noses)}
    </section>`;
}

const SHELF_MATES = 8;
function nearHTML(note, index) {
  const near = note.near.map(([id]) => index.byId.get(id)), shelf = shelfOf(note.group);
  const mates = index.notes.filter(row => row.group === note.group && row.id !== note.id);
  return `<section class="card" aria-labelledby="nt-near-title">
      ${sectionHead('Near it', '', { id: 'nt-near-title' })}
      ${near.length ? `<h3 class="nt-sub">Keeps the same company</h3><p class="muted small">Perfumers put these with the same notes, so one often stands in for another.</p>${chipsHTML(near, row => linkChip(row))}` : ''}
      <h3 class="nt-sub">On its shelf</h3>${chipsHTML(mates.slice(0, SHELF_MATES), row => linkChip(row))}
      <p class="nt-foot"><a class="link-btn" href="${esc(libraryHash({ shelf: note.group }))}">All of ${esc(shelf.label)}</a></p>
    </section>`;
}

// ---------- The page ----------

/**
 * The whole page. `note`: its file; `bottles`: the list ranked; `pairs`: its
 * pairs for any weather (undefined while they're worked out, which isn't none);
 * `off`: how many switched-off bottles have it.
 */
export function noteHTML({ note, index, bottles = [], pairs, off = 0 }) {
  const row = index.byId.get(note.id), goes = goesWith([note], index);
  const owned = new Set(bottles.map(f => String(f.id)));
  return `<nav class="nt-crumbs" aria-label="Where this is"><a class="link-btn" href="${esc(libraryHash())}">Library</a>${icon.chevron}<a class="link-btn" href="${esc(libraryHash({ shelf: note.group }))}">${esc(shelfOf(note.group).label)}</a></nav>
    <div class="nt-page">
      ${heroHTML(note, row, index, bottlesWith(bottles, note.id).length)}
      <div class="nt-side-a">${depthHTML(note)}${withHTML(note, goes, index)}${yoursHTML([note], goes, bottles, pairs, { names: [said(note.name)], off })}${nearHTML(note, index)}</div>
      <div class="nt-side-b">${numbersHTML(note, index)}${perfumesHTML(note, owned)}${reachesHTML(note)}</div>
    </div>
    ${countedHTML(index)}`;
}

export const noteHeading = route => materialById(route.arg)?.name ?? 'Note';

export function renderNote(app, route) {
  const { index, notes: [note], ready, error } = fromLibrary(app, [route.arg]);
  if (error) return failedHTML(error);
  if (!ready) return skeletonHTML(6);
  if (!note) {
    return messageHTML({ glyph: icon.search, title: 'No page for this one yet', body: `The library has ${index.notes.length} others.`, action: `<a class="btn primary" href="${esc(libraryHash())}">See the library</a>` });
  }
  const bottles = rankedFragrances();
  return noteHTML({ note, index, bottles, pairs: pairsFor(app, bottles, [note.id]), off: bottlesWith(switchedOff(), note.id).length });
}
