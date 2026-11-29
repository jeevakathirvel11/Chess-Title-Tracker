/**
 * Types for the Lichess API (raw, as documented in the official OpenAPI spec at
 * github.com/lichess-org/api) and for this app's normalised domain model.
 *
 * Raw types make every field optional: the export may omit fields and we must
 * never assume presence. Domain types are produced once, by `inspectGame`, and
 * consumed by the UI.
 */

// ───────────────────────── Raw API shapes ─────────────────────────

export type Color = 'white' | 'black'

export interface RawLightUser {
  id?: string
  name?: string
  /** Official Title enum today; unknown future codes are preserved as-is. */
  title?: string
}

export interface RawPlayer {
  user?: RawLightUser
  /** Present instead of `user` when the side was played by Stockfish. */
  aiLevel?: number
  rating?: number
  name?: string
}

export interface RawClock {
  initial?: number
  increment?: number
  totalTime?: number
}

export interface RawGame {
  id?: string
  rated?: boolean
  variant?: string
  speed?: string
  perf?: string
  createdAt?: number
  lastMoveAt?: number
  status?: string
  winner?: string
  players?: { white?: RawPlayer; black?: RawPlayer }
  clock?: RawClock
  daysPerTurn?: number
}

export interface RawUserProfile {
  id?: string
  username?: string
  title?: string
  /** Only present if the account is closed. */
  disabled?: boolean
  count?: { all?: number }
}

// ───────────────────────── Domain model ─────────────────────────

export type GameResult = 'win' | 'loss' | 'draw'

/** Why a game against a titled opponent has no W/L/D result. */
export type ExclusionReason = 'aborted-or-no-start' | 'unfinished' | 'unknown-result'

/** Why a raw record was skipped before it could be considered at all. */
export type SkipReason =
  | 'missing-id'
  | 'invalid-id'
  | 'missing-players'
  | 'player-not-found'
  | 'opponent-not-a-user'

export interface TitledGame {
  id: string
  /** Always https://lichess.org/<id>, built only from a validated ID. */
  url: string
  /** Epoch milliseconds, or null if the export omitted a valid timestamp. */
  playedAt: number | null
  opponent: string
  /** Title code exactly as Lichess returned it (e.g. "GM"). */
  opponentTitle: string
  color: Color
  result: GameResult
  speed: string | null
  timeControl: string | null
  rated: boolean | null
  variant: string | null
}

export interface TitleStats {
  title: string
  total: number
  wins: number
  losses: number
  draws: number
  winPercentage: number
}

export interface Stats {
  total: number
  wins: number
  losses: number
  draws: number
  byTitle: Record<string, TitleStats>
}

export type AnalysisPhase =
  | 'idle'
  | 'validating'
  | 'fetching'
  | 'resolving'
  | 'processing'
  | 'complete'
  | 'error'
  | 'cancelled'

export interface AnalysisProgress {
  phase: AnalysisPhase
  gamesScanned: number
  /** From the user's public game count; an estimate only. */
  estimatedTotal: number | null
  /** Candidate games against titled (or not-yet-resolved) opponents so far. */
  candidatesFound: number
  resolvedProfiles: number
  pendingProfiles: number
  /** Set while waiting out a rate limit. */
  waitSeconds: number | null
  monthsScanned?: number
  monthsTotal?: number | null
}

export interface Diagnostics {
  gamesScanned: number
  duplicatesSkipped: number
  malformedLines: number
  skipped: Record<SkipReason, number>
  /** Games against titled opponents with no verified W/L/D result. */
  excluded: Record<ExclusionReason, number>
  excludedTotal: number
  /** Games against opponents whose Lichess title is "BOT" (not a chess title). */
  botGamesSkipped: number
  /** Opponents whose title could not be resolved; games vs them are NOT counted. */
  unresolvedOpponents: string[]
  /** Set if the game stream broke after some games had been received. */
  streamInterruptedMessage: string | null
}

export interface AnalysisResult {
  username: string
  games: TitledGame[]
  stats: Stats
  diagnostics: Diagnostics
  completedAt: number
}

// ───────────────────────── Errors ─────────────────────────

export type LichessErrorKind =
  | 'invalid-username'
  | 'not-found'
  | 'account-closed'
  | 'rate-limited'
  | 'network'
  | 'server'
  | 'unexpected'

export class LichessError extends Error {
  kind: LichessErrorKind
  status: number | undefined
  retryAfterSeconds: number | undefined

  constructor(
    kind: LichessErrorKind,
    message: string,
    options: { status?: number; retryAfterSeconds?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause })
    this.name = 'LichessError'
    this.kind = kind
    this.status = options.status
    this.retryAfterSeconds = options.retryAfterSeconds
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  )
}
