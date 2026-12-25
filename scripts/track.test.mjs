// Run: npm run test:bank
import test from 'node:test'
import assert from 'node:assert/strict'
import { handleTrack, percentileFrom, bucketOf, BUCKETS, MIN_PLAYERS_FOR_PERCENTILE } from '../functions/api/track.js'
import { MIN_PLAYERS_FOR_PERCENTILE as CLIENT_MIN } from '../src/lib/track.js'

class FakeKV {
  m = new Map()
  async get(k) { return this.m.has(k) ? this.m.get(k) : null }
  async put(k, v, opts) { assert.ok(opts?.expirationTtl > 0, 'every key expires'); this.m.set(k, v) }
}
const NOW = Date.parse('2026-03-02T12:00:00Z')
const ID1 = '11111111-1111-4111-8111-111111111111'
const ID2 = '22222222-2222-4222-8222-222222222222'
const post = (env, body, now = NOW) =>
  handleTrack(new Request('https://x.test/api/track', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }), env, now)
const done = (id, score = 3000, date = '2026-03-02', difficulty) => ({ event: 'daily_complete', playerId: id, date, mode: 'daily', score, ...(difficulty ? { difficulty } : {}) })
const tc = async (res) => (await res.json()).todayCompletions

test('track: counts each player once per event and date, and returns todayCompletions', async () => {
  const env = { STATS_KV: new FakeKV() }
  assert.equal(await tc(await post(env, { event: 'game_start', playerId: ID1, date: '2026-03-02' })), 0)
  assert.equal(await tc(await post(env, done(ID1))), 1)
  assert.equal(await tc(await post(env, done(ID1, 4900))), 1, 'repeat for same player is not counted')
  assert.equal(await tc(await post(env, done(ID2, 1000))), 2)
  assert.equal(await tc(await post(env, done(ID1, 3000, '2026-03-01'))), 1, 'counts are per flight date')
  await post(env, { event: 'game_start', playerId: ID2, date: '2026-03-02' })
  await post(env, { event: 'game_start', playerId: ID2, date: '2026-03-02' })
  assert.equal(env.STATS_KV.m.get('c:2026-03-02:starts'), '2')
  assert.equal((await (await post(env, done(ID1))).json()).todayStarts, 2, 'reply includes starts alongside completions')
  assert.equal(env.STATS_KV.m.get('c:2026-03-02:score'), '4000', 'only the first score of each player is added')
})

test('track: rejects bad input and wrong methods without writing', async () => {
  const kv = new FakeKV(); const env = { STATS_KV: kv }
  const cases = [
    [{ event: 'hack', playerId: ID1, date: '2026-03-02' }, 400],
    [{ event: 'game_start', playerId: 'nope', date: '2026-03-02' }, 400],
    [{ event: 'game_start', playerId: ID1, date: '2026-3-2' }, 400],
    [{ event: 'game_start', playerId: ID1, date: '2030-01-01' }, 400],
    [{ event: 'game_start', playerId: ID1, date: '2020-01-01' }, 400],
    [{ ...done(ID1), score: 5001 }, 400],
    [{ ...done(ID1), score: -1 }, 400],
    [{ ...done(ID1), score: 12.5 }, 400],
    [{ ...done(ID1), score: '3000' }, 400],
    [{ ...done(ID1), mode: 'practice' }, 400],
    [{ ...done(ID1), difficulty: 'hard' }, 400],
    [{ ...done(ID1), difficulty: 7 }, 400],
    ['not json', 400],
    ['{"event":"game_start","pad":"' + 'x'.repeat(3000) + '"}', 413],
  ]
  for (const [body, status] of cases) assert.equal((await post(env, body)).status, status, JSON.stringify(body).slice(0, 80))
  assert.equal(kv.m.size, 0, 'nothing written')
  assert.equal((await handleTrack(new Request('https://x.test/api/track'), env, NOW)).status, 405)
  assert.equal((await post({}, { event: 'game_start', playerId: ID1, date: '2026-03-02' })).status, 503, 'no KV bound')
})

