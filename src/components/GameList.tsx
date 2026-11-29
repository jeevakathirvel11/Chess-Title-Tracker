import { useState } from 'react'
import type { TitledGame } from '../types/lichess'
import { GameCard, GameTableRow } from './GameRow'

const PAGE_SIZE = 100

interface Props {
  games: readonly TitledGame[]
}

/** Desktop: semantic table. Small screens: stacked cards. Rendered in pages so huge lists stay fast. */
export function GameList({ games }: Props) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const visible = games.slice(0, limit)
  const remaining = games.length - visible.length

  return (
    <div>
      <div className="hidden overflow-hidden rounded-xl border border-line bg-surface md:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Games against titled players, newest first</caption>
          <thead className="bg-elevated text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Date</th>
              <th scope="col" className="px-4 py-3 font-semibold">Opponent</th>
              <th scope="col" className="px-4 py-3 font-semibold">Title</th>
              <th scope="col" className="px-4 py-3 font-semibold">Colour</th>
              <th scope="col" className="px-4 py-3 font-semibold">Result</th>
              <th scope="col" className="px-4 py-3 font-semibold">Time control</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Game</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((game) => (
              <GameTableRow key={game.id} game={game} />
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden" aria-label="Games against titled players, newest first">
        {visible.map((game) => (
          <GameCard key={game.id} game={game} />
        ))}
      </ul>

      {remaining > 0 && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setLimit((l) => l + PAGE_SIZE)}
            className="rounded-lg border border-line bg-surface px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-elevated"
          >
            Show {Math.min(PAGE_SIZE, remaining).toLocaleString()} more ({remaining.toLocaleString()} remaining)
          </button>
        </div>
      )}
    </div>
  )
}
