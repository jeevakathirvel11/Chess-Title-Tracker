import type { Color, RawGame, RawPlayer, SkipReason } from '../types/lichess'
import { formatTimeControl } from '../utils/timeControl'
import { classifyResult } from './classifyResult'
import type { Classification } from './classifyResult'

import { isValidGameId } from './gameUrl'
import { normalizeTitle } from './title'

/** A record that passed identity checks; title and result are not yet applied. */
export interface CandidateGame {
  id: string
  playedAt: number | null
  color: Color
  opponentName: string
  /** Lowercase id used as the cache key for profile lookups. */
  opponentId: string
  /** Title present in the export, if any (BOT still included; filtered later). */
  inlineTitle: string | undefined
  /**
   * True only when the opponent's metadata is incomplete (user object without a
   * `name`), so "no title" cannot be read as "untitled". See README.
   */
  titleNeedsLookup: boolean
  speed: string | null
  timeControl: string | null
  rated: boolean | null
  variant: string | null
  classification: Classification
}

export type InspectedGame =
  | { kind: 'skipped'; reason: SkipReason }
  | { kind: 'inspected'; game: CandidateGame }

const lower = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value.toLowerCase() : null

function isSearchedUser(player: RawPlayer, searched: string): boolean {
  const user = player.user
  if (!user) return false
  return lower(user.id) === searched || lower(user.name) === searched
}

/**
 * Validates one raw export record and works out who the searched player and the
 * opponent are. Never guesses: anything ambiguous or malformed is skipped with
 * a reason so it shows up in diagnostics.
 */
export function inspectGame(raw: RawGame, searchedUsername: string, isValidId: (id: unknown) => boolean = isValidGameId): InspectedGame {
  if (typeof raw.id !== 'string' || raw.id === '') return { kind: 'skipped', reason: 'missing-id' }
  if (!isValidId(raw.id)) return { kind: 'skipped', reason: 'invalid-id' }

  const white = raw.players?.white
  const black = raw.players?.black
  if (!white || !black || typeof white !== 'object' || typeof black !== 'object') {
    return { kind: 'skipped', reason: 'missing-players' }
  }

  const searched = searchedUsername.toLowerCase()
  const whiteIsMe = isSearchedUser(white, searched)
  const blackIsMe = isSearchedUser(black, searched)
  if (whiteIsMe === blackIsMe) return { kind: 'skipped', reason: 'player-not-found' }

  const color: Color = whiteIsMe ? 'white' : 'black'
  const opponent = whiteIsMe ? black : white
  const user = opponent.user
  const opponentName = typeof user?.name === 'string' && user.name !== '' ? user.name : user?.id
  const opponentId = lower(user?.id) ?? lower(user?.name)
  if (!user || !opponentName || !opponentId) {
    // Stockfish (aiLevel) or an anonymous/deleted account: cannot be a titled user.
    return { kind: 'skipped', reason: 'opponent-not-a-user' }
  }

  const inlineTitle = normalizeTitle(user.title)
  const hasName = typeof user.name === 'string' && user.name !== ''

  return {
    kind: 'inspected',
    game: {
      id: raw.id,
      playedAt:
        typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0
          ? raw.createdAt
          : null,
      color,
      opponentName,
      opponentId,
      inlineTitle,
      titleNeedsLookup: inlineTitle === undefined && !hasName,
      speed: typeof raw.speed === 'string' ? raw.speed : null,
      timeControl: formatTimeControl(raw.clock, raw.daysPerTurn),
      rated: typeof raw.rated === 'boolean' ? raw.rated : null,
      variant: typeof raw.variant === 'string' ? raw.variant : null,
      classification: classifyResult(raw.status, raw.winner, color),
    },
  }
}
