import type { Color, GameResult, TitledGame } from '../types/lichess'
import { compareTitles } from './title'

export interface FilterState {
  query: string
  title: string // 'all' or a title code
  result: GameResult | 'all'
  color: Color | 'all'
  speed: string // 'all' or a speed key
}

export const DEFAULT_FILTERS: FilterState = {
  query: '',
  title: 'all',
  result: 'all',
  color: 'all',
  speed: 'all',
}

export function hasActiveFilters(filters: FilterState): boolean {
  return (
    filters.query.trim() !== '' ||
    filters.title !== 'all' ||
    filters.result !== 'all' ||
    filters.color !== 'all' ||
    filters.speed !== 'all'
  )
}

export function filterGames(games: readonly TitledGame[], filters: FilterState): TitledGame[] {
  const query = filters.query.trim().toLowerCase()
  return games.filter(
    (g) =>
      (query === '' || g.opponent.toLowerCase().includes(query)) &&
      (filters.title === 'all' || g.opponentTitle === filters.title) &&
      (filters.result === 'all' || g.result === filters.result) &&
      (filters.color === 'all' || g.color === filters.color) &&
      (filters.speed === 'all' || g.speed === filters.speed),
  )
}

export function availableTitles(games: readonly TitledGame[]): string[] {
  return [...new Set(games.map((g) => g.opponentTitle))].sort(compareTitles)
}

const SPEED_ORDER = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']

export function availableSpeeds(games: readonly TitledGame[]): string[] {
  const speeds = new Set<string>()
  for (const g of games) if (g.speed) speeds.add(g.speed)
  return [...speeds].sort((a, b) => {
    const ia = SPEED_ORDER.indexOf(a)
    const ib = SPEED_ORDER.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b)
  })
}
