// Run: npm run test:bank
import test from 'node:test'
import assert from 'node:assert/strict'
import { handleTrack } from '../functions/api/track.js'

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
const done = (id, score = 3000, date = '2026-03-02') => ({ event: 'daily_complete', playerId: id, date, mode: 'daily', score })

test('track: counts each player once per event and date, and returns todayCompletions', async () => {
  const env = { STATS_KV: new FakeKV() }
  assert.deepEqual(await (await post(env, { event: 'game_start', playerId: ID1, date: '2026-03-02' })).json(), { todayCompletions: 0 })
  assert.deepEqual(await (await post(env, done(ID1))).json(), { todayCompletions: 1 })
  assert.deepEqual(await (await post(env, done(ID1, 4900))).json(), { todayCompletions: 1 }, 'repeat for same player is not counted')
  assert.deepEqual(await (await post(env, done(ID2, 1000))).json(), { todayCompletions: 2 })
  assert.deepEqual(await (await post(env, done(ID1, 3000, '2026-03-01'))).json(), { todayCompletions: 1 }, 'counts are per flight date')
  await post(env, { event: 'game_start', playerId: ID2, date: '2026-03-02' })
  await post(env, { event: 'game_start', playerId: ID2, date: '2026-03-02' })
  assert.equal(env.STATS_KV.m.get('c:2026-03-02:starts'), '2')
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
    ['not json', 400],
    ['{"event":"game_start","pad":"' + 'x'.repeat(3000) + '"}', 413],
  ]
  for (const [body, status] of cases) assert.equal((await post(env, body)).status, status, JSON.stringify(body).slice(0, 80))
  assert.equal(kv.m.size, 0, 'nothing written')
  assert.equal((await handleTrack(new Request('https://x.test/api/track'), env, NOW)).status, 405)
  assert.equal((await post({}, { event: 'game_start', playerId: ID1, date: '2026-03-02' })).status, 503, 'no KV bound')
})
