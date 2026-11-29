import { Info } from 'lucide-react'
import type { Diagnostics } from '../types/lichess'

/** Shown only when the analysis could not be fully verified. */
export function PartialWarning({ diagnostics }: { diagnostics: Diagnostics }) {
  const { unresolvedOpponents, streamInterruptedMessage, malformedLines } = diagnostics
  const skippedTotal = Object.values(diagnostics.skipped).reduce((a, b) => a + b, 0)
  if (unresolvedOpponents.length === 0 && !streamInterruptedMessage) return null

  return (
    <section role="status" className="rounded-xl border border-amber-400/40 bg-amber-400/5 p-4 text-sm">
      <div className="flex items-start gap-3">
        <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-300" />
        <div className="space-y-1.5">
          <h2 className="font-semibold text-amber-200">These results may be incomplete</h2>
          {streamInterruptedMessage && <p className="text-muted">{streamInterruptedMessage}</p>}
          {unresolvedOpponents.length > 0 && (
            <p className="text-muted">
              Lichess couldn’t confirm the title of {unresolvedOpponents.length}{' '}
              {unresolvedOpponents.length === 1 ? 'opponent' : 'opponents'} (
              {unresolvedOpponents.slice(0, 5).join(', ')}
              {unresolvedOpponents.length > 5 ? ', …' : ''}). Games against them are not counted, and they
              were not treated as untitled.
            </p>
          )}
          {(malformedLines > 0 || skippedTotal > 0) && (
            <p className="text-muted">
              {malformedLines + skippedTotal} unreadable or ambiguous records were skipped.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
