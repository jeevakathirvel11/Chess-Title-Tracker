import { SearchX } from 'lucide-react'

interface Props {
  variant: 'no-titled' | 'no-matches'
  username?: string
  onClearFilters?: () => void
}

export function EmptyState({ variant, username, onClearFilters }: Props) {
  return (
    <section className="rounded-xl border border-line bg-surface p-8 text-center">
      <SearchX aria-hidden="true" className="mx-auto size-8 text-muted" />
      {variant === 'no-titled' ? (
        <>
          <h2 className="mt-3 text-lg font-semibold">No completed games against titled players</h2>
          <p className="mx-auto mt-1 max-w-prose text-muted">
            None of the games Lichess returned for {username ? `“${username}”` : 'this account'} were completed
            games against an opponent with a chess title. Bot accounts are not counted as titled players.
          </p>
        </>
      ) : (
        <>
          <h2 className="mt-3 text-lg font-semibold">No games match your filters</h2>
          <p className="mt-1 text-muted">Try loosening or clearing the filters.</p>
          {onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-4 rounded-lg border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-elevated"
            >
              Clear filters
            </button>
          )}
        </>
      )}
    </section>
  )
}
