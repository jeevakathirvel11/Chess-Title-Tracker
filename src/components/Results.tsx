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
      {Object.keys(result.stats.byTitle).length > 0 && (
        <section aria-labelledby="title-stats-heading" className="overflow-hidden rounded-xl border border-line bg-surface">
          <h3 id="title-stats-heading" className="border-b border-line bg-elevated/60 px-4 py-3 text-sm font-semibold uppercase tracking-wide text-muted">
            Performance by Opponent Title
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-elevated/40 text-xs uppercase tracking-wide text-muted">
                <tr className="text-left">
                  <th className="px-4 py-2.5 font-semibold">Title</th>
                  <th className="px-4 py-2.5 font-semibold">Games</th>
                  <th className="px-4 py-2.5 font-semibold text-win">Wins</th>
                  <th className="px-4 py-2.5 font-semibold text-loss">Losses</th>
                  <th className="px-4 py-2.5 font-semibold text-draw">Draws</th>
                  <th className="px-4 py-2.5 font-semibold">Win %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {Object.values(result.stats.byTitle)
                  .sort((a, b) => b.total - a.total)
                  .map((t, i) => (
                    <tr key={t.title} className={i % 2 === 1 ? 'bg-elevated/20 transition-colors hover:bg-elevated/40' : 'transition-colors hover:bg-elevated/40'}>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex items-center rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-bold tracking-wide text-accent">
                          {t.title}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums font-medium">{t.total}</td>
                      <td className="px-4 py-2.5 tabular-nums text-win">{t.wins}</td>
                      <td className="px-4 py-2.5 tabular-nums text-loss">{t.losses}</td>
                      <td className="px-4 py-2.5 tabular-nums text-draw">{t.draws}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-line">
                            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, t.winPercentage)}%` }} />
                          </div>
                          <span className="tabular-nums font-semibold">{t.winPercentage.toFixed(2)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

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
