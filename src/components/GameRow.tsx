import { ExternalLink } from 'lucide-react'
import type { TitledGame } from '../types/lichess'
import { formatDateTime } from '../utils/date'
import { speedLabel } from '../utils/labels'
import { ResultBadge, TitleBadge } from './Badges'

function ViewGameLink({ game }: { game: TitledGame }) {
  return (
    <a
      href={game.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View game against ${game.opponent} on Lichess (opens in a new tab)`}
      className="inline-flex items-center gap-1 rounded text-sm font-medium text-accent underline-offset-2 hover:text-accent-hover hover:underline"
    >
      View game
      <ExternalLink aria-hidden="true" className="size-3.5" />
    </a>
  )
}

const colourLabel = (c: TitledGame['color']) => (c === 'white' ? 'White' : 'Black')

function speedText(game: TitledGame): string {
  return [game.speed ? speedLabel(game.speed) : null, game.timeControl].filter(Boolean).join(' · ') || '—'
}

export function GameTableRow({ game }: { game: TitledGame }) {
  return (
    <tr className="border-t border-line transition-colors hover:bg-elevated/60">
      <td className="whitespace-nowrap px-4 py-3 text-sm text-muted">{formatDateTime(game.playedAt)}</td>
      <td className="px-4 py-3 font-medium">{game.opponent}</td>
      <td className="px-4 py-3">
        <TitleBadge title={game.opponentTitle} />
      </td>
      <td className="px-4 py-3 text-sm">{colourLabel(game.color)}</td>
      <td className="px-4 py-3">
        <ResultBadge result={game.result} />
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-sm text-muted">{speedText(game)}</td>
      <td className="px-4 py-3 text-right">
        <ViewGameLink game={game} />
      </td>
    </tr>
  )
}

export function GameCard({ game }: { game: TitledGame }) {
  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold">{game.opponent}</span>
            <TitleBadge title={game.opponentTitle} />
          </div>
          <p className="mt-1 text-sm text-muted">{formatDateTime(game.playedAt)}</p>
        </div>
        <ResultBadge result={game.result} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-sm text-muted">
        <span>
          {colourLabel(game.color)} · {speedText(game)}
        </span>
        <ViewGameLink game={game} />
      </div>
    </li>
  )
}
