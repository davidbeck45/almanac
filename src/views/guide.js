// The guide (#/guide, from the footer's "How Almanac works", Settings ›
// About and Now's welcome to a first visit): what each screen does and how
// to get the most from it, in plain words, with a link to each screen it
// names, then the questions people ask. No state; its one handler jumps to
// a section (the hash is the route, so there are no anchors to link to).
// Styles: src/css/shell.css (.guide-*).
import { icon } from '../ui/components.js';

// A section: its icon, heading, a short name for the contents row, one-line
// summary and the screens it covers (or the questions it answers), each
// { name, href, text }. Text is trusted (written here), so it may hold <b>
// and <i>.
export const GUIDE = [
  {
    id: 'start', glyph: 'sparkle', title: 'Getting started', short: 'Start',
    lead: 'Almanac picks a fragrance from your own bottles for the weather, the time of day and what you’re doing.',
    items: [
      { name: 'Set your place', text: 'Tap the place name by the pin (on Now, or in Settings) and search for your city, or use your device’s location. The forecast for it drives every pick.' },
      { name: 'Bring your bottles', href: '#/wardrobe/owned', text: 'You start on David’s wardrobe. In Wardrobe › Owned, switch to <b>Mine</b>, then tap <b>Add bottles</b> to search for yours or <b>Paste a list</b> of their names. Anything the library doesn’t have you can add yourself, with its accords. Anywhere else, <b>I own it</b> on a bottle adds it too.' },
      { name: 'Wear something', href: '#/wear/now', text: 'Open Now and tap <b>Wear this</b> on the pick, or on any bottle’s page. Logging what you wear lets Almanac rotate your bottles so the same one doesn’t come up every day. If someone compliments it, tap <b>Got a compliment?</b> under Wearing.' },
    ],
  },
  {
    id: 'wear', glyph: 'wear', title: 'Wear',
    lead: 'What to put on, now and later.',
    items: [
      { name: 'Now', href: '#/wear/now', text: 'The pick for the day or night ahead, why it suits, how much to spray and where, and the bottles that suit it just as well. Below it, the rest of your wardrobe ranked for the window. Switch between Day and Night at the top. Turn on <b>Best fit</b> to see the top match even if you wore it yesterday.' },
      { name: 'Week', href: '#/wear/week', text: 'A plan for every day and night of the next week, taking turns so your bottles share the wear (turn on <b>Best fit</b> and each gets its top match instead). Tap <b>Plan</b> to mark a day or night for a date, the office, a wedding and so on: that window gets the best bottle for it, and the days before leave it be. Plans you made for later dates are listed there too, under <b>Later</b>, each with Clear.' },
      { name: 'Occasion', href: '#/wear/occasion', text: 'Rank your wardrobe for one occasion: the everyday ones (casual, the office, a date, a night out, formal wear, the outdoors, a night in) and seven you’d name (the gym, the beach, a wedding, bedtime, the holidays, an interview, a flight). <b>When and where?</b> ranks it for another date or city, and lets you plan it. Under the picks, <b>Or layer two</b> opens the pairs that suit the occasion.' },
      { name: 'Layer', href: '#/wear/layer', text: 'The best pairs in your wardrobe to wear together, for the weather ahead. Each says what the two smell like layered, what the blend opens on and dries down to, what it’s for, and how much of each to spray, which one first. <b>Start with</b> a bottle to see what goes with it, and <b>Make it</b> fresher, warmer, darker and so on. <b>Dressing for</b> finds the pairs that suit an occasion, and <b>Smelling</b> the ones that come out the way you want. Open <b>Note by note</b> under a pair to see which of their notes go together and what its score is made of. <b>Try any two</b> tells you what two bottles of your choosing would make, and what more of either does to it. <b>Wear this pair</b> logs both, so both get a rest afterwards.' },
      { name: 'Trip', href: '#/wear/trip', text: 'Give a place, dates and any events, and it packs the fewest bottles that cover the trip, with a plan for which to wear when, how much of each to decant, which two of them layer into one more scent, and a packing list to share. While you’re away, Now shows the trip’s day.' },
    ],
  },
  {
    id: 'wardrobe', glyph: 'wardrobe', title: 'Wardrobe',
    lead: 'Your bottles, what you wear and what you want.',
    items: [
      { name: 'Owned', href: '#/wardrobe/owned', text: 'Every bottle you own. Switch one off to leave it out of the picks (it still counts as yours). Sort by brand, by how well each fits now, by when you last wore it, or by your stars. The filter finds bottles by what they are as well as by name: type <b>vanilla</b>, <b>skin scent</b>, <b>summer</b>, <b>night</b>, <b>office</b> or <b>gym</b>, or several at once (<b>vanilla for a date</b>), and each row says what it was found by.' },
      { name: 'Wishlist', href: '#/wardrobe/wishlist', text: 'Bottles you’ve hearted with <b>Want</b>, each with what it smells like and a check against your wardrobe: Strong fit, Good, Covered, Risky or Redundant. Add a note to remember where you smelled it or the price you’re waiting for.' },
      { name: 'Worn', href: '#/wardrobe/worn', text: 'Your wear journal: a calendar (tap a day to log a wear you forgot, or to note a compliment one got), your most worn and most complimented bottles, the pairs you’ve worn together, and the ones gathering dust, with when this week each would suit. Under the counts it says how many days in a row you’ve logged a wear, and the <b>Year</b> view draws the last twelve months day by day. <b>Share this summary</b> puts the month, quarter or year into a few sentences to send someone. Export it to keep a backup.' },
      { name: 'Insights', href: '#/wardrobe/insights', text: 'Your wardrobe’s score out of 100, with what it covers and where it’s thin: a map of occasions against the weather, what each bottle is for, the styles you own, and bottles that would fill the gaps. Tap a part of the score to see what it read, its weakest spot and the bottle that would lift it. Set <b>How you wear</b> so it weighs the occasions you actually dress for.' },
    ],
  },
  {
    id: 'discover', glyph: 'discover', title: 'Discover',
    lead: 'Find new bottles worth trying, from nearly ten thousand well-voted ones.',
    items: [
      { name: 'Search', href: '#/discover', text: 'Type a name, or notes and accords (“iris leather”, “smoky vanilla”) to find bottles that have them.' },
      { name: 'By style', href: '#/discover', text: 'Pick the styles you like (skin scents, clean, vanilla, oud…) and get more of them that you don’t own, each card saying what the bottle smells like and which of yours it’s nearest. Heart the styles you love on Insights and Discover starts there.' },
      { name: 'By bottle', href: '#/discover', text: 'More like the bottles you choose, starting from your most worn. Filters narrow any list by season, day or night, lean, longevity, projection, value and blind-buy safety.' },
      { name: 'Trending', href: '#/discover?tab=trending', text: 'What’s new and popular: bottles from the last couple of years that Fragrantica’s members have been looking at most lately, leaning the way your wardrobe does. Never one you own, or its twin.' },
    ],
  },
  {
    id: 'notes', glyph: 'notes', title: 'Notes',
    lead: 'What perfumes are made of, and what goes with what.',
    items: [
      { name: 'Pairings', href: '#/notes/pairings', text: 'Put a note down, or up to four, and see what goes with them: the best partners, then what you could do with them (brighten, spice up, soften, darken…), where each sits from top to base and what would fill the gaps. The plus on a partner puts it down too. Below, which of your bottles have those notes already, and which two to layer for them.' },
      { name: 'Library', href: '#/notes/library', text: 'More than 300 notes on 16 shelves, from citrus to musk. Search by name (<b>agarwood</b> finds oud) or by smell (<b>smoky</b>, <b>creamy</b>), and narrow by shelf, by the season a note is worn in, and by where it sits in a perfume.' },
      { name: 'A note’s page', href: '#/note/vanilla', text: 'Everything on one note: what it is and how it smells, where it comes from, the molecules behind it, what it does in a perfume and how to layer it. Then what it goes with and what it stays away from, when it’s worn, how it has come and gone over the decades, the perfumes to know it by, the houses and perfumers who reach for it, and your bottles that have it.' },
    ],
  },
  {
    id: 'bottle', glyph: 'bottle', title: 'A bottle’s page', short: 'Bottle pages',
    lead: 'Tap any bottle, anywhere, to open it.',
    items: [
      { name: 'Why it ranks here', text: 'How it scores for the window, part by part, and where it stands beside the pick.' },
      { name: 'In a few words', text: 'What the bottle smells like, what it opens on and dries down to, how far it carries, and the occasions and seasons it’s for. Opened from a list ranked for an occasion, it leads with how the bottle does there.' },
      { name: 'For your own bottles', text: 'Rate it with stars and say whether it lasts or projects more or less on your skin: picks and spray counts follow. Add a note in your own words (where you got it, how it smells to you). Your wears show when you actually reach for it, and <b>Got a compliment</b> there counts one for its latest wear.' },
      { name: 'Notes', text: 'Its top, heart and base notes. Tap one to see what it is, how it smells, how much voters smell it in this bottle and which of your other bottles have it. From there, <b>More about it</b> opens its page in the notes library, and <b>What goes with it</b> the notes that suit it.' },
      { name: 'For one you don’t own', text: 'The buy check, what it smells like (and cheaper twins), what voters say, pros and cons, and how it would do in today’s weather.' },
      { name: 'Layer and compare', text: '<b>Layer it with</b> suggests three partners from your wardrobe, each with how good a pair it makes, what the blend smells like, how this bottle changes with it, what it’s for and how much of each to spray. Open <b>Note by note</b> for which of their notes go together. <b>Compare</b> sets up to three bottles side by side, each in words with what it’s made for, and says whether two of yours would layer.' },
      { name: 'Share', text: '<b>Share</b> sends a bottle to someone: a link that opens its page, with what it smells like and what it’s for as the message.' },
    ],
  },
  {
    id: 'share', glyph: 'share', title: 'Lists and sharing', short: 'Sharing',
    lead: 'Almanac ranks one list at a time.',
    items: [
      { name: 'Your own list', href: '#/settings', text: '<b>Mine</b> holds the bottles you add. Switch between it and David’s wardrobe in Settings (<b>Ranking from</b>).' },
      { name: 'Share it', href: '#/settings', text: '<b>Share</b> in Settings gives a link to your list. Whoever opens it sees picks from your bottles for their own weather, and can save it as theirs.' },
    ],
  },
  {
    id: 'privacy', glyph: 'journal', title: 'Your data',
    lead: 'Everything you add stays on this device.',
    items: [
      { name: 'Back it up', href: '#/settings', text: 'Your bottles, wears, stars, plans and wants live in this browser only. <b>Export</b> in Settings saves them to a file, and <b>Restore from a file</b> brings them back, here or on another device.' },
      { name: 'Ask Claude', href: '#/wardrobe/worn', text: '<b>Copy for Claude</b> (on Worn and in Settings) copies a short code with your recent wears and stars, for picks from Claude that know what you’ve worn.' },
    ],
  },
  {
    id: 'faq', glyph: 'help', title: 'Common questions', short: 'Questions',
    lead: 'What the app is doing when it does something you didn’t expect.',
    items: [
      { name: 'Why did the pick change?', text: 'Each day and each night has its own pick (days run 10 to 5, nights 7 to 11), and picks follow the forecast as it updates. Logging a wear also moves that bottle down for about ten days, so the others get a turn.' },
      { name: 'How do I see the best fit even if I wore it yesterday?', text: 'Turn on <b>Best fit</b>, on Now, Week or Occasion. Every day and night then shows its top match: what you’ve worn lately doesn’t count against a bottle, nothing is held back for a later plan, and one bottle can come up again and again. Your stars still count, and bottles you’ve switched off stay out. It stays on until you turn it off; a trip’s bottles take turns either way.' },
      { name: 'Why does a fall scent lose on a warm December day?', text: 'Seasons follow the weather, not the calendar. Voters mean a season’s weather when they call a bottle a fall scent, so on a day as warm as late spring it says “Voted for fall, not a day this warm”, and a summer scent can lead.' },
      { name: 'Why does it suggest a bottle I don’t like?', text: 'It only knows what you tell it. Rate the bottle on its page: one you give 1★ or 2★ is passed over unless nothing else fits. To leave a bottle out altogether, switch it off in Wardrobe › Owned.' },
      { name: 'Where do the words about a bottle come from?', text: 'From what Fragrantica’s voters say of it: the accords they tick, the notes they smell most, and when they wear it. Almanac reads those the same way for every bottle, so nothing is written by hand, and a bottle with few votes gets a plainer line. How far it carries and how long it lasts are said only when the votes are clear.' },
      { name: 'How does it know what suits a wedding or an interview?', text: 'Each occasion has a profile of the accords that suit it, and for some how far the bottle should carry, set by hand and checked against what Fragrantica’s members say bottles are good for, and wrong for, in the summaries of their reviews. Members rarely name an interview or a flight, so those two go by what the person in the next seat would want: clean, quiet, nothing divisive.' },
      { name: 'Why is the gym’s pick the same in January and July?', text: 'A workout warms you up whatever the season, and a plane’s air is the plane’s. For the gym and a flight the weather counts for much less than usual: what matters is that the bottle is fresh, quiet and easy on the people beside you.' },
      { name: 'Why isn’t the gym on the Insights map?', text: 'The map, the score and the bottles that would fill a gap weigh your daily picks and the seven everyday occasions under <b>How you wear</b>. The gym, the beach, a wedding, bedtime, the holidays, an interview and a flight are ranked whenever you ask for them, on Occasion, in a plan or in Layer, but a wardrobe isn’t marked down for them.' },
      { name: 'What does “+2 as good” mean?', text: 'Those bottles suit the window just as well as the pick, so choose whichever you feel like. A word beside each says how it differs: fresher, richer, quieter or louder.' },
      { name: 'Why does a bottle say “Saved for…”?', text: 'You planned an occasion later in the week and it’s the best bottle for it, so the days before leave it alone.' },
      { name: 'What is “Not worn in 34 days”?', text: 'A bottle that hasn’t had a turn in a month, and suits the weather nearly as well as the pick, gets one. Nothing gathers dust.' },
      { name: 'Does it work offline?', text: 'Yes. It opens on the last forecast it saved, for up to five days, and everything you’ve logged is on the device already.' },
      { name: 'Can I put it on my home screen?', text: 'Yes, and it then opens full screen like an app. On an iPhone, open it in Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>. On Android, open the browser’s menu and tap <b>Install app</b> or <b>Add to Home screen</b>.' },
      { name: 'How is my wardrobe’s score worked out?', text: 'From five parts. <b>Weather</b> and <b>Occasions</b> ask how near your best bottle comes to the best out there, in each kind of weather you get and for each occasion you dress for; they count three parts in ten each. <b>Depth</b> asks how many strong picks stand behind each situation (two parts). <b>Range</b> is how many of the 22 scent styles your bottles show, and <b>Rotation</b> how much of your wardrobe you’ve worn in the last 90 days, against what a wear a day of Now’s picks would wear (one part each). Rotation is scored once you’ve logged ten wears over two weeks. The line under the score sets what you cover beside wardrobes of the same size, picked from what Fragrantica’s members own: a bigger wardrobe covers more, so yours is only ever compared with its own size.' },
      { name: 'Why does it layer bottles that smell alike?', text: 'Because that’s what people who layer do. Pairs are ranked the way Parfumo’s members vote: bottles that share families, hold notes perfumers put together and are worn at the same time of day and year go together far more often than opposites. A pair that’s nearly one scent twice is marked down, and one that clashes says which notes fight. <b>Note by note</b> under a pair shows what its score is made of.' },
      { name: 'What does “3.0×” beside a note mean?', text: 'How often perfumers put the two notes together, against how often they’d meet by chance. Saffron at 3.0× with oud means three times as many perfumes have both as you’d expect from how common each is; at 1× they meet as often as chance would have it, and under 1× perfumers keep them apart. It’s counted over the notes of 137,000 perfumes, evened out for when each came out and who it’s sold to, so two notes that were only in fashion together don’t pass for friends.' },
      { name: 'Where does the notes library come from?', text: 'Its figures are counted from the notes of 137,000 perfumes on Fragrantica and how its members vote on them. What a note is, how it smells and how to layer it are written for Almanac. A note that goes by many names has one page: agarwood, Cambodian oud and Laotian oud are all under oud.' },
      { name: 'Where do the numbers come from?', text: 'Seasons, day and night, accords, notes and ratings are Fragrantica members’ votes. How long a bottle lasts and projects, what it’s worn for and what it layers with also draw on Parfumo’s. The forecast is Open-Meteo’s.' },
    ],
  },
];

