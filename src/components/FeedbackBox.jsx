import { useState } from 'react'
import { MAX_FEEDBACK_TEXT, sendFeedback } from '../lib/track.js'

const STUDIO_URL = 'https://indie-atlas-sg.pages.dev'
const ERRORS = {
  400: 'Please leave out links, contact details and long numbers.',
  429: 'That is enough feedback from this network for today. Please try again tomorrow.',
}

export default function FeedbackBox() {
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const [state, setState] = useState('idle') // idle | sending | sent | error
  const [reply, setReply] = useState(null) // { ok, code } or { ok, status }
  const canSend = rating > 0 && state !== 'sending'

  async function submit() {
    setState('sending')
    const r = await sendFeedback({ rating, text })
    setReply(r)
    setState(r.ok ? 'sent' : 'error')
  }

  return (
    <div className="space-y-1 text-center">
      <section aria-label="Feedback" className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-left" data-testid="feedback">
        {/* Always in the page, so screen readers announce the thank-you when it appears. */}
        <p role="status" className={state === 'sent' ? 'text-center text-sm text-slate-300' : 'sr-only'} data-testid={state === 'sent' ? 'feedback-sent' : undefined}>
          {state === 'sent' && (
            <>
              Thank you! Your code is <span className="select-text font-semibold text-slate-100" data-testid="feedback-code">{reply.code}</span>. Keep it if you may want this deleted later.
            </>
          )}
        </p>
        {state !== 'sent' && (
          <>
            <h2 className="text-center text-sm font-semibold text-slate-200">How was this flight?</h2>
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
              <span className="text-xs text-slate-400">
                Indie Atlas SG, the studio behind this game, keeps this for 180 days. Please leave out personal details. It may use your ideas in products it sells, without paying you.{' '}
                <a href={`${STUDIO_URL}/privacy`} target="_blank" rel="noopener" className="underline">Privacy notice</a>{' '}
                <a href={`${STUDIO_URL}/terms`} target="_blank" rel="noopener" className="underline">Terms</a>
              </span>
              <button
                type="button"
                onClick={submit}
                disabled={!canSend}
                className="min-h-11 shrink-0 rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-900 disabled:opacity-40"
                data-testid="feedback-send"
              >
                {state === 'sending' ? 'Sending…' : 'Send'}
              </button>
            </div>
            {state === 'error' && (
              <p role="alert" className="text-right text-xs text-red-400" data-testid="feedback-error">
                {ERRORS[reply.status] || 'Could not send. Please try again.'}
              </p>
            )}
          </>
        )}
      </section>
      <a
        href={`${STUDIO_URL}/feedback?product=drinkatlas`}
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-11 items-center px-2 text-xs text-slate-400 underline"
        data-testid="feedback-more"
      >
        Tell us more on our website
      </a>
    </div>
  )
}
