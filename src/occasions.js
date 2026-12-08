// Occasion presets. `profile` maps accords to how well they suit the occasion
// (-1 wrong for it .. +1 made for it). `performance`, where the occasion cares,
// says how loud and lasting it wants a bottle (sillage, longevity: -1 quiet or
// fleeting .. +1 loud or lasting, read from both crowds, see src/engine.js;
// `enough` names a wish for more that stops counting at the engine's
// MORE_ENOUGH). `night` weighs a bottle's night votes into the fit on a night
// slot, except in heat (nightLean in src/engine.js); under zero it weighs them
// out again, for an occasion where a "night scent" isn't what's asked (bed).
// `slot` is the default time of day, `phrase` names the occasion in reason
// text ("Woods & aromatics suit casual wear"), `icon` names a stroke icon in
// src/ui.js, and `aliases` are names it went by, which typed names still find.
// `outside` is the share of the time spent outside, 0..1: how much of the
// cold a thin bottle pays for in the engine (COLD_WEIGHT) and the spray guide
// adds sprays for (you spray for where you'll be, and a heated room takes the
// chill off). One spent wholly indoors (0) pays a little for heat
// (INDOOR_HEAT of HEAT_WEIGHT): a heat wave still reaches a night in.
// `sealed` marks one worn in its own air, whatever the season (the gym, a
// cabin): the season and the weather count for less there, and the fit for
// more (SEALED in src/engine.js). Home isn't sealed: a night in and bedtime
// follow the season.
// The first seven are the broad ones: the gap finder's uses, and what a
// bottle's For line names. The rest are `specific`: ranked, planned, sprayed
// for, layered for and found by Owned's filter when they're asked for, but
// left out of a bottle's own words, where they'd read as twins of the broad
// ones ("Made for the office or an interview"), unless no broad one suits it
// and it's made for one (blendFor in src/blend.js: a solar floral "made for
// the beach").
// Profiles and performance wishes are checked against what Fragrantica
// members say a bottle is for (data/fragrantica/occasion-labels.json, from
// their summaries): `node scripts/check-occasions.mjs` gives how often each fit
// ranks a bottle they call good for the occasion over one they don't, and
// test/occasions.test.js holds each to a floor.
export const OCCASIONS = [
  {
    id: 'casual',
    label: 'Casual',
    aliases: ['everyday'],
    icon: 'cup',
    blurb: 'Errands, weekends, hanging out',
    slot: 'day',
    phrase: 'casual wear',
    outside: 1,
    // The bottles members call casual or everyday wear run quieter than the
    // rest: a mild wish for less told them apart better than the accords alone
    // (0.665 to 0.687 against the other summarized bottles, 0.820 to 0.870
    // against the ones called not for casual wear).
    performance: { sillage: -0.3 },
    profile: {
      'fresh spicy': 0.3, citrus: 0.3, woody: 0.3, aromatic: 0.3, fresh: 0.3, fruity: 0.2, musky: 0.2, lavender: 0.2,
      green: 0.2, herbal: 0.2, aquatic: 0.2, ozonic: 0.2, marine: 0.2, sweet: 0.1, powdery: 0.1, 'white floral': 0.1,
      floral: 0.1, earthy: 0.1, iris: 0.1, 'soft spicy': 0.1, coconut: 0.1, rose: 0.1, aldehydic: 0.1,
      'yellow floral': 0.1, tropical: 0.1, violet: 0.1, salty: 0.1,
      vanilla: 0, 'warm spicy': 0, amber: 0, patchouli: 0, mossy: 0, almond: 0, nutty: 0, lactonic: 0, coffee: 0,
      cherry: 0,
      balsamic: -0.1, cinnamon: -0.1, cacao: -0.1, tuberose: -0.1, caramel: -0.2, leather: -0.2, honey: -0.2,
      tobacco: -0.2, smoky: -0.2, chocolate: -0.2, whiskey: -0.2, rum: -0.2, oud: -0.3, animalic: -0.4,
    },
  },
  {
    id: 'office',
    label: 'Office',
    icon: 'briefcase',
    blurb: 'Close quarters, nothing loud',
    slot: 'day',
    phrase: 'the office',
    outside: 0.15,
    // Moderate projection that lasts the working day: a quiet bottle counts
    // only down to the engine's LESS_ENOUGH, one that fades counts against,
    // and one that lasts past the day only up to MORE_ENOUGH (`enough`). The
    // wish for less is the most there is: at -0.7 a fresh bottle as loud as
    // Sauvage still made the top 3 on mild nights, and members' "too loud for
    // the office" agree with the fit more the stronger it is.
    performance: { sillage: -1, longevity: 0.5, enough: ['longevity'] },
    profile: {
      citrus: 0.6, fresh: 0.6, iris: 0.6, aromatic: 0.5, powdery: 0.5, musky: 0.5, green: 0.5, soapy: 0.5,
      'fresh spicy': 0.4, lavender: 0.4, woody: 0.4, aldehydic: 0.4, aquatic: 0.4, ozonic: 0.4, marine: 0.4,
      violet: 0.3, herbal: 0.3, 'white floral': 0.2, mossy: 0.2, floral: 0.1, earthy: 0.1, rose: 0.1, salty: 0.1,
      'soft spicy': 0, 'yellow floral': 0,
      fruity: -0.1, patchouli: -0.1, lactonic: -0.1, vanilla: -0.2, almond: -0.2, nutty: -0.2, coffee: -0.2,
      'warm spicy': -0.3, balsamic: -0.3, amber: -0.3, cherry: -0.3, leather: -0.4, tropical: -0.4, coconut: -0.4,
      smoky: -0.4, tuberose: -0.4, sweet: -0.5, cinnamon: -0.5, whiskey: -0.5, cacao: -0.5, tobacco: -0.5, rum: -0.5,
      honey: -0.6, chocolate: -0.6, oud: -0.7, caramel: -0.8, animalic: -0.8,
    },
  },
  {
    id: 'date',
    label: 'Date Night',
    icon: 'candle',
    blurb: 'Warm, close, a little sweet',
    slot: 'night',
    phrase: 'a date',
    outside: 0.3,
    performance: { longevity: 0.3 },
    night: 0.3,
    profile: {
      vanilla: 0.7, amber: 0.6, 'warm spicy': 0.5, leather: 0.5, musky: 0.5, whiskey: 0.5, sweet: 0.4, rose: 0.4,
      powdery: 0.4, lactonic: 0.4, cinnamon: 0.4, 'soft spicy': 0.4, balsamic: 0.4, tuberose: 0.4, tobacco: 0.4,
      rum: 0.4, iris: 0.3, animalic: 0.3, chocolate: 0.3, cacao: 0.3, 'white floral': 0.3, oud: 0.3, almond: 0.3,
      cherry: 0.3, coffee: 0.3, caramel: 0.2, honey: 0.2, woody: 0.2, floral: 0.2, patchouli: 0.2, nutty: 0.2,
      fruity: 0.1, coconut: 0.1, smoky: 0.1, 'yellow floral': 0.1, violet: 0.1,
      'fresh spicy': 0, aromatic: 0, earthy: 0, aldehydic: 0, lavender: 0, tropical: 0,
      mossy: -0.1, salty: -0.2, citrus: -0.3, herbal: -0.3, soapy: -0.3, green: -0.4, fresh: -0.4, aquatic: -0.6,
      ozonic: -0.6, marine: -0.6,
    },
  },
  {
    id: 'nightout',
    label: 'Night Out',
    icon: 'cocktail',
    blurb: 'Bars, parties, crowds, projection',
    slot: 'night',
    phrase: 'a night out',
    outside: 0.5,
    performance: { sillage: 0.5, longevity: 0.2 },
    night: 0.3,
    profile: {
      sweet: 0.7, vanilla: 0.6, fruity: 0.5, 'warm spicy': 0.5, cinnamon: 0.5, amber: 0.5, whiskey: 0.4, caramel: 0.4,
      cherry: 0.4, rum: 0.4, tropical: 0.3, leather: 0.3, tobacco: 0.3, honey: 0.3, almond: 0.3, oud: 0.3,
      coffee: 0.3, chocolate: 0.3, cacao: 0.3, 'fresh spicy': 0.2, balsamic: 0.2, 'soft spicy': 0.2, coconut: 0.2,
      nutty: 0.2, tuberose: 0.2, aromatic: 0.1, lavender: 0.1, woody: 0.1, musky: 0.1, 'white floral': 0.1,
      animalic: 0.1, patchouli: 0.1, smoky: 0.1, lactonic: 0.1,
      citrus: 0, fresh: 0, floral: 0, rose: 0, 'yellow floral': 0, salty: 0,
      powdery: -0.2, violet: -0.2, aquatic: -0.2, ozonic: -0.2, marine: -0.2, aldehydic: -0.2, iris: -0.3,
      herbal: -0.3, green: -0.4, earthy: -0.4, mossy: -0.4, soapy: -0.4,
    },
  },
  {
    id: 'formal',
    label: 'Formal',
    icon: 'bowtie',
    blurb: 'Black tie, suits, fancy dinners',
    slot: 'night',
    phrase: 'formal wear',
    outside: 0.3,
    performance: { sillage: -0.3, longevity: 0.5 },
    profile: {
      iris: 0.7, powdery: 0.6, leather: 0.6, woody: 0.5, aldehydic: 0.5, amber: 0.4, rose: 0.4, violet: 0.4,
      lavender: 0.4, aromatic: 0.4, mossy: 0.4, oud: 0.3, musky: 0.3, 'warm spicy': 0.3, 'white floral': 0.3,
      balsamic: 0.3, patchouli: 0.3, 'soft spicy': 0.3, tobacco: 0.3, 'fresh spicy': 0.2, floral: 0.2, earthy: 0.2,
      smoky: 0.2, tuberose: 0.2, soapy: 0.2, citrus: 0.1, animalic: 0.1,
      vanilla: 0, fresh: 0, green: 0, herbal: 0, cinnamon: 0, 'yellow floral': 0, whiskey: 0,
      lactonic: -0.2, almond: -0.2, nutty: -0.2, coffee: -0.2, rum: -0.2, salty: -0.2, honey: -0.3, fruity: -0.4,
      aquatic: -0.4, ozonic: -0.4, marine: -0.4, cherry: -0.4, sweet: -0.5, chocolate: -0.5, cacao: -0.5,
      tropical: -0.6, coconut: -0.6, caramel: -0.7,
    },
  },
  {
    id: 'outdoors',
    label: 'Outdoors',
    icon: 'leaf',
    blurb: 'Sun, fresh air, parks, trails',
    slot: 'day',
    phrase: 'the outdoors',
    outside: 1,
    profile: {
      citrus: 0.8, aquatic: 0.8, ozonic: 0.8, marine: 0.8, fresh: 0.7, green: 0.6, salty: 0.6, 'fresh spicy': 0.4,
      herbal: 0.4, aromatic: 0.3, tropical: 0.3, fruity: 0.2, coconut: 0.2, lavender: 0.2, soapy: 0.2, musky: 0.1,
      earthy: 0.1, mossy: 0.1, 'yellow floral': 0.1,
      woody: 0, 'white floral': 0, floral: 0, aldehydic: 0, violet: 0,
      rose: -0.1, powdery: -0.2, iris: -0.2, patchouli: -0.2, 'soft spicy': -0.2, cherry: -0.2, lactonic: -0.3,
      tuberose: -0.3, sweet: -0.4, almond: -0.4, smoky: -0.4, nutty: -0.4, coffee: -0.4, amber: -0.5,
      'warm spicy': -0.5, whiskey: -0.5, rum: -0.5, vanilla: -0.6, leather: -0.6, cinnamon: -0.6, balsamic: -0.6,
      animalic: -0.6, chocolate: -0.6, tobacco: -0.6, cacao: -0.6, oud: -0.7, honey: -0.7, caramel: -0.8,
    },
  },
  {
    id: 'cozy',
    label: 'Cozy',
    aliases: ['night in', 'staying in'],
    icon: 'sofa',
    blurb: 'Home, movie night, sweater weather',
    slot: 'night',
    phrase: 'a night in',
    // The gap finder also weighs its warm and hot nights down (USES' bands).
    outside: 0,
    // Members' cozy and comforting bottles sit close: a mild wish for less
    // (0.729 to 0.744 against the other summarized bottles).
    performance: { sillage: -0.3 },
    profile: {
      vanilla: 0.7, caramel: 0.6, honey: 0.5, powdery: 0.5, lactonic: 0.5, chocolate: 0.5, cacao: 0.5, sweet: 0.4,
      amber: 0.4, cinnamon: 0.4, musky: 0.4, 'warm spicy': 0.4, almond: 0.4, nutty: 0.4, coffee: 0.4,
      'soft spicy': 0.3, balsamic: 0.3, coconut: 0.3, tobacco: 0.3, rum: 0.3, woody: 0.2, lavender: 0.2, iris: 0.2,
      cherry: 0.2, whiskey: 0.2, fruity: 0.1, floral: 0.1, rose: 0.1, smoky: 0.1, soapy: 0.1,
      aromatic: 0, 'white floral': 0, earthy: 0, patchouli: 0, aldehydic: 0, 'yellow floral': 0,
      mossy: -0.1, tuberose: -0.1, leather: -0.2, oud: -0.2, animalic: -0.2, herbal: -0.2, 'fresh spicy': -0.3,
      fresh: -0.3, salty: -0.3, citrus: -0.4, green: -0.4, aquatic: -0.6, ozonic: -0.6, marine: -0.6,
    },
  },
  {
    id: 'gym',
    label: 'Gym',
    aliases: ['workout', 'sport', 'sports'],
    icon: 'dumbbell',
    blurb: 'Workouts, sport, fresh from the shower',
    specific: true,
    slot: 'day',
    phrase: 'the gym',
    outside: 0,
    sealed: true,
    performance: { sillage: -0.5 },
    profile: {
      citrus: 0.8, fresh: 0.7, aromatic: 0.7, 'fresh spicy': 0.6, green: 0.5, aquatic: 0.5, marine: 0.5, soapy: 0.5,
      ozonic: 0.4, lavender: 0.4, musky: 0.3, herbal: 0.3, salty: 0.3, aldehydic: 0.2, mossy: 0.1,
      woody: 0, earthy: 0, 'yellow floral': 0,
      violet: -0.1, iris: -0.1, floral: -0.1, fruity: -0.1, coconut: -0.2, tropical: -0.2, 'soft spicy': -0.2,
      rose: -0.2, powdery: -0.2, 'white floral': -0.3, patchouli: -0.3, lactonic: -0.4, almond: -0.4, nutty: -0.4,
      cherry: -0.4, coffee: -0.4, tuberose: -0.5, 'warm spicy': -0.5, amber: -0.5, balsamic: -0.5, smoky: -0.6,
      leather: -0.6, cinnamon: -0.6, whiskey: -0.6, rum: -0.6, sweet: -0.6, vanilla: -0.6, tobacco: -0.7,
      chocolate: -0.7, cacao: -0.7, honey: -0.7, oud: -0.8, caramel: -0.8, animalic: -0.9,
    },
  },
  {
    id: 'beach',
    label: 'Beach',
    aliases: ['pool', 'vacation'],
    icon: 'waves',
    blurb: 'Sun, sand, pool, vacation',
    specific: true,
    slot: 'day',
    phrase: 'the beach',
    outside: 1,
    profile: {
      coconut: 0.8, tropical: 0.8, salty: 0.8, marine: 0.8, aquatic: 0.7, citrus: 0.6, 'yellow floral': 0.5,
      ozonic: 0.5, 'white floral': 0.4, fresh: 0.3, fruity: 0.3, lactonic: 0.2, tuberose: 0.1, vanilla: 0.1,
      sweet: 0.1, soapy: 0.1,
      green: 0, aldehydic: 0, musky: 0, floral: 0, herbal: 0, rum: 0,
      aromatic: -0.1, 'fresh spicy': -0.1, lavender: -0.2, mossy: -0.2, violet: -0.2, woody: -0.2, amber: -0.2,
      iris: -0.3, powdery: -0.3, earthy: -0.3, rose: -0.3, 'soft spicy': -0.3, patchouli: -0.3, almond: -0.3,
      nutty: -0.3, cherry: -0.3, caramel: -0.3, balsamic: -0.4, honey: -0.4, coffee: -0.5, whiskey: -0.5,
      cinnamon: -0.5, 'warm spicy': -0.5, chocolate: -0.5, cacao: -0.5, smoky: -0.6, tobacco: -0.6, leather: -0.6,
      oud: -0.7, animalic: -0.7,
    },
  },
  {
    id: 'wedding',
    label: 'Wedding',
    aliases: ['wedding guest', 'ceremony'],
    icon: 'ring',
    blurb: 'Ceremony to reception: polished, romantic',
    specific: true,
    slot: 'day',
    phrase: 'a wedding',
    outside: 0.4,
    // No performance wish: members' wedding bottles project a little more
    // than most and last a little less, and a wish either way told them apart
    // worse than the accords alone (0.821; with one for lasting, 0.791).
    profile: {
      'white floral': 0.8, floral: 0.7, rose: 0.6, powdery: 0.5, iris: 0.5, musky: 0.5, 'yellow floral': 0.4,
      violet: 0.4, aldehydic: 0.4, soapy: 0.4, tuberose: 0.3, citrus: 0.3, fresh: 0.3, green: 0.3, 'soft spicy': 0.2,
      woody: 0.2, aromatic: 0.1, lavender: 0.1, lactonic: 0.1, mossy: 0.1,
      'fresh spicy': 0, fruity: 0, almond: 0, amber: 0, vanilla: 0, patchouli: 0,
      earthy: -0.1, aquatic: -0.1, ozonic: -0.1, herbal: -0.1, honey: -0.1, marine: -0.2, salty: -0.2, sweet: -0.2,
      'warm spicy': -0.2, balsamic: -0.2, coconut: -0.3, tropical: -0.3, nutty: -0.3, cherry: -0.3, cinnamon: -0.3,
      leather: -0.3, oud: -0.3, animalic: -0.3, coffee: -0.4, tobacco: -0.4, rum: -0.4, whiskey: -0.4, caramel: -0.5,
      chocolate: -0.5, cacao: -0.5, smoky: -0.5,
    },
  },
  {
    id: 'bedtime',
    label: 'Bedtime',
    aliases: ['bed', 'sleep', 'wind down'],
    icon: 'bed',
    blurb: 'Winding down, fresh sheets, sleep',
    specific: true,
    slot: 'night',
    phrase: 'bedtime',
    outside: 0,
    performance: { sillage: -0.8 },
    // Voters' night scents are the ones worn out at night, loud and rich;
    // members' bedtime bottles are voted for the day as often. So the fit
    // takes back what the time-of-day part gives a night scent on a night
    // slot (with it, the two together agreed with them at 0.751; without,
    // 0.776, about what the fit says alone).
    night: -0.3,
    profile: {
      powdery: 0.8, lavender: 0.7, musky: 0.6, lactonic: 0.6, vanilla: 0.6, soapy: 0.5, almond: 0.4, iris: 0.4,
      sweet: 0.3, violet: 0.3, honey: 0.2, floral: 0.2, nutty: 0.2, caramel: 0.1, coconut: 0.1, aldehydic: 0.1,
      rose: 0.1, balsamic: 0.1, herbal: 0.1,
      'white floral': 0, 'soft spicy': 0, amber: 0, cacao: 0, chocolate: 0, 'yellow floral': 0,
      cherry: -0.1, woody: -0.2, mossy: -0.2, earthy: -0.2, patchouli: -0.2, green: -0.2, aquatic: -0.2, ozonic: -0.2,
      marine: -0.2, salty: -0.2, fresh: -0.2, cinnamon: -0.2, fruity: -0.3, tropical: -0.3, 'warm spicy': -0.3,
      rum: -0.3, aromatic: -0.4, citrus: -0.4, tuberose: -0.4, whiskey: -0.4, tobacco: -0.4, 'fresh spicy': -0.5,
      smoky: -0.5, leather: -0.5, coffee: -0.6, oud: -0.6, animalic: -0.7,
    },
  },
  {
    id: 'festive',
    label: 'Festive',
    aliases: ['holiday', 'holidays', 'holiday party', 'christmas', 'thanksgiving', 'new year'],
    icon: 'gift',
    blurb: 'Holiday parties: spice, warmth, sparkle',
    specific: true,
    slot: 'night',
    phrase: 'the holidays',
    outside: 0.3,
    // No performance wish and no night lean: neither told members' festive
    // bottles apart better than the accords alone (0.776; 0.741 with both).
    profile: {
      cinnamon: 0.8, 'warm spicy': 0.8, balsamic: 0.6, amber: 0.5, vanilla: 0.5, sweet: 0.5, rum: 0.5, whiskey: 0.4,
      honey: 0.4, caramel: 0.4, chocolate: 0.4, cacao: 0.4, nutty: 0.4, almond: 0.3, cherry: 0.3, 'soft spicy': 0.3,
      fruity: 0.2, coffee: 0.2, smoky: 0.1, tobacco: 0.1, 'fresh spicy': 0.1, citrus: 0.1, aldehydic: 0.1,
      woody: 0, patchouli: 0, lactonic: 0,
      leather: -0.2, coconut: -0.2, oud: -0.2, mossy: -0.2, herbal: -0.2, lavender: -0.2, aromatic: -0.2, iris: -0.2,
      violet: -0.2, rose: -0.2, 'yellow floral': -0.2, earthy: -0.3, powdery: -0.3, floral: -0.3, tuberose: -0.3,
      musky: -0.3, green: -0.3, fresh: -0.3, tropical: -0.3, 'white floral': -0.4, salty: -0.4, animalic: -0.4,
      soapy: -0.4, aquatic: -0.5, ozonic: -0.5, marine: -0.5,
    },
  },
  {
    id: 'interview',
    label: 'Interview',
    aliases: ['job interview'],
    icon: 'tie',
    blurb: 'First impressions: clean, polished, quiet',
    specific: true,
    slot: 'day',
    phrase: 'an interview',
    outside: 0.1,
    // The office, stricter: as quiet as a wish goes, and nothing sweet,
    // exotic or divisive. Checked against the bottles members call both good
    // for the office and inoffensive, beside the ones they call overpowering,
    // divisive or wrong for work.
    performance: { sillage: -1 },
    profile: {
      citrus: 0.6, woody: 0.5, aromatic: 0.5, iris: 0.5, fresh: 0.5, musky: 0.5, soapy: 0.5, 'fresh spicy': 0.4,
      lavender: 0.4, powdery: 0.3, green: 0.3, aldehydic: 0.3, violet: 0.2, mossy: 0.2, herbal: 0.2, aquatic: 0.2,
      ozonic: 0.2, marine: 0.1, floral: 0.1,
      rose: 0, earthy: 0, 'white floral': 0, salty: 0,
      'soft spicy': -0.1, 'yellow floral': -0.2, patchouli: -0.2, fruity: -0.3, lactonic: -0.3, almond: -0.3,
      coffee: -0.3, vanilla: -0.4, amber: -0.4, 'warm spicy': -0.4, balsamic: -0.4, nutty: -0.4, cherry: -0.5,
      leather: -0.5, tuberose: -0.6, smoky: -0.6, tropical: -0.6, coconut: -0.6, cinnamon: -0.6, tobacco: -0.6,
      sweet: -0.7, whiskey: -0.7, rum: -0.7, cacao: -0.7, honey: -0.7, chocolate: -0.8, oud: -0.8, caramel: -0.9,
      animalic: -0.9,
    },
  },
  {
    id: 'flight',
    label: 'Flight',
    aliases: ['travel', 'plane', 'airplane', 'train', 'road trip', 'commute'],
    icon: 'plane',
    blurb: 'Planes, trains, close seats for hours',
    specific: true,
    slot: 'day',
    phrase: 'a flight',
    outside: 0,
    sealed: true,
    // Hours beside someone who can't move away: the quietest there is, clean
    // and soft over polished. Members' summaries rarely name a flight, so
    // it's checked against the bottles they call inoffensive or safe for
    // close quarters, beside the ones they call overpowering.
    performance: { sillage: -1 },
    profile: {
      musky: 0.7, fresh: 0.6, soapy: 0.6, citrus: 0.5, lavender: 0.5, aromatic: 0.4, green: 0.3, aquatic: 0.3,
      ozonic: 0.3, powdery: 0.3, iris: 0.3, 'fresh spicy': 0.3, woody: 0.2, herbal: 0.2, aldehydic: 0.2, violet: 0.1,
      marine: 0.1,
      floral: 0, salty: 0, mossy: 0,
      rose: -0.1, earthy: -0.1, 'soft spicy': -0.1, lactonic: -0.2, almond: -0.2, fruity: -0.3, 'yellow floral': -0.3,
      'white floral': -0.4, patchouli: -0.4, vanilla: -0.4, amber: -0.4, nutty: -0.4, 'warm spicy': -0.5,
      balsamic: -0.5, coffee: -0.5, cherry: -0.5, tropical: -0.5, coconut: -0.5, cinnamon: -0.6, leather: -0.6,
      sweet: -0.7, smoky: -0.7, tobacco: -0.7, whiskey: -0.7, rum: -0.7, cacao: -0.7, tuberose: -0.8, honey: -0.8,
      chocolate: -0.8, caramel: -0.9, oud: -0.9, animalic: -1,
    },
  },
];