const itemHTML = ({ name, href, text }) => `<li class="guide-item">
      <h3>${href ? `<a class="set-link" href="${href}">${name}</a>` : name}</h3>
      <p>${text}</p>
    </li>`;

// Each heading takes focus when the contents row jumps to it.
const sectionHTML = s => `<section class="guide-section" aria-labelledby="guide-${s.id}">
    <header class="guide-head">${icon[s.glyph] ?? ''}<div><h2 id="guide-${s.id}" tabindex="-1">${s.title}</h2><p>${s.lead}</p></div></header>
    <ul class="guide-items">${s.items.map(itemHTML).join('')}</ul>
  </section>`;

const tocHTML = sections => `<nav class="guide-toc" aria-label="In this guide">
    ${sections.map(s => `<button class="btn tertiary compact" data-action="guide-jump" data-value="${s.id}">${s.short ?? s.title}</button>`).join('')}
  </nav>`;

export const guideHTML = (sections = GUIDE) => `<div class="guide">
    <p class="guide-intro">A quick tour of Almanac: what each screen does and how to get the most from it. Tap a screen’s name to go there.</p>
    ${tocHTML(sections)}
    ${sections.map(sectionHTML).join('')}
  </div>`;

export const actions = {
  // To a section's heading, which takes focus so a screen reader reads on from there.
  'guide-jump'(el) {
    const heading = document.getElementById(`guide-${el.dataset.value}`);
    if (!heading) return;
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    heading.closest('.guide-section').scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    heading.focus({ preventScroll: true });
  },
};

export const guide = {
  id: 'guide',
  label: 'Guide',
  icon: 'journal',
  title: () => 'How Almanac works',
  heading: () => 'How Almanac works',
  render: () => guideHTML(),
};

// The footer's way in: drawn above the credits on every page but the guide.
export const guideLinkHTML = () => `<div class="foot-guide"><a class="btn secondary compact" href="#/guide">${icon.journal}How Almanac works</a></div>`;
