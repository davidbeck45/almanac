// Layering: which bottles in a collection pair well with a given one. Pure.
//
// Each bottle becomes a profile over accord families, from its accords
// (strength-weighted votes) and its notes (mapped to families by name, heart
// and base weighted over top since they last on skin, and each by how
// strongly voters smell it when the page has note votes). A pair scores on
// what the two have in common before what sets them apart (PART):
// - alike: the families both carry, the bridge that makes two bottles one
//   scent (near-duplicates add little and are marked down);
// - time and season: whether they're worn at the same time of day and of
//   year, since a blend is worn in one moment;
// - complement: families known to work together (vanilla + woody, rose +
//   oud, citrus + amber), less any that clash (aquatic + caramel);
// - base: a skin scent (musks, Iso E Super, ambroxan) sits under anything.
// The weights are fitted on what Parfumo's members layer (data/layering.jsonl,
// 86 bottles' "Good to layer" lists, 1,467 entries of which the dataset has
// 1,424; scripts/fit-layering.mjs): a listed partner against the other
// lists' partners, and among the listed, the members' consensus. The model
// before it (half complement, a quarter bridge and a quarter one heavy
// bottle with one light) ranked a listed partner over an unlisted one 41% of
// the time, worse than a coin: members layer bottles that are alike in
// families, weight and season far more than opposites, and rate two sweet
// bottles together no lower. This one ranks them right 70% of the time, and
// agrees with the consensus (rho 0.11, from -0.01). Molecule 01 is in 52 of
// the 86 lists, which is what `base` is for. CLAUDE.md's Layering has the rest.
// Reasons name the actual notes behind the bridge and the best complement.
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
const COMPLEMENT_FLOOR = 0.33;
const COMPLEMENT_SPAN = 0.18;
// What each part of a pair's score counts (they add up to 1), fitted on
// Parfumo's lists (scripts/fit-layering.mjs prints each part's own figures):
// alike and the two "when" parts each rank a listed partner over an unlisted
// one about two times in three on their own; complement doesn't (50%), and
// what it and base add among listed pairs is Molecule 01's (without that
// one bottle, rho 0.02 and -0.01). So alike counts half and complement a
// tenth: at 0.4 and 0.2 the model ranked a listed partner right 69.1% of the
// time (70.3% now) and the wardrobe's own voted pairs at 0.68 (0.69), and
// agreed less with what Fragrantica members' summaries say a bottle layers
// with (the kind they name, 0.55 to 0.57; the partners they name outright,
// the 73rd to the 77th percentile of a bottle's pairs), which it was never
// fitted on. Members layer like with like, and a family never complements
// itself.
export const PART = Object.freeze({ alike: 0.5, time: 0.2, season: 0.1, complement: 0.1, base: 0.1 });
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
// Two bottles this alike by their profiles' cosine are one scent twice: the
// lists name such pairs (a bottle and its flanker), with a lower consensus.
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
const PLACES = 'west indian|african|algerian|amalfi|assam|atlas|australian|brazilian|bulgarian|calabrian|california|californian|cambodian|canada|canadian|ceylon|chinese|colombian|columbian|cuban|damask|egyptian|florida|french|georgian|grasse|guatemalan|haitian|hawaiian|himalayan|indian|indonesian|iran|israeli|italian|japanese|java|kyoto|laotian|madagascar|mexican|moroccan|mysore|nigerian|paraguay|peru|peruvian|russian|serbian|siam|siberian|sichuan|sicilian|singapore|somalian|spanish|tahitian|taif|texas|thailand|tunisian|turkey|turkish|tuscan|valencia|vietnamese|virginia|virginian';
const PROPER = new RegExp(`\\b(${PLACES}|casablanca|darjeeling|lapsang souchong|granny smith|williams|anjou|parma|earl grey|iso e super|coca-cola|may(?= rose))\\b`, 'g');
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
    profiles.set(frag, { ...p, entries, leans, sweet: share(SWEET), season, night: finite(steady.dayNight?.night, 0.5), skin: styleScores(frag).skin ?? 0 });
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
const isPlural = noun => /(notes|[^sui]s)$/.test(noun);
// "grounds" -> "ground", "dries out" -> "dry out", for plural subjects.
const pluralVerb = phrase => phrase.replace(/^(\w+?)(ies|s)\b/, (m, stem, end) => (end === 'ies' ? `${stem}y` : stem));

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

  // Complement: every family pair across the two, weighted by both shares.
  let complement = 0, clash = 0, best = null, worst = null;
  for (const [fa, pa] of a.entries) {
    const rules = COMPLEMENT_OF.get(fa);
    if (!rules) continue;
    for (const [fb, pb] of b.entries) {
      if (fa === fb) continue;
      const c = pa * pb * (rules.get(fb) ?? 0);
      if (c < 0) clash -= c;
      else complement += c;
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

  // Across the demo and catalog, complement runs about 0.33 (10th percentile) to 0.51 (90th).
  const parts = {
    alike: clamp(bridge / ALIKE_FULL, 0, 1),
    time: 1 - clamp(timeGap / TIME_APART, 0, 1),
    season: 1 - clamp(seasonGap / 2 / SEASON_APART, 0, 1),
    complement: clamp((complement - COMPLEMENT_FLOOR) / COMPLEMENT_SPAN, 0, 1),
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

/**
 * How well `other` layers with `frag`, for the weather when `conditions` are given.
 * `common`: notes too common in the collection to tie two bottles together.
 * -> { score 0..1, model: the score before Parfumo's votes, fair: the model's
 *      score in any weather (before what this weather costs the pair), parts:
 *      what the model made it from (PART's keys, each 0..1),
 *      community: { consensus, via, boost } or null, offWeather: true when the
 *      pair doesn't suit the weather, tooAlike: true for two that are nearly
 *      one scent twice (marked down, and said), reasons: [{ text, tone, kind }],
 *      first: the one to spray first }.
 * A reason's `kind` says what it speaks of: 'votes' (Parfumo's), 'bridge'
 * (what they share), 'complement' (what one does to the other, which a page
 * that describes the blend says in its own words: src/blend.js), 'when',
 * 'base', 'weather' or 'caution'.
 */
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

export function layerPair(frag, other, conditions = null, { common = null } = {}) {
  const scored = scorePair(frag, other, conditions);
  const { a, b, model, fair, parts, best, worst, bridge, clash, ha, hb, fit, tooAlike, bothSweet } = scored;
  // Shared notes, the ones both bottles carry most strongly first; a note
  // voters barely smell in either one doesn't tie them together.
  const shared = n => Math.min(a.noteWeight[n], b.noteWeight[n]);
  const sharedNotes = Object.keys(a.noteWeight)
    .filter(n => b.noteWeight[n] && !GENERIC_NOTE.test(n) && !a.faint.has(n) && !b.faint.has(n) && !common?.has(n))
    .sort((x, y) => shared(y) - shared(x));
  const isOff = conditions !== null && fit < BLEND_OFF;
  const voted = communityPair(frag, other);
  const weatherShare = conditions ? clamp((fit - BLEND_FLOOR) / (BLEND_OK - BLEND_FLOOR), 0, 1) : 1;
  const community = voted && { ...voted, boost: COMMUNITY_WEIGHT * voted.consensus / 100 * weatherShare };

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

  // The heavier one goes on first and the lighter sits on top; of two of
  // about one weight, the one that lasts longer.
  const weight = (f, h) => h + LASTS_FIRST * performanceLevel(f, 'longevity');
  const [wa, wb] = [weight(frag, ha), weight(other, hb)];
  const first = wa === wb ? (String(frag.id) <= String(other.id) ? frag : other) : wa > wb ? frag : other;
  const score = Math.min(1, model + (community?.boost ?? 0));
  return { fragrance: other, score, model, fair, parts, community, offWeather: isOff, tooAlike, reasons, first };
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

// Best first: pairs that suit the weather before any that don't, then by rank.
export const byPick = (x, y) => x.offWeather - y.offWeather || y.rank - x.rank;

// The last answer: a page drawn twice asks twice.
let lastPicks = { frag: null, collection: [], limit: 0, conditions: null, all: false, picks: [] };

/**
 * The best partners for `frag` among `collection` (with or without `frag`
 * in it: partners' averages are over the rest without it), best first, for
 * the weather when `conditions` are given. Each pick's `rank` orders them
 * and can pass 1 where Parfumo's votes lift a pair the model already rates
 * perfect; a pair off for the weather comes after every pair that isn't.
 * `all` keeps the partners under the bar too (a pair asked about by name).
 */
export function layerPicks(frag, collection, limit = 3, conditions = null, { all = false } = {}) {
  const last = lastPicks;
  if (last.frag === frag && last.limit === limit && last.conditions === conditions && last.all === all
    && last.collection.length === collection.length && last.collection.every((f, i) => f === collection[i])) return [...last.picks];
  const others = collection.filter(f => f.id !== frag.id);
  const { means, overall, common } = pairingMeans(others, frag);
  const picks = others
    .map(f => {
      const pair = layerPair(frag, f, conditions, { common });
      const generalist = (means.get(f.id) ?? overall) - overall;
      const boost = pair.community?.boost ?? 0;
      const rank = clamp(pair.model - GENERALIST_DAMPING * generalist, 0, 1) + boost;
      // Whether the two go together at all is asked of any weather: on a
      // freezing night a citrus still lists its own partners, each saying
      // it's too light for the cold, after any pair the cold suits.
      const voted = pair.community ? COMMUNITY_WEIGHT * pair.community.consensus / 100 : 0;
      const pairs = clamp(pair.fair - GENERALIST_DAMPING * generalist, 0, 1) + voted >= MIN_SCORE;
      return { ...pair, rank, score: Math.min(1, rank), pairs };
    })
    .filter(p => all || p.pairs)
    .sort(byPick)
    .slice(0, limit);
  lastPicks = { frag, collection: [...collection], limit, conditions, all, picks };
  return [...picks];
}
