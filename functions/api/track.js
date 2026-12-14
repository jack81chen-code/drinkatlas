// Cloudflare Pages Function: POST /api/track
// Anonymous play counters in the KV namespace bound as STATS_KV. No logins, no IPs, no cookies are stored.
//
// Body: { event: 'game_start' | 'daily_complete', playerId: <uuid>, date: 'YYYY-MM-DD', mode?: 'daily', score?: 0..5000 }
// Reply: { todayCompletions: number }  (completions counted for that flight date)
//
// KV keys (all expire, so nothing is kept for long):
//   c:<date>:starts        number of players who started that day
//   c:<date>:completions   number of players who finished that day's Daily
//   c:<date>:score         sum of their final scores
//   p:<date>:<event>:<id>  marker that this player was already counted for that event and date (expires after 3 days)
// A player is counted once per event per date, so retries and refreshes do not inflate the numbers.
// KV has no atomic increment, so two requests in the same instant can lose a count: treat the numbers as approximate.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const COUNTER_TTL = 60 * 60 * 24 * 90 // keep daily counters for 90 days
const MARKER_TTL = 60 * 60 * 24 * 3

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
  }

  const marker = `p:${date}:${event}:${playerId.toLowerCase()}`
  const first = (await kv.get(marker)) == null
  if (first) {
    await kv.put(marker, '1', { expirationTtl: MARKER_TTL })
    if (event === 'game_start') {
      const k = `c:${date}:starts`
      await kv.put(k, String((await readCount(kv, k)) + 1), { expirationTtl: COUNTER_TTL })
    } else {
      await kv.put(completionsKey, String((await readCount(kv, completionsKey)) + 1), { expirationTtl: COUNTER_TTL })
      const sk = `c:${date}:score`
      await kv.put(sk, String((await readCount(kv, sk)) + body.score), { expirationTtl: COUNTER_TTL })
    }
  }
  return json({ todayCompletions: await readCount(kv, completionsKey) })
}

export const onRequest = ({ request, env }) => handleTrack(request, env)
