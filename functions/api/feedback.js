// Cloudflare Pages Function: POST /api/feedback
// Optional player feedback after a game, stored in the KV namespace bound as STATS_KV. No names, emails or IPs are stored.
//
// Body: { playerId: <uuid>, date: 'YYYY-MM-DD', rating?: 1..5, text?: string (max 500), mode?: 'daily'|'practice', difficulty?: 'casual'|'explorer' }
// Needs a rating or some text. Reply: { ok: true }
//
// KV key: f:<date>:<playerId>  (JSON). One entry per player per flight date: sending again replaces it. Entries expire after 180 days.
// Read them in the Cloudflare dashboard: Workers & Pages > KV > the STATS_KV namespace > filter by the prefix "f:".

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const MAX_TEXT = 500
const TTL = 60 * 60 * 24 * 180

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function handleFeedback(request, env, now = Date.now()) {
  if (request.method !== 'POST') return json({ error: 'POST only' }, 405)
  const kv = env?.STATS_KV
  if (!kv) return json({ error: 'STATS_KV is not bound' }, 503)
  let body
  try {
    const text = await request.text()
    if (text.length > 4096) return json({ error: 'too large' }, 413)
    body = JSON.parse(text)
  } catch {
    return json({ error: 'bad json' }, 400)
  }
  const { playerId, date, rating, text, mode, difficulty } = body ?? {}
  if (typeof playerId !== 'string' || !UUID_RE.test(playerId)) return json({ error: 'bad playerId' }, 400)
  if (typeof date !== 'string' || !DATE_RE.test(date)) return json({ error: 'bad date' }, 400)
  const t = Date.parse(`${date}T00:00:00Z`)
  if (!Number.isFinite(t) || Math.abs(t - now) > 2 * 86400000) return json({ error: 'bad date' }, 400)
  if (rating !== undefined && rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return json({ error: 'bad rating' }, 400)
  if (text !== undefined && typeof text !== 'string') return json({ error: 'bad text' }, 400)
  const clean = (text ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
  if (clean.length > MAX_TEXT) return json({ error: 'text too long' }, 400)
  if (!clean && !rating) return json({ error: 'empty' }, 400)
  const entry = {
    rating: rating ?? null,
    text: clean,
    mode: mode === 'daily' || mode === 'practice' ? mode : null,
    difficulty: difficulty === 'casual' || difficulty === 'explorer' ? difficulty : null,
    sentAt: new Date(now).toISOString(),
  }
  await kv.put(`f:${date}:${playerId.toLowerCase()}`, JSON.stringify(entry), { expirationTtl: TTL })
  return json({ ok: true })
}

export const onRequest = ({ request, env }) => handleFeedback(request, env)
