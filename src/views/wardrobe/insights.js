// Wardrobe › Insights: what kinds of fragrance the wardrobe still needs, in
// two halves. Situations: the gap finder's report (src/gaps.js, asked of the
// pool client) as a headline, the wardrobe's score out of 100 with the five
// parts behind it (the report's `score`, src/score.js, with the journal's
// Rotation added here), a coverage map of each use against the weather
// by day and night, where it's thin, where it's strong, what each bottle
// you own is for (the report's `roles`, src/roles.js), and the bottles that
// would fill the gaps. Styles: the wardrobe's style mix (worked out here, from
// the owned bottles alone), more of the styles you like, a starter for each
// style you don't own, and doubles (bottles that smell alike). The modules it
// needs beyond the boot graph load when the pane first opens (parts.js).
// Styles: src/css/wardrobe.css.
import { esc, plural, cap, temp, deg, dotted } from '../../ui.js';
import { isDisliked } from '../../engine.js';
import { wornIds } from '../../history.js';
import { icon, img, messageHTML, sectionHead, segHTML, switchHTML, sheetFrame, rowHTML } from '../../ui/components.js';
import { askPool, warmPool } from '../../app/pool.js';
import {
  state, activeFragrances, rankedFragrances, sourceRecords, findRecord, ownedIn, poolInputs, setPreferValue, setLikedStyles,
} from '../../app/state.js';
import { wornToday } from '../wear/trip.js';
import { loadWants, setWant } from '../../wishlist.js';
import {
  libNow, loadLib, libFailed, likedFor, taggedWears, inputsKey, ownable, repaint, listLoading, ratingText, valueWord, riskText, fillsHTML, wantButton,
  nearestText, OWNED_WORD,
} from './parts.js';

// ---------- The pane's own state ----------

const ins = {
  key: null, // the inputs (inputsKey) the report answers or is being asked for
  report: null, // gapReport from the pool, null until the first lands
  error: '', // a sentence, when the report couldn't be worked out
  busy: false, // a newer report is on its way (the old one stays, dimmed)
  fresh: false, // the first report since the pane opened: its map fills in
  climate: null, // 'local' | 'default' (no place set) | 'failed' (the archive didn't answer)
  cell: null, // the map's cell picked (id); null = the worst gap
  slot: null, // Day or Night on narrow screens; null = the picked cell's
  allThin: false, // where it's thin shows every spot
  roles: new Set(), // the roles (ids) whose every bottle shows under "What each bottle is for"
  part: undefined, // the score's part showing its detail (id); undefined = the lowest, null = none
  open: null, // the style mix row showing its bottles
  allStyles: false, // the style mix shows every style
  kept: new Set(), // styles unliked here: their rows stay put, so focus has somewhere to stay
  owning: null, // a suggestion just owned (id): when the next report lands, focus on its card stays in view
  // The styles half's answers; preferValue: what they used (null before one lands).
  styles: { key: null, more: {}, starters: {}, error: '', preferValue: null },
};

// Statuses from the gap finder, worst first, as the map's legend reads. A
// gap there means your best falls short of what the best bottles reach (in
// the bottom of the top 5%, or 6 points or more under them), not that you
// own nothing, so it says so.
export const STATUS_WORD = { gap: 'Falls short', thin: 'Thin', room: 'Room to grow', covered: 'Covered', plenty: 'Plenty', off: 'Never' };
const LEGEND = ['plenty', 'covered', 'room', 'thin', 'gap'];
const SLOT_WORD = { day: 'days', night: 'nights' };
// Under this share of wears a cell rarely comes up (MIN_WEIGHT in src/gaps.js): its vial has a dashed rim.
const RARE = 0.004;
// Thin spots shown before "Show more" ("The biggest four").
const THIN_ROWS = 4;
// Bottles a role shows before "Show N more": four groups stay a screen or two on a phone.
const ROLE_ROWS = 3;
// A starter for a style you don't own: well rated, a safe blind buy, fair value.
const STARTER = { minRating: 4, minSafe: 50, minValue: 3.5 };
const MAX_STARTERS = 6;
const MORE_PICKS = 3;
// Style mix rows shown before "Show all" (liked ones always show).
const MIX_ROWS = 8;
// What a style's bottles are called in "More …".
const STYLE_NOUN = {
  skin: 'skin scents', clean: 'clean scents', citrus: 'fresh citrus scents', aromatic: 'barbershop scents', gourmand: 'gourmands',
  amber: 'ambers', oud: 'ouds', leather: 'leathers', incense: 'incense and smoke scents', whiteFloral: 'white florals', floral: 'florals',
  powdery: 'powdery iris scents', chypre: 'chypres', woody: 'woody scents', spicy: 'spicy scents', fruity: 'fruity scents',
};
const nounOf = s => STYLE_NOUN[s.id] ?? `${s.label.toLowerCase()} scents`;
const pct = x => Math.round(x * 100);

// ---------- Templates (pure) ----------

// How full a cell's vial stands: by its status, and when it falls short by
// how near your best comes to what the best bottles reach (from FLOOR up),
// below Thin's level either way. Empty only when nothing you own fits.
const LEVEL = { plenty: 1, covered: 0.75, room: 0.58, thin: 0.42 };
const FLOOR = 0.6;
/** A coverage cell's fill level, 0..1. */
export function vialLevel(c) {
  if (c.status in LEVEL) return LEVEL[c.status];
  const best = c.top?.[0]?.score;
  if (c.status !== 'gap' || best == null) return 0;
  const near = Math.max(0, Math.min(1, (best - FLOOR) / (c.target - FLOOR)));
  return Math.round((0.06 + 0.3 * near) * 100) / 100;
}

const vial = (status, { level = null, rare = false, i = null } = {}) => {
  const style = [level == null ? '' : `--lvl:${level}`, i == null ? '' : `--i:${i}`].filter(Boolean).join(';');
  return `<span class="vial${rare ? ' rare' : ''}" data-status="${esc(status)}"${style ? ` style="${style}"` : ''} aria-hidden="true"><span class="vial-fill"></span></span>`;
};

// Whether anything falls short or is thin, rather than only room to grow:
// the headline and the cards under it say it the same way.
const short = report => report.gaps.some(g => g.status !== 'room');

/** The headline: how much of what you wear has a strong pick, and whether anything's thin. */
export function headline(report) {
  const share = report.overview.strongShare;
  const lead = share >= 0.95 ? 'You’re covered for nearly everything you wear.' : `You have a strong pick for ${pct(share)}% of what you wear.`;
  const tail = !report.gaps.length ? 'Nothing’s thin. Here’s where you’re strongest.'
    : short(report) ? 'Here’s where it’s thin.' : 'Here’s where it could go further.';
  return { lead, tail };
}

/**
 * The titles of the card that lists the spots and of the picks for them, as
 * the headline words it: with only room to grow they go further, not thin.
 */
export function sectionTitles(report) {
  const room = report.gaps.length > 0 && !short(report);
  return {
    thin: room ? 'Where it could go further' : 'Where it’s thin',
    fill: room ? 'Bottles that would take it further' : 'Bottles that would fill the gaps',
  };
}
// The status each of those titles says for every spot under it.
const TITLED = { 'Where it could go further': 'room', 'Where it’s thin': 'thin' };

/**
 * The line under the headline and its controls: the climate it read
 * (`climate` 'local', 'default' or 'failed', or null while it loads), "How
 * you wear" and how many logged wears tune it, "Prefer great value" (a
 * placeholder until an answer says which it used; none when the report
 * failed, `failed`, and nothing has).
 */
export function contextHTML({ place, climate, tagged, preferValue, failed = false }) {
  const where = esc(place ?? 'your area');
  const line = climate === 'default'
    ? `<span>A typical temperate climate. <button class="link-btn" data-action="location">Set your location</button> to use yours.</span>`
    : climate === 'failed'
      ? `<span>Couldn’t load ${where}’s climate, so this uses a typical temperate one.</span>`
      : `<span>Your climate: <b>${where}</b></span><button class="link-btn" data-action="location" aria-label="Change location">Change</button>`;
  return `<div class="ins-context">
    <p class="ins-climate">${icon.pin}${line}</p>
    <div class="ins-controls">
      <button class="btn secondary compact" data-action="ins-uses">${icon.calendar}<span>How you wear</span></button>
      ${preferValue == null && failed ? '' : `<span class="ins-switch"><span aria-hidden="true">Prefer great value</span>${preferValue == null ? '<span class="sk sk-switch" aria-hidden="true"></span>'
    : switchHTML({ on: preferValue, label: 'Prefer great value', action: 'ins-value', id: 'value' })}</span>`}
    </div>
    ${tagged ? `<p class="muted small ins-tuned">Tuned by the ${plural(tagged, 'wear')} you logged for an occasion.</p>` : ''}
  </div>`;
}

