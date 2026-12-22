import { APP_NAME } from '../config.js'
import Disclaimer from './Disclaimer.jsx'

const MODES = [
  {
    id: 'casual',
    title: 'Casual',
    emoji: '🌤️',
    lines: ['See the drink\'s continent', 'Pick the right pin out of 4', 'Right = 1,000 pts, wrong = 100 pts'],
  },
  {
    id: 'explorer',
    title: 'Explorer',
    emoji: '🧭',
    lines: ['No continent hint', 'Tap anywhere on the map', 'Closer is better, up to 1,000 pts'],
  },
]
const LABEL = { casual: 'Casual', explorer: 'Explorer' }

/**
 * Main page. The difficulty chosen here is fixed for the whole flight: it cannot be changed during a game.
 * A Daily flight that is already started or finished today keeps the difficulty it was started with.
 */
export default function StartScreen({ onResetDaily, onStats, difficulty, onDifficulty, daily, onDaily, onPractice }) {
  const locked = !!daily.saved // today's Daily already exists: it keeps its mode, but the selector still sets Practice
  const shown = difficulty
  const played = daily.saved?.guesses.length ?? 0
  const dailyLabel = !daily.saved
    ? `Play Daily #${daily.dayNo} (${LABEL[difficulty]})`
    : daily.saved.finished
      ? `View today's results (Daily #${daily.dayNo}, ${LABEL[daily.saved.difficulty]})`
      : `Continue Daily #${daily.dayNo}, ${LABEL[daily.saved.difficulty]} (round ${Math.min(daily.saved.phase === 'reveal' ? played : played + 1, 5)}/5)`

  return (
    <div className="fixed inset-0 overflow-y-auto bg-slate-950" data-testid="start-screen">
      <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-5 px-4 py-8">
        <div className="relative text-center">
          <button onClick={onStats} aria-label="Stats" title="Your stats" data-testid="stats-button" className="absolute right-0 top-0 rounded-full bg-slate-800/70 px-2.5 py-1.5 text-sm ring-1 ring-slate-600 active:bg-slate-700">
            <span aria-hidden="true">📊</span> <span className="text-xs font-semibold text-slate-200">Stats</span>
          </button>
          <div className="text-4xl" aria-hidden="true">🌍🥂</div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">{APP_NAME}</h1>
          <p className="mt-1 text-sm text-slate-400">Daily 5 Map-Tap Beverage Challenge</p>
        </div>

        <section aria-label="Difficulty" className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Choose your difficulty
          </h2>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Difficulty">
            {MODES.map((m) => {
              const on = shown === m.id
              return (
                <button
                  key={m.id}
                  role="radio"
                  aria-checked={on}
                  onClick={() => onDifficulty(m.id)}
                  data-testid={`start-${m.id}`}
                  className={`rounded-xl border p-3 text-left transition ${
                    on ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/60' : 'border-slate-700 bg-slate-900 active:bg-slate-800'
                  } `}
                >
                  <div className="flex items-center gap-1.5 text-base font-bold text-white">
                    <span aria-hidden="true">{m.emoji}</span>
                    {m.title}
                  </div>
                  <ul className="mt-1.5 space-y-0.5 text-[12px] leading-snug text-slate-300">
                    {m.lines.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </button>
              )
            })}
          </div>
          <p className="text-[12px] text-slate-400" data-testid="start-note">
            {locked
              ? `Today's Daily stays ${LABEL[daily.saved.difficulty]} (it can't be changed once started). Your choice here applies to Practice.`
              : 'The difficulty is fixed once the game starts. You can choose again on the main page.'}
          </p>
        </section>

        <div className="grid gap-2">
          <button
            onClick={onDaily}
            data-testid="start-daily"
            className="rounded-xl bg-amber-500 px-4 py-3.5 text-base font-bold text-slate-950 active:bg-amber-400"
          >
            📅 {dailyLabel}
          </button>
          <button
            onClick={onPractice}
            data-testid="start-practice"
            className="rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold text-slate-200 active:bg-slate-900"
          >
            🎲 Practice ({LABEL[difficulty]}, random drinks)
          </button>
        </div>

        {onResetDaily && (
          <button onClick={onResetDaily} data-testid="reset-daily" className="rounded-xl border border-rose-500/50 px-4 py-2.5 text-xs font-semibold text-rose-300 active:bg-slate-900">
            ♻️ Reset today's Daily (testing)
          </button>
        )}
        <Disclaimer className="border-t border-slate-800 pt-3 text-center" />
      </div>
    </div>
  )
}
