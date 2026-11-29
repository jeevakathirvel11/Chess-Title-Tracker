import type { TitledGame } from '../types/lichess'

/** Newest first by creation timestamp; records without a timestamp go last. */
export function sortGamesNewestFirst<T extends Pick<TitledGame, 'playedAt'>>(games: readonly T[]): T[] {
  return [...games].sort((a, b) => {
    if (a.playedAt === null && b.playedAt === null) return 0
    if (a.playedAt === null) return 1
    if (b.playedAt === null) return -1
    return b.playedAt - a.playedAt
  })
}
