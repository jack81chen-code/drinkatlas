// Continent hint for Casual mode. Stored on every drink as `continent` (checked by scripts/validate-data.mjs);
// scripts/build-drink-bank.js fills it for new drinks with continentFor().
export const CONTINENTS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania']

// By country name, so political choices are explicit (Madeira is Portugal, so Europe; Puerto Rico is North America).
const BY_COUNTRY = {
  Ireland: 'Europe', Czechia: 'Europe', Belgium: 'Europe', France: 'Europe', Germany: 'Europe', Portugal: 'Europe',
  Spain: 'Europe', Italy: 'Europe', 'United Kingdom': 'Europe', Scotland: 'Europe', England: 'Europe', Poland: 'Europe',
  Hungary: 'Europe', Lithuania: 'Europe', Ukraine: 'Europe', Russia: 'Europe', Netherlands: 'Europe', Austria: 'Europe',
  Switzerland: 'Europe', Greece: 'Europe', Sweden: 'Europe', Norway: 'Europe', Denmark: 'Europe', Finland: 'Europe',
  Ethiopia: 'Africa', 'South Africa': 'Africa', Morocco: 'Africa', Kenya: 'Africa', Nigeria: 'Africa', Egypt: 'Africa',
  Japan: 'Asia', 'South Korea': 'Asia', China: 'Asia', India: 'Asia', Thailand: 'Asia', Vietnam: 'Asia', Turkey: 'Asia',
  Georgia: 'Asia', Armenia: 'Asia', Taiwan: 'Asia', Philippines: 'Asia', Indonesia: 'Asia',
  Mexico: 'North America', 'United States': 'North America', Canada: 'North America', 'Puerto Rico': 'North America',
  Cuba: 'North America', Jamaica: 'North America',
  Barbados: 'North America', 'France (Martinique)': 'North America',
  Tunisia: 'Africa', Tanzania: 'Africa', Senegal: 'Africa', Iran: 'Asia', Lebanon: 'Asia', Malaysia: 'Asia',
  Bulgaria: 'Europe', Fiji: 'Oceania',
  Wales: 'Europe', Cyprus: 'Asia', Mongolia: 'Asia', 'Sri Lanka': 'Asia', Nepal: 'Asia', Ghana: 'Africa', Croatia: 'Europe',
  Argentina: 'South America', Peru: 'South America', Chile: 'South America', Brazil: 'South America',
  Colombia: 'South America', Uruguay: 'South America', Bolivia: 'South America',
  Australia: 'Oceania', 'New Zealand': 'Oceania',
}

/** Rough fallback for countries that are not in the table. Only used when the country is unknown. */
export function continentFromCoords({ lat, lng }) {
  if (lng < -25) return lat >= 7.5 ? 'North America' : 'South America'
  if (lat < -10 && lng > 110) return 'Oceania'
  if (lng >= -20 && lng <= 52 && lat >= -36 && lat < 35 && !(lng > 32 && lat > 12 && lat > 29)) return 'Africa'
  if (lng >= -25 && lng <= 60 && lat >= 35) return 'Europe'
  return 'Asia'
}

/** "Ukraine and Russia" and "Scotland, United Kingdom" resolve through their parts; coordinates are the fallback. */
export function continentFor({ country = '', origin }) {
  for (const part of String(country).split(/,| and /).map((s) => s.trim())) {
    if (BY_COUNTRY[part]) return BY_COUNTRY[part]
  }
  return origin ? continentFromCoords(origin) : undefined
}
