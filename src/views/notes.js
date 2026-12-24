// The Notes destination: Pairings (put a note down and see what goes with
// it) and the Library (every note there is a page for), and a note's own
// page, #/note/<id>. The panes and the page are in src/views/notes/; what
// they read is src/note-data.js (the notes library's files, data/notes/)
// and src/complements.js (what goes with what). None of it is fetched
// before one of these screens, or a bottle's note, asks for it.
import * as pairings from './notes/pairings.js';
import * as library from './notes/library.js';
import { renderNote, noteHeading } from './notes/page.js';

export { retryLibrary } from './notes/parts.js';

/**
 * The destination. `keepPanes`: its sub-navigation goes back to a pane as it
 * was left (the notes put down, the shelf open), as the nav does to a
 * destination. `apart`: it stands without David's wardrobe, should that not load.
 */
export const notes = {
  id: 'notes', label: 'Notes', icon: 'notes', keepPanes: true, apart: true,
  panes: [
    { id: 'pairings', label: 'Pairings', title: pairings.pairingsHeading, heading: pairings.pairingsHeading, render: pairings.renderPairings, after: pairings.afterPairings },
    { id: 'library', label: 'Library', title: library.libraryHeading, heading: library.libraryHeading, render: library.renderLibrary, after: library.afterLibrary },
  ],
};

/** One note's page, under Notes in the nav (`under`). */
export const note = { id: 'note', under: 'notes', label: 'Note', apart: true, title: noteHeading, heading: noteHeading, render: renderNote };

export const actions = { ...pairings.actions, ...library.actions };
export const forms = { ...pairings.forms, ...library.forms };
export const fields = { ...pairings.fields, ...library.fields };
export const changes = library.changes;
