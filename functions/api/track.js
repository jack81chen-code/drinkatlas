// Cloudflare Pages Function: POST /api/track
// Anonymous play counters in the KV namespace bound as STATS_KV. No logins, no IPs, no cookies are stored.
//
// Body: { event: 'game_start' | 'daily_complete', playerId: <uuid>, date: 'YYYY-MM-DD',
//         mode?: 'daily', score?: 0..5000, difficulty?: 'casual' | 'explorer' }
// Reply: { todayCompletions, todayStarts, percentile, modeCompletions, difficulty }
//   todayCompletions  all completions counted for that flight date
//   todayStarts       all players who started (opened) that flight date
//   modeCompletions   completions in the player's own mode (casual or explorer) with a score histogram
//   percentile        0..100, the share of the OTHER players in that mode this player beat; null until modeCompletions >= 10
//
// KV keys (all expire, so nothing is kept for long):
//   c:<date>:starts        number of players who started that day
//   c:<date>:completions   number of players who finished that day's Daily
//   c:<date>:score         sum of their final scores
//   c:<date>:<mode>:completions   completions per mode (mode = casual | explorer)
//   h:<date>:<mode>:<bucket>      score histogram per mode, 250-point buckets: 0 = 0..249 ... 19 = 4750..4999, 20 = 5000
//   p:<date>:<event>:<id>  marker that this player was already counted for that event and date (expires after 3 days);
//                          for daily_complete it holds '<mode>:<score>' so a repeat call answers with the FIRST score
// A player is counted once per event per date, so retries and refreshes do not inflate the numbers.
// KV has no atomic increment, so two requests in the same instant can lose a count: treat the numbers as approximate.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const COUNTER_TTL = 60 * 60 * 24 * 90 // keep daily counters for 90 days
const MARKER_TTL = 60 * 60 * 24 * 3
export const BUCKET_SIZE = 250
export const BUCKETS = 21 // 0..20, the last one holds only a perfect 5,000
export const MIN_PLAYERS_FOR_PERCENTILE = 10
const MODES = ['casual', 'explorer']

export const bucketOf = (score) => Math.min(BUCKETS - 1, Math.floor(score / BUCKET_SIZE))

/**
 * Percentile from a histogram: the share of the OTHER players in the same mode that this player beat.
 * Players in lower buckets count as beaten, players in the same bucket count as half beaten (the buckets are coarse, so
 * ties inside a bucket cannot be told apart). The player is part of `counts`. Returns null if there are fewer than
 * MIN_PLAYERS_FOR_PERCENTILE players in total, so a tiny group never produces a misleading number.
 */
export function percentileFrom(counts, score) {
  const total = counts.reduce((a, b) => a + b, 0)
  if (total < MIN_PLAYERS_FOR_PERCENTILE) return null
  const own = bucketOf(score)
  let below = 0
  for (let i = 0; i < own; i++) below += counts[i]
  const sameOthers = Math.max(0, counts[own] - 1)
  const others = total - 1
  return Math.round((100 * (below + 0.5 * sameOthers)) / others)
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

/** The flight date must be within a day of the server's UTC date (players live in every time zone). */
function dateIsPlausible(date, now = Date.now()) {
  if (!DATE_RE.test(date)) return false
  const t = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(t) && Math.abs(t - now) <= 2 * 86400000
}

async function readCount(kv, key) {
  const n = parseInt((await kv.get(key)) ?? '0', 10)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export async function handleTrack(request, env, now = Date.now()) {
  if (request.method !== 'POST') return json({ error: 'POST only' }, 405)
  const kv = env?.STATS_KV
  if (!kv) return json({ error: 'STATS_KV is not bound' }, 503)

  const len = Number(request.headers.get('content-length') || 0)
  if (len > 2048) return json({ error: 'too large' }, 413)
  let body
  try {
    const text = await request.text()
    if (text.length > 2048) return json({ error: 'too large' }, 413)
    body = JSON.parse(text)
  } catch {
    return json({ error: 'bad json' }, 400)
  }

  const { event, playerId, date } = body ?? {}
  if (event !== 'game_start' && event !== 'daily_complete') return json({ error: 'unknown event' }, 400)
  if (typeof playerId !== 'string' || !UUID_RE.test(playerId)) return json({ error: 'bad playerId' }, 400)
  if (typeof date !== 'string' || !dateIsPlausible(date, now)) return json({ error: 'bad date' }, 400)

  const completionsKey = `c:${date}:completions`
  if (event === 'daily_complete') {
    // Only Daily flights with a valid score count; Practice flights are ignored (but still answered).
    const score = body.score
    const valid = body.mode === 'daily' && Number.isInteger(score) && score >= 0 && score <= 5000
    if (!valid) return json({ error: 'bad score or mode' }, 400)
    if (body.difficulty !== undefined && !MODES.includes(body.difficulty)) return json({ error: 'bad difficulty' }, 400)
  }

  const marker = `p:${date}:${event}:${playerId.toLowerCase()}`
  const stored = await kv.get(marker)
  const first = stored == null
  // The mode and score this player is ranked with: the first ones they sent (stored), not whatever a repeat call says.
  let mode = MODES.includes(body.difficulty) ? body.difficulty : null
  let score = body.score
  if (event === 'daily_complete' && !first) {
    const m = /^(casual|explorer):(\d+)$/.exec(stored)
    if (m) [mode, score] = [m[1], Number(m[2])] // markers written before percentiles existed hold '1': the request's values are used
  }
  if (first) {
    await kv.put(marker, event === 'daily_complete' && mode ? `${mode}:${score}` : '1', { expirationTtl: MARKER_TTL })
    if (event === 'game_start') {
      const k = `c:${date}:starts`
      await kv.put(k, String((await readCount(kv, k)) + 1), { expirationTtl: COUNTER_TTL })
    } else {
      await kv.put(completionsKey, String((await readCount(kv, completionsKey)) + 1), { expirationTtl: COUNTER_TTL })
      const sk = `c:${date}:score`
      await kv.put(sk, String((await readCount(kv, sk)) + score), { expirationTtl: COUNTER_TTL })
      if (mode) {
        const mk = `c:${date}:${mode}:completions`
        await kv.put(mk, String((await readCount(kv, mk)) + 1), { expirationTtl: COUNTER_TTL })
        const hk = `h:${date}:${mode}:${bucketOf(score)}`
        await kv.put(hk, String((await readCount(kv, hk)) + 1), { expirationTtl: COUNTER_TTL })
      }
    }
  }
  const out = { todayCompletions: await readCount(kv, completionsKey), todayStarts: await readCount(kv, `c:${date}:starts`), percentile: null, modeCompletions: 0, difficulty: mode }
  if (event === 'daily_complete' && mode) {
    out.modeCompletions = await readCount(kv, `c:${date}:${mode}:completions`)
    if (out.modeCompletions >= MIN_PLAYERS_FOR_PERCENTILE) {
      const counts = await Promise.all(Array.from({ length: BUCKETS }, (_, i) => readCount(kv, `h:${date}:${mode}:${i}`)))
      out.percentile = percentileFrom(counts, score)
    }
  }
  return json(out)
}

export const onRequest = ({ request, env }) => handleTrack(request, env)
