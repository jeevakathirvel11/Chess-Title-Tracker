import { AlertTriangle, RotateCw } from 'lucide-react'
import type { SearchError } from '../hooks/useTitledGames'

const TITLES: Record<SearchError['kind'], string> = {
  'invalid-username': 'That doesn’t look like a username',
  'not-found': 'Account not found',
  'account-closed': 'Account closed',
  'rate-limited': 'Lichess asked us to slow down',
  network: 'Couldn’t reach Lichess',
  server: 'Lichess had a problem',
  unexpected: 'Something went wrong',
}

const RETRYABLE: ReadonlySet<SearchError['kind']> = new Set(['rate-limited', 'network', 'server', 'unexpected'])

export function ErrorState({ error, onRetry }: { error: SearchError; onRetry: () => void }) {
  return (
    <section role="alert" className="rounded-xl border border-loss/40 bg-surface p-6">
      <div className="flex items-start gap-3">
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-loss" />
        <div>
          <h2 className="text-lg font-semibold">{TITLES[error.kind]}</h2>
          <p className="mt-1 text-muted">{error.message}</p>
          {error.kind === 'not-found' && (
            <p className="mt-2 text-sm text-muted">Check the spelling. Only public Lichess accounts can be searched.</p>
          )}
          {RETRYABLE.has(error.kind) && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg transition-colors hover:bg-accent-hover"
            >
              <RotateCw aria-hidden="true" className="size-4" />
              Try again
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
