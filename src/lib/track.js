// Anonymous play counting. Sends a random per-device ID plus the flight date to /api/track (a Cloudflare Pages Function).
// Never blocks the game: every failure (offline, local dev with no function, blocked by an ad blocker) is ignored.
const ID_KEY = 'da_player_id'
// Keep in step with MIN_PLAYERS_FOR_PERCENTILE in functions/api/track.js (a test checks both).
export const MIN_PLAYERS_FOR_PERCENTILE = 10
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function makeId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID()
  // Very old browsers: build a v4-shaped UUID from getRandomValues.
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** The anonymous ID of this browser, created on first use. Returns null if storage is unavailable. */
export function getPlayerId() {
  try {
    const have = localStorage.getItem(ID_KEY)
    if (have && UUID_RE.test(have)) return have
    const id = makeId()
    localStorage.setItem(ID_KEY, id)
    return id
  } catch {
    return null
  }
}

/**
 * Fire and forget. Resolves to { todayCompletions, todayStarts, percentile, modeCompletions } or null when it is not available.
 * `percentile` is null until the player's mode has MIN_PLAYERS_FOR_PERCENTILE completions that day.
 */
export async function track(event, { date, score, difficulty } = {}) {
  try {
    const playerId = getPlayerId()
    if (!playerId) return null
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 5000)
    const res = await fetch('/api/track', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ event, playerId, date, ...(event === 'daily_complete' ? { mode: 'daily', score, difficulty } : {}) }),
      signal: ctl.signal,
      keepalive: true,
    }).finally(() => clearTimeout(timer))
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return null
    const j = await res.json()
    const n = j.todayCompletions
    if (!Number.isInteger(n) || n < 0) return null
    const pct = Number.isInteger(j.percentile) && j.percentile >= 0 && j.percentile <= 100 ? j.percentile : null
    const m = Number.isInteger(j.modeCompletions) && j.modeCompletions >= 0 ? j.modeCompletions : 0
    const st = Number.isInteger(j.todayStarts) && j.todayStarts >= 0 ? j.todayStarts : null
    return { todayCompletions: n, todayStarts: st, percentile: pct, modeCompletions: m }
  } catch {
    return null
  }
}
