// Layering: which bottles in a collection pair well with a given one. Pure.
//
// Each bottle becomes a profile over accord families, from its accords
// (strength-weighted votes) and its notes (mapped to families by name, heart
// and base weighted over top since they last on skin, and each by how
// strongly voters smell it when the page has note votes). A pair scores on
// what the two have in common before what sets them apart (PART):
// - alike: the families both carry, the bridge that makes two bottles one
//   scent (near-duplicates add little and are marked down);
// - notes: how often perfumers put the notes of one with the notes of the
//   other, against chance (src/note-affinity.js, counted over the dataset's
//   137,000 pyramids by scripts/notes.mjs): saffron with oud three times as
//   often, coffee with chocolate five, lavender with peach less than half;
// - time and season: whether they're worn at the same time of day and of
//   year, since a blend is worn in one moment;
// - base: a skin scent (musks, Iso E Super, ambroxan) sits under anything;
// less any families that clash (aquatic + caramel).
// The weights are fitted on what Parfumo's members layer (data/layering.jsonl,
// 87 bottles' "Good to layer" lists, 1,497 entries of which the dataset has
// 1,454; scripts/fit-layering.mjs): a listed partner against the other
// lists' partners, and among the listed, the members' consensus. The first
// model (half a hand-made table of families that complement each other, a
// quarter bridge and a quarter one heavy bottle with one light) ranked a
// listed partner over an unlisted one 41% of the time, worse than a coin:
// members layer bottles that are alike in families, weight and season far
// more than opposites, and rate two sweet bottles together no lower. This one
// ranks them right 72% of the time, two points more than with that table in
// the notes' place, and agrees with the consensus (rho 0.12, from -0.01).
// Molecule 01 is in 53 of the 87 lists, which is what `base` is for.
// CLAUDE.md's Layering has the rest.
// Reasons name the actual notes behind the bridge, the two notes perfumers
// put together most (noteBonds) and what one bottle does to the other.
// Pairs Parfumo voters layer (`layeredWith`, from data/parfumo.jsonl, a dupe
// standing in for its original) score higher by the voters' consensus, less
// so the less the pair suits the weather (voters vouch for the pair, not for
// wearing it in a heat wave). That boost sits on top of the model, so it can
// break ties among pairs the model already rates perfect, and it doesn't
// count toward a partner's average.
// A partner that pairs with everything (a light citrus-woody) would top every
// list, so picks are scored against each partner's average pairing, like the
// engine's season "specialty".
// Given the weather, a blend that doesn't suit it is marked down: both
// bottles' season votes, and their average heaviness against what the weather
// calls for, so one heavy and one light bottle meet in the middle. A pair off
// for the weather lists after every pair that isn't; whether two bottles go
// together at all is asked of any weather (`fair`), so in the wrong weather
// a bottle still lists its own partners, each saying so.
// A note most of the collection shares (bergamot) doesn't count as a tie.
import { heaviness, accordNoun } from './accords.js';
import { targetSeasonWeights, seasonFit, targetHeaviness, isSticky, steadyShares, performanceLevel, SEASONS } from './engine.js';
import { styleScores } from './scent-styles.js';
import { spellNote } from './similar.js';
import { materialOf, materialById } from './note-names.js';
import { affinityIndex, affinityAt } from './note-affinity.js';

