// Which material a note's name means. Fragrantica lists 2,590 note names;
// most are a few hundred materials under several names ("Bourbon Vanilla",
// "Vanille", "Vanilla Absolute"). Everything that treats a note as a thing
// rather than a string starts here: the glossary and the notes library
// (src/notes.js, data/notes/), what goes with what (src/complements.js) and
// the pair model's note table (src/layering.js, src/note-affinity.js). Pure,
// and small, as it's part of every launch: the words about a note are not.
//
// ROWS are [pattern, name, group]. First match wins, so a specific name goes
// before the word it contains ("orange blossom" before "orange", "pink
// pepper" before "pepper", "oakmoss" before "oak"). A material's id is its
// name as a slug ("tonka-bean"), which its page (#/note/tonka-bean) and its
// file (data/notes/tonka-bean.json) go by: renaming one moves both.
// test/note-names.test.js holds the coverage, the traps and the ids.

/** The library's shelves: id, label, and the accord whose color stands for it. */
export const GROUPS = Object.freeze([
  ['citrus', 'Citrus', 'citrus'],
  ['fruit', 'Fruits and berries', 'fruity'],
  ['white', 'White flowers', 'white floral'],
  ['flower', 'Flowers', 'floral'],
  ['green', 'Greens and tea', 'green'],
  ['herb', 'Herbs', 'aromatic'],
  ['spice', 'Spices', 'warm spicy'],
  ['sweet', 'Sweets and cream', 'vanilla'],
  ['drink', 'Spirits and drinks', 'rum'],
  ['wood', 'Woods', 'woody'],
  ['earth', 'Moss and roots', 'earthy'],
  ['resin', 'Resins and amber', 'amber'],
  ['dark', 'Oud, leather and smoke', 'leather'],
  ['musk', 'Musk and skin', 'musky'],
  ['water', 'Sea, air and rain', 'aquatic'],
  ['effect', 'Effects', 'powdery'],
].map(([id, label, accord]) => Object.freeze({ id, label, accord })));
const shelves = new Map(GROUPS.map(group => [group.id, group]));
/** A shelf by its id, or null. */
export const shelfOf = id => shelves.get(id) ?? null;