// The cell the map opens on: the costliest of the worst gap's cells.
function defaultCell(report) {
  const g = report.gaps[0];
  if (!g) return report.coverage.find(c => c.status !== 'off')?.cell ?? null;
  return worstOf(report, g.cells)?.cell ?? g.cells[0];
}
// Of some cells, the one in the worst state (a gap before room to grow), the costliest of those.
const SERIOUS = ['gap', 'thin', 'room', 'covered', 'plenty', 'off'];
const worstOf = (report, ids) => report.coverage.filter(c => ids.includes(c.cell))
  .sort((a, b) => SERIOUS.indexOf(a.status) - SERIOUS.indexOf(b.status) || b.severity - a.severity)[0] ?? null;

/** Feels-like bands as the map's columns: { id, label, range } in today's units. */
export const bandColumns = bands => bands.map(b => ({
  id: b.id,
  label: cap(b.id),
  // A narrow column wraps a range after its dash, never before the plus (a word joiner).
  range: b.lo === -Infinity ? `<${deg(b.hi)}` : b.hi === Infinity ? `${deg(b.lo)}\u2060+` : `${temp(b.lo)}–${deg(b.hi)}`,
}));

/**
 * The coverage map: uses down the side, the weather across, by day and by
 * night (one at a time on narrow screens: `slot`). Each cell is a vial as
 * full as the situation is covered, and opens its detail (`cell`).
 */
export function coverageHTML(report, { uses, bands, cell, slot, fresh = false }) {
  const byCell = new Map(report.coverage.map(c => [c.cell, c]));
  let picked = byCell.get(cell) ?? byCell.get(defaultCell(report));
  const show = slot ?? picked?.slot ?? 'night';
  // The picked cell is the map's one tab stop, so it's always one on show.
  if (picked && picked.slot !== show) picked = worstOf(report, report.coverage.filter(c => c.slot === show && c.status !== 'off').map(c => c.cell)) ?? picked;
  const slots = ['day', 'night'];
  let i = 0;
  // The first column of nights stands a little apart from the days.
  const edge = (s, b) => (s === 'night' && b === bands[0] ? ' class="edge"' : '');
  const td = (u, s, b) => {
    const c = byCell.get(`${u.id}:${s}:${b.id}`);
    if (!c) return `<td data-slot="${s}"${edge(s, b)}><span class="cov-na" aria-hidden="true"></span><span class="visually-hidden">Doesn’t come up</span></td>`;
    const best = c.top[0], rare = c.weight < RARE;
    const label = `${u.label}, ${b.id} ${SLOT_WORD[s]}: ${STATUS_WORD[c.status]}${rare && c.status !== 'off' ? ', rarely comes up' : ''}. ${best ? `Your best: ${best.name}, ${pct(best.score)}% match.` : 'Nothing you own fits.'}`;
    return `<td data-slot="${s}"${edge(s, b)}><button class="cov-cell" data-action="ins-cell" data-value="${esc(c.cell)}" aria-pressed="${c === picked}" tabindex="${c === picked ? 0 : -1}" aria-label="${esc(label)}">${vial(c.status, { level: vialLevel(c), rare, i: i++ })}</button></td>`;
  };
  const rows = uses.map(u => {
    const has = slots.filter(s => bands.some(b => byCell.has(`${u.id}:${s}:${b.id}`)));
    const off = report.coverage.some(c => c.use === u.id && c.status === 'off');
    const only = has.length === 1 ? ` class="only-${has[0]}"` : '';
    return `<tr${only}><th scope="row">${esc(u.label)}${off ? '<small>Never</small>' : ''}</th>${slots.map(s => bands.map(b => td(u, s, b)).join('')).join('')}</tr>`;
  }).join('');
  // A closed range's degree sign is a part of its own: a phone's narrower columns leave it out (.cov-deg).
  const range = b => esc(b.range).replace(/^(.+–.+)°$/, '$1<span class="cov-deg">°</span>');
  const heads = slots.map(s => bands.map(b => `<th scope="col" data-slot="${s}"${edge(s, b)}><span>${esc(b.label)}</span><small>${range(b)}</small></th>`).join('')).join('');
  const groups = slots.map(s => `<th colspan="${bands.length}" data-slot="${s}"${edge(s, bands[0])}>${s === 'day' ? icon.sun : icon.moon}<span>${s === 'day' ? 'Day' : 'Night'}</span></th>`).join('');
  return `<div class="cov${fresh ? ' fill-in' : ''}" data-show="${show}">
    ${segHTML(slots.map(s => ({ value: s, label: s === 'day' ? 'Day' : 'Night', icon: s === 'day' ? icon.sun : icon.moon, on: s === show })), { action: 'ins-slot', label: 'Show the map for', cls: 'cov-toggle' })}
    <div class="cov-scroll">
      <table class="cov-table">
        <caption class="visually-hidden">How well your bottles cover each occasion in each kind of weather, by day and by night. Feels-like temperatures. Arrow keys move between cells.</caption>
        <colgroup><col class="cov-use"></colgroup>
        <thead><tr class="cov-slots"><td></td>${groups}</tr><tr class="cov-bands"><td></td>${heads}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <ul class="cov-legend" aria-label="Key">${legendHTML(report, uses.length * slots.length * bands.length)}</ul>
    <p class="muted small cov-note">Fuller is better covered. A mark at the top means your best falls short of the best out there. Select one to see your bottles there.</p>
    ${picked ? cellDetailHTML(picked, report) : ''}
  </div>`;
}

/**
 * The map's key: the statuses its cells have, best first, then the dashed
 * rim when a cell rarely comes up and the dot when one never does (`cells`:
 * how many the map has room for). A wardrobe with nothing thin reads three
 * lines, not seven.
 */
export function legendHTML(report, cells) {
  const has = new Set(report.coverage.map(c => c.status));
  const rare = report.coverage.some(c => c.status !== 'off' && c.weight < RARE);
  return [
    ...LEGEND.filter(s => has.has(s)).map(s => `<li>${vial(s)}<span>${STATUS_WORD[s]}</span></li>`),
    rare ? `<li>${vial('covered', { rare: true })}<span>Rarely comes up</span></li>` : '',
    report.coverage.length < cells ? '<li><span class="cov-na" aria-hidden="true"></span><span>Doesn’t come up</span></li>' : '',
  ].join('');
}

/** How often a cell comes up, in words. */
export function oftenText(weight) {
  if (weight < RARE) return 'Rarely comes up for you.';
  if (weight >= 0.05) return `About ${pct(weight)}% of what you wear.`;
  return `About 1 in ${Math.round(1 / weight)} of your wears.`;
}

/** One cell, opened: what covers it now and the suggestions that would beat it. */
export function cellDetailHTML(c, report, resolve = findRecord) {
  const beat = report.picks
    .map(p => ({ p, f: p.fills.find(f => f.cell === c.cell) }))
    .filter(x => x.f && x.f.to > (c.top[0]?.score ?? 0))
    .sort((a, b) => b.f.to - a.f.to);
  const best = c.top.length
    ? `<ol class="cov-best">${c.top.map(t => {
      const f = resolve(t.id) ?? { id: t.id, name: t.name };
      return `<li><button class="cov-bottle" data-action="open" data-ctx="" data-id="${esc(t.id)}">${img(f)}<span>${esc(t.name)}</span><b>${pct(t.score)}%</b></button></li>`;
    }).join('')}</ol>`
    : '<p class="muted small">Nothing you own fits here.</p>';
  const better = beat.length
    ? `<p class="cov-sub">Would beat them</p><ol class="cov-best">${beat.map(({ p, f }) => `<li><button class="cov-bottle" data-action="open" data-ctx="" data-id="${esc(p.id)}">${img(p.record ?? p)}<span>${esc(p.name)}</span><b>${pct(f.to)}%</b></button></li>`).join('')}</ol>`
    : ['gap', 'thin', 'room'].includes(c.status) ? '<p class="muted small cov-none">None of the suggestions below lifts this one by enough.</p>' : '';
  return `<div class="cov-detail" id="ins-detail">
    <div class="cov-detail-head">
      ${vial(c.status, { level: vialLevel(c), rare: c.weight < RARE })}
      <h4 id="ins-detail-title" tabindex="-1">${esc(c.title)}</h4>
      <span class="status-word" data-status="${esc(c.status)}">${STATUS_WORD[c.status]}</span>
    </div>
    <p class="muted small">${esc(oftenText(c.weight))}</p>
    <p class="cov-sub">Your best here</p>
    ${best}
    ${better}
  </div>`;
}