// First match wins, so specific names come before the words they contain
// ("orange blossom" before "orange", "bourbon vanilla" before "bourbon").
// A note that sits between families lists more than one, main family first;
// the rest count half as much (labdanum is a resin and the base of amber).
const NOTE_FAMILIES = [
  [/maltol/, 'sweet', 'caramel'],
  [/tonka/, 'vanilla', 'almond'],
  [/benzoin/, 'vanilla', 'balsamic'],
  [/vanill/, 'vanilla'],
  [/civet|castoreum|animalic|indol/, 'animalic'],
  [/\boud|aoud|agarwood|kyara/, 'oud', 'woody'],
  [/praline/, 'caramel', 'nutty'],
  [/caramel|toffee|butterscotch|dulce/, 'caramel'],
  [/sugar cane/, 'sweet', 'green'],
  [/meringue|sugar|syrup|waffle|marshmallow|candy|biscuit|cookie|cake|pastry/, 'sweet'],
  [/honey(?!suckle|dew)|beeswax/, 'honey'],
  [/cacao|cocoa|chocolate|coffee|espresso/, 'cacao'],
  [/almond milk/, 'almond', 'lactonic'],
  [/almond|marzipan|cherry pit/, 'almond'],
  [/coconut milk|coconut cream/, 'coconut', 'lactonic'],
  [/coconut(?! water)/, 'coconut'],
  [/hazelnut|pistachio|peanut|sesame|chestnut|walnut|\bnuts?\b/, 'nutty'],
  [/milk|cream|\brice|(?<!iris |orris )butter(?!fly|cup)|lacton|yogurt|cheese/, 'lactonic'],
  [/tobacco/, 'tobacco'],
  [/whisk|bourbon(?! geranium| vetiver| pepper| rose)|\brum\b|cognac|brandy|liquor|wine|champagne|prosecco|calvados|beer/, 'whiskey'],
  [/leather|suede|birch/, 'leather'],
  [/labdanum|cistus/, 'balsamic', 'amber'],
  [/elemi/, 'balsamic', 'fresh spicy'],
  [/incense|olibanum|frankincense|myrrh|styrax|opoponax|palo santo|resin|copal|balsam|tolu|\bperu\b/, 'balsamic'],
  [/ambrox|ambergris|cetalox/, 'amber', 'woody', 'musky'],
  [/amberwood|moxalone/, 'amber', 'woody'],
  [/amber/, 'amber'],
  [/saffron/, 'warm spicy', 'leather'],
  [/immortelle/, 'warm spicy', 'honey'],
  [/oriental/, 'warm spicy', 'amber'],
  [/cinnam|clove|nutmeg|cumin|anise|licorice|liquorice|allspice|spicy notes|curry/, 'warm spicy'],
  [/mint/, 'herbal', 'fresh'],
  [/pink pepper|baie rose|rose pepper/, 'fresh spicy', 'fruity'],
  [/cardamom/, 'fresh spicy', 'aromatic'],
  [/ginger(?! flower)/, 'fresh spicy', 'citrus'],
  [/pepper|coriander|timur|juniper/, 'fresh spicy'],
  [/lavender|lavandin/, 'lavender', 'aromatic'],
  [/iris|orris/, 'iris', 'powdery'],
  [/violet lea/, 'green', 'aquatic'],
  [/violet/, 'violet', 'powdery'],
  [/neroli/, 'white floral', 'citrus'],
  [/jasmin|tuberose|orange blossom|orange flower|ylang|gardenia|frangipani|plumeria|honeysuckle|hedione|white flower|ginger flower|magnolia|lily/, 'white floral'],
  [/geranium/, 'rose', 'herbal'],
  [/\brose(?!mary|wood|bay|lle\b|root)/, 'rose'],
  [/heliotrope/, 'floral', 'powdery', 'almond'],
  [/peony|lilac|cyclamen|lotus|freesia|osmanthus|mimosa|flower|floral|blossom|petal/, 'floral'],
  [/white musk/, 'musky', 'powdery'],
  [/cashmeran/, 'musky', 'woody'],
  [/musk|ambrett|galaxolide|habanolide/, 'musky'],
  [/(?<!gun)powder|(?<!cinnam)aldehyde/, 'powdery'],
  [/mango|pineapple|passion|papaya|guava|lychee|litchi|banana|coconut water/, 'tropical'],
  [/grapefruit|bergamot|lemon|lime(?!stone)|orange|mandarin|tangerine|clementine|yuzu|pomelo|petitgrain|citrus|verbena|citron|litsea/, 'citrus'],
  [/fig lea|fig tree/, 'green'],
  [/\bfig/, 'fruity', 'lactonic'],
  [/pear(?!l)|apple|peach|plum|berry|berries|buckthorn|currant|cherry|apricot|grape|melon|quince|pomegranate|rhubarb/, 'fruity'],
  [/mung bean|\begg|salted|savory|soy|umami/, 'savory'],
  [/\bsea|marine|aquatic|salt|water(?!cress)|calone|algae/, 'aquatic'],
  [/ozon|steam|\bairy?\b|metallic|mineral/, 'ozonic'],
  [/green tea|matcha/, 'tea', 'green'],
  [/\btea\b|oolong|rooibos|\bchai\b|\bmate\b/, 'tea'],
  [/sage|clary/, 'herbal', 'aromatic'],
  [/basil|thyme|rosemary|artemisia|wormwood|herb|tarragon|bay leaf/, 'herbal'],
  [/moss/, 'mossy'],
  [/patchouli|vetiver/, 'earthy', 'woody'],
  [/mushroom|earth|\bdust|soil|truffle|beet/, 'earthy'],
  [/akigalawood/, 'woody', 'fresh spicy'],
  [/cashmere wood/, 'woody', 'musky'],
  [/sandal/, 'woody', 'lactonic'],
  [/guaiac/, 'woody', 'balsamic'],
  [/cedar|wood|oak|hinoki|sequoia|cypress|pine|cashmere|teak|ebony/, 'woody'],
  [/green|grass|leaf|leaves|galbanum|stem|tomato|ivy/, 'green'],
  [/paper|\bink\b|pencil/, 'paper'],
  // Notes the rules above miss, most of them common in the suggestion pool.
  // They come last so they never take a note from a rule above ("Vanilla
  // Orchid" stays vanilla, "Birch Smoke" leather); misspellings Fragrantica
  // lists as notes of their own (Myrhh, Vanila) read as the note.
  [/coumarin/, 'vanilla', 'almond'],
  [/vanila/, 'vanilla'],
  [/evernyl/, 'mossy'],
  [/ambrofix/, 'amber', 'woody', 'musky'],
  [/iso e super/, 'woody', 'musky'],
  [/myrhh|mastic|lentisque/, 'balsamic'],
  [/smok|gunpowder/, 'balsamic'],
  [/\bspices?\b|caraway|pimento|cassia|paprika|turmeric/, 'warm spicy'],
  [/cardamon/, 'fresh spicy', 'aromatic'],
  [/carnation/, 'floral', 'warm spicy'],
  [/hyacinth|hiacynth/, 'floral', 'green'],
  [/marigold|tagete/, 'floral', 'green'],
  [/hibiscus/, 'floral', 'fruity'],
  [/hawthorn/, 'floral', 'almond'],
  [/champaca|pitt?osporum/, 'white floral'],
  [/solar/, 'white floral', 'aquatic'],
  [/pelargonium/, 'rose', 'herbal'],
  [/orchid|narcissus|jonquil|wisteria|sweet pea|mignonette|acacia|locust/, 'floral'],
  [/dried fruit|\bdates?\b|prune|raisin/, 'fruity', 'sweet'],
  [/tropical fruit|exotic fruit|pitahaya|dragon ?fruit|carambola|star fruit/, 'tropical'],
  [/kumquat/, 'citrus'],
  [/fruit|cassis|nectarine|kiwi|mirabelle|rhuburb/, 'fruity'],
  [/sweet notes|popcorn|macaron|sorbet|cola\b/, 'sweet'],
  [/maple/, 'caramel'],
  [/fior di latte/, 'lactonic'],
  [/cappuccino|latte\b/, 'cacao', 'lactonic'],
  [/wheat|cereal|\boats?\b/, 'nutty'],
  [/\bgin\b|vodka|absinth|amaretto/, 'whiskey'],
  [/vetyver/, 'earthy', 'woody'],
  [/cypriol|nagarmotha|cyperus/, 'woody', 'earthy'],
  [/papyrus/, 'woody', 'green'],
  [/\bfir\b|amyris|mahogany/, 'woody'],
  [/angelica/, 'herbal', 'musky'],
  [/chamomile|camomile/, 'herbal', 'honey'],
  [/davana/, 'fruity', 'herbal'],
  [/eucalyptus|myrtle/, 'herbal', 'fresh'],
  [/fennel|laurel/, 'herbal'],
  [/\bhay\b/, 'green', 'vanilla'],
  [/bamboo|fern\b|cucumber|aloe|bulrush|reed\b|cannabis|hemp/, 'green'],
  [/carrot/, 'earthy'],
  [/animal/, 'animalic'],
  [/snowdrop/, 'floral', 'green'],
  [/frosting|\bicing\b/, 'sweet'],
  [/\bice\b|\bfrozen\b|\bfrost\b|\bsnow\b/, 'fresh', 'ozonic'],
  [/\brain\b|petrichor|flint/, 'ozonic', 'aquatic'],
  [/\bsand\b/, 'aquatic'],
  // The pool's leftovers (November 2026), each to its nearest family, with
  // names Fragrantica spells its own way (Acácia, Marshamallow, Cinammon):
  // they take the pool's strongest-8 note slots with none from 1,010 of
  // 68,743 (1.5%) to about 150. Plastic, varnish and the like stay unmapped
  // rather than guessed.
  [/tabacco|cigar/, 'tobacco'],
  [/br[uû]l[eé]e/, 'caramel', 'lactonic'],
  [/cr[eè]me|custard|pann?a ?cotta|panacotta|kulfi/, 'lactonic', 'sweet'],
  [/tiramisu|mocha/, 'cacao', 'lactonic'],
  [/marron/, 'nutty', 'sweet'],
  [/bubble ?gum|jelly ?bean|marsh?a?mallow|nougat|lou?kh?oum|lokum|glac[eé]|gourmand|agave nectar/, 'sweet'],
  [/madeleine|croissant|panettone/, 'sweet', 'lactonic'],
  [/pumpkin/, 'sweet', 'warm spicy'],
  [/red beans?|azuki|adzuki/, 'sweet', 'nutty'],
  [/molasses/, 'caramel'],
  [/grains? of paradise/, 'fresh spicy'],
  [/macadamia|cashew|candlenut|nutty|argan|\bmalt\b|barley|\bbran\b|\bbread\b|flour|\bgrains?\b/, 'nutty'],
  [/pi[ñn]a colada/, 'coconut', 'tropical'],
  [/tequila|\bsake\b|cacha[cç]a|martini|margarita|aperol|campari|cura[cç]ao|limoncello|bellini|mojito|\bpunch\b/, 'whiskey'],
  [/massoia/, 'coconut', 'lactonic'],
  [/mono[iï]|suntan/, 'coconut', 'white floral'],
  [/stephanotis|datura|tiar[eé]|cereus|longoza/, 'white floral'],
  [/pomarose/, 'rose', 'fruity'],
  [/palmarosa|rosyfolia/, 'rose', 'green'],
  [/\bbroom\b|heather/, 'floral', 'honey'],
  [/ac[aá]cia|salicylate|mahonial|poppy|tulip|camell?ia|chrysanthemum|hortensia|hydrangea|daisy|dahlia|amaryllis|strelitzia|bluebell|pansy/, 'floral'],
  [/gladiol|bougainvill|rhododendron|lantana|nasturtium|boronia|rangoon creeper|mirabilis|belladonna|oleander|soapwort/, 'floral'],
  // Named like the musks, skin, fabrics and candles below without being one
  // (Horse skin is a hide, Bushman Candle a resinous plant, Tuberolide a
  // creamy lactone).
  [/horse skin/, 'leather', 'animalic'],
  [/corn silk/, 'green'],
  [/bushman/, 'balsamic'],
  [/tuberolide/, 'white floral', 'lactonic'],
  [/olide\b|cosmone|muscenone|\bskin\b/, 'musky'],
  [/\bsilk\b|velvet|linen|cotton|fabric|soap/, 'musky', 'powdery'],
  [/talc|lipstick|\bcandle\b|porcelain/, 'powdery'],
  [/hyrax|hyraceum|\bfur\b|costus/, 'animalic', 'musky'],
  [/orcanox|ambrarome|ambrocenide|ambrostar|sclarene/, 'amber', 'woody', 'musky'],
  [/opium|mystikal/, 'amber', 'balsamic'],
  [/copa[ií]ba|copahu|\bbalm\b|breu|kyphi|bakh?oor/, 'balsamic'],
  [/\bash\b|\bfire\b|\bcoal\b|burnt|\bpeat\b|\blava\b/, 'balsamic', 'woody'],
  [/\bcade\b|rubber|asphalt|vinyl|gasoline|\bdaim\b/, 'leather'],
  [/spruce|hemlock|tsuga|thuja|\bbark\b|\bcork\b|sycamore|palm tree|javanol|lorenox|timbersilk/, 'woody'],
  [/cinam|\bmace\b|toscanol/, 'warm spicy'],
  [/safraleine/, 'warm spicy', 'leather'],
  [/fenugreek/, 'warm spicy', 'caramel'],
  [/\bbay\b/, 'warm spicy', 'herbal'],
  [/galang|wasabi/, 'fresh spicy', 'citrus'],
  [/shiso|oregano|marjoram|hyssop|nettle|buchu|celery|pataqueira|camphor/, 'herbal', 'green'],
  [/aromatic/, 'aromatic'],
  [/chypre/, 'mossy', 'citrus'],
  [/tangelo|bigarade|chinotto|mandora|marmalade|vervain/, 'citrus'],
  [/tamarind|persimmon|grenadine|sapodilla|pitanga|nectar|\belder/, 'fruity'],
  [/caviar|asafo?etida|\bmeat\b|caper/, 'savory'],
  [/iodine|starfish|calypsone|\bdew\b/, 'aquatic'],
  [/blood|graphite/, 'ozonic'],
  [/stone|pebble|concrete/, 'ozonic', 'earthy'],
  [/\bclay\b|gentian|calamus|priprioca/, 'earthy', 'green'],
  [/maninka/, 'tropical'],
  [/sprinkles/, 'sweet'],
  [/primrose|periwinkle/, 'floral'],
  [/watercress|ginkgo/, 'green'],
  [/ishpink/, 'warm spicy'],
  [/\bhair\b/, 'animalic'],
  [/cactus|agave|\bpeas?\b|olive|\bvines?\b|\bflax\b|\bcoca\b|pandan|tatami|holly\b|dandelion/, 'green'],
];
const SECONDARY_SHARE = 0.5;
// Accords that layer like a family the rules already cover.
const FAMILY_ALIAS = {
  chocolate: 'cacao', coffee: 'cacao', cinnamon: 'warm spicy', patchouli: 'earthy', smoky: 'balsamic', rum: 'whiskey',
  cherry: 'fruity', tuberose: 'white floral', 'yellow floral': 'white floral', marine: 'aquatic', salty: 'aquatic',
  metallic: 'ozonic', aldehydic: 'powdery', soapy: 'musky',
  // Accords only bottles outside data/ carry (searched from the Fragrantica dataset).
  alcohol: 'whiskey', wine: 'whiskey', vodka: 'whiskey', Champagne: 'whiskey', beeswax: 'honey', gourmand: 'sweet',
  'coca-cola': 'sweet', conifer: 'woody', mineral: 'ozonic', sand: 'aquatic', anis: 'herbal', cannabis: 'green',
  bitter: 'green', camphor: 'herbal', sour: 'citrus',
};

