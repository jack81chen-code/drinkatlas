import { useState } from 'react'
import { APP_NAME } from '../config.js'

export default function AgeGate({ onConfirm }) {
  const [denied, setDenied] = useState(false)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-4 backdrop-blur"
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-title"
    >
      <div className="gt-pop w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
        <div className="text-4xl" aria-hidden="true">🌍🥂</div>
        <h1 id="age-title" className="mt-3 text-2xl font-bold tracking-tight text-white">
          {APP_NAME}
        </h1>
        <p className="mt-1 text-sm text-slate-400">Daily 5 Map-Tap Beverage Challenge</p>

        {denied ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-slate-300">
              {APP_NAME} features alcoholic beverages and is only for people of legal drinking age in their country or
              territory. Please come back when you are of legal drinking age.
            </p>
            <button
              onClick={() => setDenied(false)}
              className="w-full rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold text-slate-200 active:bg-slate-800"
            >
              Go back
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <p className="text-sm text-slate-300">
              This game is about the places alcoholic drinks come from. Please confirm your age to continue.
            </p>
            <button
              onClick={onConfirm}
              autoFocus
              className="w-full rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold leading-snug text-slate-950 active:bg-amber-400"
            >
              I confirm I am of legal drinking age in my country or territory (18+ / 21+).
            </button>
            <button
              onClick={() => setDenied(true)}
              className="w-full rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold text-slate-300 active:bg-slate-800"
            >
              I am under the legal drinking age
            </button>
            <p className="pt-1 text-[11px] text-slate-500">Please drink responsibly. Your choice is saved on this device.</p>
          </div>
        )}
      </div>
    </div>
  )
}
