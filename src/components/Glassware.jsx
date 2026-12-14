import { useId } from 'react'

// All silhouettes are drawn in a 100 x 140 box. `body` is the part that holds
// liquid (clipped for the fill), `extra` is stem, base, lid or bands.
const stem = (y1, y2 = 126, w = 34) =>
  `M48 ${y1 - 1}H52V${y2}H48Z M${50 - w / 2} ${y2}H${50 + w / 2}V${y2 + 6}H${50 - w / 2}Z`

export const GLASSES = {
  pint: { body: 'M24 10H76L69 126Q68.5 132 62 132H38Q31.5 132 31 126Z', level: 34 },
  pilsner: { body: 'M28 8H72L58 120Q57 130 50 130Q43 130 42 120Z', level: 26, extra: 'M40 130H60V136H40Z' },
  weizen: {
    body: 'M28 8H74Q68 46 63 72Q59 100 58 122Q58 132 50 132Q42 132 42 122Q41 100 37 72Q32 46 28 8Z',
    level: 30,
  },
  tulip: {
    body: 'M38 10H62Q61 30 73 48Q82 68 62 82Q56 86 50 86Q44 86 38 82Q18 68 27 48Q39 30 38 10Z',
    level: 40,
    extra: stem(86),
  },
  flute: { body: 'M40 8H60L58 92Q57 102 50 102Q43 102 42 92Z', level: 22, extra: stem(102) },
  whitewine: {
    body: 'M30 10H70Q75 48 61 70Q55 80 50 80Q45 80 39 70Q25 48 30 10Z',
    level: 36,
    extra: stem(80),
  },
  redwine: {
    body: 'M24 10H76Q86 54 64 76Q56 86 50 86Q44 86 36 76Q14 54 24 10Z',
    level: 44,
    extra: stem(86),
  },
  copita: {
    body: 'M38 30H62Q64 56 56 70Q52 76 50 76Q48 76 44 70Q36 56 38 30Z',
    level: 42,
    extra: stem(76),
  },
  coupe: { body: 'M16 22H84Q84 58 50 68Q16 58 16 22Z', level: 34, extra: stem(68) },
  goblet: {
    body: 'M28 20H72Q76 52 62 66Q54 76 50 76Q46 76 38 66Q24 52 28 20Z',
    level: 36,
    extra: stem(76, 122, 40),
  },
  cordial: { body: 'M36 40H64Q64 68 50 74Q36 68 36 40Z', level: 48, extra: stem(74, 122, 28) },
  snifter: {
    body: 'M38 24Q38 30 30 38Q14 56 24 78Q32 92 50 92Q68 92 76 78Q86 56 70 38Q62 30 62 24Z',
    level: 66,
    extra: stem(92, 122, 36),
  },
  glencairn: {
    body: 'M34 26L40 62Q20 78 28 102Q34 114 50 114Q66 114 72 102Q80 78 60 62L66 26Z',
    level: 72,
    extra: 'M36 114H64V120H36Z',
  },
  tumbler: { body: 'M22 40H78L72 124Q71.5 130 66 130H34Q28.5 130 28 124Z', level: 62 },
  highball: { body: 'M32 12H68L65 126Q64.5 132 59 132H41Q35.5 132 35 126Z', level: 34 },
  can: {
    body: 'M30 22Q30 14 38 14H62Q70 14 70 22V120Q70 128 62 128H38Q30 128 30 120Z',
    level: 14,
    extra: 'M30 38H70V42H30Z M30 98H70V102H30Z',
  },
  jar: { body: 'M28 26H72V120Q72 130 62 130H38Q28 130 28 120Z', level: 36, extra: 'M26 12H74V24H26Z' },
  flask: {
    body: 'M44 24H56V48Q78 60 78 90Q78 122 50 122Q22 122 22 90Q22 60 44 48Z',
    level: 70,
    extra: 'M42 16H58V24H42Z',
  },
  bowl: { body: 'M12 58H88Q88 100 50 108Q12 100 12 58Z', level: 66, extra: 'M36 108H64V116H36Z' },
  cup: { body: 'M28 62H72Q72 102 50 106Q28 102 28 62Z', level: 70, extra: 'M38 106H62V112H38Z' },
}

export default function Glassware({ type, color = '#c78a2c', foam = false, className = '' }) {
  const g = GLASSES[type] || GLASSES.tumbler
  const clipId = `clip${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <svg viewBox="0 0 100 140" className={className} role="img" aria-label={`${type} glass silhouette`}>
      <defs>
        <clipPath id={clipId}>
          <path d={g.body} />
        </clipPath>
      </defs>
      <path d={g.body} fill="rgba(255,255,255,0.07)" />
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y={g.level} width="100" height="140" fill={color} opacity="0.95" />
        {foam && <rect x="0" y={g.level - 2} width="100" height="12" fill="#f8f1e0" opacity="0.92" />}
        <rect x="0" y={g.level} width="100" height="3" fill="#fff" opacity="0.18" />
      </g>
      <path d={g.body} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
      {g.extra && <path d={g.extra} fill="currentColor" opacity="0.8" />}
    </svg>
  )
}