// Families that work together (+) or fight (−), symmetric.
const PAIRS = [
  ['vanilla', 'woody', 0.9], ['vanilla', 'tobacco', 1], ['vanilla', 'lavender', 0.9],
  ['vanilla', 'fresh spicy', 0.7], ['vanilla', 'citrus', 0.6], ['vanilla', 'fruity', 0.7],
  ['vanilla', 'warm spicy', 0.7], ['vanilla', 'rose', 0.5], ['vanilla', 'oud', 0.7], ['vanilla', 'leather', 0.5],
  ['vanilla', 'musky', 0.5], ['vanilla', 'coconut', 0.6], ['vanilla', 'tropical', 0.5], ['vanilla', 'cacao', 0.7],
  ['vanilla', 'almond', 0.6], ['vanilla', 'nutty', 0.5], ['vanilla', 'whiskey', 0.7], ['vanilla', 'iris', 0.5],
  ['vanilla', 'powdery', 0.4], ['vanilla', 'amber', 0.5], ['vanilla', 'earthy', 0.5], ['vanilla', 'balsamic', 0.5],
  ['vanilla', 'lactonic', 0.6], ['vanilla', 'aromatic', 0.7], ['vanilla', 'white floral', 0.7],
  ['vanilla', 'floral', 0.5], ['vanilla', 'herbal', 0.5], ['vanilla', 'honey', 0.5], ['vanilla', 'fresh', 0.4],
  ['vanilla', 'green', 0.3], ['vanilla', 'mossy', 0.3], ['vanilla', 'sweet', 0], ['vanilla', 'savory', 0.6],
  ['vanilla', 'animalic', 0.5], ['vanilla', 'caramel', 0],
  ['sweet', 'woody', 0.6], ['sweet', 'citrus', 0.6], ['sweet', 'fresh spicy', 0.5], ['sweet', 'savory', 0.7],
  ['sweet', 'musky', 0.4], ['sweet', 'earthy', 0.5], ['sweet', 'herbal', 0.4], ['sweet', 'fruity', 0.3],
  ['sweet', 'warm spicy', 0.6], ['sweet', 'aromatic', 0.4], ['sweet', 'white floral', 0.4],
  ['sweet', 'balsamic', 0.4], ['sweet', 'lavender', 0.5], ['sweet', 'rose', 0.4], ['sweet', 'coconut', 0.4],
  ['sweet', 'lactonic', 0.3], ['sweet', 'iris', 0.3], ['sweet', 'oud', 0.4], ['sweet', 'tropical', 0.3],
  ['sweet', 'mossy', 0.2], ['sweet', 'honey', 0], ['sweet', 'powdery', 0.3], ['sweet', 'floral', 0.3],
  ['sweet', 'fresh', 0.3], ['sweet', 'amber', 0.2], ['sweet', 'green', 0.2],
  ['caramel', 'woody', 0.7], ['caramel', 'savory', 0.9], ['caramel', 'tobacco', 0.8], ['caramel', 'citrus', 0.4],
  ['caramel', 'whiskey', 0.8], ['caramel', 'nutty', 0.7], ['caramel', 'fruity', 0.4], ['caramel', 'lactonic', 0.5],
  ['honey', 'tobacco', 0.9], ['honey', 'white floral', 0.6], ['honey', 'woody', 0.6], ['honey', 'floral', 0.5],
  ['honey', 'leather', 0.5], ['honey', 'powdery', 0.3],
  ['cacao', 'fruity', 0.7], ['cacao', 'rose', 0.5], ['cacao', 'woody', 0.6], ['cacao', 'warm spicy', 0.6],
  ['cacao', 'earthy', 0.7], ['cacao', 'citrus', 0.5],
  ['almond', 'fruity', 0.6], ['almond', 'woody', 0.5], ['almond', 'lactonic', 0.5], ['almond', 'floral', 0.4],
  ['nutty', 'woody', 0.5], ['nutty', 'lactonic', 0.4],
  ['lactonic', 'fruity', 0.7], ['lactonic', 'tropical', 0.7], ['lactonic', 'woody', 0.5],
  ['lactonic', 'white floral', 0.5], ['lactonic', 'amber', 0.4], ['lactonic', 'musky', 0.5],
  ['lactonic', 'powdery', 0.5], ['lactonic', 'warm spicy', 0.4],
  ['coconut', 'tropical', 0.9], ['coconut', 'white floral', 0.8], ['coconut', 'aquatic', 0.5],
  ['coconut', 'lactonic', 0.5], ['coconut', 'woody', 0.5], ['coconut', 'amber', 0.4], ['coconut', 'musky', 0.5],
  ['coconut', 'powdery', 0.3], ['coconut', 'fresh spicy', 0.2], ['coconut', 'warm spicy', 0.3],
  ['tropical', 'woody', 0.4], ['tropical', 'amber', 0.3], ['tropical', 'white floral', 0.7],
  ['tropical', 'musky', 0.5], ['tropical', 'citrus', 0.5],
  ['fruity', 'musky', 0.7], ['fruity', 'woody', 0.6], ['fruity', 'floral', 0.6], ['fruity', 'rose', 0.7],
  ['fruity', 'powdery', 0.4], ['fruity', 'earthy', 0.5], ['fruity', 'amber', 0.4], ['fruity', 'citrus', 0.5],
  ['fruity', 'warm spicy', 0.5], ['fruity', 'white floral', 0.5], ['fruity', 'fresh spicy', 0.4],
  ['fruity', 'green', 0.5], ['fruity', 'fresh', 0.4], ['fruity', 'herbal', 0.3], ['fruity', 'lavender', 0.2],
  ['fruity', 'coconut', 0.5], ['fruity', 'aromatic', 0.4], ['fruity', 'balsamic', 0.4],
  ['rose', 'oud', 1], ['rose', 'amber', 0.7], ['rose', 'woody', 0.6], ['rose', 'citrus', 0.5],
  ['rose', 'musky', 0.6], ['rose', 'powdery', 0.5], ['rose', 'leather', 0.6], ['rose', 'earthy', 0.7],
  ['rose', 'warm spicy', 0.6],
  ['oud', 'amber', 0.7], ['oud', 'leather', 0.6], ['oud', 'balsamic', 0.6], ['oud', 'warm spicy', 0.5],
  ['oud', 'woody', 0.6],
  ['citrus', 'woody', 0.8], ['citrus', 'aromatic', 0.7], ['citrus', 'fresh spicy', 0.7], ['citrus', 'musky', 0.6],
  ['citrus', 'amber', 0.6], ['citrus', 'white floral', 0.6], ['citrus', 'green', 0.5], ['citrus', 'herbal', 0.5],
  ['citrus', 'earthy', 0.4], ['citrus', 'mossy', 0.6], ['citrus', 'warm spicy', 0.6], ['citrus', 'balsamic', 0.6],
  ['citrus', 'lavender', 0.6], ['citrus', 'floral', 0.5], ['citrus', 'iris', 0.5], ['citrus', 'honey', 0.4],
  ['citrus', 'oud', 0.4], ['citrus', 'almond', 0.4], ['citrus', 'savory', 0.3], ['citrus', 'leather', 0.3],
  ['citrus', 'powdery', 0.4], ['citrus', 'fresh', 0.4], ['citrus', 'coconut', 0.4], ['citrus', 'lactonic', 0.3],
  ['aquatic', 'woody', 0.7], ['aquatic', 'citrus', 0.5], ['aquatic', 'aromatic', 0.6], ['aquatic', 'musky', 0.6],
  ['aquatic', 'amber', 0.5],
  ['ozonic', 'woody', 0.5], ['ozonic', 'citrus', 0.5],
  ['green', 'woody', 0.6], ['green', 'floral', 0.6], ['green', 'earthy', 0.6], ['green', 'white floral', 0.5],
  ['green', 'amber', 0.3], ['green', 'musky', 0.4], ['green', 'powdery', 0.3], ['green', 'warm spicy', 0.2],
  ['lavender', 'tobacco', 0.8], ['lavender', 'amber', 0.7], ['lavender', 'woody', 0.6], ['lavender', 'musky', 0.5],
  ['lavender', 'leather', 0.5], ['lavender', 'powdery', 0.4],
  ['aromatic', 'woody', 0.7], ['aromatic', 'amber', 0.6], ['aromatic', 'leather', 0.6],
  ['aromatic', 'fresh spicy', 0.5], ['aromatic', 'earthy', 0.6], ['aromatic', 'musky', 0.5],
  ['aromatic', 'warm spicy', 0.5], ['aromatic', 'balsamic', 0.5], ['aromatic', 'fresh', 0.5],
  ['aromatic', 'green', 0.5], ['aromatic', 'rose', 0.4], ['aromatic', 'lactonic', 0.2], ['aromatic', 'lavender', 0],
  ['aromatic', 'herbal', 0], ['aromatic', 'powdery', 0.4], ['aromatic', 'floral', 0.4],
  ['aromatic', 'white floral', 0.3],
  ['herbal', 'woody', 0.6], ['herbal', 'amber', 0.4], ['herbal', 'musky', 0.4], ['herbal', 'warm spicy', 0.3],
  ['herbal', 'powdery', 0.3], ['herbal', 'white floral', 0.3],
  ['fresh spicy', 'woody', 0.7], ['fresh spicy', 'amber', 0.7], ['fresh spicy', 'leather', 0.5],
  ['fresh spicy', 'earthy', 0.6], ['fresh spicy', 'balsamic', 0.6], ['fresh spicy', 'musky', 0.5],
  ['fresh spicy', 'white floral', 0.4], ['fresh spicy', 'lavender', 0.6], ['fresh spicy', 'rose', 0.6],
  ['fresh spicy', 'green', 0.5], ['fresh spicy', 'herbal', 0.5], ['fresh spicy', 'oud', 0.5],
  ['fresh spicy', 'mossy', 0.5], ['fresh spicy', 'aquatic', 0.5], ['fresh spicy', 'iris', 0.4],
  ['fresh spicy', 'honey', 0.3], ['fresh spicy', 'tropical', 0.3], ['fresh spicy', 'lactonic', 0.2],
  ['fresh spicy', 'floral', 0.4], ['fresh spicy', 'fresh', 0.4], ['fresh spicy', 'warm spicy', 0.3],
  ['fresh spicy', 'powdery', 0.3],
  ['warm spicy', 'amber', 0.8], ['warm spicy', 'woody', 0.7], ['warm spicy', 'tobacco', 0.7],
  ['warm spicy', 'balsamic', 0.6], ['warm spicy', 'white floral', 0.5], ['warm spicy', 'floral', 0.5],
  ['warm spicy', 'earthy', 0.5], ['warm spicy', 'musky', 0.4], ['warm spicy', 'lavender', 0.5],
  ['warm spicy', 'fresh', 0.3], ['warm spicy', 'honey', 0.6], ['warm spicy', 'mossy', 0.4],
  ['warm spicy', 'powdery', 0.4],
  ['soft spicy', 'woody', 0.6], ['soft spicy', 'floral', 0.5], ['soft spicy', 'amber', 0.5],
  ['tobacco', 'leather', 0.7], ['tobacco', 'woody', 0.7], ['tobacco', 'whiskey', 0.8], ['tobacco', 'amber', 0.6],
  ['whiskey', 'woody', 0.7], ['whiskey', 'amber', 0.6],
  ['leather', 'iris', 0.7], ['leather', 'woody', 0.6], ['leather', 'amber', 0.6],
  ['iris', 'powdery', 0.5], ['iris', 'woody', 0.6], ['iris', 'musky', 0.6], ['iris', 'violet', 0.6],
  ['iris', 'oud', 0.7],
  ['tea', 'vanilla', 0.8], ['tea', 'citrus', 0.7], ['tea', 'honey', 0.6], ['tea', 'white floral', 0.6],
  ['tea', 'lactonic', 0.5], ['tea', 'woody', 0.5], ['tea', 'fruity', 0.4],
  ['violet', 'powdery', 0.5], ['violet', 'woody', 0.5],
  ['powdery', 'musky', 0.6], ['powdery', 'woody', 0.4], ['powdery', 'amber', 0.5], ['powdery', 'white floral', 0.5],
  ['powdery', 'floral', 0.5], ['powdery', 'balsamic', 0.5], ['powdery', 'earthy', 0.4],
  ['musky', 'woody', 0.6], ['musky', 'floral', 0.7], ['musky', 'white floral', 0.6], ['musky', 'amber', 0.6],
  ['musky', 'fresh', 0.6], ['musky', 'earthy', 0.5], ['musky', 'balsamic', 0.5], ['musky', 'honey', 0.4],
  ['musky', 'mossy', 0.4],
  ['white floral', 'woody', 0.6], ['white floral', 'amber', 0.5], ['white floral', 'earthy', 0.5],
  ['white floral', 'balsamic', 0.5], ['white floral', 'fresh', 0.4], ['white floral', 'floral', 0],
  ['floral', 'fresh', 0.4], ['floral', 'woody', 0.6], ['floral', 'amber', 0.4], ['floral', 'earthy', 0.5],
  ['floral', 'balsamic', 0.4],
  ['amber', 'woody', 0.7], ['amber', 'balsamic', 0.6], ['amber', 'earthy', 0.6], ['amber', 'fresh', 0.6],
  ['amber', 'mossy', 0.7], ['amber', 'honey', 0.6], ['amber', 'iris', 0.5], ['amber', 'cacao', 0.6],
  ['amber', 'almond', 0.4], ['amber', 'savory', 0.4],
  ['balsamic', 'woody', 0.6], ['balsamic', 'earthy', 0.6], ['balsamic', 'fresh', 0.3],
  ['fresh', 'woody', 0.7], ['fresh', 'powdery', 0.3], ['fresh', 'earthy', 0.4],
  ['mossy', 'powdery', 0.4], ['mossy', 'woody', 0.6], ['mossy', 'floral', 0.5],
  ['animalic', 'woody', 0.5], ['animalic', 'floral', 0.6], ['animalic', 'rose', 0.6], ['animalic', 'amber', 0.6],
  ['animalic', 'white floral', 0.7],
  ['earthy', 'woody', 0.6],
  ['savory', 'woody', 0.4],
  ['paper', 'woody', 0.5], ['paper', 'musky', 0.5],
  ['terpenic', 'woody', 0.6], ['terpenic', 'citrus', 0.5],
  ['sweet', 'aquatic', -0.2], ['aquatic', 'caramel', -0.8], ['aquatic', 'cacao', -0.8], ['aquatic', 'honey', -0.6],
  ['aquatic', 'vanilla', -0.3], ['aquatic', 'oud', -0.6], ['aquatic', 'tobacco', -0.6],
  ['aquatic', 'animalic', -0.7], ['ozonic', 'caramel', -0.8], ['ozonic', 'honey', -0.6], ['ozonic', 'oud', -0.6],
  ['ozonic', 'cacao', -0.6], ['aquatic', 'warm spicy', -0.4], ['green', 'caramel', -0.5],
  ['lavender', 'tropical', -0.5], ['citrus', 'animalic', -0.4], ['tropical', 'leather', -0.6],
  ['tropical', 'oud', -0.5], ['tropical', 'tobacco', -0.5], ['coconut', 'leather', -0.5], ['coconut', 'oud', -0.5],
];
const COMPLEMENT = new Map();
for (const [a, b, v] of PAIRS) {
  COMPLEMENT.set(`${a}|${b}`, v);
  COMPLEMENT.set(`${b}|${a}`, v);
}

