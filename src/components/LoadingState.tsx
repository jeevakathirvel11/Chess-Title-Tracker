import { Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AnalysisProgress } from '../types/lichess'

interface Props {
  progress: AnalysisProgress | null
  phase: string
  username: string
  startedAt: number | null
  onCancel: () => void
}

function message(phase: string, p: AnalysisProgress | null, username: string): string {
  if (p?.waitSeconds) return `Lichess asked us to slow down. Resuming in about ${p.waitSeconds} s…`
  switch (phase) {
    case 'validating':
      return `Checking that “${username}” exists on Lichess…`
    case 'fetching':
      return 'Downloading game history…'
    case 'resolving':
      return `Looking up opponent titles (${p?.resolvedProfiles ?? 0} of ${(p?.resolvedProfiles ?? 0) + (p?.pendingProfiles ?? 0)})…`
    default:
      return 'Calculating results…'
  }
}

export function LoadingState({ progress, phase, username, startedAt, onCancel }: Props) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0
  const scanned = progress?.gamesScanned ?? 0
  const estimate = progress?.estimatedTotal ?? null
  const percent = estimate ? Math.min(100, Math.round((scanned / estimate) * 100)) : null
  const determinate = phase === 'fetching' && percent !== null

  return (
    <section className="rounded-xl border border-line bg-surface p-6" aria-busy="true">
      <div className="flex items-center gap-3">
        <Loader2 aria-hidden="true" className="size-5 animate-spin text-accent" />
        <p role="status" className="font-medium">
          {message(phase, progress, username)}
        </p>
      </div>

      <div
        role="progressbar"
        aria-label="Download progress"
        aria-valuemin={0}
        aria-valuemax={100}
        {...(determinate ? { 'aria-valuenow': percent } : {})}
        className="mt-4 h-2 overflow-hidden rounded-full bg-elevated"
      >
        <div
          className={`h-full rounded-full bg-accent transition-[width] ${determinate ? '' : 'w-1/3 animate-pulse'}`}
          style={determinate ? { width: `${percent}%` } : undefined}
        />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div>
          <dt className="text-muted">Games scanned</dt>
          <dd className="font-semibold tabular-nums">
            {scanned.toLocaleString()}
            {estimate ? <span className="font-normal text-muted"> / ~{estimate.toLocaleString()}</span> : null}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Candidates found</dt>
          <dd className="font-semibold tabular-nums">{(progress?.candidatesFound ?? 0).toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-muted">Elapsed</dt>
          <dd className="font-semibold tabular-nums">{elapsed} s</dd>
        </div>
      </dl>

      <p className="mt-4 text-sm text-muted">
        The provider streams games as fast as it can, so very large histories take a
        few minutes. Nothing is cut off at a fixed maximum.
      </p>

      <button
        type="button"
        onClick={onCancel}
        className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-elevated"
      >
        <X aria-hidden="true" className="size-4" />
        Cancel search
      </button>
    </section>
  )
}
