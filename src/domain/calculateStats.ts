import type { Stats, TitledGame } from '../types/lichess'

/**
 * Counts completed games against titled opponents. `total` is derived from the
 * same tallies as the three result counts, so
 * `total === wins + losses + draws` holds by construction (and is tested).
 */
export function calculateStats(games: readonly TitledGame[]): Stats {
  let wins = 0
  let losses = 0
  let draws = 0
  for (const game of games) {
    if (game.result === 'win') wins++
    else if (game.result === 'loss') losses++
    else draws++
  }
  return { total: wins + losses + draws, wins, losses, draws }
}