test('percentile: mid-rank maths on a histogram', () => {
  const h = (pairs) => { const a = Array(BUCKETS).fill(0); for (const [score, n] of pairs) a[bucketOf(score)] += n; return a }
  assert.equal(BUCKETS, 21)
  assert.deepEqual([0, 249, 250, 4999, 5000, 5001].map(bucketOf), [0, 0, 1, 19, 20, 20])
  // 10 players: you (3,000) with 4 below and 5 above, none in your bucket: beat 4 of 9 others
  assert.equal(percentileFrom(h([[500, 4], [3000, 1], [4500, 5]]), 3000), Math.round((100 * 4) / 9))
  // top of the group and bottom of the group
  assert.equal(percentileFrom(h([[500, 9], [4500, 1]]), 4500), 100)
  assert.equal(percentileFrom(h([[500, 1], [4500, 9]]), 500), 0)
  // ties inside a bucket count as half: 10 players all in one bucket, you are one of them: 0.5 * 9 / 9 = 50
  assert.equal(percentileFrom(h([[3000, 10]]), 3010), 50)
  // a perfect 5,000 has its own bucket and beats everyone else in the 4,750 to 4,999 bucket
  assert.equal(percentileFrom(h([[4800, 9], [5000, 1]]), 5000), 100)
  // the threshold is on the number of players in the histogram
  assert.equal(MIN_PLAYERS_FOR_PERCENTILE, 10)
  assert.equal(CLIENT_MIN, MIN_PLAYERS_FOR_PERCENTILE, 'client and server use the same threshold')
  assert.equal(percentileFrom(h([[500, 8], [3000, 1]]), 3000), null, '9 players: not enough')
  assert.notEqual(percentileFrom(h([[500, 9], [3000, 1]]), 3000), null, '10 players: enough')
  for (const sc of [0, 1000, 4999, 5000]) { const p = percentileFrom(h([[sc, 10]]), sc); assert.ok(p >= 0 && p <= 100) }
})