// A thin spot's line: your best there, and what the top bottles there average.
function thinLine(c) {
  const best = c?.top[0];
  if (!best) return 'Nothing you own fits here.';
  if (c.status === 'thin') return `Only ${best.name} is strong here, at ${pct(best.score)}%.`;
  // The target is the mean of the pool's top bottles there, not the most
  // any reaches: a suggestion can beat it.
  return `Your best: ${best.name}, ${pct(best.score)}%. Top bottles here average ${pct(c.target)}%.`;
}

/**
 * Where it's thin (falls short, thin, room to grow), worst first, each with
 * the suggestions that fill it: the first THIN_ROWS, the rest behind Show
 * more (`all`).
 */
export function thinHTML(report, { all = false } = {}) {
  if (!report.gaps.length) return '<p class="muted ins-empty-line">Nothing’s thin. Every situation you dress for has a strong pick.</p>';
  const n = report.gaps.length, folds = n > THIN_ROWS + 1;
  const shown = all || !folds ? report.gaps : report.gaps.slice(0, THIN_ROWS);
  const lead = folds ? `<p class="muted small thin-count">${n} situations could use a better bottle.${all ? '' : ' The biggest four:'}</p>` : '';
  const toggle = !folds ? ''
    : `<button class="btn tertiary compact mix-all${all ? ' less' : ''}" data-action="ins-thin-all" aria-controls="ins-thin-list" aria-expanded="${all}">${icon.chevron}<span>${all ? 'Show fewer' : `Show ${n - shown.length} more`}</span></button>`;
  // Each row's status as a chip, unless every spot has the one the card's
  // title already names ("Where it could go further" over rows of room to grow).
  const chips = !report.gaps.every(g => g.status === TITLED[sectionTitles(report).thin]);
  return `${lead}<ul class="thin-list" id="ins-thin-list">${shown.map(g => {
    const worst = worstOf(report, g.cells);
    const fillers = report.picks.filter(p => p.fills.some(f => f.matters && g.cells.includes(f.cell)));
    return `<li class="thin-row">
      ${vial(g.status, { level: worst ? vialLevel(worst) : null })}
      <div class="thin-text">
        <h4><button class="thin-title" data-action="ins-cell" data-value="${esc(worst?.cell ?? g.cells[0])}">${esc(g.title)}</button></h4>
        <p>${chips ? `<span class="status-word" data-status="${esc(g.status)}">${STATUS_WORD[g.status]}</span> ` : ''}${esc(thinLine(worst))}</p>
        ${fillers.length ? `<p class="thin-fix">Filled by ${fillers.map(p => `<button class="link-btn" data-action="open" data-ctx="" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join(', ')}</p>` : ''}
      </div>
    </li>`;
  }).join('')}</ul>${toggle}`;
}

/** Where it's strong: "Plenty for Date Night on cold nights", "Amber Empire and 5 more". */
export function strongHTML(report) {
  if (!report.strengths.length) return '';
  const byCell = new Map(report.coverage.map(c => [c.cell, c]));
  return `<h4 class="ins-subhead">Where you’re strong</h4>
    <ul class="strong-list">${report.strengths.map(s => {
    const lead = byCell.get(s.cells[0])?.top[0]?.name;
    const more = Math.max(0, s.strong - 1);
    return `<li class="strong-row">${vial('plenty')}<div><b>Plenty for ${esc(s.title)}</b><span>${lead ? `${esc(lead)}${more ? ` and ${more} more` : ''}` : plural(s.strong, 'strong pick')}</span></div></li>`;
  }).join('')}</ul>`;
}

// What would raise a part, as its detail's last line: the bottle that would
// (its name opens its page), where the starters are, or Worn's Gathering
// dust; then the map's cell it's about.
function scoreTipHTML(p) {
  const t = p.tip, bits = [];
  if (t?.kind === 'bottle') {
    const named = t.name && t.text.startsWith(t.name);
    bits.push(`<button class="link-btn" data-action="open" data-ctx="" data-id="${esc(t.id)}">${esc(named ? t.name : 'This bottle')}</button>${esc(named ? t.text.slice(t.name.length) : `: ${t.text}`)}`);
  } else if (t?.kind === 'styles') {
    bits.push(`${esc(t.text)} <button class="link-btn" data-action="ins-jump" data-value="start-title">See a starter for each</button>`);
  } else if (t?.kind === 'worn') {
    bits.push(`<a class="link-btn" href="#/wardrobe/worn">Gathering dust</a>${esc(t.text.replace(/^Gathering dust/, ''))}`);
  }
  if (p.cell) bits.push(`<button class="link-btn" data-action="ins-cell" data-value="${esc(p.cell)}">Show it on the map</button>`);
  return bits.length ? `<p class="score-tip">${bits.join(' ')}</p>` : '';
}

/** The part of a score that opens first: the one that scores lowest, as the map opens on the worst gap. */
export function weakestPart(score) {
  const scored = (score?.parts ?? []).filter(p => p.score != null);
  return scored.length ? scored.reduce((a, b) => (b.score < a.score ? b : a)).id : null;
}

/**
 * The wardrobe's score (wardrobeScore in src/score.js, the journal's
 * Rotation added): a ring as full as the score with its word and how it
 * stands beside wardrobes of its size, then each part as a bar that opens
 * what it read, where it's weakest and what would raise it (`open`: the
 * part showing, undefined for the lowest, null for none), what the
 * suggestions would make it, and Share. How the parts weigh is the guide's
 * to say (Common questions), not every visit's. '' when the report carries
 * none (an older worker's answer).
 */
export function scoreHTML(score, { open = undefined } = {}) {
  if (!score?.parts?.length) return '';
  const shown = open === undefined ? weakestPart(score) : open;
  const rows = score.parts.map(p => {
    const expanded = p.id === shown, unscored = p.score == null;
    return `<li class="score-part${unscored ? ' unscored' : ''}">
      <button class="score-main" data-action="ins-score-part" data-value="${esc(p.id)}" aria-expanded="${expanded}" aria-controls="score-${esc(p.id)}">
        <span class="score-label">${esc(p.label)}</span>
        <span class="score-track" aria-hidden="true">${unscored ? '' : `<span class="score-bar" style="width:${p.score}%"></span>`}</span>
        <span class="score-n">${unscored ? '<span aria-hidden="true">—</span><span class="visually-hidden">not scored yet</span>' : `${p.score}<span class="visually-hidden"> of 100, ${esc(p.word)}</span>`}</span>
        ${icon.chevron}
      </button>
      <div class="score-detail" id="score-${esc(p.id)}"${expanded ? '' : ' hidden'}>
        <p>${esc([p.text, p.weak].filter(Boolean).join(' '))}</p>
        ${scoreTipHTML(p)}
      </div>
    </li>`;
  }).join('');
  const after = score.after
    ? `<p class="score-after">${esc(score.after.text)} <button class="link-btn" data-action="ins-jump" data-value="fill-title">See ${score.after.ids.length === 1 ? 'it' : 'them'}</button></p>`
    : '';
  return `<section class="card ins-score" aria-labelledby="score-title">
    <header class="score-head">
      <div class="score-dial" style="--v:${(score.total / 100).toFixed(2)}" aria-hidden="true"><b>${score.total}</b><small>of 100</small></div>
      <div class="score-top">
        <h3 id="score-title">Your wardrobe score</h3>
        <p class="score-word"><span class="visually-hidden">${score.total} of 100: </span>${esc(score.word)}</p>
        ${score.standing ? `<p class="score-stand">${esc(score.standing.text)}</p>` : ''}
      </div>
    </header>
    <ul class="score-parts">${rows}</ul>
    ${after}
    <div class="score-foot">
      <button class="btn tertiary compact" data-action="ins-score-share">${icon.share}Share this score</button>
    </div>
  </section>`;
}

// A bottle's share as a bar: what it leads, solid, within what it's in the
// mix for, faint, both against the widest in the wardrobe (`scale`).
const roleBar = (b, scale) => `<span class="role-bar" aria-hidden="true" style="--lead:${(b.leadShare / scale).toFixed(3)};--mix:${(b.mixShare / scale).toFixed(3)}"></span>`;

/**
 * What each bottle is for (the report's `roles`, rolesJSON in src/roles.js):
 * the bottles by role, each a row that opens its page, with what it leads as
 * a bar and its situations in words; the first ROLE_ROWS of a role, the rest
 * behind Show more (`open`: the roles showing every bottle). Bottles that
 * cover nothing (rated 2★ or lower, switched off) close the card. '' when
 * the report has no roles (an older worker's answer) or no bottles.
 */
export function rolesHTML(roles, { open = new Set() } = {}) {
  if (!roles?.bottles?.length && !roles?.out?.length) return '';
  const scale = Math.max(0.01, ...roles.bottles.map(b => b.mixShare));
  // A benched bottle has no share to draw: its group's name says it.
  const row = b => rowHTML(b, {
    cls: 'wrap role-row', open: { ctx: '' },
    meta: `${b.role === 'bench' ? '' : `<span class="role-share">${roleBar(b, scale)}<span class="role-lead">${esc(b.headline)}</span></span>`}<span class="role-detail">${esc(b.detail)}</span>`,
  });
  const groups = roles.roles.map(role => {
    const all = roles.bottles.filter(b => b.role === role.id);
    if (!all.length) return '';
    const folds = all.length > ROLE_ROWS + 1, expanded = open.has(role.id);
    const shown = expanded || !folds ? all : all.slice(0, ROLE_ROWS);
    const toggle = !folds ? ''
      : `<button class="btn tertiary compact mix-all${expanded ? ' less' : ''}" data-action="ins-roles-all" data-value="${esc(role.id)}" aria-controls="ins-roles-${esc(role.id)}" aria-expanded="${expanded}">${icon.chevron}<span>${expanded ? 'Show fewer' : `Show ${all.length - shown.length} more`}<span class="visually-hidden"> ${esc(role.plural.toLowerCase())}</span></span></button>`;
    return `<section class="role-group" data-role="${esc(role.id)}" aria-label="${esc(role.plural)}">
      <h4 class="role-head">${esc(role.plural)} <span class="role-count">${all.length}</span></h4>
      <p class="muted small role-blurb">${esc(role.blurb)}</p>
      <ul class="rows role-rows" id="ins-roles-${esc(role.id)}">${shown.map(row).join('')}</ul>
      ${toggle}
    </section>`;
  }).join('');
  const out = !roles.out?.length ? '' : `<section class="role-group" data-role="out" aria-label="Covering nothing">
      <h4 class="role-head">Covering nothing <span class="role-count">${roles.out.length}</span></h4>
      <ul class="rows role-rows">${roles.out.map(o => rowHTML(o, { cls: 'wrap role-row off', open: { ctx: '' }, meta: `<span class="role-detail">${esc(o.text)}</span>` })).join('')}</ul>
    </section>`;
  const n = roles.counts?.workhorse ?? 0, total = roles.bottles.length + (roles.out?.length ?? 0);
  const lead = n ? `<p class="muted small role-sum">${n} of your ${plural(total, 'bottle')} ${n === 1 ? 'leads' : 'lead'} ${pct(roles.carried)}% of what you wear. A lead is the best you own for a situation; in the mix means close enough to take turns.</p>` : '';
  return `${lead}<div class="role-groups">${groups}${out}</div>`;
}

/**
 * A suggestion: photo, name, brand, rating, value and risk, the situations
 * it fills against your best there, its cheaper twin, and Want / I own it.
 * owned: where it already is (a label) or null.
 */
export function pickCardHTML(p, { wanted = false, owned = null } = {}) {
  const f = p.record ?? p;
  const fills = p.fills.filter(x => x.matters);
  const risk = riskText(p.risk, p.record);
  const facts = [ratingText(p.rating, p.ratingVotes), valueWord(p.quality?.value), risk.word].filter(Boolean);
  const twin = p.twin && !p.twin.owned
    ? `<p class="ins-twin">Cheaper twin: <button class="link-btn" data-action="open" data-ctx="" data-id="${esc(p.twin.id)}">${esc(p.twin.name)}</button>${p.twin.brand ? ` by ${esc(p.twin.brand)}` : ''}${valueWord(p.twin.value) ? `, ${esc(valueWord(p.twin.value).toLowerCase())}` : ''}.</p>`
    : '';
  // One you own already says where, with nothing to want.
  const actions = owned
    ? `<span class="owned-tag">${icon.check}${esc(owned)}</span>`
    : `${wantButton(p, wanted)}<button class="btn tertiary compact" data-action="ins-own" data-id="${esc(p.id)}">${icon.plus}<span>I own it<span class="visually-hidden">: ${esc(p.name)}</span></span></button>`;
  // The photo opens it too, for a pointer (as on the Wishlist).
  return `<li class="ins-pick">
    <button class="ins-pick-photo" data-action="open" data-id="${esc(p.id)}" tabindex="-1" aria-hidden="true">${img(f)}</button>
    <div class="ins-pick-body">
      <h4 class="ins-pick-name"><button class="pick-name-btn" data-action="open" data-ctx="" data-id="${esc(p.id)}">${esc(p.name)}</button></h4>
      <p class="ins-pick-brand">${esc([p.brand, p.year].filter(Boolean).join(', '))}</p>
      <p class="ins-facts dots">${dotted(facts.map((t, i) => (i ? esc(t) : `<b>${esc(t)}</b>`)))}</p>
      ${risk.reason ? `<p class="muted small">${esc(risk.reason)}</p>` : ''}
      ${fillsHTML(fills.length ? fills : p.fills)}
      ${p.nearest ? `<p class="muted small ins-near">${esc(nearestText(p.nearest))}.</p>` : ''}
      ${twin}
      <div class="action-row">${actions}</div>
    </div>
  </li>`;
}

/**
 * The report's picks as cards, with the value line every Insights list has
 * under them (its link flips Prefer great value). preferValue: the setting in
 * use (the switch's), else the report's.
 */
export function picksHTML(report, { wants = new Set(), ownedLabel = () => null, preferValue = report.preferValue } = {}) {
  const note = valueNoteHTML(preferValue, 'fill');
  if (!report.picks.length) {
    return `<p class="muted">${report.gaps.length ? 'Nothing in the library fills these by enough.' : 'Nothing to fill.'}</p>${note}`;
  }
  return `<ul class="ins-picks">${report.picks.map(p => pickCardHTML(p, { wanted: wants.has(p.id), owned: ownedLabel(p.id) })).join('')}</ul>${note}`;
}

/**
 * The style mix: how many bottles lean toward each style, each with a Like
 * toggle (the heart is Want's). rows: [{ id, label, count, liked, bottles
 * (records), close (a wear style), keep (shown even past the fold) }].
 */
export function styleMixHTML(rows, { open = null, stated = true, all = false } = {}) {
  if (!rows.length) return '<p class="muted">None of your bottles leans clearly toward one style yet.</p>';
  const max = Math.max(1, ...rows.map(r => r.count));
  // The top MIX_ROWS and every liked one, until asked for all.
  const shown = all || rows.length <= MIX_ROWS + 2 ? rows : rows.filter((r, i) => i < MIX_ROWS || r.liked || r.keep);
  const hidden = rows.length - shown.length;
  return `<p class="muted small mix-key">${stated ? 'The styles you like lead “More of what you like”.' : 'Liked for now: what most of your bottles lean toward. Like the styles you love.'} Select a style to see its bottles.</p>
    <ul class="mix" id="ins-mix-list">${shown.map(r => {
    const expanded = open === r.id;
    return `<li class="mix-row${r.liked ? ' liked' : ''}">
      <button class="mix-main" data-action="ins-mix" data-value="${esc(r.id)}" aria-expanded="${expanded}">
        <span class="mix-label">${esc(r.label)}${r.close ? '<small>wears close</small>' : ''}</span>
        <span class="mix-track" aria-hidden="true">${r.count ? `<span class="mix-bar" style="width:${((r.count / max) * 100).toFixed(1)}%"></span>` : ''}</span>
        <span class="mix-n">${r.count}<span class="visually-hidden"> ${r.count === 1 ? 'bottle' : 'bottles'}</span></span>
      </button>
      <button class="mix-like" data-action="ins-like" data-value="${esc(r.id)}" aria-pressed="${r.liked}">${r.liked ? icon.check : icon.plus}<span>${r.liked ? 'Liked' : 'Like'}<span class="visually-hidden">: ${esc(r.label)}</span></span></button>
      ${!expanded ? '' : r.bottles.length ? `<ul class="mix-bottles">${r.bottles.map(f => `<li><button data-action="open" data-ctx="" data-id="${esc(f.id)}">${img(f)}<span>${esc(f.name)}</span></button></li>`).join('')}</ul>`
    : '<p class="muted small mix-none">None of your bottles yet. More of what you like has some.</p>'}
    </li>`;
  }).join('')}</ul>
    ${hidden ? `<button class="btn tertiary compact mix-all" data-action="ins-mix-all" aria-controls="ins-mix-list" aria-expanded="false">${icon.chevron}<span>Show all ${rows.length} styles</span></button>`
    : all && rows.length > MIX_ROWS + 2 ? `<button class="btn tertiary compact mix-all less" data-action="ins-mix-all" aria-controls="ins-mix-list" aria-expanded="true">${icon.chevron}<span>Show fewer</span></button>` : ''}`;
}

// Each part whole on its line: a narrow row wraps between them, never inside
// one, and never leaves a dot at a line's end or start (.dots).
const pickMeta = p => `<span class="dots">${dotted([p.record.brand, ratingText(p.rating)?.split(' · ')[0], valueWord(p.value)].filter(Boolean).map(esc))}</span>`;

/** "More skin scents": per group of liked styles, its top picks (undefined while loading, null when it failed). */
export function moreHTML(groups, { wants = new Set() } = {}) {
  if (!groups.length) return '<p class="muted">Like a style above and the best bottles in it show here.</p>';
  return `<div class="ins-more-groups">${groups.map(g => {
    const list = g.picks === undefined ? skeletonRows(MORE_PICKS)
      : !g.picks?.length ? '<p class="muted small">Nothing new to suggest here: you have the best of it.</p>'
        : `<ul class="rows more-rows">${g.picks.map(p => rowHTML(p.record, { meta: pickMeta(p), open: { ctx: '' }, trailing: wantButton(p.record, wants.has(p.id), { iconOnly: true }) })).join('')}</ul>`;
    return `<section class="ins-more" aria-label="${esc(g.title)}">
      <h4 class="ins-more-head">${esc(g.title)}</h4>
      ${list}
    </section>`;
  }).join('')}</div>`;
}

const skeletonRows = n => `<ul class="rows sk-rows" aria-hidden="true">${'<li class="row"><span class="sk sk-dot"></span><span class="sk-lines"><span class="sk sk-line w40"></span><span class="sk sk-line w70"></span></span></li>'.repeat(n)}</ul>`;

/** Styles you don't own yet, each with one starter: [{ style: { id, label, blurb }, pick (undefined while loading, null for none) }]. */
export function startersHTML(items, { wants = new Set(), more = 0 } = {}) {
  if (!items.length) return '<p class="muted">You own something in every style. That’s a well-rounded shelf.</p>';
  return `<ul class="starters">${items.map(({ style, pick }) => {
    const body = pick === undefined ? skeletonRows(1)
      : !pick ? '<p class="muted small starter-none">Nothing well rated and safe to buy blind yet.</p>'
        : `<ul class="rows starter-rows">${rowHTML(pick.record, { meta: pickMeta(pick), open: { ctx: '' }, trailing: wantButton(pick.record, wants.has(pick.id), { iconOnly: true }) })}</ul>`;
    return `<li class="starter">
      <div class="starter-head"><h4>${esc(style.label)}</h4><a class="btn tertiary compact" href="#/discover?styles=${esc(style.id)}" aria-label="Explore ${esc(style.label.toLowerCase())} in Discover">Explore${icon.chevron}</a></div>
      <p class="muted small">${esc(style.blurb)}</p>
      ${body}
    </li>`;
  }).join('')}</ul>${more ? `<p class="muted small">And ${plural(more, 'more style')} in Discover.</p>` : ''}`;
}

const listWords = w => (w.length <= 2 ? w.join(' and ') : `${w.slice(0, -1).join(', ')} and ${w.at(-1)}`);


/**
 * Doubles: pairs that smell alike, or the closest pair when there are none.
 * undefined while voters' links load; `partial`: they didn't, so it compares
 * notes and accords alone.
 */
export function doublesHTML(d) {
  if (d === undefined) return skeletonRows(2);
  const { pairs, closest, partial = false } = d;
  const caveat = partial ? '<p class="muted small">Couldn’t load what voters say smells alike, so this compares notes and accords only.</p>' : '';
  if (!pairs.length) {
    return `<p class="muted">No doubles: every bottle smells its own way.${closest ? ` The closest pair, ${esc(closest.a.name)} and ${esc(closest.b.name)}, is ${pct(closest.sim)}% alike${closest.traits.length ? `, sharing ${esc(listWords(closest.traits))}` : ''}.` : ''}</p>${caveat}`;
  }
  return `${caveat}<p class="muted small">Pairs that wear much the same. Worth knowing before the next one like them.</p>
    <ul class="doubles">${pairs.map(p => `<li class="double">
      <span class="double-photos">${[p.a, p.b].map(f => `<button data-action="open" data-ctx="" data-id="${esc(f.id)}" aria-label="Open ${esc(f.name)}">${img(f)}</button>`).join('')}</span>
      <span class="double-text"><b>${esc(p.a.name)} and ${esc(p.b.name)}</b><small>${esc(p.reason)} · ${pct(p.sim)}% alike</small></span>
    </li>`).join('')}</ul>`;
}

/**
 * "How you wear": Never / Sometimes / Often per occasion; Daily always
 * counts. Each occasion is a radio group, one Tab stop (the shell moves
 * along it with the arrow keys), on its level, else on Sometimes.
 */
export function usesSheetHTML({ uses, settings, tagged = 0 }) {
  const levels = [['never', 'Never'], ['sometimes', 'Sometimes'], ['often', 'Often']];
  const group = u => {
    const on = levels.some(([v]) => v === settings[u.id]) ? settings[u.id] : null;
    const stop = on ?? 'sometimes';
    return `<div class="seg" role="radiogroup" aria-labelledby="use-${esc(u.id)}">${levels.map(([v, label]) => `<button type="button" role="radio" aria-checked="${v === on}" tabindex="${v === stop ? 0 : -1}" data-action="ins-use" data-value="${esc(`${u.id}:${v}`)}"><span>${label}</span></button>`).join('')}</div>`;
  };
  return sheetFrame('uses-title', `
    <h2 id="uses-title" class="sheet-title">How you wear</h2>
    <p class="muted lede">How often you dress for each occasion. Insights weighs the gaps by it.</p>
    <ul class="uses">
      <li class="use-row"><span>Daily picks</span><span class="muted small">Always counted</span></li>
      ${uses.filter(u => u.id !== 'daily').map(u => `<li class="use-row"><span id="use-${esc(u.id)}">${esc(u.label)}</span>
        ${group(u)}</li>`).join('')}
    </ul>
    ${tagged ? `<p class="muted small">Your journal tunes these too: ${plural(tagged, 'wear')} logged for an occasion so far.</p>` : '<p class="muted small">Wears you log from the Occasion tab tune these too.</p>'}
    <div class="sheet-bar"><button class="btn primary" data-action="close-sheet">Done</button></div>`);
}

/** While the library loads: the headline, the map and a card, in outline. */
// The map in outline, shaped like the table it becomes: 8 uses by 5 bands,
// one slot at a time under 740px of page, day and night side by side from
// there (all 80 vials; wardrobe.css hides the second 40 below it).
const mapSkeleton = (attrs = '') => `<div class="card sk-cov"${attrs}><span class="sk sk-line w40"></span><div class="sk-grid">${'<span class="sk sk-vial"></span>'.repeat(80)}</div></div>`;

// The score in outline: its ring and its five bars.
const scoreSkeleton = (attrs = '') => `<div class="card sk-score"${attrs}><div class="sk-score-head"><span class="sk sk-ring"></span><span class="sk-lines"><span class="sk sk-line w40"></span><span class="sk sk-line w70"></span></span></div>${'<span class="sk sk-line"></span>'.repeat(5)}</div>`;

export function insightsSkeletonHTML() {
  return `<div class="insights" aria-busy="true" aria-label="Loading insights">
    <div class="ins-top"><span class="sk sk-line w70 sk-head"></span><span class="sk sk-line w40"></span></div>
    ${scoreSkeleton()}
    ${mapSkeleton()}
    <div class="card sk-card"><span class="sk sk-line w40"></span><span class="sk sk-row"></span></div>
  </div>`;
}

/**
 * The whole pane from its model, in the order a wardrobe is read: the
 * score, the map, where it's thin, the bottles that would fill that (right
 * under the spots they answer, not a long card of roles later), then what
 * each bottle you own is for. { report, error, busy, fresh, uses,
 * bands, cell, slot, allThin, roles (the roles shown whole), score (the report's with the journal's
 * Rotation; the report's own without), part (the score's part showing), context, wants (ids), ownedLabel (id -> label
 * | null), styles: stylesHTML's }. Each half has an h2 (the headline, Your
 * styles), its cards h3s.
 */
export function insightsHTML(m) {
  const r = m.report;
  const h3 = { level: 3 };
  const titles = r ? sectionTitles(r) : null;
  const rolesCard = r ? rolesHTML(r.roles, { open: m.roles }) : '';
  const situations = m.error && !r
    ? `<div class="card ins-error">${messageHTML({ glyph: icon.chart, title: 'Couldn’t work out your gaps', body: m.error, action: '<button class="btn primary" data-action="ins-retry">Try again</button>' })}</div>`
    : !r ? `${scoreSkeleton(' aria-hidden="true"')}${mapSkeleton(' aria-busy="true" aria-label="Working out your gaps"')}`
      : `${scoreHTML(m.score ?? r.score, { open: m.part })}
      <section class="card ins-cov" aria-labelledby="cov-title">
        ${sectionHead('What you’re covered for', '', { ...h3, id: 'cov-title' })}
        ${coverageHTML(r, { uses: m.uses, bands: m.bands, cell: m.cell, slot: m.slot, fresh: m.fresh })}
      </section>
      <section class="card ins-thin" aria-labelledby="thin-title">
        ${sectionHead(titles.thin, '', { ...h3, id: 'thin-title' })}
        ${thinHTML(r, { all: m.allThin })}
        ${strongHTML(r)}
      </section>
      <section class="ins-fill" aria-labelledby="fill-title">
        ${sectionHead(titles.fill, '<p>Picked as a set: each adds what the ones before it don’t.</p>', { ...h3, id: 'fill-title' })}
        ${picksHTML(r, { wants: m.wants, ownedLabel: m.ownedLabel, preferValue: m.context.preferValue })}
      </section>
      ${rolesCard ? `<section class="card ins-roles" aria-labelledby="roles-title">
        ${sectionHead('What each bottle is for', '', { ...h3, id: 'roles-title' })}
        ${rolesCard}
      </section>` : ''}`;
  const h = r ? headline(r) : null;
  const s = m.styles;
  return `<div class="insights${m.busy ? ' busy' : ''}">
    <section class="ins-top" aria-labelledby="ins-headline">
      ${h ? `<h2 id="ins-headline" class="ins-headline">${esc(h.lead)}</h2><p class="ins-sub">${esc(h.tail)}</p>`
    : `<h2 id="ins-headline" class="ins-headline">${m.error ? 'Your wardrobe, situation by situation' : 'Working out what you’re covered for…'}</h2>`}
      ${contextHTML(m.context)}
    </section>
    ${situations}
    <section class="ins-part" aria-labelledby="styles-title">
      <h2 id="styles-title" class="ins-headline">Your styles</h2>
      <p class="ins-sub">The kinds of scent you own, and where to go next.</p>
    </section>
    <div class="ins-styles" id="ins-styles">${stylesHTML(s, m.wants)}</div>
  </div>`;
}

/**
 * Under a list "Prefer great value" narrows: what it shows, and the switch
 * (`where` tells them apart, so focus stays on the one tapped). Once under
 * the picks and once for the styles half: under More of what you like, or
 * with no liked style to list, under the starters (three on one page said
 * the same thing under the switch that already heads it).
 * preferValue: the setting in use, null before an answer says.
 */
export function valueNoteHTML(preferValue, where) {
  if (preferValue == null) return '';
  return `<p class="muted small ins-value-note">${preferValue
    ? `Only bottles voters call great value. <button class="link-btn" data-action="ins-value-note" data-value="${esc(where)}">Show all<span class="visually-hidden"> bottles, not only great value</span></button>`
    : `Every price shown. <button class="link-btn" data-action="ins-value-note" data-value="${esc(where)}">Great value only</button>`}</p>`;
}

/**
 * The styles half (re-rendered on its own as its answers land): { rows,
 * stated, open, all, story (a sentence on the liked styles, or null),
 * groups, starters, moreStarters, error, preferValue, doubles }.
 */
export function stylesHTML(s, wants = new Set()) {
  const all = [...new Set(s.groups.flatMap(g => g.ids))];
  const h3 = { level: 3 };
  // When the pool couldn't answer, one line says so in place of each list.
  const failed = s.error && `<p class="error ins-failed">${esc(s.error)} <button class="link-btn" data-action="ins-retry">Try again</button></p>`;
  return `<section class="card ins-mix" aria-labelledby="mix-title">
      ${sectionHead('Your style mix', '', { ...h3, id: 'mix-title' })}
      ${styleMixHTML(s.rows, { open: s.open, stated: s.stated, all: s.all })}
    </section>
    <section class="card ins-more-card" aria-labelledby="more-title">
      ${sectionHead(s.stated ? 'More of what you like' : 'More of what you reach for', s.story ? `<p>${esc(s.story)}</p>` : '', { ...h3, id: 'more-title' })}
      ${failed || moreHTML(s.groups, { wants })}
      ${failed || !s.groups.length ? '' : valueNoteHTML(s.preferValue, 'more')}
      ${all.length ? `<a class="btn secondary compact more-link" href="#/discover?styles=${esc(all.join(','))}">${icon.discover}<span>See more in Discover</span></a>` : ''}
    </section>
    <section class="card ins-start" aria-labelledby="start-title">
      ${sectionHead('Styles you don’t own yet', '<p>One well-rated, safe, good-value bottle to start each.</p>', { ...h3, id: 'start-title' })}
      ${failed || startersHTML(s.starters, { wants, more: s.moreStarters })}
      ${failed || !s.starters.length || s.groups.length ? '' : valueNoteHTML(s.preferValue, 'start')}
    </section>
    <section class="card ins-doubles" aria-labelledby="doubles-title">
      ${sectionHead('Doubles', '', { ...h3, id: 'doubles-title' })}
      ${doublesHTML(s.doubles)}
    </section>`;
}

// ---------- The model, from state ----------

// Liked styles in groups to ask about: each liked scent style with Intimate
// beside it when that's liked too (skin scents that wear close lead), or
// Intimate alone. [[ids]].
function groupsOf(lib, ids) {
  const kind = id => lib.styles.styleById(id)?.kind;
  const scent = ids.filter(id => kind(id) === 'scent'), wear = ids.filter(id => kind(id) === 'wear');
  return scent.length ? scent.slice(0, 4).map(id => [id, ...wear]) : wear.length ? [wear] : [];
}

const groupTitle = (lib, ids) => {
  const s = lib.styles.styleById(ids[0]);
  const close = ids.some(id => lib.styles.styleById(id).kind === 'wear');
  return s.kind === 'wear' ? 'More that wear close' : `More ${nounOf(s)}${close ? ' that wear close' : ''}`;
};

// Scent styles none of the bottles leans toward.
const unownedOf = (lib, mix) => lib.styles.STYLES.filter(s => s.kind === 'scent' && !mix.counts[s.id]).map(s => s.id);

/**
 * The owned dataset bottles whose smells-like votes doubles can't read: they
 * came from r/ (added to Mine, a shared link) without the pool's signals
 * (`extras`) or about data. Ids. A built bottle newer than the dataset has
 * neither, and the pool has no row to send for it, so it isn't asked for.
 */
export const needsSignals = owned => owned.filter(f => f.source === 'fragrantica' && !f.extras && !f.about && /^\d+$/.test(String(f.id))).map(f => String(f.id));

// The style mix and doubles read only the owned bottles: worked out once per
// wardrobe. Doubles wait (undefined) for the pool's rows of the bottles
// needsSignals names, so a clone pair voters link shows on anyone's
// wardrobe, not only David's (whose records carry their signals).
let owning = { key: null, mix: null, doubles: null, need: [] };
function ownedWork(lib, owned) {
  const key = JSON.stringify(owned.map(f => f.id));
  if (owning.key !== key) {
    const need = needsSignals(owned);
    owning = { key, mix: lib.styles.styleMix(owned), doubles: need.length ? undefined : lib.doubles.doubles(owned), need, asked: false };
  }
  return owning;
}

// The pool's rows for those bottles, then the doubles with their signals
// (byId); offline, notes and accords alone (`partial`).
async function loadSignals(app, lib, owned) {
  const work = ownedWork(lib, owned);
  if (work.doubles !== undefined || work.asked) return;
  work.asked = true;
  let byId = null;
  try {
    await askPool('warm');
    const { records } = await askPool('records', { ids: work.need });
    byId = new Map(records.map(r => [String(r.id), r]));
  } catch {
    // byId stays null: the caveat says so.
  }
  if (owning !== work) return;
  work.doubles = { ...lib.doubles.doubles(owned, { byId }), partial: !byId };
  paintStyles(app);
}

/**
 * A sentence on the styles someone likes against their shelf: "You like skin
 * scent, clean and intimate, but only 4 of your 24 bottles are." (stated), or
 * what the bottles lean toward. Style names in lower case mid-sentence, as
 * the groups' titles have them. liked: likedFor's; mix: styleMix's.
 */
export function storyOf(liked, mix, total, label) {
  if (!liked.ids.length || !total) return null;
  const names = listWords(liked.ids.map(id => label(id).toLowerCase()));
  if (!liked.stated) return total === 1 ? `Your bottle leans toward ${names}.` : `Most of your bottles lean toward ${names}.`;
  const n = new Set(liked.ids.flatMap(id => (id === 'intimate' ? mix.intimateIds : mix.ids[id] ?? []))).size;
  if (total === 1) return `You like ${names}, ${n ? 'and your one bottle is' : 'but your one bottle isn’t'}.`;
  if (!n) return `You like ${names}, but none of your ${total} bottles are.`;
  return `You like ${names}, ${n / total < 0.35 ? 'but only' : 'and'} ${n} of your ${total} bottles ${n === 1 ? 'is' : 'are'}.`;
}

function stylesModel(lib, owned) {
  const { mix, doubles } = ownedWork(lib, owned);
  const liked = likedFor(lib, owned);
  const byId = new Map(owned.map(f => [f.id, f]));
  // Every style with a bottle, and every liked one (a style liked on Discover
  // may have none yet), so each like can be undone here; one just unliked
  // stays where it was.
  const rows = [
    ...lib.styles.STYLES.filter(s => s.kind === 'scent').map(s => ({ s, ids: mix.ids[s.id] ?? [] })),
    { s: lib.styles.styleById('intimate'), ids: mix.intimateIds, close: true },
  ].filter(r => r.ids.length || liked.ids.includes(r.s.id) || ins.kept.has(r.s.id)).map(({ s, ids, close = false }) => ({
    id: s.id, label: s.label, count: ids.length, liked: liked.ids.includes(s.id), close, bottles: ids.map(id => byId.get(id)).filter(Boolean), keep: ins.kept.has(s.id),
  })).sort((a, b) => b.count - a.count || b.liked - a.liked);
  const st = ins.styles;
  const unowned = unownedOf(lib, mix);
  return {
    rows,
    stated: liked.stated,
    open: ins.open,
    all: ins.allStyles,
    story: storyOf(liked, mix, owned.length, id => lib.styles.styleById(id).label),
    groups: groupsOf(lib, liked.ids).map(ids => ({ ids, title: groupTitle(lib, ids), href: `#/discover?styles=${ids.join(',')}`, picks: st.more[ids[0]] })),
    starters: unowned.slice(0, MAX_STARTERS).map(id => ({ style: lib.styles.styleById(id), pick: st.starters[id] })),
    moreStarters: Math.max(0, unowned.length - MAX_STARTERS),
    error: st.error,
    preferValue: state.preferValue ?? st.preferValue,
    doubles,
  };
}