const ROWS = [
  // ---------- Names that hold another's: first ----------
  [/white musk|clean musk|cotton musk|ambrettolide|galaxolide|muscone|habanolide|helvetolide|muscenone|s[iy]lkolide|serenolide|cosmone|ambretone/, 'White musk', 'musk'],
  [/ambrette|musk mallow/, 'Ambrette', 'musk'],
  [/musk(?!melon)/, 'Musk', 'musk'],
  [/ambrarome|ambreine|labdanum|cistus|rock ?rose/, 'Labdanum', 'resin'],
  [/ambrox|ambrofix|cetalox|ambermax|orcanox/, 'Ambroxan', 'musk'],
  [/ambergris|ambre gris|grey amber/, 'Ambergris', 'musk'],
  [/amber ?wood|moxalone|amber xtreme|woody amber|ambertonic|ambrocenide|norlimbanol|ambrostar|lorenox/, 'Amberwood', 'wood'],
  [/amber/, 'Amber', 'resin'],
  [/mock orange|philadelphus/, 'Mock orange', 'white'],
  [/passion ?flower/, 'Passion flower', 'flower'],
  [/cotton flower|\bcotton\b(?! candy)|linen|\bfabric\b/, 'Cotton and linen', 'effect'],
  [/ginger (?:flower|lily)|hedychium/, 'Ginger lily', 'white'],
  [/cactus|prickly pear/, 'Cactus', 'green'],
  [/rose ?hip/, 'Rose hip', 'fruit'],
  [/cherry blossom|sakura/, 'Cherry blossom', 'flower'],
  [/orange blossom|orange flower|fleur d.oranger/, 'Orange blossom', 'white'],
  [/linden|tilleul|\blime (?:tree )?blossom|lime \(linden/, 'Linden blossom', 'flower'],
  [/(?:fruit|apple|pear|peach|plum|apricot|nectarine|lemon|mandarin|tangerine|clementine|grapefruit|bergamot|citrus|yuzu|pomegranate|raspberry|blackberry|strawberry|currant|pineapple|mango|guava|papaya|litchi|lychee|almond|fig|quince|kiwi|melon|honeydew)(?: tree)? (?:blossoms?|flowers?)\b/, 'Fruit blossom', 'flower'],

  // ---------- Vanilla, sweets and cream ----------
  [/tonka|coumarin/, 'Tonka bean', 'sweet'],
  [/benzoin|^siam$/, 'Benzoin', 'resin'],
  [/vanil/, 'Vanilla', 'sweet'],
  [/praline|nougat/, 'Praline', 'sweet'],
  [/caramel|toffee|butterscotch|dulce de leche|maltol/, 'Caramel', 'sweet'],
  [/marsha?mallow|meringue/, 'Marshmallow', 'sweet'],
  [/cott?on candy|candy floss|spun sugar/, 'Cotton candy', 'sweet'],
  [/maple/, 'Maple', 'sweet'],
  [/sugar|molasses|(?<!currant |berry |cherry )syrup/, 'Sugar', 'sweet'],
  [/honey(?!suckle|dew|bush)|^nectar$/, 'Honey', 'sweet'],
  [/beeswax/, 'Beeswax', 'sweet'],
  [/chocolate|cacao|cocoa/, 'Chocolate', 'sweet'],
  [/coffee|espresso|cappuccino|mocha|caffe latte|^latte/, 'Coffee', 'sweet'],
  [/pistachio/, 'Pistachio', 'sweet'],
  [/sesame/, 'Sesame', 'sweet'],
  [/sweet bean|mung bean|red beans?|a[dz]zuki/, 'Sweet bean', 'sweet'],
  [/hazelnut/, 'Hazelnut', 'sweet'],
  [/chestnut|marron/, 'Chestnut', 'sweet'],
  [/walnut|peanut|macadamia|pecan|cashew|nutty|\bnuts?\b/, 'Nuts', 'sweet'],
  [/almond|marzipan/, 'Almond', 'sweet'],
  [/coconut/, 'Coconut', 'fruit'],
  [/massoia/, 'Massoia', 'sweet'],
  [/custard|creme brule|pudding|pann?a ?cotta|tiramisu|kulfi/, 'Custard', 'sweet'],
  [/whipped cream|chantilly|gelato|\bcream(?!y? flowers)/, 'Cream', 'sweet'],
  [/(?<!iris |orris |oud |shea )butter(?!fly|cup|milk)/, 'Butter', 'sweet'],
  [/(?<!fig )milk(?!weed| broom)|lacton|yogurt/, 'Milk', 'sweet'],
  [/\brice/, 'Rice', 'sweet'],
  [/popcorn/, 'Popcorn', 'sweet'],
  [/loukh?oum|lokum|turkish delight/, 'Turkish delight', 'sweet'],
  [/bubble ?gum|\bcand(?:y|ies)\b(?! apple)|gummy|lollipop|\bjelly\b/, 'Candy', 'sweet'],
  [/coca-?cola|\bcola\b/, 'Cola', 'drink'],
  [/pumpkin/, 'Pumpkin', 'sweet'],
  [/dates?\b/, 'Dates', 'fruit'],

  // ---------- Spirits and drinks ----------
  [/\brh?um\b/, 'Rum', 'drink'],
  [/\bgin\b/, 'Gin', 'drink'],
  [/amaretto/, 'Amaretto', 'drink'],
  [/cognac|brandy|armagnac/, 'Cognac', 'drink'],
  [/whisk|(?<!cassia )bourbon(?! geranium| vetiver| pepper| rose)/, 'Whisky', 'drink'],
  [/agave|tequila|mezcal/, 'Agave and tequila', 'drink'],
  [/cocktail|mojito|pina colada|bellini|martini|limoncello|campari|curacao|\bpunch\b|vodka|vermouth|margarita/, 'Cocktails', 'drink'],
  [/champagne|prosecco|sparkling wine/, 'Champagne', 'drink'],
  [/\bwine\b|\bsake\b/, 'Wine', 'drink'],
  [/liquor|liqueur|\bspirits?\b|boozy/, 'Spirits', 'drink'],

  // ---------- Oud, leather, tobacco and smoke ----------
  [/tobacco|\bcigar\b/, 'Tobacco', 'dark'],
  [/suede|\bdaim\b/, 'Suede', 'dark'],
  [/leather(?!wood)/, 'Leather', 'dark'],
  [/birch/, 'Birch', 'dark'],
  [/\bcade\b/, 'Cade', 'dark'],
  [/smok|burnt|\bash\b|gunpowder|\bfire\b|\bember|cigarette|\bcoal\b|choya|campfire|bonfire/, 'Smoke', 'dark'],
  [/\boud|agarwood|kyara(?! incense)/, 'Oud', 'dark'],
  [/cypriol|nagarmotha/, 'Cypriol', 'dark'],

  // ---------- Resins ----------
  [/olibanum|frankincense/, 'Frankincense', 'resin'],
  [/incense|bakhoor|nag champa/, 'Incense', 'resin'],
  [/myrr?h/, 'Myrrh', 'resin'],
  [/opoponax/, 'Opoponax', 'resin'],
  [/elemi/, 'Elemi', 'resin'],
  [/styrax|storax|liquidambar/, 'Styrax', 'resin'],
  [/peru balsam/, 'Peru balsam', 'resin'],
  [/tolu/, 'Tolu balsam', 'resin'],
  [/copaiba|copahu/, 'Copaiba', 'resin'],
  [/copal\b/, 'Copal', 'resin'],
  [/balsam(?! fir|ic vinegar)/, 'Balsam', 'resin'],
  [/mastic|lentis[qc]/, 'Mastic', 'resin'],
  [/(?<!fir |pine )resin/, 'Resins', 'resin'],
  [/oriental notes/, 'Oriental notes', 'resin'],

  // ---------- Animal notes ----------
  [/civet/, 'Civet', 'musk'],
  [/castoreum/, 'Castoreum', 'musk'],
  [/hyrax|hyraceum/, 'Hyraceum', 'musk'],
  [/costus/, 'Costus', 'musk'],
  [/animal|\bfur\b|goat hair|\bsweat\b/, 'Animal notes', 'musk'],
  [/\bskin\b/, 'Skin', 'musk'],

  // ---------- Woods, moss and roots ----------
  [/sandal|\bsantal\b|javanol|dreamwood/, 'Sandalwood', 'wood'],
  [/cashm[ei]r|kashmir/, 'Cashmere wood', 'wood'],
  [/iso e super|georgywood|timbersilk/, 'Iso E Super', 'wood'],
  [/akigala/, 'Akigalawood', 'wood'],
  [/clearwood/, 'Clearwood', 'wood'],
  [/gu?aiac/, 'Guaiac wood', 'wood'],
  [/rosewood|\bho wood/, 'Rosewood', 'wood'],
  [/oak ?moss|cedar ?moss|\bmoss|evernyl|lichen/, 'Oakmoss', 'earth'],
  [/cedar/, 'Cedar', 'wood'],
  [/vet[iy]ver/, 'Vetiver', 'earth'],
  [/patchoul[iy]/, 'Patchouli', 'earth'],
  [/palo santo/, 'Palo santo', 'wood'],
  [/teak/, 'Teak', 'wood'],
  [/ebony|\bblackwood/, 'Ebony', 'wood'],
  [/mahogany/, 'Mahogany', 'wood'],
  [/driftwood/, 'Driftwood', 'wood'],
  [/\boak\b/, 'Oak', 'wood'],
  [/papyrus/, 'Papyrus', 'earth'],
  [/hinoki|\bhiba\b/, 'Hinoki', 'wood'],
  [/cypress/, 'Cypress', 'wood'],
  [/\bfir\b|spruce|hemlock|larch|thuja|conifer|evergreen/, 'Fir', 'wood'],
  [/\bpine(?!apple)/, 'Pine', 'wood'],
  [/juniper/, 'Juniper', 'spice'],
  [/amyris/, 'Amyris', 'wood'],
  [/sequoia|redwood/, 'Redwood', 'wood'],
  [/\bnard\b|spikenard|jatamansi/, 'Spikenard', 'earth'],
  [/woody|woodsy|\bwoods?\b|\bbark\b|sawdust|sycamore/, 'Woods', 'wood'],

  // ---------- Spices ----------
  [/saffr[oa]n|safraleine/, 'Saffron', 'spice'],
  [/cardamo[mn]/, 'Cardamom', 'spice'],
  [/cinn?amm?on|cinnamal|cassia\b/, 'Cinnamon', 'spice'],
  [/cloves?\b/, 'Clove', 'spice'],
  [/nutmeg|mace\b/, 'Nutmeg', 'spice'],
  [/ginger(?!bread)|galangal?/, 'Ginger', 'spice'],
  [/mint|menthol|wintergreen/, 'Mint', 'herb'],
  [/pink pepper|rose pepper|baie rose/, 'Pink pepper', 'spice'],
  [/sichuan|szechuan|timur/, 'Sichuan pepper', 'spice'],
  [/allspice|pimento/, 'Allspice', 'spice'],
  [/chill?i|paprika|red pepper/, 'Chili', 'spice'],
  [/bell pepper|green pepper|sweet pepper/, 'Bell pepper', 'green'],
  [/pepper|\bcubebs?\b/, 'Pepper', 'spice'],
  [/anise/, 'Anise', 'spice'],
  [/li[cq]u?orice/, 'Licorice', 'spice'],
  [/fennel/, 'Fennel', 'spice'],
  [/cumin/, 'Cumin', 'spice'],
  [/coriander|cilantro/, 'Coriander', 'spice'],
  [/caraway/, 'Caraway', 'spice'],
  [/turmeric|curcuma/, 'Turmeric', 'spice'],
  [/fenugreek/, 'Fenugreek', 'spice'],
  [/celery|lovage/, 'Celery seed', 'spice'],
  [/spic|masala(?! chai)/, 'Spices', 'spice'],

  // ---------- Herbs and aromatics ----------
  [/lavender|lavandin/, 'Lavender', 'herb'],
  [/rosemary/, 'Rosemary', 'herb'],
  [/clary/, 'Clary sage', 'herb'],
  [/sage\b/, 'Sage', 'herb'],
  [/basil|tulsi/, 'Basil', 'herb'],
  [/thyme/, 'Thyme', 'herb'],
  [/oregano|marjoram/, 'Oregano and marjoram', 'herb'],
  [/davana/, 'Davana', 'herb'],
  [/artemisia|wormwood|absinth|mugwort/, 'Artemisia', 'herb'],
  [/geranium|pelargonium/, 'Geranium', 'flower'],
  [/palmarosa/, 'Palmarosa', 'flower'],
  [/eucalyptus|camphor|ravensara|tea tree/, 'Eucalyptus', 'herb'],
  [/chamomile/, 'Chamomile', 'herb'],
  [/angelica/, 'Angelica', 'herb'],
  [/galbanum/, 'Galbanum', 'green'],
  [/immortelle|helichrysum/, 'Immortelle', 'herb'],
  [/tarragon|estragon/, 'Tarragon', 'herb'],
  [/(?<!lemon )myrtle/, 'Myrtle', 'herb'],
  [/\bbay\b|laurel/, 'Bay leaf', 'herb'],
  [/hyssop/, 'Hyssop', 'herb'],
  [/shiso|perilla/, 'Shiso', 'herb'],
  [/cannabis|marijuana|\bhemp\b/, 'Cannabis', 'herb'],
  [/calamus/, 'Calamus', 'herb'],
  [/gentian/, 'Gentian', 'herb'],
  [/buchu/, 'Buchu', 'herb'],
  [/lemon balm|melissa/, 'Lemon balm', 'herb'],
  [/verbena|vervain/, 'Lemon verbena', 'herb'],
  [/lemon ?grass|litsea|citronella/, 'Lemongrass', 'herb'],
  [/carrot/, 'Carrot seed', 'earth'],
  [/\bhay\b|liatris|deer tongue|flouve|sweet grass|sweet clover|melilot/, 'Hay', 'green'],
  [/herbal|\bherbe?s?\b|aromatic notes|\bdill\b|parsley|\btansy\b|yarrow/, 'Herbs', 'herb'],

  // ---------- Citrus ----------
  [/bergamot/, 'Bergamot', 'citrus'],
  [/grapefruit|graperfuit|pomelo|pamplemousse/, 'Grapefruit', 'citrus'],
  [/yuzu/, 'Yuzu', 'citrus'],
  [/petitgrain/, 'Petitgrain', 'citrus'],
  [/neroli/, 'Neroli', 'citrus'],
  [/bitter orange|bigarade|seville|chinotto/, 'Bitter orange', 'citrus'],
  [/mandarin|tangerine|clementine|mandora|tangelo/, 'Mandarin', 'citrus'],
  [/blood orange/, 'Blood orange', 'citrus'],
  [/orange|marmalade/, 'Orange', 'citrus'],
  [/lemon|citron|buddha.s hand/, 'Lemon', 'citrus'],
  [/\blime\b|limetta|calamansi/, 'Lime', 'citrus'],
  [/kumquat/, 'Kumquat', 'citrus'],
  [/citrus|citrous/, 'Citrus', 'citrus'],

  // ---------- Flowers ----------
  [/lily.of.the.valley|muguet|mahonial|mugane|lilybelle/, 'Lily of the valley', 'flower'],
  [/lotus/, 'Lotus', 'flower'],
  [/water ?lily/, 'Water lily', 'flower'],
  [/\blily|lilium/, 'Lily', 'white'],
  [/tuberose/, 'Tuberose', 'white'],
  [/jasmin/, 'Jasmine', 'white'],
  [/hedione|paradisone/, 'Hedione', 'white'],
  [/\bindole/, 'Indole', 'white'],
  [/ylang|cananga/, 'Ylang-ylang', 'white'],
  [/gardenia/, 'Gardenia', 'white'],
  [/tiare|monoi/, 'Tiare', 'white'],
  [/frangipani|plumeria/, 'Frangipani', 'white'],
  [/champaca/, 'Champaca', 'white'],
  [/magnolia|michelia/, 'Magnolia', 'white'],
  [/honeysuckle/, 'Honeysuckle', 'white'],
  [/white flowers|white floral|white blossom|stephanotis/, 'White flowers', 'white'],
  [/\brose(?!bay|lle\b|root)|pomarose/, 'Rose', 'flower'],
  [/peony|petalia/, 'Peony', 'flower'],
  [/freesia/, 'Freesia', 'flower'],
  [/violet lea/, 'Violet leaf', 'green'],
  [/violet|ionone/, 'Violet', 'flower'],
  [/orris|iris/, 'Iris', 'flower'],
  [/heliotrope/, 'Heliotrope', 'flower'],
  [/mimosa|cassie/, 'Mimosa', 'flower'],
  [/acacia|black locust/, 'Acacia', 'flower'],
  [/osmanthus/, 'Osmanthus', 'flower'],
  [/carnation|dianthus/, 'Carnation', 'flower'],
  [/narciss|daffodil|jonquil/, 'Narcissus', 'flower'],
  [/hyacinth|hiacynth/, 'Hyacinth', 'flower'],
  [/lilac/, 'Lilac', 'flower'],
  [/cyclamen/, 'Cyclamen', 'flower'],
  [/orchid/, 'Orchid', 'flower'],
  [/marigold|tagetes|calendula/, 'Marigold', 'flower'],
  [/hibiscus/, 'Hibiscus', 'flower'],
  [/sweet pea/, 'Sweet pea', 'flower'],
  [/hawthorn/, 'Hawthorn', 'flower'],
  [/wisteria/, 'Wisteria', 'flower'],
  [/(?<!milk )\bbroom\b|gorse|greenweed/, 'Broom', 'flower'],
  [/tulip/, 'Tulip', 'flower'],
  [/poppy|^opium$/, 'Poppy', 'flower'],
  [/daisy/, 'Daisy', 'flower'],
  [/chrysanthemum/, 'Chrysanthemum', 'flower'],
  [/camell?ia/, 'Camellia', 'flower'],
  [/datura|angel.?s trumpet|belladonna/, 'Datura', 'white'],
  [/boronia/, 'Boronia', 'flower'],
  [/mignonette|reseda/, 'Mignonette', 'flower'],
  [/black elder|elder ?flower/, 'Elderflower', 'flower'],
  [/clover/, 'Clover', 'green'],

  // ---------- Fruits ----------
  [/black ?currant|cassis/, 'Blackcurrant', 'fruit'],
  [/pineapple/, 'Pineapple', 'fruit'],
  [/apple/, 'Apple', 'fruit'],
  [/pear(?!l)/, 'Pear', 'fruit'],
  [/peach|nectarine|quandong/, 'Peach', 'fruit'],
  [/apricot/, 'Apricot', 'fruit'],
  [/plum\b|\bprune\b|mirabell[ea]/, 'Plum', 'fruit'],
  [/raspberr/, 'Raspberry', 'fruit'],
  [/strawberr/, 'Strawberry', 'fruit'],
  [/cherry/, 'Cherry', 'fruit'],
  [/blackberr/, 'Blackberry', 'fruit'],
  [/blueberr/, 'Blueberry', 'fruit'],
  [/cranberr/, 'Cranberry', 'fruit'],
  [/red ?currant/, 'Red currant', 'fruit'],
  [/berries|berry|currant/, 'Berries', 'fruit'],
  [/litchi|lychee/, 'Lychee', 'fruit'],
  [/mango(?!steen)/, 'Mango', 'fruit'],
  [/passion ?fruit/, 'Passion fruit', 'fruit'],
  [/guava/, 'Guava', 'fruit'],
  [/papaya/, 'Papaya', 'fruit'],
  [/carambola|star ?fruit/, 'Star fruit', 'fruit'],
  [/tropical|mangosteen|pitanga|durian|sapodilla|jabuticaba|cherimoya|jackfruit/, 'Tropical fruit', 'fruit'],
  [/watermelon/, 'Watermelon', 'fruit'],
  [/melon|cantaloupe|honeydew/, 'Melon', 'fruit'],
  [/banana(?! leaf)/, 'Banana', 'fruit'],
  [/fig\b/, 'Fig', 'fruit'],
  [/pomegranate|grenadine/, 'Pomegranate', 'fruit'],
  [/rhubarb|rhuburb/, 'Rhubarb', 'fruit'],
  [/dried fruit|raisin/, 'Dried fruits', 'fruit'],
  [/quince/, 'Quince', 'fruit'],
  [/\bgrapes?\b(?! ?lea)/, 'Grape', 'fruit'],
  [/pitahaya|pitaya|dragon ?fruit/, 'Dragon fruit', 'fruit'],
  [/kiwi/, 'Kiwi', 'fruit'],
  [/persimmon/, 'Persimmon', 'fruit'],
  [/tamarind/, 'Tamarind', 'fruit'],
  [/fruit/, 'Fruits', 'fruit'],

  // ---------- Greens and tea ----------
  [/\bmat[eé]\b/, 'Maté', 'green'],
  [/green tea|matcha/, 'Green tea', 'green'],
  [/black tea|earl grey|lapsang|darjeeling|assam tea|pu.er|\bchai\b/, 'Black tea', 'green'],
  [/\btea\b|sideritis/, 'Tea', 'green'],
  [/bamboo/, 'Bamboo', 'green'],
  [/\bivy\b/, 'Ivy', 'green'],
  [/\bfern\b|fougere/, 'Fern', 'green'],
  [/tomato/, 'Tomato leaf', 'green'],
  [/\bolive\b/, 'Olive', 'green'],
  [/pandan/, 'Pandan', 'green'],
  [/aloe/, 'Aloe vera', 'green'],
  [/cucumber/, 'Cucumber', 'green'],

  // ---------- Sea, air and rain ----------
  [/sea ?salt|\bsalt/, 'Salt', 'water'],
  [/seaweed|algae|\bkelp\b|laminaria/, 'Seaweed', 'water'],
  [/sea ?water|sea notes|marine|ocean|calone|calypsone|seashell|oyster|\biodine\b/, 'Marine notes', 'water'],
  [/petrichor|\brain\b|geosmin|mitti/, 'Rain', 'water'],
  [/\bsnow\b|\bice\b(?! tea)/, 'Ice and snow', 'water'],
  [/(?:floral|aqu)ozone|ozon|\bair\b|\bairy\b|fresh note|\bfog\b/, 'Ozonic notes', 'water'],
  [/aquatic|water(?!cress)|\bdew\b/, 'Water notes', 'water'],
  [/mineral|flint|stone|concrete|pebble|\blava\b|\bclay\b|coral/, 'Mineral notes', 'water'],
  [/solar|suntan|salicylate/, 'Solar notes', 'water'],
  [/\bsand\b/, 'Sand', 'water'],

  // ---------- Effects, and what's left ----------
  [/aldehyd/, 'Aldehydes', 'effect'],
  [/powder|\btalc\b|lipstick/, 'Powdery notes', 'effect'],
  [/metal|\bblood\b|hot iron|\bsilver\b|\bgold\b/, 'Metallic notes', 'effect'],
  [/earthy|\bearth\b|\bsoil|\bdirt\b|\bmud\b|\bpeat\b/, 'Earthy notes', 'earth'],
  [/truffle/, 'Truffle', 'earth'],
  [/mushroom|boletus/, 'Mushroom', 'earth'],
  [/\bink\b/, 'Ink', 'effect'],
  [/\bpaper\b|\bbooks?\b/, 'Paper', 'effect'],
  [/\bdust/, 'Dust', 'effect'],
  [/steam|vapou?r/, 'Steam', 'effect'],
  [/\bsoap\b|clean notes|laundry/, 'Soap', 'effect'],
  [/\bvelvet\b|\bsilk\b(?! tree| vine)|\bwool\b/, 'Velvet and silk', 'effect'],
  [/gasoline|rubber|asphalt|vinyl|latex|plastic|motor oil|paint\b|\bglue\b|varnish|\btar\b/, 'Rubber and tar', 'effect'],
  [/sorbet|sherbet/, 'Sorbet', 'sweet'],
  [/baked goods|waffle|biscuit|cookie|pastr|cake\b|croissant|brioche|gingerbread|macaron|madeleine|panettone|frosting|\bicing\b/, 'Baked goods', 'sweet'],
  [/wheat|barley|\bbran\b|\boats?\b|cereal|\bbread\b|\bflour\b|\btoast\b|\bmalt\b|\bcorn\b|\bhops\b|\bbeer\b/, 'Grain and bread', 'sweet'],
  [/sweet notes|gourmand/, 'Sweet notes', 'sweet'],
  [/grass|green|\bleaves\b|\bleaf\b|nettle|\bsap\b/, 'Green notes', 'green'],
  [/flor|flower|bouquet|primrose|blossom|amaryllis|dahlia|rhododendron|azalea|snowdrop|hortensia|hydrangea|oleander|bluebell|edelweiss|forget me not|\bpansy|bougainvillea|jacaranda|\bheather\b|\bcereus\b/, 'Florals', 'flower'],
];

// Materials that name a kind of smell rather than a thing: they fill out a
// pyramid ("Woody Notes"), and as advice they say nothing ("add woods").
const GENERAL = new Set(['Woods', 'Florals', 'Fruits', 'Citrus', 'Spices', 'Herbs', 'Green notes', 'Sweet notes', 'Resins', 'Balsam', 'Berries', 'Tropical fruit',
  'White flowers', 'Oriental notes', 'Animal notes', 'Spirits', 'Earthy notes', 'Water notes', 'Nuts']);

const slug = name => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Every material, in the order names are matched: { id, name, group, general }.
 * `general` marks the ones that name a kind of smell ("Woods").
 */
export const MATERIALS = Object.freeze(ROWS.map(([, name, group]) => Object.freeze({ id: slug(name), name, group, general: GENERAL.has(name) })));
const byId = new Map(MATERIALS.map(m => [m.id, m]));

/** The material with an id, or null. */
export const materialById = id => byId.get(id) ?? null;

/** A name as the patterns read it: lower case, no accents, one kind of apostrophe. */
export const cleanName = note => String(note ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();

// A name costs up to three hundred patterns, and the same ones come back for
// every bottle of a list, so each is worked out once.
const KEPT = 20_000;
const known = new Map();
/** The material a note's name means ({ id, name, group, general }), or null for one no row names. */
export function materialOf(note) {
  let hit = known.get(note);
  if (hit === undefined) {
    const name = cleanName(note), i = name ? ROWS.findIndex(([re]) => re.test(name)) : -1;
    hit = i < 0 ? null : MATERIALS[i];
    if (known.size < KEPT) known.set(note, hit);
  }
  return hit;
}

/** The patterns, for the tests. */
export const materialRows = () => ROWS.map(([pattern, name, group]) => ({ pattern, name, group }));
