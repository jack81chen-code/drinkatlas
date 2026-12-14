// Local-only stats and streaks (no account). Stored in localStorage under KEYS.stats and counted for Daily flights only,
// once per day. Practice flights do not count, so a streak means "played the Daily on consecutive days".
import { KEYS, load, save } from './storage.js'
import { RANKS } from './rank.js'

export const emptyStats = () => ({
  gamesPlayed: 0,
  currentStreak: 0,
  maxStreak: 0,
  totalPoints: 0,
  bestFlightScore: 0,
  lastCompletedDate: null, // 'YYYY-MM-DD' in the player's local time
  lastDifficulty: 'explorer', // mode of the latest completed Daily, used for the rank title
})

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
/** Whole days between two YYYY-MM-DD strings (UTC maths on the date parts, so daylight saving cannot shift it). */
export function daysBetween(a, b) {
  const t = (s) => {
    const [y, m, d] = s.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((t(b) - t(a)) / 86400000)
}

/** Clean any stored or imported object into valid stats. Returns null if it is not usable at all. */
export function sanitizeStats(raw) {
  if (!raw || typeof raw !== 'object') return null
  const int = (v, max) => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0)
  const s = {
    gamesPlayed: int(raw.gamesPlayed, 100000),
    currentStreak: int(raw.currentStreak, 100000),
    maxStreak: int(raw.maxStreak, 100000),
    totalPoints: int(raw.totalPoints, 1e9),
    bestFlightScore: int(raw.bestFlightScore, 5000),
    lastCompletedDate: typeof raw.lastCompletedDate === 'string' && DATE_RE.test(raw.lastCompletedDate) ? raw.lastCompletedDate : null,
    lastDifficulty: raw.lastDifficulty === 'casual' ? 'casual' : 'explorer',
  }
  s.maxStreak = Math.max(s.maxStreak, s.currentStreak)
  return s
}

export function loadStats() {
  return sanitizeStats(load(KEYS.stats)) ?? emptyStats()
}

/** Add one finished Daily flight. Idempotent for a date: a second call for the same date changes nothing. */
export function recordFlight(stats, date, total, difficulty) {
  if (stats.lastCompletedDate === date) return stats
  const gap = stats.lastCompletedDate ? daysBetween(stats.lastCompletedDate, date) : null
  const currentStreak = gap === 1 ? stats.currentStreak + 1 : 1
  return {
    gamesPlayed: stats.gamesPlayed + 1,
    currentStreak,
    maxStreak: Math.max(stats.maxStreak, currentStreak),
    totalPoints: stats.totalPoints + total,
    bestFlightScore: Math.max(stats.bestFlightScore, total),
    lastCompletedDate: date,
    lastDifficulty: difficulty === 'casual' ? 'casual' : 'explorer',
  }
}

/** The streak to show today: it is already broken if the last Daily was before yesterday. */
export function streakToday(stats, today) {
  if (!stats.lastCompletedDate) return 0
  const gap = daysBetween(stats.lastCompletedDate, today)
  return gap <= 1 ? stats.currentStreak : 0
}

export const averageScore = (s) => (s.gamesPlayed ? Math.round(s.totalPoints / s.gamesPlayed) : 0)

/** Rank title from the average flight score, using the bars of the mode played last. */
export function rankTitle(s) {
  if (!s.gamesPlayed) return null
  const avg = averageScore(s)
  const key = s.lastDifficulty === 'casual' ? 'casual' : 'explorer'
  return RANKS.find((r) => avg >= r[key]).title
}

// ---- Backup code: "DA1." + Base64 of JSON { v, stats, palate }. No secret and no signature, so it can be edited by hand. ----
const PREFIX = 'DA1.'

const b64 = {
  enc: (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str))),
  dec: (s) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))),
}

function sanitizePalate(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [fam, v] of Object.entries(raw)) {
    if (!/^[a-z]{2,20}$/.test(fam) || !v || typeof v !== 'object') continue
    const sum = Number(v.sum), n = Number(v.n)
    if (Number.isFinite(sum) && Number.isFinite(n) && n > 0 && sum >= 0) out[fam] = { sum: Math.min(sum, 1e8), n: Math.min(Math.floor(n), 1e6) }
  }
  return out
}

export function encodeBackup(stats, palate) {
  return PREFIX + b64.enc(JSON.stringify({ v: 1, stats, palate }))
}

/** Returns { stats, palate } or throws an Error with a message that is safe to show the player. */
export function decodeBackup(code) {
  const text = String(code || '').trim().replace(/\s+/g, '')
  if (!text.startsWith(PREFIX) || text.length > 20000) throw new Error('This is not a DrinkAtlas backup code.')
  let obj
  try {
    obj = JSON.parse(b64.dec(text.slice(PREFIX.length)))
  } catch {
    throw new Error('The code is damaged. Copy it again in full.')
  }
  if (!obj || obj.v !== 1) throw new Error('This backup is from a different version.')
  const stats = sanitizeStats(obj.stats)
  if (!stats) throw new Error('The code has no stats in it.')
  return { stats, palate: sanitizePalate(obj.palate) }
}

