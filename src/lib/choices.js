import { DRINKS } from './flight.js'
import { haversineKm } from './geo.js'
import { hashString, mulberry32, shuffle } from './rng.js'

export const MIN_DECOY_KM = 700 // every pin is at least this far from every other pin
const MIN_SPAN_RATIO = 0.2 // and at least this fraction of the widest gap, so pins never stack on a phone screen

/**
 * Casual mode: the true origin plus 3 decoys taken from other drinks in the bank, in a seeded order.
 * Decoys prefer the same continent as the answer (so the continent badge alone does not solve it), and are chosen
 * so that all 4 pins are well separated. Returns [{lat, lng}] (4 items when the bank allows it).
 */
export function buildChoices(drink, seed = '', bank = DRINKS) {
  const rand = mulberry32(hashString(`choices:${seed}:${drink.id}`))
  const truth = drink.origin

  // One candidate per distinct place, far enough from the answer.
  const pool = []
  for (const d of shuffle(bank, rand)) {
    if (d.id === drink.id) continue
    if (haversineKm(d.origin, truth) < MIN_DECOY_KM) continue
    if (pool.some((p) => haversineKm(p.origin, d.origin) < MIN_DECOY_KM)) continue
    pool.push(d)
  }

  let best = null
  for (let i = 0; i < pool.length; i++)
    for (let j = i + 1; j < pool.length; j++)
      for (let k = j + 1; k < pool.length; k++) {
        const trio = [pool[i], pool[j], pool[k]]
        const pts = [truth, ...trio.map((d) => d.origin)]
        let min = Infinity
        let max = 0
        for (let a = 0; a < 4; a++)
          for (let b = a + 1; b < 4; b++) {
            const km = haversineKm(pts[a], pts[b])
            min = Math.min(min, km)
            max = Math.max(max, km)
          }
        if (min < MIN_DECOY_KM || min < MIN_SPAN_RATIO * max) continue
        const same = trio.filter((d) => d.continent === drink.continent).length
        const score = same * 1e6 + min // same-continent decoys first, then the best separation
        if (!best || score > best.score) best = { score, trio }
      }

  // Bank too small or too clustered for a clean set: fall back to the farthest available places.
  const decoys = best
    ? best.trio
    : [...pool].sort((a, b) => haversineKm(b.origin, truth) - haversineKm(a.origin, truth)).slice(0, 3)

  const choices = [truth, ...decoys.map((d) => d.origin)].map(({ lat, lng }) => ({ lat, lng }))
  return shuffle(choices, rand)
}
