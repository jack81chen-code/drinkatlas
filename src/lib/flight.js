import allDrinks from '../data/drinks.json'
import { FAMILIES } from '../data/families.js'
import { hashString, mulberry32, shuffle } from './rng.js'

export const ROUNDS = 5
// Drafts (made by scripts/build-drink-bank.js) lack clues or sensory data and are never played.
export const isPlayable = (d) =>
  !d.draft && d.origin && d.sensory && Array.isArray(d.clues) && d.clues.length === 3
const drinks = allDrinks.filter(isPlayable)
export const DRINKS = drinks
// Daily flights only use undisputed origins; Practice and Casual decoys use the whole bank.
export const isDailyEligible = (d) => d.origin.precision !== 'disputed'
const dailyDrinks = drinks.filter(isDailyEligible)
export const DRINK_BY_ID = Object.fromEntries(drinks.map((d) => [d.id, d]))

// Launch day is #1. (Daily flights are seeded by date and family rotation by this number.)
const EPOCH = Date.UTC(2026, 11, 14)

export function localDateStr(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function dayNumber(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Math.floor((Date.UTC(y, m - 1, d) - EPOCH) / 86400000) + 1
}

/** Families that actually have drinks in the dataset. */
function availableFamilies() {
  const have = new Set(drinks.map((d) => d.family)) // every family has at least 2 undisputed drinks, checked by validate:data
  return FAMILIES.map((f) => f.id).filter((id) => have.has(id))
}

/**
 * Daily Flight: 5 rounds, 5 different families. The family order is a seeded
 * permutation that changes every two days; even days use the first half of it
 * and odd days the second half, so all 10 families are covered every 2 days.
 */
export function buildDailyFlight(dateStr) {
  const day = dayNumber(dateStr)
  const fams = availableFamilies()
  const block = Math.floor(day / 2)
  const half = ((day % 2) + 2) % 2
  const perm = shuffle(fams, mulberry32(hashString(`perm:${block}`)))
  const picked = Array.from({ length: Math.min(ROUNDS, perm.length) }, (_, i) => perm[(half * ROUNDS + i) % perm.length])
  return pickDrinks(picked, mulberry32(hashString(`daily:${dateStr}`)), dailyDrinks)
}

/** Practice flight: random families, random drinks. */
export function buildPracticeFlight() {
  const rand = mulberry32(hashString(`practice:${Math.random()}:${Date.now()}`))
  const picked = shuffle(availableFamilies(), rand).slice(0, ROUNDS)
  return pickDrinks(picked, rand)
}

function pickDrinks(familyIds, rand, bank = drinks) {
  const ids = familyIds.map((fam) => {
    const pool = bank.filter((d) => d.family === fam)
    return pool[Math.floor(rand() * pool.length)].id
  })
  return shuffle(ids, rand)
}
