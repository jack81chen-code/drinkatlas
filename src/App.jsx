import { useEffect, useState } from 'react'
import AgeGate from './components/AgeGate.jsx'
import GameScreen from './components/GameScreen.jsx'
import Results from './components/Results.jsx'
import StartScreen from './components/StartScreen.jsx'
import StatsModal from './components/StatsModal.jsx'
import {
  DRINK_BY_ID,
  ROUNDS,
  buildDailyFlight,
  buildPracticeFlight,
  dayNumber,
  localDateStr,
} from './lib/flight.js'
import { casualScore, cluePenalty, haversineKm, scoreFromKm } from './lib/geo.js'
import { KEYS, load, remove, save } from './lib/storage.js'
import { loadStats, recordFlight } from './lib/stats.js'
import { track } from './lib/track.js'

function newSession(mode, difficulty) {
  const date = localDateStr()
  return {
    mode,
    difficulty, // fixed for the whole flight
    date,
    dayNo: dayNumber(date),
    ids: mode === 'daily' ? buildDailyFlight(date) : buildPracticeFlight(),
    guesses: [],
    phase: 'guess', // 'guess' | 'reveal'
    finished: false,
    recorded: false,
  }
}

/** Today's saved Daily flight (started or finished), or null. Its difficulty is whatever it was started with. */
function savedDaily() {
  const saved = load(KEYS.session)
  const today = localDateStr()
  const valid =
    saved &&
    saved.date === today &&
    saved.mode === 'daily' &&
    Array.isArray(saved.ids) &&
    saved.ids.length === ROUNDS &&
    saved.ids.every((id) => DRINK_BY_ID[id])
  if (!valid) return null
  return { ...saved, difficulty: saved.difficulty === 'casual' ? 'casual' : 'explorer' } // saves from before this field are Explorer
}