// The same, by family: COMPLEMENT_OF.get(a).get(b).
const COMPLEMENT_OF = new Map();
for (const [key, v] of COMPLEMENT) {
  const [a, b] = key.split('|');
  if (!COMPLEMENT_OF.has(a)) COMPLEMENT_OF.set(a, new Map());
  COMPLEMENT_OF.get(a).set(b, v);
}

/** The pairing rule for two families, or undefined when the table has none. */
export const complementOf = (a, b) => COMPLEMENT.get(`${a}|${b}`);

// What the partner's family does to this bottle, for reason text.
const EFFECT = {
  woody: 'grounds', earthy: 'grounds', mossy: 'grounds', oud: 'deepens', leather: 'deepens', tobacco: 'deepens',
  amber: 'warms', balsamic: 'warms', 'warm spicy': 'spices up', 'soft spicy': 'spices up', whiskey: 'warms',
  citrus: 'brightens', fresh: 'brightens', green: 'freshens', aquatic: 'freshens', ozonic: 'freshens',
  herbal: 'freshens', aromatic: 'freshens', 'fresh spicy': 'sharpens', lavender: 'freshens', terpenic: 'sharpens',
  vanilla: 'rounds out', sweet: 'sweetens', caramel: 'sweetens', honey: 'sweetens', cacao: 'rounds out',
  almond: 'rounds out', nutty: 'rounds out', musky: 'softens', powdery: 'softens', iris: 'softens',
  lactonic: 'softens', coconut: 'softens', fruity: 'adds juice to', tropical: 'adds juice to',
  floral: 'adds petals to', rose: 'adds petals to', 'white floral': 'adds petals to', violet: 'adds petals to',
  animalic: 'adds skin to', savory: 'adds salt to', paper: 'dries out', tea: 'adds a dry edge to',
};
const SWEET = ['vanilla', 'sweet', 'caramel', 'honey', 'cacao', 'almond', 'nutty'];
// A bottle leans toward its strongest few families: "Both lean citrus" of
// Liquid Brun and Vintage Radio named a trace, 6% and 7%, seventh in each.
const LEANS = 3;
const LAYER_WEIGHT = { top: 0.6, mid: 1, base: 1.2, all: 1 };
// Fragrantica's note votes ("Main Notes According to Your Votes") scale each
// note by its votes over the bottle's average, within these bounds. A listed
// note nobody votes for (or votes down) sits at the floor.
const NOTE_VOTE_FLOOR = 0.25;
const NOTE_VOTE_CAP = 2;
const NOTES_SHARE = 0.4; // of a profile, the rest from accords
// How two bottles' notes count toward what goes with what: a note by its
// votes beside the bottle's strongest, from NOTE_LEAST for one nobody picks
// out, NOTE_UNVOTED where nobody voted at all, and a general one ("woody
// notes", "citrus") at GENERAL_NOTE of that. Two notes meet at ln of how many
// times as often as chance perfumers put them together (affinityAt), and one
// both bottles have at SAME_NOTE, as if they met four times as often
// (SAME_GENERAL for a general one).
const NOTE_LEAST = 0.25;
const NOTE_UNVOTED = 0.5;
const GENERAL_NOTE = 0.5;
const SAME_NOTE = 1.5;
const SAME_GENERAL = 0.5;
// The average over two notes swings further than over fifteen, so a short
// list counts by how many notes it comes to beside this many more: Jake's
// two ("Citrus", "Woods") made it a perfect match for anything that has them.
const NOTE_EVIDENCE = 2;
// The average over every pair of notes that reads as nothing in common, and
// the reach from there to all there is: from the 10th to about the 95th
// percentile of the bottles in Parfumo's lists, each with the rest
// (fit-layering.mjs --parts).
const AFFINITY_FLOOR = -0.06;
const AFFINITY_SPAN = 0.16;
// What each part of a pair's score counts (they add up to 1), fitted on
// Parfumo's lists (scripts/fit-layering.mjs --parts prints each part's own
// figures): notes alone ranks a listed partner over an unlisted one 70% of
// the time, alike and season 67%, time 65%; base 51%, but it goes with the
// members' consensus, mostly for Molecule 01. The notes took the place of
// `complement`, a hand-made table of families that work together (PAIRS),
// which ranked them at a coin's 50%: with it at a tenth and alike at half the
// model stood at 70.3%, now 72.4%, and the wardrobe's own voted pairs at 0.68,
// now 0.71. It agrees more with what it was never fitted on, too: the kind of
// scent Fragrantica members' summaries say a bottle layers with (0.57 to
// 0.60) and the partners they name outright (the 77th to the 84th percentile
// of a bottle's pairs, on average). The figures are flat to about a point
// for the notes anywhere from 0.2 to 0.4, so don't tune them finer than that.
export const PART = Object.freeze({ alike: 0.3, notes: 0.3, time: 0.2, season: 0.1, base: 0.1 });
// The shared share of two profiles (the sum of each family's smaller share)
// that reads as fully alike. Listed pairs share 0.40 on average, the rest 0.31.
const ALIKE_FULL = 0.6;
// How far apart two bottles' night shares, and their season shares (half the
// summed differences), sit before they read as worn at different times.
const TIME_APART = 0.35;
const SEASON_APART = 0.35;
// A skin scent by its style score (src/scent-styles.js: shown from 0.55,
// Molecule 01 0.94): counts from BASE_FROM, in full by BASE_FROM + BASE_SPAN.
const BASE_FROM = 0.4;
const BASE_SPAN = 0.5;
// The score a card shows the style from (STYLE_MIN there), which a reason names it from.
const SKIN_SHOWN = 0.55;
// Two bottles this alike by their profiles' cosine are one scent twice. The
// members' lists do name such pairs, a bottle and its flanker (3.0% of the
// listed, 0.3% of the rest, at the same consensus), as a way to wear more of
// one scent; here, asked what a second bottle adds, they come last (byPick).
const TOO_ALIKE = 0.85;
const TOO_ALIKE_COST = 0.15;
// The longer-lasting of two bottles of about one weight goes on first: a
// level of longevity counts this much heaviness.
const LASTS_FIRST = 0.2;
const MIN_SCORE = 0.4;
const GENERALIST_DAMPING = 1;
const GENERIC_NOTE = /notes?$|accord$|^(citruses|white flowers|flowers|spices|woods)$/;
// Blend fit: the engine's daily weights for season and weather, and the fit
// below which a pair loses points. Mild days keep every pair near or above it.
const BLEND_SEASON = 0.5;
const BLEND_WEATHER = 0.2;
const BLEND_OK = 0.7;
const BLEND_DAMPING = 1;
// Below this fit a pair is off for the weather: it says so ("Too rich for
// this heat") and sorts after every pair that isn't.
const BLEND_OFF = 0.58;
// A pair with full Parfumo consensus gains this much when it suits the
// weather (a fit of BLEND_OK or more), nothing at BLEND_FLOOR or below:
// voters vouch for the pair, not for wearing it in any weather.
const COMMUNITY_WEIGHT = 0.4;
const BLEND_FLOOR = 0.5;
// A note listed in more than this share of a collection's bottles (and in at
// least COMMON_NOTE_MIN of them) ties everything together, so it doesn't
// count as a bridge: bergamot is in 14 of the demo's 25.
const COMMON_NOTE_SHARE = 1 / 3;
const COMMON_NOTE_MIN = 4;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const family = name => FAMILY_ALIAS[name] ?? name;
const cleanNote = n => String(n).toLowerCase().replace(/\s+/g, ' ').trim();
// A note goes into a sentence in lower case ("shared vanilla"), all but the
// places and names in it: "Calabrian bergamot", "Earl Grey tea", "Iso E Super".
const PLACES = 'west indian|african|algerian|amalfi|amazon|american|arabian|argentinian|asian|assam|atlas|australian|brazilian|bulgarian|calabrian|california|californian|cambodian|canada|canadian|ceylon|chinese|colombian|columbian|cuban|damask|egyptian|florida|french|georgian|grasse|guatemalan|haitian|hawaiian|himalayan|hungarian|indian|indonesian|iran|irish|israeli|italian|japanese|java|kyoto|laotian|madagascar|malaysian|mexican|moroccan|mysore|nigerian|norwegian|palestinian|paraguay|peru|peruvian|romanian|russian|serbian|siam|siberian|sichuan|sicilian|singapore|somalian|spanish|tahitian|taif|texas|thai|thailand|trat|tunisian|turkey|turkish|tuscan|valencia|vietnamese|virginia|virginian';
const PROPER = new RegExp(`\\b(${PLACES}|baileys|casablanca|darjeeling|lapsang souchong|granny smith|williams|anjou|parma|earl grey|iso e super|coca-cola|may(?= rose))\\b`, 'g');
/**
 * A note's name as a sentence says it: lower case, spelled as English spells
 * it (spellNote: "vanilla" for Fragrantica's "Vanille", no trade marks, the
 * first of two names for one thing), its places and names kept ("Turkish rose").
 */