/**
 * The wears a list's Rotation reads: those of its own bottles (`records`,
 * switched off or not), one layered with another counting too. The journal
 * keeps every wear on the device, whichever list was ranked, and a shared
 * link opens on a device whose wears are someone else's: read whole, Brooke's
 * nine scored 0 for the bottles David wore.
 */
export function listWears(history, records) {
  const ids = new Set(records.map(f => String(f.id)));
  return (history ?? []).filter(h => wornIds(h).some(id => ids.has(id)));
}

// The report's score with the journal's Rotation: the bottles in rotation
// (switched on, not rated 2★ or lower: the ones the score counts) against
// the wears of the ranked list's bottles (listWears), up to the journal's
// today; with none of them worn it stays unscored ("Log what you wear…").
// The report's own when the score's module isn't in (a test's stand-in library).
function scoreFor(lib) {
  const score = ins.report?.score;
  if (!score || !lib.score) return score ?? null;
  return lib.score.withRotation(score, lib.score.rotationPart(listWears(state.history, sourceRecords()), rankedFragrances().filter(f => !isDisliked(f)), wornToday()));
}

function model(lib) {
  const owned = activeFragrances();
  const { gaps } = lib;
  return {
    report: ins.report,
    score: scoreFor(lib),
    part: ins.part,
    error: ins.error,
    busy: ins.busy,
    fresh: ins.fresh,
    uses: gaps.USES.map(u => ({ id: u.id, label: gaps.useLabel(u) })),
    bands: bandColumns(gaps.BANDS),
    cell: ins.cell,
    slot: ins.slot,
    allThin: ins.allThin,
    roles: ins.roles,
    context: {
      place: state.loc?.name ?? null, climate: state.loc ? ins.climate : 'default', tagged: taggedWears(lib),
      preferValue: state.preferValue ?? ins.report?.preferValue ?? null, failed: Boolean(ins.error && !ins.report),
    },
    wants: new Set(loadWants().map(w => w.id)),
    ownedLabel: id => OWNED_WORD[ownedIn(id)] ?? null,
    styles: stylesModel(lib, owned),
  };
}

