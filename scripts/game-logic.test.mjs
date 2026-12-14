// Run: npm run test:bank
import test from 'node:test'
import assert from 'node:assert/strict'
import { scoreFromKm, FULL_MARKS_KM, ZERO_POINTS_KM } from '../src/lib/geo.js'
import { continentFor, CONTINENTS } from '../src/lib/continent.js'

test('scoring: full marks to 300 km, smooth taper, zero from 6,000 km', () => {
  assert.equal(FULL_MARKS_KM, 300)
  assert.equal(ZERO_POINTS_KM, 6000)
  for (const km of [0, 1, 299, 300]) assert.equal(scoreFromKm(km), 1000, `${km} km`)
  assert.equal(scoreFromKm(1000), 958)
  assert.equal(scoreFromKm(3000), 539)
  assert.equal(scoreFromKm(5000), 82)
  for (const km of [6000, 6001, 12000, 20000]) assert.equal(scoreFromKm(km), 0, `${km} km`)
  let prev = 1000
  for (let km = 0; km <= 7000; km += 5) {
    const s = scoreFromKm(km)
    assert.ok(s <= prev && s >= 0 && s <= 1000, `monotone at ${km}`)
    assert.ok(prev - s <= 12, `no cliff at ${km}`) // smooth: biggest 5 km step is a few points
    prev = s
  }
})

test('continentFor: country table first, coordinates as fallback', () => {
  assert.equal(continentFor({ country: 'Portugal', origin: { lat: 32.65, lng: -16.91 } }), 'Europe') // Madeira is Portugal
  assert.equal(continentFor({ country: 'Puerto Rico', origin: { lat: 18.47, lng: -66.11 } }), 'North America')
  assert.equal(continentFor({ country: 'Ukraine and Russia', origin: { lat: 53, lng: 34 } }), 'Europe')
  assert.equal(continentFor({ country: 'Scotland, United Kingdom' }), 'Europe')
  assert.equal(continentFor({ country: 'Atlantis', origin: { lat: -13.7, lng: -76.2 } }), 'South America')
  for (const c of ['Peru', 'Ethiopia', 'Japan', 'Mexico', 'Italy']) assert.ok(CONTINENTS.includes(continentFor({ country: c })))
})

import { casualScore, CASUAL_RIGHT, CASUAL_WRONG, cluePenalty } from '../src/lib/geo.js'
import { rankFor, flightDifficulty, RANKS } from '../src/lib/rank.js'

test('casual scoring: right = 1,000, wrong = 100, minus clue costs, never below 0', () => {
  assert.equal(CASUAL_RIGHT, 1000)
  assert.equal(CASUAL_WRONG, 100)
  assert.equal(casualScore(true), 1000)
  assert.equal(casualScore(false), 100)
  assert.equal(Math.max(0, casualScore(true) - cluePenalty(3)), 775)
  assert.equal(Math.max(0, casualScore(false) - cluePenalty(3)), 0)
  assert.equal(Math.max(0, casualScore(false) - cluePenalty(2)), 25)
})

test('ranks: Casual needs all 5 right for the top title; the totals of 0 to 5 right land on distinct ranks', () => {
  const total = (right) => right * 1000 + (5 - right) * 100
  assert.deepEqual([5, 4, 3, 2, 1, 0].map((r) => rankFor(total(r), 'casual')),
    ['Atlas Grand Master', 'Seasoned Taster', 'Curious Palate', 'Weekend Explorer', 'Fresh Pour', 'Fresh Pour'])
  assert.equal(rankFor(4500, 'casual'), 'Atlas Grand Master') // 5 right with up to 500 pts of clue costs
  assert.equal(rankFor(4499, 'casual'), 'Seasoned Taster')
})

test('ranks: Explorer bars are higher than Casual bars', () => {
  assert.equal(rankFor(4799, 'explorer'), 'Seasoned Taster')
  assert.equal(rankFor(4800, 'explorer'), 'Atlas Grand Master')
  assert.equal(rankFor(4500, 'explorer'), 'Seasoned Taster')
  assert.equal(rankFor(1499, 'explorer'), 'Fresh Pour')
  for (const r of RANKS) assert.ok(r.explorer >= r.casual)
})

test('flight difficulty: majority wins, ties and old saves count as Explorer', () => {
  const g = (...d) => d.map((difficulty) => ({ difficulty }))
  assert.equal(flightDifficulty(g('casual', 'casual', 'casual', 'explorer', 'explorer')), 'casual')
  assert.equal(flightDifficulty(g('casual', 'casual', 'explorer', 'explorer', 'explorer')), 'explorer')
  assert.equal(flightDifficulty([{}, {}, {}, {}, {}]), 'explorer')
})

