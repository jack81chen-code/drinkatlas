import { useState } from 'react'
import { MAX_FEEDBACK_TEXT, sendFeedback } from '../lib/track.js'

export default function FeedbackBox({ session }) {
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const [state, setState] = useState('idle') // idle | sending | sent | error
  const canSend = (rating > 0 || text.trim().length > 0) && state !== 'sending'

  async function submit() {
    setState('sending')
    const ok = await sendFeedback({ date: session.date, rating, text, mode: session.mode, difficulty: session.difficulty })
    setState(ok ? 'sent' : 'error')
  }

  if (state === 'sent') {
    return (
      <section aria-label="Feedback" className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-center text-sm text-slate-300" data-testid="feedback-sent">
        Thanks for your feedback! 🙏
      </section>
    )
  }
  return (
    <section aria-label="Feedback" className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3" data-testid="feedback">
      <h2 className="text-sm font-semibold text-slate-200">How was this flight?</h2>
      <div className="flex justify-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onClick={() => setRating(rating === n ? 0 : n)}
            className={`h-10 w-10 text-2xl ${n <= rating ? 'text-amber-400' : 'text-slate-600'}`}
            data-testid={`feedback-star-${n}`}
          >
            ★
          </button>
        ))}
      </div>
      <textarea
        aria-label="Your feedback (optional)"
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MAX_FEEDBACK_TEXT))}
        rows={3}
        placeholder="Wrong answer, bad photo, drink ideas, bugs… (optional)"
        className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-slate-100 placeholder:text-slate-500"
        data-testid="feedback-text"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">Anonymous. Please don't include personal details.</span>
        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          className="rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-900 disabled:opacity-40"
          data-testid="feedback-send"
        >
          {state === 'sending' ? 'Sending…' : 'Send'}
        </button>
      </div>
      {state === 'error' && <p className="text-xs text-red-400" data-testid="feedback-error">Could not send. Please try again.</p>}
    </section>
  )
}
