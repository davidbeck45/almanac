// A layered pair laid open, under its card on Wear › Layer and on a bottle's
// page: the notes both bottles have, the ones perfumers put together (each a
// way into the notes library), any they keep apart, and what the pair's score
// is made of. src/layering.js works it out (noteByNote, pairWhy).
// Styles: "A pair, note by note" in src/css/components.css.
import { noteByNote, pairWhy, sayNote } from '../layering.js';
import { materialById } from '../note-names.js';
import { esc, cap } from '../ui.js';
import { bar } from '../ui/components.js';
import { andList, timesMark } from '../note-words.js';
import { noteHash, markHTML } from './notes/parts.js';

// Where a bottle lists a note, as the library calls its places.
const AT = { top: 'top', mid: 'heart', base: 'base' };
const WHERE = { top: 'up top', heart: 'in the heart', base: 'in the base' };

// A note as one of the two bottles lists it: its name, and where it sits
// there on its mark (and in words, for whoever can't see it).
function noteLink({ id, note, tier }) {
  const at = AT[tier] ?? null;
  return `<a class="pd-note" href="${esc(noteHash(id))}">${markHTML({ group: materialById(id).group, at })}<span>${esc(cap(sayNote(note)))}${at ? `<span class="visually-hidden">, ${WHERE[at]}</span>` : ''}</span></a>`;
}

// One both bottles list, its mark lit wherever either has it.
function sharedChip({ id, name, mine, theirs }, first, second) {
  const a = AT[mine.tier] ?? null, b = AT[theirs.tier] ?? null;
  const where = a && a === b ? `${WHERE[a]} in both` : [a && `${WHERE[a]} in ${first.name}`, b && `${WHERE[b]} in ${second.name}`].filter(Boolean).join(', ');
  return `<li><a class="nt-chip" href="${esc(noteHash(id))}">${markHTML({ group: materialById(id).group, at: [a, b] })}<span>${esc(name)}${where ? `<span class="visually-hidden">, ${esc(where)}</span>` : ''}</span></a></li>`;
}

/**
 * A pair's detail as a <details>: `first` and `second` in the order they go
 * on, `pair` its layerPicks' or checkPair's, `occasion` the one it was scored
 * for, `open` drawn open. A redraw leaves it as the reader left it
 * (data-keep-open, src/app/shell.js).
 */
export function pairDepthHTML(first, second, pair, { occasion = null, open = false } = {}) {
  const { both, meet, rub } = noteByNote(first, second), { parts, moved } = pairWhy(pair, { occasion });
  const shared = both.length ? `<div><p class="pd-label">Both have</p>
      <ul class="nt-chips">${both.slice(0, 6).map(note => sharedChip(note, first, second)).join('')}</ul></div>` : '';
  const table = meet.length ? `<table class="pd-notes">
      <caption class="pd-label">Notes perfumers put together</caption>
      <thead><tr><th scope="col">${esc(first.name)}</th><th scope="col"><span class="visually-hidden">Times as often as chance</span></th><th scope="col">${esc(second.name)}</th></tr></thead>
      <tbody>${meet.map(({ mine, theirs, times }) => `<tr><td>${noteLink(mine)}</td><td class="pd-times">${timesMark(times)}</td><td>${noteLink(theirs)}</td></tr>`).join('')}</tbody>
    </table>` : '';
  const apart = rub.map(({ mine, theirs, times }) => `${sayNote(mine.note)} with ${sayNote(theirs.note)} (${timesMark(times)})`);
  const counted = meet.length || rub.length ? `<p class="muted small">${apart.length ? `Seldom put together: ${esc(andList(apart))}. ` : ''}1× is as often as chance would have it.</p>` : '';
  const pct = Math.round(pair.score * 100);
  return `<details class="fold pair-depth" data-keep-open="pair-${esc(first.id)}-${esc(second.id)}"${open ? ' open' : ''}>
      <summary>Note by note<span class="visually-hidden">: ${esc(first.name)} with ${esc(second.name)}</span></summary>
      <div class="pd">
        ${shared}${table || counted ? `<div>${table}${counted}</div>` : ''}
        <div><p class="pd-label">What makes it ${pct}%</p>
          <div class="bars pd-parts">${parts.map(part => bar(part.label, part.pct, 'var(--ambient)', `${part.pct}%`)).join('')}</div>
          ${moved.length ? `<ul class="pd-moved">${moved.map(({ points, text }) => `<li class="${points > 0 ? 'up' : 'off'}">${esc(text)}</li>`).join('')}</ul>` : ''}
        </div>
      </div>
    </details>`;
}