export const sayNote = note => spellNote(note).replace(PROPER, words => words.replace(/\b[a-z]/g, c => c.toUpperCase()));

// One material named twice in a list reads as two ("orange and mandarin
// orange", "tonka and tonka bean", "Atlas cedar and Virginia cedar"). Two
// said names are one material when one ends with the other, a word that only
// says its form aside (FORMS), or when they differ only in where it's from.
// Not when the longer one is a material of its own (pink pepper isn't
// pepper, nor a water lily a lily), nor on a word that carries another
// material's name (coconut milk isn't milk).
const FORMS = new Set(['bean', 'beans', 'pod', 'pods', 'extract', 'absolute', 'oil', 'essence', 'root', 'peel', 'zest', 'seed', 'seeds', 'petal', 'petals', 'sambac', 'resin']);
const ONE_WORD = { agarwood: 'oud', cedarwood: 'cedar', cocoa: 'cacao', litchi: 'lychee', orris: 'iris', frankincense: 'olibanum', cassis: 'blackcurrant' };
const CARRIERS = new Set(['milk', 'water', 'cream', 'butter', 'jam']);
const ITS_OWN = /\b(pink|orange|sichuan|chill?i|bell|sweet|spiked) pepper$|\b(water|ginger|arum|sand|calla) lily$|^juniper berr|^prickly pear$/;
const FROM = new Set([...PLACES.split('|'), 'west', 'bourbon', 'may']);
function material(said) {
  const words = said.toLowerCase().replace(/\s*\([^)]*\)/g, '').replace(/black currant/g, 'blackcurrant').split(/[^a-z0-9à-ÿ]+/).filter(Boolean).map(w => ONE_WORD[w] ?? w);
  let end = words.length;
  while (end > 1 && FORMS.has(words[end - 1])) end--;
  return words.slice(0, end);
}
/** Whether two notes, as said (sayNote), name one material: "white sandalwood" and "sandalwood", "tonka" and "tonka bean", "Bulgarian rose" and "Turkish rose". */
export function sameMaterial(x, y) {
  if (x === y) return true;
  const [short, long] = [material(x), material(y)].sort((a, b) => a.length - b.length);
  if (!short.length) return false;
  if (short.length === long.length && short.every((w, i) => w === long[i])) return true;
  if (ITS_OWN.test(x.toLowerCase()) || ITS_OWN.test(y.toLowerCase())) return false;
  const tail = long.slice(long.length - short.length);
  if (short.every((w, i) => w === tail[i])) return !(short.length === 1 && CARRIERS.has(short[0]));
  // The same last word, and everything before it only says where each is from.
  const from = words => words.length > 1 && words.slice(0, -1).every(w => FROM.has(w));
  return short.at(-1) === long.at(-1) && from(short) && from(long);
}

// [[family, share]] for a note, shares summing to 1; empty when no family fits.
export function noteFamilies(note) {
  const n = cleanNote(note);
  const [, ...families] = NOTE_FAMILIES.find(([re]) => re.test(n)) ?? [];
  const weights = families.map((_, i) => (i === 0 ? 1 : SECONDARY_SHARE));
  const total = weights.reduce((a, b) => a + b, 0);
  return families.map((f, i) => [f, weights[i] / total]);
}

export const noteFamily = note => noteFamilies(note)[0]?.[0] ?? null;

// { family: share } summing to 1, plus the notes behind each family.
// How strongly each listed note comes through, relative to the bottle's
// average note; 1 for every note when the record has no note votes.
function noteStrength(frag) {
  const votes = frag.noteVotes;
  const listed = [...new Set(Object.values(frag.notes ?? {}).flat())];
  if (!votes || !listed.length) return () => 1;
  const count = n => Math.max(0, votes[n] ?? 0);
  const mean = listed.reduce((sum, n) => sum + count(n), 0) / listed.length;
  return note => (mean ? clamp(count(note) / mean, NOTE_VOTE_FLOOR, NOTE_VOTE_CAP) : 1);
}

export function layerProfile(frag) {
  const acc = {}, fromNotes = {}, notesBy = {}, noteWeight = {}, faint = new Set();
  const strength = noteStrength(frag);
  let accTotal = 0, noteTotal = 0;
  for (const [a, s] of Object.entries(frag.accords)) {
    const f = family(a);
    acc[f] = (acc[f] ?? 0) + s;
    accTotal += s;
  }
  for (const [layer, list] of Object.entries(frag.notes ?? {})) {
    for (const note of list) {
      const w = (LAYER_WEIGHT[layer] ?? 1) * strength(note);
      const families = noteFamilies(note);
      // By the name as it's said, so "Vanille" in one bottle meets "Vanilla" in another.
      const said = spellNote(note);
      if (families.length) noteWeight[said] = Math.max(noteWeight[said] ?? 0, w);
      if (strength(note) <= NOTE_VOTE_FLOOR) faint.add(said);
      families.forEach(([f, share], i) => {
        fromNotes[f] = (fromNotes[f] ?? 0) + w * share;
        noteTotal += w * share;
        // For naming a family, a note it's the main family of comes first.
        (notesBy[f] ??= []).push({ note: cleanNote(note), w: i === 0 ? w : w * share });
      });
    }
  }
  const noteShare = noteTotal ? NOTES_SHARE : 0;
  const profile = {};
  for (const [f, s] of Object.entries(acc)) profile[f] = (1 - noteShare) * s / accTotal;
  for (const [f, s] of Object.entries(fromNotes)) profile[f] = (profile[f] ?? 0) + noteShare * s / noteTotal;
  // Named notes before generic ones ("sandalwood" over "woody notes"), then heart and base.
  const rank = x => x.w - (GENERIC_NOTE.test(x.note) ? 1 : 0);
  for (const list of Object.values(notesBy)) list.sort((a, b) => rank(b) - rank(a));
  // The accords' families alone, as shares: what a bottle reads as whichever
  // of its notes a record carries (a pool row keeps 8, its page's every one).
  const byAccord = {};
  for (const [f, s] of Object.entries(acc)) byAccord[f] = s / accTotal;
  return { profile, byAccord, notesBy, noteWeight, faint };
}

// A bottle's notes as materials ("Bourbon Vanilla" and "Vanilla Absolute"
// are one), each by how much of what's smelled it is: [{ id, name, general,
// at: its place in the affinity table, note: as the bottle lists it, tier:
// where it does (its `notes` key), votes: 0..1 of its strongest note's or
// null, w }], `w` summing to 1, strongest first.
function materialsOf(frag) {
  const votes = frag.noteVotes, top = votes ? Math.max(0, ...Object.values(votes)) : 0, found = new Map();
  for (const [tier, note] of Object.entries(frag.notes ?? {}).flatMap(([key, list]) => list.map(name => [key, name]))) {
    const m = materialOf(note);
    if (!m) continue;
    const share = top ? Math.max(0, votes[note] ?? 0) / top : null, had = found.get(m.id);
    if (!had || (share ?? 0) > (had.votes ?? 0)) found.set(m.id, { id: m.id, name: m.name, general: Boolean(m.general), at: affinityIndex(m.id), note, tier, votes: share });
  }
  const weigh = x => (x.votes === null ? NOTE_UNVOTED : NOTE_LEAST + (1 - NOTE_LEAST) * x.votes) * (x.general ? GENERAL_NOTE : 1);
  const list = [...found.values()].map(x => ({ ...x, w: weigh(x) }));
  const total = list.reduce((sum, x) => sum + x.w, 0);
  return list.map(x => ({ ...x, w: x.w / total })).sort((x, y) => y.w - x.w);
}
// How many notes a list comes to, each by its weight (four even ones are 4).
const noteCount = list => (list.length ? 1 / list.reduce((sum, x) => sum + x.w ** 2, 0) : 0);

