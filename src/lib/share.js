import { FAMILY_BY_ID } from '../data/families.js'
import { DRINK_BY_ID } from './flight.js'
import { APP_NAME } from '../config.js'
import { formatKm } from './geo.js'

export function closenessSquare(pts) {
  if (pts >= 900) return '🟩'
  if (pts >= 600) return '🟨'
  if (pts >= 300) return '🟧'
  return '🟥'
}

const DIFFICULTY_LABEL = { casual: 'Casual', explorer: 'Explorer' }
/** 'Casual', 'Explorer' or 'Mixed' (a flight where the player switched mode part-way). Older saved guesses had no mode. */
export function difficultyLabel(session) {
  const set = new Set(session.guesses.map((g) => g.difficulty).filter(Boolean))
  if (set.size === 0) return ''
  return set.size > 1 ? 'Mixed' : DIFFICULTY_LABEL[[...set][0]] || ''
}

/** Spoiler-free share text for WhatsApp, X and RedNote. */
export function buildShareText(session) {
  const total = session.guesses.reduce((s, g) => s + g.pts, 0)
  const totalKm = session.guesses.reduce((s, g) => s + g.km, 0)
  const level = difficultyLabel(session)
  const title =
    (session.mode === 'daily' ? `🌍 ${APP_NAME} #${session.dayNo}` : `🌍 ${APP_NAME} Practice`) + (level ? ` · ${level}` : '')
  const lines = session.guesses.map((g, i) => {
    const fam = FAMILY_BY_ID[DRINK_BY_ID[session.ids[i]].family]
    return `${fam.emoji} ${closenessSquare(g.pts)} ${g.pts.toLocaleString('en-US')} pts · ${formatKm(g.km)}`
  })
  return [
    title,
    `🏆 ${total.toLocaleString('en-US')}/5,000  📏 ${formatKm(totalKm)} total`,
    '',
    ...lines,
    '',
    'Explore where drinks come from. Tap the map, guess the terroir.',
    `${window.location.origin}  #${APP_NAME}`,
  ].join('\n')
}

/**
 * Round 5 "Share Score": the native share sheet where the browser has one (most phones),
 * otherwise (or if sharing is refused, e.g. in a sandboxed frame) copy to the clipboard.
 * Returns 'shared' | 'cancelled' | 'copied' | 'failed'.
 */
export async function shareScore(text, title) {
  if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare({ text }))) {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled' // user closed the share sheet
      // any other failure falls through to the clipboard
    }
  }
  return (await copyText(text)) ? 'copied' : 'failed'
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Fallback for browsers or webviews without the async clipboard API.
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    document.body.removeChild(ta)
    return ok
  }
}