function insightsPane() {
  if (libFailed()) {
    return messageHTML({
      glyph: icon.chart, title: 'Insights didn’t load', body: 'It needs a connection the first time it opens. Reconnect, then reload.',
      action: '<button class="btn primary" data-action="ins-reload">Reload</button>',
    });
  }
  if (listLoading()) return insightsSkeletonHTML();
  if (!activeFragrances().length) {
    return messageHTML({
      glyph: icon.chart, title: 'Nothing to look at yet',
      body: 'Add the bottles you own, and this shows the weather and occasions they cover, and what would fill the gaps.',
      action: `<a class="btn primary" href="#/wardrobe/owned">${icon.plus}<span>Add your bottles</span></a>`,
    });
  }
  const lib = libNow();
  if (!lib) return insightsSkeletonHTML();
  const html = insightsHTML(model(lib));
  ins.fresh = false;
  return html;
}

// ---------- Asking the pool ----------

const onPane = () => state.base?.dest === 'wardrobe' && state.base.pane === 'insights';

// Re-renders the pane if it's on screen, focus kept where it was.
function paint(app, options) {
  if (onPane()) repaint(app, options);
}

// Only the styles half, so the map above doesn't redraw as its answers land.
function paintStyles(app) {
  const box = onPane() && document.getElementById('ins-styles');
  const lib = libNow();
  if (!box || !lib) return;
  const el = document.activeElement;
  app.keepingFocus(box.contains(el) ? el : null, '#ins-styles', () => {
    box.innerHTML = stylesHTML(stylesModel(lib, activeFragrances()), new Set(loadWants().map(w => w.id)));
  });
}

