/** Places whose people are not stored while the region is switched off in Settings. */
export const REGIONS = {
  eu_eea: 'European Union and EEA',
  uk: 'United Kingdom',
  ch: 'Switzerland',
} as const;
export type Region = keyof typeof REGIONS;

const PLACES: Record<Region, string[]> = {
  eu_eea: ['austria', 'belgium', 'bulgaria', 'croatia', 'cyprus', 'czechia', 'czech republic', 'denmark', 'estonia', 'finland', 'france', 'germany', 'greece', 'hungary', 'iceland', 'ireland', 'italy', 'latvia', 'liechtenstein', 'lithuania', 'luxembourg', 'malta', 'netherlands', 'the netherlands', 'norway', 'poland', 'portugal', 'romania', 'slovakia', 'slovenia', 'spain', 'sweden', 'deutschland', 'españa', 'italia', 'nederland', 'polska', 'eu', 'european union', 'emea', 'europe',
    'amsterdam', 'rotterdam', 'berlin', 'munich', 'münchen', 'hamburg', 'frankfurt', 'cologne', 'stuttgart', 'paris', 'lyon', 'toulouse', 'madrid', 'barcelona', 'lisbon', 'porto', 'rome', 'milan', 'turin', 'vienna', 'brussels', 'antwerp', 'copenhagen', 'stockholm', 'gothenburg', 'oslo', 'helsinki', 'warsaw', 'krakow', 'kraków', 'wroclaw', 'prague', 'brno', 'budapest', 'bucharest', 'sofia', 'zagreb', 'athens', 'tallinn', 'riga', 'vilnius', 'dublin', 'cork', 'reykjavik', 'eindhoven', 'utrecht', 'the hague'],
  uk: ['united kingdom', 'uk', 'u.k.', 'gb', 'great britain', 'england', 'scotland', 'wales', 'northern ireland', 'london', 'manchester', 'birmingham', 'edinburgh', 'glasgow', 'bristol', 'leeds', 'liverpool', 'cambridge', 'oxford', 'belfast', 'cardiff', 'reading', 'sheffield', 'newcastle'],
  ch: ['switzerland', 'schweiz', 'suisse', 'zurich', 'zürich', 'geneva', 'genève', 'basel', 'bern', 'lausanne'],
};
const US_STATES = 'al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc'.split(' ');
const STATE_NAMES = ['alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire', 'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming'];
/** Outside the listed regions, so "Paris, TX", "London, Ontario" and "Cambridge, Massachusetts, United States" are kept. */
const ELSEWHERE = new Set(['usa', 'us', 'u.s.', 'united states', 'united states of america', 'canada', 'ontario', 'australia', 'new zealand', 'india', 'japan', 'singapore', 'brazil', 'mexico', 'israel', 'south africa', ...STATE_NAMES]);

/** The region a written location falls in, or null. Reads the last part first: the country, when there is one. */
export function regionOf(location: string | null | undefined): Region | null {
  if (!location) return null;
  const parts = location.toLowerCase().replace(/\b(greater|area|metropolitan|metro|region)\b/g, ' ').split(/[,/;|()]| - /).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean).reverse();
  for (const [i, p] of parts.entries()) {
    if (ELSEWHERE.has(p) || (parts.length > 1 && i === 0 && US_STATES.includes(p))) return null;
    for (const region of Object.keys(PLACES) as Region[]) if (PLACES[region].includes(p)) return region;
  }
  return null;
}
