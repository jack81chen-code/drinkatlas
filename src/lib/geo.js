const R_KM = 6371.0088
const rad = (d) => (d * Math.PI) / 180
const deg = (r) => (r * 180) / Math.PI

/** Great-circle distance in km between two {lat, lng} points. */
export function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Points along the geodesic from a to b as [lng, lat] pairs.
 * Longitudes are unwrapped so the line is continuous across the antimeridian
 * (MapLibre renders world copies, so values beyond +-180 are fine).
 */
export function greatCircle(a, b, steps = 96) {
  const p1 = rad(a.lat)
  const l1 = rad(a.lng)
  const p2 = rad(b.lat)
  const l2 = rad(b.lng)
  const d = haversineKm(a, b) / R_KM
  if (d < 1e-9) return [[a.lng, a.lat], [b.lng, b.lat]]

  const out = []
  let prev = a.lng
  for (let i = 0; i <= steps; i++) {
    const f = i / steps
    const A = Math.sin((1 - f) * d) / Math.sin(d)
    const B = Math.sin(f * d) / Math.sin(d)
    const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2)
    const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2)
    const z = A * Math.sin(p1) + B * Math.sin(p2)
    const lat = deg(Math.atan2(z, Math.hypot(x, y)))
    let lng = deg(Math.atan2(y, x))
    while (lng - prev > 180) lng -= 360
    while (prev - lng > 180) lng += 360
    prev = lng
    out.push([lng, lat])
  }
  return out
}

/**
 * 0 to 1000 points. Full marks within 300 km, then a smooth ease-out (smoothstep) down to 0 points at 6,000 km and beyond.
 * Smoothstep has zero slope at both ends, so there is no kink at 300 km and no cliff at 6,000 km.
 * Examples: 1,000 km = 958, 3,000 km = 539, 5,000 km = 82.
 */
export const FULL_MARKS_KM = 300
export const ZERO_POINTS_KM = 6000
export function scoreFromKm(km) {
  if (km <= FULL_MARKS_KM) return 1000
  if (km >= ZERO_POINTS_KM) return 0
  const t = (km - FULL_MARKS_KM) / (ZERO_POINTS_KM - FULL_MARKS_KM)
  return Math.round(1000 * (1 - t * t * (3 - 2 * t)))
}

/** Casual mode scores right or wrong, not distance: 1,000 for the true origin pin, 100 for any decoy. */
export const CASUAL_RIGHT = 1000
export const CASUAL_WRONG = 100
export const casualScore = (correct) => (correct ? CASUAL_RIGHT : CASUAL_WRONG)

/** Points charged when a clue is unlocked: clue 1 is free, clue 2 costs 75, clue 3 costs 150. */
export const CLUE_COSTS = [0, 75, 150]
export const cluePenalty = (cluesOpened) => CLUE_COSTS.slice(0, cluesOpened).reduce((a, b) => a + b, 0)
/** Highest score still possible this round with `cluesOpened` clues unlocked. */
export const roundMax = (cluesOpened) => 1000 - cluePenalty(cluesOpened)

export function formatKm(km) {
  return `${Math.round(km).toLocaleString('en-US')} km`
}
