import { useEffect, useState } from 'react'
import { averageScore, decodeBackup, encodeBackup, rankTitle, streakToday } from '../lib/stats.js'
import { localDateStr } from '../lib/flight.js'

const fmt = (n) => n.toLocaleString('en-US')

export default function StatsModal({ stats, palate, onRestore, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState(null) // { ok, text }
  const rank = rankTitle(stats)
  const rows = [
    ['Games played', fmt(stats.gamesPlayed), 'stat-games'],
    ['Average score', stats.gamesPlayed ? `${fmt(averageScore(stats))} / 5,000` : '–', 'stat-average'],
    ['Current streak', `${streakToday(stats, localDateStr())} 🔥`, 'stat-streak'],
    ['Max streak', String(stats.maxStreak), 'stat-max'],
    ['Best flight', stats.gamesPlayed ? fmt(stats.bestFlightScore) : '–', 'stat-best'],
    ['Rank', rank ?? '–', 'stat-rank'],
  ]

  async function copy() {
    const text = encodeBackup(stats, palate)
    try {
      await navigator.clipboard.writeText(text)
      setMsg({ ok: true, text: 'Backup code copied. Paste it into Restore on your other device.' })
    } catch {
      setCode(text) // clipboard blocked: show the code so it can be copied by hand
      setMsg({ ok: true, text: 'Copy the code from the box below.' })
    }
  }
  function restore() {
    try {
      const { stats: s, palate: p } = decodeBackup(code)
      if (stats.gamesPlayed > s.gamesPlayed && !window.confirm('This backup has fewer games than this device. Replace the stats here anyway?')) return
      onRestore(s, p)
      setCode('')
      setMsg({ ok: true, text: `Restored: ${s.gamesPlayed} games, best streak ${s.maxStreak}.` })
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" role="dialog" aria-modal="true" aria-label="Your stats" data-testid="stats-modal" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-700 bg-slate-900 p-4 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Your stats</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-full px-2 py-1 text-slate-300 active:bg-slate-800" data-testid="stats-close">✕</button>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2">
          {rows.map(([k, v, id]) => (
            <div key={k} className="rounded-xl bg-slate-800/70 px-3 py-2">
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">{k}</dt>
              <dd className="mt-0.5 text-base font-bold text-amber-300" data-testid={id}>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[11px] leading-snug text-slate-500">Counts finished Daily flights only. Practice does not count. Stats are saved in this browser only.</p>

        <section className="mt-4 border-t border-slate-800 pt-3">
          <h3 className="text-sm font-semibold text-slate-200">Move to a new phone</h3>
          <p className="mt-1 text-[12px] text-slate-400">No account needed. Copy a backup code here, then paste it into Restore on the other device. Restoring replaces the stats on that device.</p>
          <button onClick={copy} className="mt-2 w-full rounded-xl border border-slate-600 px-3 py-2.5 text-sm font-semibold text-slate-100 active:bg-slate-800" data-testid="backup-copy">📋 Copy Backup Code</button>
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={3}
            placeholder="Paste a backup code here (starts with DA1.)"
            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100 placeholder:text-slate-500"
            data-testid="backup-input"
          />
          <button onClick={restore} disabled={!code.trim()} className="mt-2 w-full rounded-xl bg-amber-500 px-3 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-40 active:bg-amber-400" data-testid="backup-restore">⬇️ Restore Code</button>
          {msg && (
            <p role="status" className={`mt-2 text-[12px] ${msg.ok ? 'text-emerald-400' : 'text-rose-400'}`} data-testid="backup-msg">{msg.text}</p>
          )}
        </section>
      </div>
    </div>
  )
}