import { emptyStats, recordFlight, streakToday, averageScore, rankTitle, encodeBackup, decodeBackup, sanitizeStats, daysBetween } from '../src/lib/stats.js'

test('stats: first flight, consecutive days, gaps, same-day repeats', () => {
  let s = recordFlight(emptyStats(), '2026-03-01', 4000, 'casual')
  assert.deepEqual([s.gamesPlayed, s.currentStreak, s.maxStreak, s.totalPoints, s.bestFlightScore], [1, 1, 1, 4000, 4000])
  s = recordFlight(s, '2026-03-02', 3000, 'casual')
  assert.deepEqual([s.gamesPlayed, s.currentStreak, s.maxStreak, s.bestFlightScore], [2, 2, 2, 4000])
  assert.equal(recordFlight(s, '2026-03-02', 5000, 'casual'), s, 'same date is a no-op')
  s = recordFlight(s, '2026-03-05', 2000, 'explorer') // gap: streak restarts, max stays
  assert.deepEqual([s.currentStreak, s.maxStreak, s.gamesPlayed, s.lastDifficulty], [1, 2, 3, 'explorer'])
  assert.equal(averageScore(s), 3000)
  // month and year boundaries, and the daylight-saving weekends, count as one day
  assert.equal(daysBetween('2026-02-28', '2026-03-01'), 1)
  assert.equal(daysBetween('2025-12-31', '2026-01-01'), 1)
  assert.equal(daysBetween('2026-03-28', '2026-03-29'), 1)
  assert.equal(daysBetween('2026-10-24', '2026-10-25'), 1)
})

test('stats: a streak shown today is broken once yesterday was missed', () => {
  const s = recordFlight(recordFlight(emptyStats(), '2026-03-01', 1, 'casual'), '2026-03-02', 1, 'casual')
  assert.equal(streakToday(s, '2026-03-02'), 2)
  assert.equal(streakToday(s, '2026-03-03'), 2, 'today not played yet, streak still alive')
  assert.equal(streakToday(s, '2026-03-04'), 0)
  assert.equal(streakToday(emptyStats(), '2026-03-04'), 0)
  assert.equal(rankTitle(emptyStats()), null)
  assert.equal(rankTitle({ ...emptyStats(), gamesPlayed: 1, totalPoints: 4600, lastDifficulty: 'casual' }), 'Atlas Grand Master')
  assert.equal(rankTitle({ ...emptyStats(), gamesPlayed: 1, totalPoints: 4600, lastDifficulty: 'explorer' }), 'Seasoned Taster')
})

test('backup code: round trip, and bad input is rejected or cleaned', () => {
  const s = recordFlight(recordFlight(emptyStats(), '2026-03-01', 4100, 'casual'), '2026-03-02', 3300, 'casual')
  const palate = { wine: { sum: 4000, n: 5 } }
  const code = encodeBackup(s, palate)
  assert.ok(code.startsWith('DA1.'))
  const back = decodeBackup(`  ${code.slice(0, 20)}\n${code.slice(20)}  `) // whitespace from copying is ignored
  assert.deepEqual(back.stats, s)
  assert.deepEqual(back.palate, palate)
  for (const bad of ['', 'hello', 'DA1.', 'DA1.%%%%', 'DA1.' + btoa('not json'), 'DA1.' + btoa('{"v":2}'), 'DA1.' + btoa('{"v":1}')])
    assert.throws(() => decodeBackup(bad), /backup|code|version|stats|damaged/i, JSON.stringify(bad))
  // hostile or sloppy values are clamped, never trusted
  const evil = sanitizeStats({ gamesPlayed: -5, currentStreak: 'x', maxStreak: 3, totalPoints: 1e99, bestFlightScore: 99999, lastCompletedDate: '<script>', lastDifficulty: 'hax' })
  assert.deepEqual(evil, { gamesPlayed: 0, currentStreak: 0, maxStreak: 3, totalPoints: 1e9, bestFlightScore: 5000, lastCompletedDate: null, lastDifficulty: 'explorer' })
  const p = decodeBackup('DA1.' + btoa(JSON.stringify({ v: 1, stats: {}, palate: { '__proto__': { sum: 1, n: 1 }, 'bad key!': { sum: 1, n: 1 }, beer: { sum: 'x', n: 1 }, wine: { sum: 10, n: 2 } } }))).palate
  assert.deepEqual(p, { wine: { sum: 10, n: 2 } })
})
