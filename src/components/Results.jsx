import { useState } from 'react'
import { FAMILIES, FAMILY_BY_ID } from '../data/families.js'
import { DRINK_BY_ID } from '../lib/flight.js'
import { formatKm } from '../lib/geo.js'
import { MIN_PLAYERS_FOR_PERCENTILE } from '../lib/track.js'
import { APP_NAME } from '../config.js'
import Disclaimer from './Disclaimer.jsx'
import FeedbackBox from './FeedbackBox.jsx'
import { buildShareText, closenessSquare, copyText, shareScore } from '../lib/share.js'

import { flightDifficulty, rankFor } from '../lib/rank.js'

export default function Results({ session, palate, onPractice, onHome, onStats, todayCount }) {
  const [copied, setCopied] = useState(null)
  const total = session.guesses.reduce((s, g) => s + g.pts, 0)
  const text = buildShareText(session)

  // Today's score per family (only 5 of 10 families appear in a flight).
  const today = {}
  session.guesses.forEach((g, i) => {
    today[DRINK_BY_ID[session.ids[i]].family] = g
  })

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  function flash(state) {
    setCopied(state)
    setTimeout(() => setCopied(null), 2400)
  }
  async function share() {
    const r = await shareScore(text, `${APP_NAME} score`)
    if (r !== 'cancelled') flash(r)
  }
  async function copy() {
    flash((await copyText(text)) ? 'copied' : 'failed')
  }

  return (
    <div className="h-dvh overflow-y-auto overflow-x-hidden bg-slate-950">
      <div className="mx-auto max-w-xl space-y-5 px-4 py-6 pb-10">
        <div className="gt-pop text-center">
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            {session.mode === 'daily' ? `Daily Flight #${session.dayNo} · ${session.date}` : 'Practice Flight'}
          </div>
          <div className="mt-2 text-6xl font-extrabold tabular-nums text-amber-400" data-testid="final-score">
            {total.toLocaleString('en-US')}
          </div>
          <div className="text-sm text-slate-400">out of 5,000</div>
          {session.mode === 'daily' && todayCount != null && (
            <div className="mt-1 text-xs text-slate-400" data-testid="todays-explorers">
              Today's explorers: {todayCount.todayCompletions.toLocaleString('en-US')} finished{todayCount.todayStarts != null ? ` · ${todayCount.todayStarts.toLocaleString('en-US')} started` : ''}
            </div>
          )}
          {session.mode === 'daily' &&
            todayCount != null &&
            todayCount.percentile != null &&
            todayCount.modeCompletions >= MIN_PLAYERS_FOR_PERCENTILE && (
              <div className="mt-1 text-sm font-semibold text-amber-200" data-testid="percentile">
                You beat {todayCount.percentile}% of today's {session.difficulty === 'casual' ? 'Casual' : 'Explorer'} players
              </div>
            )}
          <div className="mt-2 inline-block rounded-full bg-slate-800 px-3 py-1 text-sm font-semibold text-slate-200">
            {rankFor(total, flightDifficulty(session.guesses))}
          </div>
        </div>

        <section aria-label="Rounds" className="space-y-1.5">
          {session.guesses.map((g, i) => {
            const d = DRINK_BY_ID[session.ids[i]]
            const fam = FAMILY_BY_ID[d.family]
            return (
              <div key={i} className="flex items-center gap-3 rounded-xl bg-slate-900 px-3 py-2 ring-1 ring-slate-800">
                <span className="text-xl" aria-hidden="true">{fam.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-white">{d.name}</div>
                  <div className="text-xs leading-snug text-slate-500" data-testid="round-region">{d.region}</div>
                  <div className="text-xs leading-snug text-slate-500" data-testid="round-distance">
                    {g.difficulty === 'casual' ? (g.correct ? '✅ Correct' : `❌ Not this one · ${formatKm(g.km)}`) : `${formatKm(g.km)} away`}
                  </div>
                </div>
                <span aria-hidden="true">{closenessSquare(g.pts)}</span>
                <span className="w-14 shrink-0 text-right text-sm font-bold tabular-nums text-amber-300" data-testid="round-points">{g.pts.toLocaleString('en-US')}</span>
              </div>
            )
          })}
        </section>

        <section aria-label="Palate breakdown">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Palate breakdown</h2>
          <div className="space-y-2 rounded-xl bg-slate-900 p-3 ring-1 ring-slate-800">
            {FAMILIES.map((f) => {
              const g = today[f.id]
              const life = palate[f.id]
              const avg = life ? Math.round(life.sum / life.n) : null
              const value = g ? g.pts : avg
              return (
                <div key={f.id} className="flex items-center gap-2 text-xs">
                  <span className="w-5 text-center text-base" aria-hidden="true">{f.emoji}</span>
                  <span className="w-24 shrink-0 truncate text-slate-300 sm:w-32">{f.short || f.name}</span>
                  <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                    {value != null && (
                      <span
                        className="absolute inset-y-0 left-0 rounded-full"
                        style={{ width: `${value / 10}%`, background: f.color, opacity: g ? 1 : 0.35 }}
                      />
                    )}
                  </span>
                  <span className="w-16 text-right tabular-nums text-slate-400">
                    {g ? <b className="text-slate-100">{g.pts}</b> : avg != null ? `avg ${avg}` : 'n/a'}
                  </span>
                </div>
              )
            })}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Bright bars are today's scores. Faded bars are your average across earlier daily flights. Every family comes up within two days.
          </p>
        </section>

        {/* Sharing is for the Daily only: everyone plays the same 5 drinks, so cards can be compared. Practice flights are random. */}
        {session.mode === 'daily' && (
        <section aria-label="Share" className="space-y-2">
          <pre className="whitespace-pre-wrap rounded-xl bg-slate-900 p-3 text-xs leading-relaxed text-slate-300 ring-1 ring-slate-800">{text}</pre>
          <button
            onClick={share}
            className="w-full rounded-xl bg-amber-500 px-4 py-3 text-base font-bold text-slate-950 active:bg-amber-400"
          >
            {copied === 'shared'
              ? '✅ Shared!'
              : copied === 'copied'
                ? '✅ Copied to clipboard!'
                : copied === 'failed'
                  ? 'Could not share, select the text above'
                  : '📤 Share Score'}
          </button>
          {canNativeShare && (
            <button onClick={copy} className="w-full rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 active:bg-slate-900">
              📋 Copy Result Card
            </button>
          )}
          <p className="text-center text-[11px] text-slate-500">Works with WhatsApp, X and RedNote. No spoilers.</p>
        </section>
        )}

        <FeedbackBox session={session} />

        <div className="grid gap-2">
          <button onClick={onPractice} className="rounded-xl border border-slate-700 px-3 py-3 text-sm font-semibold text-slate-200 active:bg-slate-900" data-testid="practice-again">
            🎲 Play a practice flight ({session.difficulty === 'casual' ? 'Casual' : 'Explorer'})
          </button>
          <button onClick={onStats} className="rounded-xl border border-slate-700 px-3 py-3 text-sm font-semibold text-slate-200 active:bg-slate-900" data-testid="results-stats">
            📊 My stats and backup
          </button>
          <button onClick={onHome} className="rounded-xl border border-slate-700 px-3 py-3 text-sm font-semibold text-slate-200 active:bg-slate-900" data-testid="results-home">
            🏠 Main page (change difficulty)
          </button>
        </div>
        {session.mode === 'daily' && (
          <p className="text-center text-xs text-slate-500">A new Daily Flight unlocks at your local midnight.</p>
        )}
        <Disclaimer className="border-t border-slate-800 pt-4 text-center" />
      </div>
    </div>
  )
}
