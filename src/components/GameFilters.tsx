import { Download, FilterX } from 'lucide-react'
import { useId } from 'react'
import type { ReactNode } from 'react'
import { hasActiveFilters } from '../domain/filterGames'
import type { FilterState } from '../domain/filterGames'
import { speedLabel } from '../utils/labels'

interface Props {
  filters: FilterState
  onChange: (next: FilterState) => void
  onClear: () => void
  titles: string[]
  speeds: string[]
  shown: number
  total: number
  onExport: () => void
}

const control =
  'w-full rounded-lg border border-line bg-elevated px-3 py-2 text-sm text-fg'

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">
        {label}
      </label>
      {children}
    </div>
  )
}

export function GameFilters({ filters, onChange, onClear, titles, speeds, shown, total, onExport }: Props) {
  const base = useId()
  const set = <K extends keyof FilterState>(key: K, value: FilterState[K]) =>
    onChange({ ...filters, [key]: value })
  const active = hasActiveFilters(filters)

  return (
    <section aria-label="Filter games" className="rounded-xl border border-line bg-surface p-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="col-span-2 lg:col-span-1">
          <Field label="Opponent" id={`${base}-q`}>
            <input
              id={`${base}-q`}
              type="search"
              value={filters.query}
              onChange={(e) => set('query', e.target.value)}
              placeholder="Search username"
              autoComplete="off"
              spellCheck={false}
              className={control}
            />
          </Field>
        </div>
        <Field label="Title" id={`${base}-title`}>
          <select
            id={`${base}-title`}
            value={filters.title}
            onChange={(e) => set('title', e.target.value)}
            className={control}
          >
            <option value="all">All titles</option>
            {titles.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Result" id={`${base}-result`}>
          <select
            id={`${base}-result`}
            value={filters.result}
            onChange={(e) => set('result', e.target.value as FilterState['result'])}
            className={control}
          >
            <option value="all">All results</option>
            <option value="win">Win</option>
            <option value="loss">Loss</option>
            <option value="draw">Draw</option>
          </select>
        </Field>
        <Field label="Colour" id={`${base}-color`}>
          <select
            id={`${base}-color`}
            value={filters.color}
            onChange={(e) => set('color', e.target.value as FilterState['color'])}
            className={control}
          >
            <option value="all">Either colour</option>
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
        </Field>
        <Field label="Speed" id={`${base}-speed`}>
          <select
            id={`${base}-speed`}
            value={filters.speed}
            onChange={(e) => set('speed', e.target.value)}
            className={control}
            disabled={speeds.length === 0}
          >
            <option value="all">All speeds</option>
            {speeds.map((s) => (
              <option key={s} value={s}>{speedLabel(s)}</option>
            ))}
          </select>
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          Showing <strong className="font-semibold text-fg">{shown.toLocaleString()}</strong> of{' '}
          {total.toLocaleString()} {total === 1 ? 'game' : 'games'}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClear}
            disabled={!active}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium transition-colors hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FilterX aria-hidden="true" className="size-4" />
            Clear filters
          </button>
          <button
            type="button"
            onClick={onExport}
            disabled={shown === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-bg transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download aria-hidden="true" className="size-4" />
            Export CSV
          </button>
        </div>
      </div>
    </section>
  )
}
