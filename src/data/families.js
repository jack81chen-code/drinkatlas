// The 10-family beverage taxonomy. `id` is what drinks.json refers to.
export const FAMILIES = [
  { id: 'beer', name: 'Beer', emoji: '🍺', color: '#f59e0b' },
  { id: 'wine', name: 'Wine', emoji: '🍷', color: '#e11d48' },
  { id: 'fortified', name: 'Fortified & Aromatised Wine', short: 'Fortified', emoji: '🍇', color: '#a855f7' },
  { id: 'cider', name: 'Cider & Perry', short: 'Cider', emoji: '🍏', color: '#84cc16' },
  { id: 'mead', name: 'Mead', emoji: '🍯', color: '#eab308' },
  { id: 'traditional', name: 'Traditional Fermented Drinks', short: 'Traditional', emoji: '🍶', color: '#14b8a6' },
  { id: 'spirits', name: 'Distilled Spirits', short: 'Spirits', emoji: '🥃', color: '#f97316' },
  { id: 'liqueurs', name: 'Liqueurs & Cordials', short: 'Liqueurs', emoji: '🍋', color: '#22c55e' },
  { id: 'rtd', name: 'Ready-to-Drink', short: 'RTD', emoji: '🥤', color: '#38bdf8' },
  { id: 'lowno', name: 'Low & No-Alcohol', short: 'Low & No', emoji: '🫖', color: '#94a3b8' },
]

export const FAMILY_BY_ID = Object.fromEntries(FAMILIES.map((f) => [f.id, f]))
