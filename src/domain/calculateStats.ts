import type { Stats, TitleStats, TitledGame } from '../types/lichess'

export function calculateStats(games: readonly TitledGame[]): Stats {
  let wins = 0
  let losses = 0
  let draws = 0
  const byTitle: Record<string, { total: number; wins: number; losses: number; draws: number }> = {}
  for (const game of games) {
    if (game.result === 'win') wins++
    else if (game.result === 'loss') losses++
    else draws++
    const t = game.opponentTitle
    if (!byTitle[t]) byTitle[t] = { total: 0, wins: 0, losses: 0, draws: 0 }
    byTitle[t].total++
    if (game.result === 'win') byTitle[t].wins++
    else if (game.result === 'loss') byTitle[t].losses++
    else byTitle[t].draws++
  }
  const titleStats: Record<string, TitleStats> = {}
  for (const [title, v] of Object.entries(byTitle)) {
    titleStats[title] = {
      title,
      total: v.total,
      wins: v.wins,
      losses: v.losses,
      draws: v.draws,
      winPercentage: v.total > 0 ? (v.wins / v.total) * 100 : 0,
    }
  }
  return { total: wins + losses + draws, wins, losses, draws, byTitle: titleStats }
}