// Called on every render (the pane's after()): each half asks only when
// what it answers has changed.
let asked = 0;
async function refresh(app) {
  if (!libNow()) {
    // A failed load stays failed until a reload: the pane says so once, and
    // nothing asks again (a repaint calls this again).
    if (libFailed()) return;
    try {
      await loadLib();
    } catch {
      // The pane says so.
    }
    return paint(app);
  }
  if (listLoading() || !activeFragrances().length) return;
  // Liked styles can change elsewhere (Discover), so the styles half checks its own key each time.
  refreshStyles(app);
  const key = inputsKey();
  if (key === ins.key) return;
  const n = ++asked;
  Object.assign(ins, { key, busy: Boolean(ins.report), error: '' });
  if (ins.report) paint(app);
  try {
    const inputs = await poolInputs();
    if (n !== asked) return;
    ins.climate = inputs.summary ? 'local' : 'failed';
    const report = await askPool('report', { ...inputs, k: 5 }, { channel: 'ins-report' });
    if (report.stale || n !== asked) return;
    Object.assign(ins, { fresh: !ins.report, report });
  } catch (err) {
    if (n !== asked) return;
    ins.error = err.message;
  }
  ins.busy = false;
  // After I own it, focus on that card (or, with the card gone, the section's
  // heading) is brought into view, not left where the old layout had it.
  const owned = ins.owning && document.activeElement?.closest?.('.ins-pick')?.querySelector(`.pick-name-btn[data-id="${CSS.escape(ins.owning)}"]`);
  ins.owning = null;
  paint(app, { reveal: Boolean(owned) });
}

