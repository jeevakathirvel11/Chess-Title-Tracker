import type { RawClock, RawGame, RawPlayer, RawUserProfile } from '../../types/lichess'

/** Deterministic valid 8-character game IDs: game0001, game0002, … */
export const gid = (n: number): string => `game${String(n).padStart(4, '0')}`

/** A player with a full user object (id + name), optionally titled. */
export function player(name: string, title?: string, rating = 2000): RawPlayer {
  return { user: { id: name.toLowerCase(), name, ...(title ? { title } : {}) }, rating }
}

/** A player whose user object is incomplete: id only, no `name`. */
export function partialPlayer(id: string, title?: string): RawPlayer {
  return { user: { id: id.toLowerCase(), ...(title ? { title } : {}) }, rating: 2000 }
}

export interface GameSpec {
  id?: string
  white: RawPlayer
  black: RawPlayer
  status?: string
  winner?: 'white' | 'black' | null
  createdAt?: number | null
  speed?: string
  clock?: RawClock
  rated?: boolean
}

export function makeGame(spec: GameSpec): RawGame {
  const game: RawGame = {
    id: spec.id ?? gid(1),
    rated: spec.rated ?? true,
    variant: 'standard',
    speed: spec.speed ?? 'blitz',
    perf: spec.speed ?? 'blitz',
    status: spec.status ?? 'resign',
    players: { white: spec.white, black: spec.black },
  }
  if (spec.createdAt !== null) game.createdAt = spec.createdAt ?? 1_700_000_000_000
  if (spec.winner) game.winner = spec.winner
  if (spec.clock) game.clock = spec.clock
  return game
}

export const profile = (username: string, title?: string, extra: Partial<RawUserProfile> = {}): RawUserProfile => ({
  id: username.toLowerCase(),
  username,
  ...(title ? { title } : {}),
  ...extra,
})