test('track: per-mode histograms, threshold of 10, first score is used, modes are separate', async () => {
  const kv = new FakeKV(); const env = { STATS_KV: kv }
  const ids = Array.from({ length: 12 }, (_, i) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`)
  const casualIds = ids.slice(0, 9), explorerIds = ids.slice(9)
  // 9 Casual players, scores 1,000 to 4,000 in steps of 250 (each in its own bucket)
  let last
  for (const [i, id] of casualIds.entries()) {
    last = await (await post(env, done(id, 1000 + i * 375, '2026-03-02', 'casual'))).json()
    assert.equal(last.percentile, null, `casual player ${i + 1}: below 10 players, no percentile`)
    assert.equal(last.modeCompletions, i + 1)
  }
  // 3 Explorer players do not count towards Casual
  const e = await (await post(env, done(explorerIds[0], 4000, '2026-03-02', 'explorer'))).json()
  assert.equal(e.modeCompletions, 1)
  assert.equal(e.todayCompletions, 10, 'todayCompletions counts both modes')
  assert.equal(e.percentile, null)
  // the 10th Casual player is the first one who gets a percentile
  const best = await (await post(env, done('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 4900, '2026-03-02', 'casual'))).json()
  assert.equal(best.modeCompletions, 10)
  assert.equal(best.percentile, 100, 'top score beats all 9 others')
  assert.equal(best.difficulty, 'casual')
  // an earlier player asks again later: still ranked with their first score, and now has a percentile
  const again = await (await post(env, done(casualIds[0], 5000, '2026-03-02', 'explorer'))).json()
  assert.equal(again.difficulty, 'casual', 'mode stays the first one sent')
  assert.equal(again.percentile, 0, 'lowest first score beats nobody, even if a repeat call claims 5,000')
  assert.equal(again.modeCompletions, 10)
  // histogram keys exist, all expire (FakeKV asserts a TTL), and sum to the mode total
  const hist = [...kv.m.entries()].filter(([k]) => k.startsWith('h:2026-03-02:casual:')).reduce((a, [, v]) => a + Number(v), 0)
  assert.equal(hist, 10)
  assert.equal(kv.m.get('c:2026-03-02:explorer:completions'), '1')
  // another date has its own histogram
  const other = await (await post(env, done(ids[0], 2000, '2026-03-01', 'casual'))).json()
  assert.equal(other.modeCompletions, 1)
})

test('track: clients without a difficulty (older pages) and markers from before percentiles still work', async () => {
  const env = { STATS_KV: new FakeKV() }
  const old = await (await post(env, done(ID1, 3000))).json() // no difficulty: counted, no histogram
  assert.deepEqual([old.todayCompletions, old.percentile, old.modeCompletions, old.difficulty], [1, null, 0, null])
  // a marker written by the previous version holds '1': a repeat call with a difficulty must not double count
  env.STATS_KV.m.set('p:2026-03-02:daily_complete:' + ID2, '1')
  const rep = await (await post(env, done(ID2, 2000, '2026-03-02', 'explorer'))).json()
  assert.equal(rep.modeCompletions, 0, 'not added to a histogram afterwards')
  assert.equal(rep.todayCompletions, 1)
})

import { handleFeedback, MAX_TEXT } from '../functions/api/feedback.js'
import { MAX_FEEDBACK_TEXT, sendFeedback } from '../src/lib/track.js'
const fb = (env, body) => handleFeedback(new Request('https://x.test/api/feedback', { method: 'POST', body: JSON.stringify(body) }), env, NOW)

test('feedback: stores one entry per player per date, validates input', async () => {
  const kv = new FakeKV(); const env = { STATS_KV: kv }
  assert.equal(MAX_TEXT, MAX_FEEDBACK_TEXT, 'client and server limits match')
  assert.equal((await fb(env, { playerId: ID1, date: '2026-03-02', rating: 4, text: ' nice\u0000 ', mode: 'daily', difficulty: 'casual' })).status, 200)
  const e = JSON.parse(kv.m.get(`f:2026-03-02:${ID1}`))
  assert.deepEqual([e.rating, e.text, e.mode, e.difficulty], [4, 'nice', 'daily', 'casual'])
  await fb(env, { playerId: ID1, date: '2026-03-02', text: 'second' })
  assert.equal([...kv.m.keys()].filter((k) => k.startsWith('f:')).length, 1, 'repeat replaces')
  for (const bad of [
    { playerId: 'x', date: '2026-03-02', text: 'a' },
    { playerId: ID1, date: '2030-01-01', text: 'a' },
    { playerId: ID1, date: '2026-03-02' },
    { playerId: ID1, date: '2026-03-02', text: '   ' },
    { playerId: ID1, date: '2026-03-02', rating: 9 },
    { playerId: ID1, date: '2026-03-02', text: 'x'.repeat(MAX_TEXT + 1) },
    { playerId: ID1, date: '2026-03-02', text: 5 },
  ]) assert.equal((await fb(env, bad)).status, 400, JSON.stringify(bad).slice(0, 60))
  assert.equal((await handleFeedback(new Request('https://x.test/', { method: 'GET' }), env, NOW)).status, 405)
  assert.equal((await fb({}, { playerId: ID1, date: '2026-03-02', text: 'a' })).status, 503)
})

test('feedback: the game sends only the rating and comment to the studio, with no headers, cookies or ID', async (t) => {
  const real = globalThis.fetch; t.after(() => { globalThis.fetch = real })
  let sent, reply = () => new Response(JSON.stringify({ ok: true, code: 'ABCD-2345' }), { status: 201 })
  globalThis.fetch = async (url, init) => { sent = { url, init }; return reply() }
  assert.deepEqual(await sendFeedback({ rating: 4, text: ' nice ' }), { ok: true, code: 'ABCD-2345' })
  assert.equal(sent.url, 'https://indie-atlas-sg.pages.dev/api/game-feedback')
  assert.equal(sent.init.method, 'POST')
  assert.equal(sent.init.headers, undefined)
  assert.equal(sent.init.credentials, 'omit')
  assert.deepEqual([...sent.init.body], [['usefulness', '4'], ['comment', 'nice']])
  reply = () => new Response(JSON.stringify({ ok: false, error: 'check_fields' }), { status: 400 })
  assert.deepEqual(await sendFeedback({ rating: 4, text: '' }), { ok: false, status: 400 })
  reply = () => { throw new TypeError('offline') }
  assert.deepEqual(await sendFeedback({ rating: 4, text: '' }), { ok: false, status: 0 })
})
