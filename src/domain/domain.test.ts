import { describe, expect, it } from 'vitest'
import type { TitledGame } from '../types/lichess'
import { calculateStats } from './calculateStats'
import { availableSpeeds, availableTitles, DEFAULT_FILTERS, filterGames, hasActiveFilters } from './filterGames'
import { sortGamesNewestFirst } from './sortGames'
import { compareTitles, isTitledPlayer, normalizeTitle } from './title'
import { gameUrl, isValidGameId } from './gameUrl'

const g = (over: Partial<TitledGame>): TitledGame => ({
  id: 'game0001',
  url: 'https://lichess.org/game0001',
  playedAt: 1,
  opponent: 'Magnus',
  opponentTitle: 'GM',
  color: 'white',
  result: 'win',
  speed: 'blitz',
  timeControl: '3+0',
  rated: true,
  variant: 'standard',
  ...over,
})

describe('calculateStats', () => {
  it('tallies results and keeps total === wins + losses + draws', () => {
    const stats = calculateStats([g({}), g({ result: 'loss' }), g({ result: 'loss' }), g({ result: 'draw' })])
    expect(stats).toEqual({ total: 4, wins: 1, losses: 2, draws: 1, byTitle: { GM: { title: 'GM', total: 4, wins: 1, losses: 2, draws: 1, winPercentage: 25 } } })
    expect(stats.total).toBe(stats.wins + stats.losses + stats.draws)
  })
  it('is all zeros for no games', () => {
    expect(calculateStats([])).toEqual({ total: 0, wins: 0, losses: 0, draws: 0, byTitle: {} })
  })
})

describe('sortGamesNewestFirst', () => {
  it('orders by timestamp descending, nulls last, without mutating input', () => {
    const input = [g({ id: 'a', playedAt: 1 }), g({ id: 'b', playedAt: null }), g({ id: 'c', playedAt: 5 })]
    expect(sortGamesNewestFirst(input).map((x) => x.id)).toEqual(['c', 'a', 'b'])
    expect(input.map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('filterGames', () => {
  const games = [
    g({ id: 'a', opponent: 'Magnus', opponentTitle: 'GM', result: 'win', color: 'white', speed: 'blitz' }),
    g({ id: 'b', opponent: 'AnnaChess', opponentTitle: 'WIM', result: 'loss', color: 'black', speed: 'rapid' }),
    g({ id: 'c', opponent: 'magnusFan', opponentTitle: 'FM', result: 'draw', color: 'white', speed: 'bullet' }),
  ]
  const ids = (f: Partial<typeof DEFAULT_FILTERS>) => filterGames(games, { ...DEFAULT_FILTERS, ...f }).map((x) => x.id)

  it('returns everything with default filters', () => expect(ids({})).toEqual(['a', 'b', 'c']))
  it('filters by opponent text, case-insensitively and trimmed', () => expect(ids({ query: '  MAGNUS ' })).toEqual(['a', 'c']))
  it('filters by title', () => expect(ids({ title: 'WIM' })).toEqual(['b']))
  it('filters by result', () => expect(ids({ result: 'draw' })).toEqual(['c']))
  it('filters by colour', () => expect(ids({ color: 'white' })).toEqual(['a', 'c']))
  it('filters by speed', () => expect(ids({ speed: 'rapid' })).toEqual(['b']))
  it('combines filters', () => expect(ids({ color: 'white', result: 'win' })).toEqual(['a']))
  it('detects active filters', () => {
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, query: '  ' })).toBe(false)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, result: 'win' })).toBe(true)
  })
  it('derives filter options from the data, known titles first, unknown preserved', () => {
    expect(availableTitles([...games, g({ opponentTitle: 'XYZ' }), g({ opponentTitle: 'IM' })])).toEqual(['GM', 'IM', 'FM', 'WIM', 'XYZ'].sort(compareTitles))
    expect(availableSpeeds(games)).toEqual(['bullet', 'blitz', 'rapid'])
  })
})

describe('title helpers', () => {
  it('normalises and treats BOT as not a titled player', () => {
    expect(normalizeTitle(' GM ')).toBe('GM')
    expect(normalizeTitle('')).toBeUndefined()
    expect(normalizeTitle(undefined)).toBeUndefined()
    expect(normalizeTitle(7)).toBeUndefined()
    expect(isTitledPlayer('GM')).toBe(true)
    expect(isTitledPlayer('XYZ')).toBe(true)
    expect(isTitledPlayer('BOT')).toBe(false)
    expect(isTitledPlayer('bot')).toBe(false)
    expect(isTitledPlayer(undefined)).toBe(false)
  })
})

describe('game URLs', () => {
  it('builds the documented URL only from a valid ID', () => {
    expect(gameUrl('AbCd1234')).toBe('https://lichess.org/AbCd1234')
    expect(isValidGameId('AbCd1234')).toBe(true)
    for (const bad of ['', 'short', 'toolong123', 'bad id!!', '../../x1', 42, null]) {
      expect(isValidGameId(bad), String(bad)).toBe(false)
    }
    expect(() => gameUrl('nope')).toThrow(/Invalid Lichess game ID/)
  })
})