let stylesAsked = 0;
async function refreshStyles(app) {
  const lib = libNow(), owned = activeFragrances();
  loadSignals(app, lib, owned);
  const liked = likedFor(lib, owned);
  const key = JSON.stringify([inputsKey(), liked.ids]);
  if (key === ins.styles.key) return;
  const n = ++stylesAsked;
  // The value setting the last answers used stays until new ones say.
  ins.styles = { key, more: {}, starters: {}, error: '', preferValue: ins.styles.preferValue };
  const groups = groupsOf(lib, liked.ids);
  const unowned = unownedOf(lib, ownedWork(lib, owned).mix).slice(0, MAX_STARTERS);
  let inputs;
  try {
    inputs = await poolInputs();
  } catch {
    return;
  }
  const ask = async (payload, channel) => {
    const r = await askPool('styles', { ...inputs, ...payload }, { channel });
    if (r.stale) return undefined;
    if (n === stylesAsked) ins.styles.preferValue = r.preferValue;
    return r.picks;
  };
  const failed = err => { if (n === stylesAsked) ins.styles.error = err.message; return null; };
  const more = groups.map(ids => ask({ styles: ids, k: MORE_PICKS }, `ins-more-${ids[0]}`).catch(failed)
    .then(picks => { if (n === stylesAsked && picks !== undefined) ins.styles.more[ids[0]] = picks; }));
  const starters = unowned.map(id => ask({ styles: [id], k: 1, filters: STARTER }, `ins-start-${id}`).catch(failed)
    .then(picks => { if (n === stylesAsked && picks !== undefined) ins.styles.starters[id] = picks?.[0] ?? null; }));
  await Promise.all(more);
  if (n === stylesAsked) paintStyles(app);
  await Promise.all(starters);
  if (n === stylesAsked) paintStyles(app);
}

