import type { Stats } from '../types/lichess'

interface Props {
  stats: Stats
  excludedTotal: number
}

const fmt = (n: number) => n.toLocaleString()

export function StatsGrid({ stats, excludedTotal }: Props) {
  const items = [
    { label: 'Total games', value: stats.total, color: 'text-fg' },
    { label: 'Wins', value: stats.wins, color: 'text-win' },
    { label: 'Losses', value: stats.losses, color: 'text-loss' },
    { label: 'Draws', value: stats.draws, color: 'text-draw' },
  ]
  return (
    <section aria-label="Results against titled players">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.label} className="rounded-xl border border-line bg-surface p-4">
            <dt className="text-sm font-medium text-muted">{item.label}</dt>
            <dd className={`mt-1 text-3xl font-bold tabular-nums ${item.color}`}>{fmt(item.value)}</dd>
          </div>
        ))}
      </dl>
      {excludedTotal > 0 && (
        <p className="mt-3 text-sm text-muted">
          <strong className="font-semibold text-fg">{fmt(excludedTotal)}</strong> more{' '}
          {excludedTotal === 1 ? 'game' : 'games'} against titled players{' '}
          {excludedTotal === 1 ? 'was' : 'were'} excluded (aborted, unfinished or with an unclear
          result) and {excludedTotal === 1 ? 'is' : 'are'} not counted above.
        </p>
      )}
    </section>
  )
}