/**
 * How two bottles' notes go together by what perfumers do: the average, over
 * every note of one with every note of the other, of ln(how many times as
 * often as chance they share a bottle), nearer 0 the fewer notes there are to
 * go by. About -0.06 for two with nothing in common to 0.1 for two that could
 * be one house's.
 */
export function noteAffinity(frag, other) {
  const [a, b] = [profileOf(frag).materials, profileOf(other).materials];
  let sum = 0;
  for (const x of a) {
    for (const y of b) sum += x.w * y.w * (x.id === y.id ? (x.general ? SAME_GENERAL : SAME_NOTE) : affinityAt(x.at, y.at));
  }
  const notes = Math.min(noteCount(a), noteCount(b));
  return sum * notes / (notes + NOTE_EVIDENCE);
}

// Two notes of one shelf (lemon with bergamot) say less about a pair than two
// from different ones (rum with coffee), and so do two that one of the bottles
// already holds by itself (the pair adds nothing there): each counts this much.
const SAME_GROUP = 0.5;
const HAS_BOTH = 0.5;
// From how many times chance a bond is worth saying as a reason, and how much
// of the two bottles it has to be.
const BOND_TIMES = 1.3;
const BOND_WEIGHT = 0.003;

/**
 * The notes behind a pair's `notes` part: the ones of `frag` and `other`
 * perfumers put together most (`meet`) and least (`rub`), each note once,
 * strongest first, `limit` at most of each: [{ mine, theirs: { id, name, note:
 * as the bottle lists it, tier: where it does }, times: how many times as
 * often as chance, weight }]. General notes ("woody notes") and a note both
 * have are left out. `from`: how many times chance two notes meet from, and
 * `under`: at how many they're kept apart (any more and any less, unless given).
 */
export function noteBonds(frag, other, limit = 3, { from = 1, under = 1 } = {}) {
  const all = [], [a, b] = [profileOf(frag).materials, profileOf(other).materials];
  const has = (list, id) => list.some(m => m.id === id);
  for (const x of a) {
    if (x.general || x.at < 0) continue;
    for (const y of b) {
      if (x.id === y.id || y.general || y.at < 0) continue;
      const lift = affinityAt(x.at, y.at);
      const telling = (materialById(x.id).group === materialById(y.id).group ? SAME_GROUP : 1) * (has(a, y.id) || has(b, x.id) ? HAS_BOTH : 1);
      all.push({ mine: x, theirs: y, times: Math.exp(lift), weight: x.w * y.w * lift * telling });
    }
  }
  const strongest = (list, sign) => {
    const used = new Set(), out = [];
    for (const bond of list.filter(b => sign * b.weight > 0).sort((p, q) => sign * (q.weight - p.weight))) {
      if (used.has(bond.mine.id) || used.has(bond.theirs.id)) continue;
      used.add(bond.mine.id).add(bond.theirs.id);
      const { id, name, note } = bond.mine, t = bond.theirs;
      out.push({ mine: { id, name, note, tier: bond.mine.tier }, theirs: { id: t.id, name: t.name, note: t.note, tier: t.tier }, times: bond.times, weight: bond.weight });
      if (out.length === limit) break;
    }
    return out;
  };
  return { meet: strongest(all.filter(bond => bond.times >= from), 1), rub: strongest(all.filter(bond => bond.times <= under), -1) };
}

// Laid side by side, two notes are said to go together from this many times
// chance, and to pull apart at this many or fewer.
const MEETS = 1.15;
const APART = 0.7;
/**
 * A pair note by note, for a page that lays the two side by side: `both`, the
 * notes each of them has, the ones most of what's smelled first ([{ id, name,
 * mine, theirs: as each lists it, { note, tier } }]), then noteBonds' `meet`
 * (`limit` at most) and `rub` (two at most), where perfumers clearly put two
 * together or keep them apart.
 */
export function noteByNote(frag, other, limit = 4) {
  const [a, b] = [profileOf(frag).materials, profileOf(other).materials];
  const both = a.flatMap(x => {
    const y = x.general ? null : b.find(m => m.id === x.id);
    return y ? [{ id: x.id, name: x.name, mine: { note: x.note, tier: x.tier }, theirs: { note: y.note, tier: y.tier }, w: Math.min(x.w, y.w) }] : [];
  }).sort((x, y) => y.w - x.w);
  const opts = { from: MEETS, under: APART };
  return { both, meet: noteBonds(frag, other, limit, opts).meet, rub: noteBonds(frag, other, 2, opts).rub };
}