// The map is one tab stop: arrow keys move between its cells (Home and End
// to a row's ends), skipping the ones that don't come up; Enter opens one.
const STEPS = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
function mapKeys(e) {
  const from = e.target.closest?.('.cov-cell');
  if (!from || !(e.key in STEPS || e.key === 'Home' || e.key === 'End')) return;
  const shown = b => (b?.offsetParent ? b : null);
  const grid = [...e.currentTarget.tBodies[0].rows].filter(r => r.offsetParent)
    .map(r => [...r.cells].map(td => shown(td.querySelector('.cov-cell'))));
  const r0 = grid.findIndex(row => row.includes(from)), c0 = grid[r0].indexOf(from);
  let next = null;
  if (e.key === 'Home') next = grid[r0].find(Boolean);
  else if (e.key === 'End') next = grid[r0].findLast(Boolean);
  else {
    const [dr, dc] = STEPS[e.key];
    for (let r = r0 + dr, c = c0 + dc; grid[r]?.[c] !== undefined; r += dr, c += dc) if ((next = grid[r][c])) break;
  }
  e.preventDefault();
  if (!next) return;
  from.tabIndex = -1;
  next.tabIndex = 0;
  next.focus();
}

// ---------- The pane ----------

export const insightsPaneDef = {
  id: 'insights',
  label: 'Insights',
  title: () => 'Insights',
  heading: () => 'Insights',
  render: insightsPane,
  after(app) {
    warmPool();
    refresh(app);
    document.querySelector('.cov-table')?.addEventListener('keydown', mapKeys);
    // The first report fills the vials in once: a slot that shows later (the
    // column crossing the map's two-slot width) mustn't play it again.
    const cov = document.querySelector('.cov.fill-in');
    cov?.addEventListener('animationend', () => {
      if (!cov.getAnimations({ subtree: true }).some(a => a.playState === 'running')) cov.classList.remove('fill-in');
    });
  },
};

// ---------- Actions ----------

export const actions = {
  // A cell of the map (or a thin spot's title): open its detail.
  'ins-cell'(el, app) {
    const id = el.dataset.value;
    const fromList = !el.closest('.cov-table');
    ins.cell = id;
    ins.slot = id.split(':')[1];
    app.keepingFocus(el, '#app', app.renderPage);
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    // From a thin spot: up to the map with it picked, focus on its detail.
    if (fromList) {
      const head = document.getElementById('ins-detail-title');
      document.querySelector('.ins-cov')?.scrollIntoView({ block: 'start', behavior });
      head?.focus({ preventScroll: true });
      return;
    }
    // From the map: on a phone the detail starts below the fold, so its head
    // and the start of its list (scroll-margin-bottom) come up into view, clear
    // of the tab bar (scroll-padding), the map moving no more than that.
    document.querySelector('#ins-detail .cov-detail-head')?.scrollIntoView({ block: 'nearest', behavior });
  },
  // Day or Night: the detail follows to that slot's worst cell.
  'ins-slot'(el, app) {
    const slot = el.dataset.value;
    ins.slot = slot;
    const r = ins.report;
    const cell = r?.coverage.find(c => c.cell === (ins.cell ?? defaultCell(r)));
    if (r && cell?.slot !== slot) ins.cell = worstOf(r, r.coverage.filter(c => c.slot === slot && c.status !== 'off').map(c => c.cell))?.cell ?? null;
    app.keepingFocus(el, '#app', app.renderPage);
  },
  'ins-uses'(el, app) {
    if (!libNow()) return;
    app.openSheet({ kind: 'ins-uses' });
  },
  'ins-use'(el, app) {
    const lib = libNow();
    const [use, level] = el.dataset.value.split(':');
    lib.uses.saveUses({ ...lib.uses.loadUses(), [use]: level });
    app.keepingFocus(el, '#sheet', () => app.renderSheet({ keepScroll: true }));
    app.renderPage();
  },
  // "Prefer great value", flipped from what the answers used.
  'ins-value'(el, app) {
    setPreferValue(!(state.preferValue ?? ins.report?.preferValue ?? ins.styles.preferValue ?? false));
    app.keepingFocus(el, '#app', app.renderPage);
  },
  // The same, from the line under a styles list.
  'ins-value-note'(el, app) {
    actions['ins-value'](el, app);
  },
  'ins-retry'(el, app) {
    Object.assign(ins, { key: null, error: '' });
    ins.styles.key = null;
    app.renderPage();
  },
  // The modules didn't load, and a failed import stays failed: only a reload asks again.
  'ins-reload'() {
    location.reload();
  },
  // The toggle sits under the list, so it moves as the list grows or
  // shrinks: it stays in view, clear of the tab bar (scroll-padding).
  'ins-thin-all'(el, app) {
    ins.allThin = !ins.allThin;
    app.keepingFocus(el, '#app', app.renderPage);
    document.querySelector('#main [data-action="ins-thin-all"]')?.scrollIntoView({ block: 'nearest' });
  },
  // A part of the score: its detail opens in place, and closes when chosen again.
  'ins-score-part'(el, app) {
    ins.part = el.getAttribute('aria-expanded') === 'true' ? null : el.dataset.value;
    app.keepingFocus(el, '#app', app.renderPage);
  },
  // From the score's card to the section a line points at: its heading takes
  // focus, the section brought to the top.
  'ins-jump'(el) {
    const heading = document.getElementById(el.dataset.value);
    if (!heading) return;
    if (!heading.matches('a, button, input, [tabindex]')) heading.tabIndex = -1;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    (heading.closest('section') ?? heading).scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    heading.focus({ preventScroll: true });
  },
  // The score in a sentence or two, through the share sheet, else the
  // clipboard, else the sheet to copy it by hand.
  async 'ins-score-share'(el, app) {
    const lib = libNow(), score = lib?.score && scoreFor(lib);
    if (!score) return;
    const text = lib.score.scoreSummary(score);
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Almanac', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      app.showToast('<span>Score copied</span>');
    } catch (err) {
      if (err?.name === 'AbortError') return;
      app.openSheet({ kind: 'share-link', url: text, score: true });
      document.getElementById('share-url')?.select();
    }
  },
  // A role's every bottle, or its first few again; its toggle stays in view as the list under it changes.
  'ins-roles-all'(el, app) {
    const role = el.dataset.value;
    if (!ins.roles.delete(role)) ins.roles.add(role);
    app.keepingFocus(el, '#app', app.renderPage);
    document.querySelector(`#main [data-action="ins-roles-all"][data-value="${CSS.escape(role)}"]`)?.scrollIntoView({ block: 'nearest' });
  },
  async 'ins-own'(el, app) {
    const id = el.dataset.id;
    let record;
    try {
      record = await ownable(id, findRecord(id));
    } catch (err) {
      return app.showToast(`<span>${esc(err.message)}</span>`, { tone: 'error' });
    }
    if (!record) return;
    setWant(id, false);
    app.own(record);
    // The card stays (with its owned tag) until the new report lands: focus
    // its name. When the report lands, repaint() keeps it, or with the card
    // gone the section's heading, and brings that into view (ins.owning).
    const name = document.querySelector(`.ins-pick .pick-name-btn[data-id="${CSS.escape(id)}"]`);
    ins.owning = name ? id : null;
    (name ?? document.getElementById('page-title'))?.focus();
  },
  'ins-mix-all'(el, app) {
    ins.allStyles = !ins.allStyles;
    paintStyles(app);
    const toggle = document.querySelector('#ins-styles [data-action="ins-mix-all"]');
    toggle?.focus({ preventScroll: true });
    toggle?.scrollIntoView({ block: 'nearest' });
  },
  'ins-mix'(el, app) {
    ins.open = ins.open === el.dataset.value ? null : el.dataset.value;
    paintStyles(app);
    document.querySelector(`#ins-styles [data-action="ins-mix"][data-value="${CSS.escape(el.dataset.value)}"]`)?.focus();
  },
  // Like a style: the liked set as shown (stated or not) with this one in or
  // out; unliking the last leaves none.
  'ins-like'(el, app) {
    const lib = libNow();
    const id = el.dataset.value;
    const now = likedFor(lib).ids;
    if (now.includes(id)) ins.kept.add(id);
    setLikedStyles(now.includes(id) ? now.filter(x => x !== id) : [...now, id]);
    paintStyles(app);
    refreshStyles(app);
    document.querySelector(`#ins-styles [data-action="ins-like"][data-value="${CSS.escape(id)}"]`)?.focus();
  },
};

export const sheets = {
  'ins-uses': () => {
    const lib = libNow();
    if (!lib) return null;
    return usesSheetHTML({
      uses: lib.gaps.USES.map(u => ({ id: u.id, label: lib.gaps.useLabel(u) })),
      settings: lib.uses.loadUses(),
      tagged: taggedWears(lib),
    });
  },
};