export const occasionById = id => OCCASIONS.find(o => o.id === id);

/** The broad occasions: the ones a bottle's own words and the gap finder's uses name. */
export const BROAD_OCCASIONS = OCCASIONS.filter(o => !o.specific);

const squash = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
/** An occasion by id, label or a former label, any case or spacing ("date", "Date Night", "night out", "everyday"), or null. */
export function findOccasion(text) {
  const q = squash(text);
  return OCCASIONS.find(o => [o.id, o.label, ...(o.aliases ?? [])].some(n => squash(n) === q)) ?? null;
}

// The raw occasion fit (occasionRaw in src/engine.js) that reads as 0 and as 1:
// its 2nd and 98th percentile over the dataset's 8,000 bottles with 500+
// rating votes, never narrower than the accords' fit alone spans (Office's
// top is the accords'). Fitted by `node scripts/fit-occasions.mjs --write`.
export const OCCASION_SCALE = { casual: [-0.097, 0.266], office: [-0.49, 0.446], date: [-0.236, 0.471], nightout: [-0.281, 0.552], formal: [-0.336, 0.402], outdoors: [-0.427, 0.423], cozy: [-0.191, 0.421], gym: [-0.571, 0.468], beach: [-0.35, 0.301], wedding: [-0.145, 0.435], bedtime: [-0.498, 0.358], festive: [-0.254, 0.384], interview: [-0.633, 0.453], flight: [-0.709, 0.386] };
