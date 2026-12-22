import { useEffect, useMemo, useRef, useState } from 'react'
import { FAMILY_BY_ID } from '../data/families.js'
import { DRINK_BY_ID, ROUNDS } from '../lib/flight.js'
import { buildChoices } from '../lib/choices.js'
import { APP_NAME } from '../config.js'
import { CLUE_COSTS, formatKm, roundMax } from '../lib/geo.js'
import Disclaimer from './Disclaimer.jsx'
import Glassware from './Glassware.jsx'
import MapView from './MapView.jsx'
import SensoryBars from './SensoryBars.jsx'

function useCountUp(target, ms = 900) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf
    const t0 = performance.now()
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / ms)
      setV(Math.round(target * (1 - (1 - p) ** 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

function FamilyBadge({ family }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-slate-950"
      style={{ background: family.color }}
    >
      <span aria-hidden="true">{family.emoji}</span>
      {family.name}
    </span>
  )
}

/** Reveal photo card. Uses drink.image if set, otherwise a generated "photo". */
function PhotoCard({ drink, family }) {
  return (
    <div
      className="relative overflow-hidden rounded-xl ring-1 ring-white/10"
      style={{ background: `radial-gradient(120% 90% at 50% 0%, ${drink.color}55, #0f172a 70%)` }}
    >
      {drink.image ? (
        <img src={import.meta.env.BASE_URL + drink.image.replace(/^\//, '')} alt={drink.name} className="h-44 w-full object-cover object-[center_35%]" loading="lazy" />
      ) : (
        <div className="flex h-44 items-start justify-center pt-3 text-slate-200">
          <Glassware type={drink.glass} color={drink.color} foam={drink.foam} className="h-24" />
        </div>
      )}
      {/* Bottom scrim: dark enough that name and photo credit stay readable on bright photos. */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-3 pb-2 pt-16">
        <div className="text-lg font-bold leading-tight text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.9)]">{drink.name}</div>
        <div className="text-xs text-slate-200 [text-shadow:0_1px_2px_rgb(0_0_0/0.9)]">
          {family.emoji} {drink.style} · {drink.abv}% ABV
        </div>
        {drink.image && drink.imageCredit && (
          <a
            href={drink.imageCredit.source}
            target="_blank"
            rel="noreferrer"
            className="mt-1 block truncate text-[10px] text-slate-200 underline decoration-white/30 [text-shadow:0_1px_2px_rgb(0_0_0/0.9)]"
            title={drink.imageCredit.attribution}
          >
            📷 {drink.imageCredit.author || 'Wikimedia Commons'} · {drink.imageCredit.license}
          </a>
        )}
      </div>
    </div>
  )
}

function ResultBlock({ drink, family, result }) {
  const pts = useCountUp(result.pts)
  const approx = drink.origin.precision !== 'exact'
  return (
    <div className="gt-pop space-y-3">
      {result.difficulty === 'casual' && (
        <div
          className={`rounded-xl px-3 py-2 text-center text-sm font-bold ring-1 ${result.correct ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/40' : 'bg-rose-500/10 text-rose-300 ring-rose-400/30'}`}
          data-testid="casual-verdict"
        >
          {result.correct ? '✅ Correct! (base 1,000 pts)' : '❌ Not this one (base 100 pts)'}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-slate-800/80 p-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Distance</div>
          <div className="text-xl font-bold tabular-nums text-white" data-testid="distance">{formatKm(result.km)}</div>
        </div>
        <div className="rounded-xl bg-amber-500/15 p-3 ring-1 ring-amber-500/40">
          <div className="text-[11px] uppercase tracking-wide text-amber-300/80">Points</div>
          <div className="text-xl font-bold tabular-nums text-amber-300" data-testid="points">
            {pts.toLocaleString('en-US')}
            <span className="text-xs font-medium text-amber-300/60"> / {roundMax(result.clues ?? 1).toLocaleString('en-US')}</span>
          </div>
          {result.penalty > 0 && (
            <div className="text-[11px] text-rose-300" data-testid="penalty">clue penalty -{result.penalty}</div>
          )}
        </div>
      </div>

      <PhotoCard drink={drink} family={family} />

      <div>
        <div className="text-sm font-semibold text-white">
          📍 {drink.region}, {drink.country}
        </div>
        <p className="mt-1 text-sm leading-relaxed text-slate-300">{drink.story}</p>
        {approx && (
          <p className="mt-1.5 text-[11px] text-slate-500">
            Origin pin is {drink.origin.precision === 'disputed' ? 'representative (origin is debated or spread across a region)' : 'approximate (a place within the region)'}.
          </p>
        )}
      </div>
    </div>
  )
}

export default function GameScreen({ session, onLock, onNext, onClues, onHome, onStats }) {
  const casual = session.difficulty === 'casual'
  const phase = session.phase
  const roundIdx = phase === 'reveal' ? session.guesses.length - 1 : session.guesses.length
  const drink = DRINK_BY_ID[session.ids[roundIdx]]
  const family = FAMILY_BY_ID[drink.family]
  const result = phase === 'reveal' ? session.guesses[roundIdx] : null
  const total = session.guesses.reduce((s, g) => s + g.pts, 0)

  const [pin, setPin] = useState(null)
  // Open clues are kept in the session (not only here), so Menu or a reload cannot hand back a paid clue.
  const [clues, setCluesLocal] = useState(() => session.clues ?? 1)
  const setClues = (n) => {
    setCluesLocal(n)
    onClues?.(n)
  }
  const revealedAt = useRef(0)
  const [collapsed, setCollapsed] = useState(false)

  // Fresh state for every drink.
  useEffect(() => {
    setPin(null)
    setCluesLocal(session.clues ?? 1)
    setCollapsed(false)
  }, [drink.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // The Next button sits where Lock In was, so ignore taps in the first moments of a reveal (a double tap would skip it).
  useEffect(() => {
    if (phase === 'reveal') revealedAt.current = Date.now()
  }, [phase, drink.id])
  // A pin chosen in one mode is not valid in the other (4 fixed pins vs. any tap), so switching clears it.

  // Casual mode: the true origin plus 3 decoys from other drinks, stable for the whole round.
  const choices = useMemo(
    () => (casual && phase === 'guess' ? buildChoices(drink, `${session.date}:${session.mode}`) : null),
    [casual, phase, drink.id, session.date, session.mode], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const reveal = useMemo(
    () =>
      result
        ? { guess: { lat: result.lat, lng: result.lng }, truth: drink.origin, label: `${drink.region}, ${drink.country}` }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phase, drink.id, result?.lat, result?.lng],
  )

  const isLast = roundIdx === ROUNDS - 1

  return (
    <div className="fixed inset-0 flex min-w-0 flex-col overflow-hidden">
      {/* Slim translucent bar floating over the top of the screen, so it takes no height from the map. */}
      <header
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-8 items-center justify-between bg-slate-950/55 px-3 text-xs backdrop-blur-sm"
        data-testid="header"
      >
        <div className="min-w-0 truncate font-semibold tracking-tight text-white" data-testid="header-title">
          <span className="max-[389px]:hidden">{APP_NAME} • </span>
          {session.mode === 'daily' ? `Daily #${session.dayNo}` : 'Practice'}
        </div>
        <div className="hidden items-center gap-1 min-[560px]:flex" aria-label={`Round ${roundIdx + 1} of ${ROUNDS}`}>
          {Array.from({ length: ROUNDS }, (_, i) => (
            <span
              key={i}
              className={`h-1.5 w-4 rounded-full ${i < session.guesses.length ? 'bg-amber-500' : i === roundIdx ? 'bg-amber-500/50' : 'bg-slate-600/70'}`}
            />
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-1 min-[430px]:gap-1.5">
          <span
            className="rounded-full bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 ring-1 ring-slate-600 min-[430px]:px-2 min-[430px]:text-[11px]"
            data-testid="mode-badge"
            title="Difficulty is fixed for this flight. Go to the main page to choose another."
          >
            {casual ? 'Casual' : 'Explorer'}
          </span>
          <button
            onClick={onHome}
            title="Back to the main page (Daily progress is saved)"
            className="pointer-events-auto rounded-full bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 ring-1 ring-slate-600 transition active:bg-slate-700 min-[430px]:px-2 min-[430px]:text-[11px]"
            data-testid="home-button"
          >
            Menu
          </button>
          <button
            onClick={onStats}
            aria-label="Stats"
            title="Your stats"
            className="pointer-events-auto rounded-full bg-slate-800/70 px-1.5 py-0.5 text-[11px] leading-none ring-1 ring-slate-600 transition active:bg-slate-700 min-[430px]:px-2"
            data-testid="stats-button"
          >
            <span aria-hidden="true">📊</span>
          </button>
          <div className="font-semibold tabular-nums text-amber-300" data-testid="score">
            {total.toLocaleString('en-US')}
            <span className="text-slate-400">/5,000</span>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row land:flex-row">
        <div className="relative min-h-0 min-w-0 flex-1 md:order-2 land:order-2">
          <MapView canPlace={phase === 'guess' && !casual} choices={choices} pin={pin} onPick={setPin} reveal={reveal} />
        </div>

        <section
          className={`flex shrink-0 flex-col border-t border-slate-800 bg-slate-950 md:order-1 md:w-[25rem] md:max-h-none md:border-r md:border-t-0 md:pt-8 land:order-1 land:w-[19rem] land:max-h-none land:border-r land:border-t-0 land:pt-1 ${collapsed ? '' : 'max-h-[56dvh]'}`}
          aria-label="Drink details"
        >
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="flex h-6 w-full shrink-0 items-center justify-center text-slate-500 md:hidden land:hidden"
            aria-label={collapsed ? 'Expand drink details' : 'Collapse drink details'}
            aria-expanded={!collapsed}
          >
            <span className="h-1 w-10 rounded-full bg-slate-700" />
          </button>

          <div className={`min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-1 md:pt-4 ${collapsed ? 'hidden md:block land:block' : ''}`}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Round {roundIdx + 1}/{ROUNDS}
              </span>
              <FamilyBadge family={family} />
              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200" data-testid="abv">
                {drink.abv}% ABV
              </span>
              {casual && drink.continent && (
                <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-200 ring-1 ring-sky-400/30" data-testid="continent">
                  🌐 {drink.continent}
                </span>
              )}
            </div>

            {phase === 'guess' ? (
              <>
                <div className="flex items-center gap-4">
                  <Glassware type={drink.glass} color={drink.color} foam={drink.foam} className="h-28 w-20 shrink-0 text-slate-300" />
                  <div className="min-w-0 flex-1">
                    <SensoryBars sensory={drink.sensory} />
                  </div>
                </div>

                <div className="mb-1.5 mt-4 flex items-baseline justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tasting clues</h2>
                  <span className="text-[11px] text-slate-500" data-testid="round-max">Max this round: {roundMax(clues)} pts</span>
                </div>
                <ol className="space-y-2">
                  {drink.clues.map((c, i) =>
                    i < clues ? (
                      <li key={i} className="gt-pop flex gap-2 rounded-lg bg-slate-900 p-2.5 text-sm text-slate-200 ring-1 ring-slate-800">
                        <span className="font-bold text-amber-400">{i + 1}</span>
                        <span>{c}</span>
                      </li>
                    ) : i === clues ? (
                      <li key={i}>
                        <button
                          onClick={() => setClues(i + 1)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-slate-700 p-2.5 text-left text-sm text-slate-300 active:bg-slate-900"
                        >
                          <span>🔒 Reveal clue {i + 1}</span>
                          <span className="shrink-0 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-300 ring-1 ring-rose-400/30">-{CLUE_COSTS[i]} pts</span>
                        </button>
                      </li>
                    ) : (
                      <li key={i} className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-800 p-2.5 text-sm text-slate-600">
                        <span>🔒 Clue {i + 1}</span>
                        <span className="shrink-0 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-bold text-rose-300/60 ring-1 ring-rose-400/20">-{CLUE_COSTS[i]} pts</span>
                      </li>
                    ),
                  )}
                </ol>
              </>
            ) : (
              <ResultBlock drink={drink} family={family} result={result} />
            )}
            <Disclaimer className="mt-4 border-t border-slate-800 pt-3" />
          </div>

          <div className="shrink-0 border-t border-slate-800 bg-slate-950 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {phase === 'guess' ? (
              <button
                disabled={!pin}
                onClick={() => onLock(pin, drink, clues)}
                className="w-full rounded-xl bg-amber-500 px-4 py-3 text-base font-bold text-slate-950 transition active:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500"
              >
                {pin ? '🔒 Lock In Guess' : casual ? 'Tap one of the 4 pins to choose' : 'Tap the map to place a pin'}
              </button>
            ) : (
              <button
                onClick={() => {
                  if (Date.now() - revealedAt.current < 700) return
                  onNext()
                }}
                className="w-full rounded-xl bg-amber-500 px-4 py-3 text-base font-bold text-slate-950 active:bg-amber-400"
              >
                {isLast ? 'See Results 🏆' : `Next Round (${roundIdx + 2}/${ROUNDS}) →`}
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
