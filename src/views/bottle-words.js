// The bottle page's "In a few words" (order 340, above its styles; right
// under the buy check for a bottle you don't own): what the bottle smells
// like, how it wears and what it's for, in the words a layered pair is
// described in (describeBottle in src/blend.js). From a list ranked for an
// occasion, the For line leads with how it does there. Drawn from the record
// alone, so it's there offline and for any bottle with accords.
import { describeBottle, bottleFacts } from '../blend.js';
import { esc } from '../ui.js';
import { addSection } from './bottle.js';

/** The section for a bottle's model: '' for a bottle with no accords to read. */
export function wordsHTML({ f, occasion = null }) {
  if (!Object.keys(f.accords ?? {}).length) return '';
  const facts = bottleFacts(describeBottle(f, { occasion }));
  if (!facts.length) return '';
  return `<section class="bp-section" aria-labelledby="bp-words-title">
    <h3 id="bp-words-title">In a few words${occasion ? ` <span class="h3-aside">for ${esc(occasion.phrase)}</span>` : ''}</h3>
    <dl class="pairing-facts bp-words">${facts.map(([label, text]) => `<div><dt>${label}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>
  </section>`;
}

addSection({ id: 'words', order: 340, shopOrder: 180, render: wordsHTML });
