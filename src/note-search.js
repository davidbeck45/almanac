// Finding a note in the library (src/note-data.js' index) by whatever
// someone calls it: its name, part of it, another name it goes by, how it
// smells, the shelf it's on, or a misspelling of any name. The Pairings
// field, the Library's search and the terminal's --note all ask it. Pure.
import { cleanName, materialOf, shelfOf } from './note-names.js';
import { slipsTo } from './similar.js';

const plain = text => cleanName(text).replace(/[-_]+/g, ' ');
// A name typed in the plural: cherries, peaches, roses.
const singulars = q => [...new Set([q, q.replace(/ies$/, 'y'), q.replace(/(s|x|ch|sh)es$/, '$1'), q.replace(/s$/, '')])];
const startsWord = (text, q) => text.startsWith(q) || text.includes(` ${q}`);

// The words the library's names are made of, for the index they came from.
let words = { index: null, list: [] };
function wordsIn(index) {
  if (words.index !== index) words = { index, list: [...new Set(index.notes.flatMap(row => [row.name, ...row.also]).flatMap(name => plain(name).split(/[^a-z']+/)).filter(Boolean))] };
  return words.list;
}

// A search as the library spells it ("lavendar", "black peper", "lilly of the
// vally"): each word that starts none of its names' words is read as the
// nearest one a slip or two away (`most`). The search itself when there's none.
function respelt(q, index, most) {
  const names = wordsIn(index);
  return q.split(' ').map(word => {
    if (names.some(name => name.startsWith(word))) return word;
    const near = names.map(name => [name, slipsTo(word, name)]).filter(([, slips]) => slips <= most).sort((a, b) => a[1] - b[1]);
    return near[0]?.[0] ?? word;
  }).join(' ');
}

// A smell as the descriptions may word it: smoky finds "smoke", nutty "nuts",
// woody the Woods shelf (but tarry isn't tarragon).
const stem = word => (word.length > 4 && !word.endsWith('rry') ? word.replace(/tty$/, 't').replace(/y$/, '') : word);

/**
 * The notes a search finds in the index, best first: by name, then by a word
 * of the name, by another name it goes by ("agarwood"), then by how it smells
 * or the shelf it's on, every word of it ("creamy", "sweet woods"). One that
 * finds none by name, nor by how it smells, is read as the name it misspells.
 * -> [{ row, by: the other name that found it, or '', read: the search as it
 * was read, when that isn't how it was typed, or '', smells: true for one
 * found only by how it smells or its shelf }]
 */
export function findNotes(query, index) {
  const q = plain(query);
  if (!q) return [];
  const forms = singulars(q), meant = new Set(forms.map(materialOf).filter(Boolean).map(note => note.id));
  const [exact, starts, within, other, inside, rest] = [[], [], [], [], [], []];
  for (const row of index.notes) {
    const name = plain(row.name), also = q.length > 1 ? row.also.find(text => startsWord(plain(text), q)) ?? '' : '';
    const hit = { row, by: '', read: '', smells: false };
    if (forms.includes(name)) exact.push(hit);
    else if (name.startsWith(q)) starts.push(hit);
    else if (startsWord(name, q)) within.push(hit);
    else if (also) other.push({ ...hit, by: also });
    // By what's inside it: cedarwood is cedar. But "ambergis", one slip from ambergris, isn't amber (below).
    else if (meant.has(row.id)) inside.push(hit);
    else rest.push(hit);
  }
  const named = [...exact, ...starts, ...within, ...other];
  const typed = q.split(' ').filter(word => word.length > 2).map(word => (named.length ? word : stem(word))); // two letters start too much
  const told = ({ row }) => plain(`${row.smell} ${row.name} ${shelfOf(row.group).label}`).replace(/[^a-z0-9' ]+/g, ' ');
  // A note named for the smell comes first: soap, for soapy.
  const isNamed = ({ row }) => startsWord(plain(row.name), typed[0]);
  const smells = typed.length ? rest.filter(hit => typed.every(word => startsWord(told(hit), word))).sort((a, b) => isNamed(b) - isNamed(a)).map(hit => ({ ...hit, smells: true })) : [];
  if (named.length || smells.length) return [...named, ...inside, ...smells];
  const fixed = respelt(q, index, inside.length ? 1 : 2), near = fixed === q ? [] : findNotes(fixed, index).map(hit => ({ ...hit, read: hit.read || fixed }));
  return [...near, ...inside.filter(({ row }) => !near.some(hit => hit.row === row))];
}
