const PREFIX = 'geoterroir:v1:'

export const KEYS = {
  age: 'age21',
  session: 'daily-session',
  palate: 'palate',
  theme: 'map-theme',
  difficulty: 'difficulty',
  stats: 'stats',
}

export function load(key, fallback = null) {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw == null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    /* storage may be unavailable (private mode); the game still works */
  }
}

export function remove(key) {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    /* ignore */
  }
}
