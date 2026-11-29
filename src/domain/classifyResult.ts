import type { Color, ExclusionReason, GameResult } from '../types/lichess'

export type Classification =
  | { kind: 'result'; result: GameResult }
  | { kind: 'excluded'; reason: ExclusionReason }

/**
 * Status semantics, verified against the official OpenAPI `GameStatusName` enum
 * and the lila server source (Finisher.scala / Drawer.scala):
 *
 *  - `draw`, `stalemate`, `insufficientMaterialClaim` finish with no winner = draw.
 *  - `outoftime` with NO winner is also a draw: lila sets `winner = None` when the
 *    opponent of the flagged player has insufficient mating material.
 *  - `mate`, `resign`, `timeout`, `outoftime`, `cheat`, `variantEnd` are decisive
 *    when a `winner` is present. `stalemate` WITH a winner is decisive too
 *    (Antichess awards the win to the stalemated side).
 *  - `aborted`, `noStart` were never a completed game; `created`, `started` are
 *    unfinished; `unknownFinish` and anything unrecognised cannot be trusted.
 *
 * A missing `winner` is NEVER assumed to mean a draw on its own.
 */
const DRAW_STATUSES: ReadonlySet<string> = new Set(['draw', 'stalemate', 'insufficientMaterialClaim'])
const DECISIVE_STATUSES: ReadonlySet<string> = new Set([
  'mate',
  'resign',
  'timeout',
  'outoftime',
  'cheat',
  'variantEnd',
  'stalemate',
])
const NOT_PLAYED_STATUSES: ReadonlySet<string> = new Set(['aborted', 'noStart'])
const UNFINISHED_STATUSES: ReadonlySet<string> = new Set(['created', 'started'])

const excluded = (reason: ExclusionReason): Classification => ({ kind: 'excluded', reason })
const result = (r: GameResult): Classification => ({ kind: 'result', result: r })

/** Classifies a game from the perspective of the searched player. */
export function classifyResult(status: unknown, winner: unknown, playerColor: Color): Classification {
  if (typeof status !== 'string') return excluded('unknown-result')
  if (NOT_PLAYED_STATUSES.has(status)) return excluded('aborted-or-no-start')
  if (UNFINISHED_STATUSES.has(status)) return excluded('unfinished')

  if (winner === undefined || winner === null) {
    return DRAW_STATUSES.has(status) || status === 'outoftime'
      ? result('draw')
      : excluded('unknown-result')
  }

  if (winner !== 'white' && winner !== 'black') return excluded('unknown-result')
  if (!DECISIVE_STATUSES.has(status)) return excluded('unknown-result')
  return result(winner === playerColor ? 'win' : 'loss')
}
