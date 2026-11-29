import type { RawGame, RawUserProfile } from '../../types/lichess'
import type { Transport } from '../transports/types'

export type ProviderId = 'lichess' | 'chesscom'

export interface GameProvider {
  readonly id: ProviderId
  readonly displayName: string
  validateUsername(input: string): string | null
  getUser(username: string, signal?: AbortSignal): Promise<RawUserProfile>
  /**
   * Yields normalized raw games one at a time. Reports progress via the
   * callback (gamesScanned / estimatedTotal where known). Must honour `signal`.
   */
  streamGames(
    username: string,
    signal?: AbortSignal,
    onProgress?: (progress: { gamesScanned: number; estimatedTotal: number | null }) => void,
  ): AsyncGenerator<RawGame>
  gameUrl(id: string): string
  /** Optional bulk title resolution (Chess.com). Returns map of lowercase username -> title, plus failed title categories. */
  resolveTitles?(
    _opponentIds: string[],
    signal?: AbortSignal,
    onProgress?: (done: number, total: number) => void,
  ): Promise<{ titles: Map<string, string>; failedTitles: string[]; requests: number }>
  transport?: Transport
}