const COUNT = ['', '', '', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** How often perfumers put two notes together beside chance, for a sentence: "1.6 times as often as chance", "twice …", "half …". */
export function oftenWords(times) {
  if (times < 0.4) return 'less than half as often as chance';
  if (times < 0.62) return 'half as often as chance';
  if (times < 0.95) return 'less often than chance';
  if (times < 1.15) return 'about as often as chance';
  if (times >= 2.75) return `${COUNT[Math.round(times)] ?? Math.round(times)} times as often as chance`;
  return Math.abs(times - 2) < 0.15 ? 'twice as often as chance' : `${times.toFixed(1)} times as often as chance`;
}

// Each bottle's profile, with what every pairing reads off it (and
// src/blend.js, which puts a pair into words): layerProfile's { profile,
// byAccord, notesBy, noteWeight, faint }, its `entries`, the few families it `leans`
// toward, its `sweet` share, its steadied `season` shares and `night` share,
// and how much of a `skin` scent it is. Kept per record.
const profiles = new WeakMap();
export const profileOf = frag => {
  if (!profiles.has(frag)) {
    const p = layerProfile(frag);
    const share = list => list.reduce((s, f) => s + (p.profile[f] ?? 0), 0);
    const entries = Object.entries(p.profile);
    const leans = new Set([...entries].sort((x, y) => y[1] - x[1]).slice(0, LEANS).map(([f]) => f));
    // A record without shares (none the app makes: a test's) reads as an all-rounder.
    const steady = steadyShares(frag), finite = (x, or) => (Number.isFinite(x) ? x : or);
    const season = Object.fromEntries(SEASONS.map(key => [key, finite(steady.season?.[key], 0.25)]));
    profiles.set(frag, { ...p, entries, leans, sweet: share(SWEET), season, night: finite(steady.dayNight?.night, 0.5), skin: styleScores(frag).skin ?? 0, materials: materialsOf(frag) });
  }
  return profiles.get(frag);
};

const cosine = (p, q) => {
  let dot = 0, np = 0, nq = 0;
  for (const f in p) {
    dot += p[f] * (q[f] ?? 0);
    np += p[f] ** 2;
    nq += (q[f] ?? 0) ** 2;
  }
  for (const f in q) if (!(f in p)) nq += q[f] ** 2;
  return np && nq ? dot / Math.sqrt(np * nq) : 0;
};

// A note from the bottle for this family, else the family as a noun ("airy notes").
const nameFor = (side, f) => (side.notesBy[f]?.[0] ? sayNote(side.notesBy[f][0].note) : accordNoun(f));
export const isPlural = noun => /(notes|[^sui]s)$/.test(noun);
// "grounds" -> "ground", "dries out" -> "dry out", for plural subjects.
export const pluralVerb = phrase => phrase.replace(/^(\w+?)(ies|s)\b/, (m, stem, end) => (end === 'ies' ? `${stem}y` : stem));

/**
 * How well the pair suits the conditions, 0..1, read the way the engine reads
 * one bottle. conditions: { feelsF, humidity, dewF?, date, lat }
 */
export function blendFit(frag, other, conditions) {
  const weights = targetSeasonWeights(conditions.feelsF, conditions.date, conditions.lat);
  const season = (seasonFit(frag, weights) + seasonFit(other, weights)) / 2;
  const h = (heaviness(frag.accords) + heaviness(other.accords)) / 2;
  const weather = 1 - Math.abs(h - targetHeaviness(conditions)) / 2;
  return (BLEND_SEASON * season + BLEND_WEATHER * weather) / (BLEND_SEASON + BLEND_WEATHER);
}

/**
 * Parfumo voters' backing for the pair, from either bottle's record, or null.
 * -> { consensus 0..100, via: [frag's side, other's side] when an original stood in }
 */
function communityPair(frag, other) {
  const find = (a, b) => a.layeredWith?.find(e => String(e.id) === String(b.id));
  const mine = find(frag, other);
  if (mine) return { consensus: mine.consensus, via: mine.via ?? null };
  const theirs = find(other, frag);
  return theirs ? { consensus: theirs.consensus, via: theirs.via ? [...theirs.via].reverse() : null } : null;
}

// The pair's score and what the reasons are drawn from, without the reasons.
function scorePair(frag, other, conditions) {
  const a = profileOf(frag), b = profileOf(other);

  // Every family pair across the two, weighted by both shares: the best one
  // is what one bottle does to the other, and the ones that fight cost points.
  let clash = 0, best = null, worst = null;
  for (const [fa, pa] of a.entries) {
    const rules = COMPLEMENT_OF.get(fa);
    if (!rules) continue;
    for (const [fb, pb] of b.entries) {
      if (fa === fb) continue;
      const c = pa * pb * (rules.get(fb) ?? 0);
      if (c < 0) clash -= c;
      if (c > 0 && (!best || c > best.c)) best = { c, fa, fb };
      if (c < 0 && (!worst || c < worst.c)) worst = { c, fa, fb };
    }
  }

  // Bridge: overlap in families.
  let bridge = 0;
  for (const [f, pa] of a.entries) bridge += Math.min(pa, b.profile[f] ?? 0);

  const similarity = cosine(a.profile, b.profile);
  const [ha, hb] = [heaviness(frag.accords), heaviness(other.accords)];
  let seasonGap = 0;
  for (const season of SEASONS) seasonGap += Math.abs(a.season[season] - b.season[season]);
  const timeGap = Math.abs(a.night - b.night);

  const parts = {
    alike: clamp(bridge / ALIKE_FULL, 0, 1),
    notes: clamp((noteAffinity(frag, other) - AFFINITY_FLOOR) / AFFINITY_SPAN, 0, 1),
    time: 1 - clamp(timeGap / TIME_APART, 0, 1),
    season: 1 - clamp(seasonGap / 2 / SEASON_APART, 0, 1),
    base: clamp((Math.max(a.skin, b.skin) - BASE_FROM) / BASE_SPAN, 0, 1),
  };
  const tooAlike = similarity > TOO_ALIKE;
  const bothSweet = a.sweet > 0.35 && b.sweet > 0.35;
  const fit = conditions ? blendFit(frag, other, conditions) : null;
  const offWeather = conditions ? BLEND_DAMPING * Math.max(0, BLEND_OK - fit) : 0;
  // `fair`: the pair in any weather, which says whether the two go together
  // at all; `model` takes off what this weather costs it.
  let fair = -Math.min(0.3, clash * 4) - (tooAlike ? TOO_ALIKE_COST : 0);
  for (const key in PART) fair += PART[key] * parts[key];
  return {
    a, b, model: clamp(fair - offWeather, 0, 1), fair: clamp(fair, 0, 1), parts, best, worst, bridge, clash, ha, hb, fit,
    timeGap, seasonGap: seasonGap / 2, tooAlike, bothSweet,
  };
}

// When a bottle is at home: the seasons that hold SEASON_HOME of its steadied
// votes or more (two at most; none when they're flat, an all-rounder), and
// day or night when it leans one way.
const SEASON_HOME = 0.3;
const SEASON_FLAT = 0.1;
const NIGHT_LEAN = [0.42, 0.58];
function homeOf(side) {
  const ranked = [...SEASONS].sort((x, y) => side.season[y] - side.season[x]);
  const flat = side.season[ranked[0]] - side.season[ranked[3]] < SEASON_FLAT;
  return {
    seasons: flat ? [] : ranked.slice(0, 2).filter(season => side.season[season] >= SEASON_HOME),
    time: side.night >= NIGHT_LEAN[1] ? 'night' : side.night <= NIGHT_LEAN[0] ? 'day' : null,
  };
}
// A year runs winter, spring, summer, fall, but a pair of seasons reads
// "fall and winter", never "winter and fall".
const seasonWords = seasons => (seasons.includes('fall') && seasons.includes('winter') ? 'fall and winter'
  : SEASONS.filter(season => seasons.includes(season)).join(' and '));

// What the two share of when they're worn ("Both wear best on fall and
// winter nights"), or what sets them apart there. With the weather given,
// the seasons are the weather reasons' to say.
function whenReason({ a, b, parts, timeGap, seasonGap }, conditions) {
  const [x, y] = [homeOf(a), homeOf(b)];
  if (timeGap >= TIME_APART) return { text: 'One is a day scent, the other a night one', tone: 'bad' };
  if (!conditions && seasonGap >= SEASON_APART) return { text: 'They peak in different seasons', tone: 'bad' };
  const seasons = conditions ? [] : x.seasons.filter(season => y.seasons.includes(season));
  const time = x.time && x.time === y.time && parts.time >= 0.5 ? x.time : null;
  if (seasons.length && parts.season >= 0.5) {
    return { text: `Both wear best ${time ? `on ${seasonWords(seasons)} ${time}s` : `in ${seasonWords(seasons)}`}`, tone: 'good' };
  }
  return time ? { text: time === 'night' ? 'Both night scents' : 'Both daytime scents', tone: 'good' } : null;
}

// What Parfumo's voters layered, said so the two bottles on screen are never
// mistaken for the two voted on: a dupe's votes are its original's ("their
// originals, Imagination and Musk Therapy" over Glorious Oud Royal Blanc +
// Essence de Blanc, which read as two bottles nobody had shown).
export function votesLine(frag, other, via) {
  if (!via) return 'Parfumo voters layer these two';
  const [mine, theirs] = via, own = mine !== frag.name, its = theirs !== other.name;
  if (own && its) return `Parfumo voters layer their originals, ${mine} and ${theirs}`;
  if (own) return `Parfumo voters layer ${other.name} with ${mine}, ${frag.name}’s original`;
  if (its) return `Parfumo voters layer ${frag.name} with ${theirs}, ${other.name}’s original`;
  return `Parfumo voters layer ${mine} with ${theirs}`;
}

/**
 * How well `other` layers with `frag`, for the weather when `conditions` are given.
 * `common`: notes too common in the collection to tie two bottles together.
 * -> { score 0..1, model: the score before Parfumo's votes, fair: the model's
 *      score in any weather (before what this weather costs the pair), parts:
 *      what the model made it from (PART's keys, each 0..1),
 *      community: { consensus, via, boost } or null, offWeather: true when the
 *      pair doesn't suit the weather, tooAlike: true for two that are nearly
 *      one scent twice (marked down, and said), first: the one to spray first,
 *      reasons: [{ text, tone, kind }], or null for a `bare` one: ranking a
 *      whole wardrobe's pairs needs none, and saying why is half the work }.
 * A reason's `kind` says what it speaks of: 'votes' (Parfumo's), 'bridge'
 * (what they share), 'notes' (a note of each that perfumers put together),
 * 'complement' (what one does to the other, which a page that describes the
 * blend says in its own words: src/blend.js), 'when', 'base', 'weather' or
 * 'caution'.
 */
export function layerPair(frag, other, conditions = null, { common = null, bare = false } = {}) {
  const scored = scorePair(frag, other, conditions);
  const { model, fair, parts, ha, hb, fit, tooAlike } = scored;
  const offWeather = conditions !== null && fit < BLEND_OFF;
  const voted = communityPair(frag, other);
  const weatherShare = conditions ? clamp((fit - BLEND_FLOOR) / (BLEND_OK - BLEND_FLOOR), 0, 1) : 1;
  const community = voted && { ...voted, boost: COMMUNITY_WEIGHT * voted.consensus / 100 * weatherShare };
  // The heavier one goes on first and the lighter sits on top; of two of
  // about one weight, the one that lasts longer.
  const weight = (f, h) => h + LASTS_FIRST * performanceLevel(f, 'longevity');
  const [wa, wb] = [weight(frag, ha), weight(other, hb)];
  const first = wa === wb ? (String(frag.id) <= String(other.id) ? frag : other) : wa > wb ? frag : other;
  const score = Math.min(1, model + (community?.boost ?? 0));
  const pair = { fragrance: other, score, model, fair, parts, community, offWeather, tooAlike, first };
  return { ...pair, reasons: bare ? null : reasonsOf(frag, other, scored, { conditions, common, community, isOff: offWeather }) };
}

// Why a pair goes together, or what holds it back (layerPair's `reasons`).
function reasonsOf(frag, other, scored, { conditions, common, community, isOff }) {
  const { a, b, parts, best, worst, bridge, clash, ha, hb, fit, tooAlike, bothSweet } = scored;
  // Shared notes, the ones both bottles carry most strongly first; a note
  // voters barely smell in either one doesn't tie them together.
  const shared = n => Math.min(a.noteWeight[n], b.noteWeight[n]);
  const sharedNotes = Object.keys(a.noteWeight)
    .filter(n => b.noteWeight[n] && !GENERIC_NOTE.test(n) && !a.faint.has(n) && !b.faint.has(n) && !common?.has(n))
    .sort((x, y) => shared(y) - shared(x));

  const reasons = [];
  const say = (kind, text, tone = 'good') => reasons.push({ text, tone, kind });
  if (community) say('votes', votesLine(frag, other, community.via));
  if (sharedNotes.length) {
    const named = sharedNotes.slice(0, 2).map(sayNote).join(' and ');
    say('bridge', `Shared ${named} ${sharedNotes.length === 1 ? 'ties' : 'tie'} them together`);
  } else if (bridge >= 0.15 && !tooAlike) {
    // The family both lean toward most, if they share one.
    const [f] = [...a.leans].filter(x => b.leans.has(x))
      .sort((x, y) => Math.min(a.profile[y], b.profile[y]) - Math.min(a.profile[x], b.profile[x]));
    if (f) say('bridge', `Both lean ${f}`);
  }
  const [bond] = noteBonds(frag, other, 1).meet;
  if (bond && bond.times >= BOND_TIMES && bond.weight >= BOND_WEIGHT) {
    // A note listed as "Agarwood (Oud)" goes by its material's name.
    const said = ({ name, note }) => (note.includes('(') ? name.toLowerCase() : sayNote(note));
    say('notes', `Perfumers put ${said(bond.mine)} with ${said(bond.theirs)} ${oftenWords(bond.times)}`);
  }
  if (best) {
    const subject = nameFor(b, best.fb), object = nameFor(a, best.fa);
    const effect = EFFECT[best.fb] ?? 'balances';
    say('complement', `${subject[0].toUpperCase()}${subject.slice(1)} ${isPlural(subject) ? pluralVerb(effect) : effect} the ${object}`);
  }
  if (Math.max(a.skin, b.skin) >= SKIN_SHOWN) {
    const skin = a.skin >= b.skin ? frag : other;
    say('base', `${skin.name} is a skin scent, an easy base for anything`);
  }
  const when = whenReason(scored, conditions);
  if (when?.tone === 'good') say('when', when.text);
  if (conditions) {
    const hot = conditions.feelsF >= 78, cold = conditions.feelsF <= 52;
    if (fit >= 0.85 && hot) say('weather', 'Light enough for the heat');
    if (fit >= 0.85 && cold) say('weather', 'Rich enough for the cold');
    if (isOff) {
      const sticky = isSticky(conditions);
      const text = (ha + hb) / 2 > targetHeaviness(conditions)
        ? (hot ? `Too rich for ${sticky ? 'sticky' : 'this'} heat` : 'Too rich for this weather')
        : (cold ? 'Too light for the cold' : 'Too light for this weather');
      say('weather', text, 'bad');
    }
  }
  if (when?.tone === 'bad') say('when', when.text, 'bad');
  if (tooAlike) say('caution', 'So alike it adds little', 'bad');
  if (bothSweet) say('caution', 'Both run sweet, so go light on one', 'bad');
  if (clash > 0.02) {
    // The two that fight most, by their own notes ("Sea notes fight the caramel").
    const subject = nameFor(b, worst.fb), object = nameFor(a, worst.fa);
    say('caution', `${subject[0].toUpperCase()}${subject.slice(1)} ${isPlural(subject) ? 'fight' : 'fights'} the ${object}`, 'bad');
  }
  return reasons;
}

// A pair's parts in a chart's words, heaviest first.
const PART_LABELS = [['alike', 'Alike in scent'], ['notes', 'Notes that go together'], ['time', 'Same time of day'], ['season', 'Same seasons'], ['base', 'A skin scent under it']];
// What moves a pair's score is said from this many points.
const POINTS_MIN = 2;

/**
 * What a pair's score is made of, as data for a page that shows its working:
 * { parts: [{ key, label, pct: how far the two fill it, weight: its share of
 *   the score }], heaviest first, the skin scent's only where one of the two
 *   is one,
 *   moved: [{ key, points: up or down, text }], what moved the score from
 *   there, from POINTS_MIN points: notes that clash, two nearly the same,
 *   this weather, Parfumo's votes, how easily the two pair in this collection
 *   (layerPicks' partner averages) and the occasion dressed for (`pull`,
 *   src/blend.js) }. The two account for the whole of it, to the rounding.
 * `pair` is layerPicks' or checkPair's; `occasion`, the one it was scored for.
 */
export function pairWhy(pair, { occasion = null } = {}) {
  const parts = PART_LABELS.filter(([key]) => key !== 'base' || pair.parts.base > 0)
    .map(([key, label]) => ({ key, label, pct: Math.round(pair.parts[key] * 100), weight: PART[key] }));
  const sum = PART_LABELS.reduce((total, [key]) => total + PART[key] * pair.parts[key], 0);
  const boost = pair.community?.boost ?? 0, pull = pair.pull ?? 0, moved = [];
  const say = (key, by, up, down = up) => {
    const points = Math.round(by * 100);
    if (Math.abs(points) >= POINTS_MIN) moved.push({ key, points, text: (points > 0 ? up : down)(`${Math.abs(points)} points`) });
  };
  const alike = pair.tooAlike ? Math.min(TOO_ALIKE_COST, sum - pair.fair) : 0;
  say('clash', pair.fair - sum + alike, n => `Notes that pull against each other take ${n} off.`);
  say('alike', -alike, n => `Being nearly one scent twice takes ${n} off.`);
  say('weather', pair.model - pair.fair, n => `This weather takes ${n} off.`);
  say('votes', boost, n => `Parfumo’s votes add ${n}.`);
  say('ease', pair.rank - pull - boost - pair.model, n => `They go with few of your other bottles, so this pair counts for ${n} more.`,
    n => `They go with most of your bottles anyway, so this pair counts for ${n} less.`);
  if (occasion) say('occasion', pull, n => `For ${occasion.phrase} it gains ${n}.`, n => `For ${occasion.phrase} it loses ${n}.`);
  return { parts, moved };
}

// Notes listed in so many of the collection's bottles that sharing one says
// little (COMMON_NOTE_SHARE).
export function commonNotes(collection) {
  const counts = new Map();
  for (const f of collection) {
    for (const n of new Set(Object.values(f.notes ?? {}).flat().map(spellNote))) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, c]) => c >= COMMON_NOTE_MIN && c > COMMON_NOTE_SHARE * collection.length).map(([n]) => n));
}

