import { RotateCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { availableSpeeds, availableTitles, DEFAULT_FILTERS, filterGames } from '../domain/filterGames'
import type { FilterState } from '../domain/filterGames'
import type { AnalysisResult } from '../types/lichess'
import { csvFilename, downloadCsv, gamesToCsv } from '../utils/csv'
import { EmptyState } from './EmptyState'
import { GameFilters } from './GameFilters'
import { GameList } from './GameList'
import { PartialWarning } from './Notices'
import { StatsGrid } from './StatsGrid'

interface Props {
  result: AnalysisResult
  onRefresh: () => void
}

export function Results({ result, onRefresh }: Props) {
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS)
  const filtered = useMemo(() => filterGames(result.games, filters), [result.games, filters])
  const titles = useMemo(() => availableTitles(result.games), [result.games])
  const speeds = useMemo(() => availableSpeeds(result.games), [result.games])
  const clear = () => setFilters(DEFAULT_FILTERS)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Games for {result.username}</h2>
          <p className="text-sm text-muted">
            {result.diagnostics.gamesScanned.toLocaleString()} games scanned via the Lichess export, as of{' '}
            {new Date(result.completedAt).toLocaleString()}.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium transition-colors hover:bg-elevated"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Refresh analysis
        </button>
      </div>

      <PartialWarning diagnostics={result.diagnostics} />
      <StatsGrid stats={result.stats} excludedTotal={result.diagnostics.excludedTotal} />

      {result.games.length === 0 ? (
        <EmptyState variant="no-titled" username={result.username} />
      ) : (
        <>
          <GameFilters
            filters={filters}
            onChange={setFilters}
            onClear={clear}
            titles={titles}
            speeds={speeds}
            shown={filtered.length}
            total={result.games.length}
            onExport={() => downloadCsv(csvFilename(result.username), gamesToCsv(filtered))}
          />
          {filtered.length === 0 ? (
            <EmptyState variant="no-matches" onClearFilters={clear} />
          ) : (
            <GameList key={JSON.stringify(filters)} games={filtered} />
          )}
        </>
      )}

      <p className="text-xs text-muted">
        Titles are what Lichess reports for each opponent <em>now</em>; this is not proof they held that
        title on the day the game was played.
      </p>
    </div>
  )
}
