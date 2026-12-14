export const AXES = [
  { key: 'sweetness', label: 'Sweetness', color: '#f472b6' },
  { key: 'bitterness', label: 'Bitterness / Tannin', color: '#a3e635' },
  { key: 'body', label: 'Body', color: '#fbbf24' },
  { key: 'oak', label: 'Oak / Smoke', color: '#fb923c' },
  { key: 'acidity', label: 'Acidity', color: '#38bdf8' },
]

export default function SensoryBars({ sensory }) {
  return (
    <ul className="space-y-1.5" aria-label="Sensory profile">
      {AXES.map((a) => {
        const v = Math.max(0, Math.min(10, sensory[a.key] ?? 0))
        return (
          <li key={a.key} className="flex items-center gap-2 text-[11px] leading-none">
            <span className="w-[5.6rem] shrink-0 text-slate-400">{a.label}</span>
            <span
              className="relative h-2 flex-1 overflow-hidden rounded-full bg-slate-800"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={10}
              aria-valuenow={v}
              aria-label={a.label}
            >
              <span
                className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500"
                style={{ width: `${v * 10}%`, background: a.color }}
              />
            </span>
            <span className="w-4 text-right tabular-nums text-slate-500">{v}</span>
          </li>
        )
      })}
    </ul>
  )
}
