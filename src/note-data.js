// The notes library's files (data/notes/, written by scripts/notes.mjs from
// the Fragrantica dataset): one index of every note, and a file a note with
// all its page and the finder show. Each is fetched once, when something
// first asks for it, so none is part of a launch.
//
// `load(path)` resolves a file's text, or null when there's none, as in
// src/fragrantica.js (the tests and the terminal read the files from disk).
import { materialById } from './note-names.js';

/** Where a note sits in a pyramid, in a file's order: what you smell first, once it settles, and for hours. */
export const PLACES = Object.freeze(['top', 'heart', 'base']);

// Per loader: each file's parsed contents, and the ones that are in already.
const loaded = new WeakMap();
function filesOf(load) {
  if (!loaded.has(load)) loaded.set(load, { asked: new Map(), here: new Map() });
  return loaded.get(load);
}
function get(path, load, parse) {
  const { asked, here } = filesOf(load);
  if (!asked.has(path)) {
    asked.set(path, load(path)
      .then(text => (text === null ? null : parse(JSON.parse(text))))
      .then(value => { here.set(path, value); return value; })
      // A failure isn't kept: Try again asks again.
      .catch(err => { asked.delete(path); throw err; }));
  }
  return asked.get(path);
}

const INDEX = 'index.json';

function readIndex({ license, totals, notes }) {
  const rows = notes.map((row, i) => {
    const { name, group, general } = materialById(row.id);
    return Object.freeze({ ...row, name, group, general, also: row.also ?? [], at: PLACES[row.at] ?? null, rank: i + 1 });
  });
  return { license, totals, notes: rows, byId: new Map(rows.map(row => [row.id, row])) };
}

/**
 * Every note, most used first: { license, totals: what all the dataset's
 * bottles come to (bottles, gender, decades, season, night, lasting, and
 * listed: how many notes a perfume of each decade lists), notes:
 * [{ id, name, group, general, n: bottles that list it, rank, at: where it
 * mostly sits (PLACES), smell, also: other names it goes by }], byId }.
 */
export const loadNoteIndex = (load = defaultLoad) => get(INDEX, load, readIndex);

/** One note's file in full (scripts/notes.mjs says what's in it), or null for an id that isn't a note's. */
export async function loadNote(id, load = defaultLoad) {
  if (!materialById(id)) return null;
  return get(`${id}.json`, load, note => note);
}

/** The index, or a note's file, if it's in already (undefined when it isn't): for drawing without waiting. */
export const noteIndexNow = (load = defaultLoad) => filesOf(load).here.get(INDEX);
export const noteNow = (id, load = defaultLoad) => filesOf(load).here.get(`${id}.json`);

// Resolved against this module, not the page, as the dataset's files are.
async function defaultLoad(path) {
  let res;
  try {
    res = await fetch(new URL(`../data/notes/${path}`, import.meta.url));
  } catch {
    throw new Error('Can’t reach the notes library. Check your connection.');
  }
  if (res.status === 404) return null;
  if (!res.ok) throw Object.assign(new Error('The notes library didn’t load. Try again.'), { detail: `HTTP ${res.status}` });
  return res.text();
}