export default function App() {
  const [ageOk, setAgeOk] = useState(() => load(KEYS.age) === true)
  const [session, setSession] = useState(null) // null = main page
  const [palate, setPalate] = useState(() => load(KEYS.palate, {}))
  const [stats, setStats] = useState(loadStats)
  const [showStats, setShowStats] = useState(false)
  const [, setResetTick] = useState(0)
  const [todayCount, setTodayCount] = useState(null) // { todayCompletions, todayStarts, percentile, modeCompletions } from /api/track; null = not available
  // 'casual' (pick 1 of 4 pins, continent hint) is the default on first visit; 'explorer' is free-tap with no hint.
  const [difficulty, setDifficultyState] = useState(() => (load(KEYS.difficulty) === 'explorer' ? 'explorer' : 'casual'))
  function setDifficulty(d) {
    setDifficultyState(d)
    save(KEYS.difficulty, d)
  }

  useEffect(() => {
    if (session?.mode === 'daily') save(KEYS.session, session)
  }, [session])

  // Anonymous counting, never blocking the game. One game_start per page load once the age gate is passed.
  useEffect(() => {
    if (ageOk) track('game_start', { date: localDateStr() })
  }, [ageOk])
  // When a Daily flight is finished (also when its results are opened again): the server counts each player once per day,
  // so repeating the call only fetches the current number.
  const finishedDaily = session?.finished && session.mode === 'daily'
  const dailyDate = session?.date
  const dailyMode = session?.difficulty
  const dailyTotal = finishedDaily ? session.guesses.reduce((s, g) => s + g.pts, 0) : 0
  useEffect(() => {
    if (!finishedDaily) return
    let live = true
    track('daily_complete', { date: dailyDate, score: dailyTotal, difficulty: dailyMode }).then((n) => live && setTodayCount(n))
    return () => {
      live = false
    }
  }, [finishedDaily, dailyDate, dailyTotal, dailyMode])

  // The browser Back button returns to the main page instead of leaving the site (Daily progress is saved either way).
  const inGame = !!session
  useEffect(() => {
    if (!inGame) return
    window.history.pushState({ da: 1 }, '')
    const onPop = () => {
      setSession(null)
      setShowStats(false)
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (window.history.state?.da) window.history.back() // left through Menu: drop the extra entry too
    }
  }, [inGame])

  // A main page left open past midnight must show (and start) the new day's Daily, so re-read the date every minute and on return to the tab.
  useEffect(() => {
    const tick = () => setResetTick((n) => n + 1)
    const iv = setInterval(tick, 60000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(iv)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
    }
  }, [])

  function confirmAge() {
    save(KEYS.age, true)
    setAgeOk(true)
  }

  function lock(pin, drink, cluesOpened) {
    const km = haversineKm(pin, drink.origin)
    const penalty = cluePenalty(cluesOpened)
    const casual = session.difficulty === 'casual'
    const correct = km < 1 // Casual pins are exact copies of an origin; decoys are at least 700 km away
    const base = casual ? casualScore(correct) : scoreFromKm(km)
    const pts = Math.max(0, base - penalty)
    // A double tap must not lock the same round twice: only a session still in 'guess' accepts a guess.
    setSession((s) =>
      s.phase !== 'guess'
        ? s
        : {
            ...s,
            guesses: [...s.guesses, { lat: pin.lat, lng: pin.lng, km, pts, penalty, clues: cluesOpened, difficulty: session.difficulty, ...(casual ? { correct } : {}) }],
            phase: 'reveal',
            clues: undefined,
          },
    )
  }

  /** Remember how many clues are open this round, so leaving through Menu or reloading cannot undo a paid clue. */
  function setClues(n) {
    setSession((s) => (s && s.phase === 'guess' ? { ...s, clues: n } : s))
  }

  function next() {
    if (session.guesses.length < ROUNDS) {
      if (session.phase !== 'reveal') return
      setSession({ ...session, phase: 'guess', clues: undefined })
      return
    }
    // Round 5 finished: record the palate once for the daily flight.
    if (session.mode === 'daily' && !session.recorded) {
      const p = { ...palate }
      session.guesses.forEach((g, i) => {
        const fam = DRINK_BY_ID[session.ids[i]].family
        const cur = p[fam] || { sum: 0, n: 0 }
        p[fam] = { sum: cur.sum + g.pts, n: cur.n + 1 }
      })
      setPalate(p)
      save(KEYS.palate, p)
      // Stats and streak: once per finished Daily flight (the `recorded` flag stops a refresh from counting it twice).
      const total = session.guesses.reduce((s, g) => s + g.pts, 0)
      const next = recordFlight(stats, session.date, total, session.difficulty)
      setStats(next)
      save(KEYS.stats, next)
    }
    setSession({ ...session, finished: true, recorded: true })
  }

  // Main page actions. Daily progress is saved on every change, so Menu then Continue resumes it.
  function playDaily() {
    setSession(savedDaily() ?? newSession('daily', difficulty))
  }
  // Testing aid, only offered on the main page when the address has ?debug. Removes today's saved Daily so it can be played again.
  // Stats and the explorers count are not changed: both already count a player once per day.
  const debug = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug')
  function resetDaily() {
    if (!window.confirm("Reset today's Daily? Your finished rounds for today will be deleted. Stats stay as they are.")) return
    remove(KEYS.session)
    setTodayCount(null)
    setSession(null)
    setResetTick((n) => n + 1) // re-read the saved Daily on the main page
  }
  function playPractice(d = difficulty) {
    setSession(newSession('practice', d))
  }

  function restoreBackup(s, p) {
    setStats(s)
    save(KEYS.stats, s)
    setPalate(p)
    save(KEYS.palate, p)
  }
  const statsModal = showStats ? <StatsModal stats={stats} palate={palate} onRestore={restoreBackup} onClose={() => setShowStats(false)} /> : null

  if (!ageOk) return <AgeGate onConfirm={confirmAge} />
  if (!session) {
    const saved = savedDaily()
    return (
      <>
      <StartScreen
        onStats={() => setShowStats(true)}
        difficulty={difficulty}
        onDifficulty={setDifficulty}
        daily={{ saved, dayNo: dayNumber(localDateStr()) }}
        onDaily={playDaily}
        onResetDaily={debug && saved ? resetDaily : null}
        onPractice={() => playPractice()}
      />
      {statsModal}
      </>
    )
  }

  if (session.finished) {
    return (
      <>
      <Results
        onStats={() => setShowStats(true)}
        todayCount={todayCount}
        session={session}
        palate={palate}
        onPractice={() => playPractice(session.difficulty)}
        onHome={() => setSession(null)}
      />
      {statsModal}
      </>
    )
  }

  return (
    <>
    <GameScreen
      onStats={() => setShowStats(true)}
      session={session}
      onLock={lock}
      onClues={setClues}
      onNext={next}
      onHome={() => setSession(null)}
    />
    {statsModal}
    </>
  )
}