// The model's score (before Parfumo's votes; scores are symmetric) for every
// pair in the last collection asked about, and each bottle's sum over the
// rest. The bottle page passes the collection without the open bottle, so
// each open asks about a different list: any list within the kept one reads
// its averages off these in O(n) instead of redoing the n² pass. A record
// counts as kept while its id, accords and notes are (applySkin's copies
// with your stars pair as before).
let pairsFor = { records: [], at: new Map(), scores: new Float64Array(0), sums: new Float64Array(0) };
// The n² pass, a row at a time (warmPairing pauses between rows).
function* pairRows(records) {
  const n = records.length, scores = new Float64Array(n * n), sums = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const { model } = scorePair(records[i], records[j], null);
      scores[i * n + j] = scores[j * n + i] = model;
      sums[i] += model;
      sums[j] += model;
    }
    yield i;
  }
  return { records, at: new Map(records.map((f, i) => [f.id, i])), scores, sums };
}
function pairScores(records) {
  const rows = pairRows(records);
  let step;
  while (!(step = rows.next()).done);
  return step.value;
}

const sameScent = (a, b) => a === b || (a.id === b.id && a.accords === b.accords && a.notes === b.notes && a.noteVotes === b.noteVotes);
// Positions of `collection`'s records among the kept ones, or null when one isn't kept.
function keptAt(collection) {
  const at = collection.map(f => pairsFor.at.get(f.id));
  return at.every((i, k) => i !== undefined && sameScent(pairsFor.records[i], collection[k])) ? at : null;
}
// keptAt, or null too when they're under three in four of the kept: worth a fresh pass.
const keptFor = collection => (collection.length < 0.75 * pairsFor.records.length ? null : keptAt(collection));
// The pass's list: the collection, and `frag` when it isn't in it.
const passFor = (collection, frag) => (frag && !collection.some(f => f.id === frag.id) ? [...collection, frag] : [...collection]);

/** Whether pairingMeans(collection) answers from the kept pairs, without the n² pass. */
export const pairingKept = collection => keptFor(collection) !== null;

// The browser's next idle moment, else the next turn.
const nextIdle = () => new Promise(resolve => {
  if (globalThis.requestIdleCallback) globalThis.requestIdleCallback(() => resolve(), { timeout: 100 });
  else setTimeout(resolve, 0);
});

/**
 * pairingMeans' n² pass for `collection` (and `frag`, as pairingMeans takes
 * them) in slices of about `slice` ms, waiting for `pause()` between them,
 * so a page can draw first and work it out while nobody's tapping. Resolves
 * once pairingMeans answers from the kept pairs.
 */
export async function warmPairing(collection, frag = null, { pause = nextIdle, slice = 8 } = {}) {
  if (keptFor(collection)) return;
  const rows = pairRows(passFor(collection, frag));
  let start = performance.now(), step;
  while (!(step = rows.next()).done) {
    if (performance.now() - start > slice) {
      await pause();
      start = performance.now();
    }
  }
  pairsFor = step.value;
}

/**
 * Each bottle's average pairing score across the rest of `collection`, before
 * Parfumo's votes, their overall average, and the collection's common notes.
 * `frag` is the bottle being paired: when it isn't in the list, it joins the
 * kept pairs, so opening each bottle of a collection in turn reuses them.
 */
export function pairingMeans(collection, frag = null) {
  let at = keptFor(collection);
  if (!at) {
    pairsFor = pairScores(passFor(collection, frag));
    at = keptAt(collection);
  }
  const { records, scores, sums } = pairsFor, n = records.length;
  // A kept bottle outside the list doesn't count toward anyone's average.
  const inside = new Set(at);
  const left = records.flatMap((f, i) => (inside.has(i) ? [] : [i]));
  const per = Math.max(1, collection.length - 1);
  const means = new Map(collection.map((f, k) => {
    const i = at[k];
    return [f.id, left.reduce((sum, j) => sum - scores[i * n + j], sums[i]) / per];
  }));
  const overall = [...means.values()].reduce((a, b) => a + b, 0) / Math.max(1, means.size);
  return { means, overall, common: commonNotes(collection) };
}

// Best first: pairs that suit the weather before any that don't, two scents
// before one twice (tooAlike: it would smell like either alone), then by rank.
export const byPick = (x, y) => x.offWeather - y.offWeather || x.tooAlike - y.tooAlike || y.rank - x.rank;

// The last answer: a page drawn twice asks twice.
let lastPicks = { frag: null, collection: [], limit: 0, conditions: null, all: false, bare: false, picks: [] };

// A partner's pick for `frag`: its pair, ranked with its all-round pairing
// taken off (`means`, pairingMeans' over the others), and whether the two go
// together well enough to list. A bare one keeps the `common` notes its
// reasons will need.
function pickOf(frag, other, conditions, { means, overall, common }, bare = false) {
  const pair = { ...layerPair(frag, other, conditions, { common, bare }), ...(bare && { common }) };
  const generalist = (means.get(other.id) ?? overall) - overall;
  const rank = clamp(pair.model - GENERALIST_DAMPING * generalist, 0, 1) + (pair.community?.boost ?? 0);
  // Whether the two go together at all is asked of any weather: on a
  // freezing night a citrus still lists its own partners, each saying
  // it's too light for the cold, after any pair the cold suits.
  const voted = pair.community ? COMMUNITY_WEIGHT * pair.community.consensus / 100 : 0;
  const pairs = clamp(pair.fair - GENERALIST_DAMPING * generalist, 0, 1) + voted >= MIN_SCORE;
  return { ...pair, rank, score: Math.min(1, rank), pairs };
}

/** One partner as layerPicks ranks it for `frag` among `collection` (which holds it, with or without `frag`), listed or not (`pairs`). */
export function layerPick(frag, other, collection, conditions = null) {
  return pickOf(frag, other, conditions, pairingMeans(collection.filter(f => f.id !== frag.id), frag));
}

/**
 * The best partners for `frag` among `collection` (with or without `frag`
 * in it: partners' averages are over the rest without it), best first, for
 * the weather when `conditions` are given. Each pick's `rank` orders them
 * and can pass 1 where Parfumo's votes lift a pair the model already rates
 * perfect; a pair off for the weather comes after every pair that isn't,
 * and a near-duplicate of `frag` after every partner that adds something.
 * `all` keeps the partners under the bar too (a pair asked about by name);
 * `bare` leaves out their reasons (layerPair), for ranking many at once.
 */
export function layerPicks(frag, collection, limit = 3, conditions = null, { all = false, bare = false } = {}) {
  const last = lastPicks;
  if (last.frag === frag && last.limit === limit && last.conditions === conditions && last.all === all && last.bare === bare
    && last.collection.length === collection.length && last.collection.every((f, i) => f === collection[i])) return [...last.picks];
  const others = collection.filter(f => f.id !== frag.id), means = pairingMeans(others, frag);
  const picks = others.map(f => pickOf(frag, f, conditions, means, bare)).filter(p => all || p.pairs).sort(byPick).slice(0, limit);
  lastPicks = { frag, collection: [...collection], limit, conditions, all, bare, picks };
  return [...picks];
}
