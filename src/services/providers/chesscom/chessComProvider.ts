
import type { GameProvider } from '../types'
import type { Transport } from '../../transports/types'
import { createDirectTransport } from '../../transports/types'
import { normalizeChessComGame } from './chessComAdapter'
import { fetchTitledPlayerIndex } from './titledPlayersCache'

import { LichessError } from '../../../types/lichess'

const BASE = 'https://api.chess.com/pub'

function validateUsername(input: string): string | null {
  const value = input.trim()
  if (value === '') return 'Enter a Chess.com username.'
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(value)) {
    return 'Chess.com usernames are 2–30 characters: letters, numbers, underscores and hyphens.'
  }
  return null
}

export function createChessComProvider(transport: Transport = createDirectTransport()): GameProvider {
  return {
    id: 'chesscom',
    displayName: 'Chess.com',
    transport,
    validateUsername,
    async getUser(username, signal) {
      const url = `${BASE}/player/${encodeURIComponent(username)}`
      const res = await transport.fetch(url, { headers: { Accept: 'application/json' }, signal: signal ?? null })
      if (!res.ok) {
        const status = res.status
        await res.body?.cancel().catch(() => undefined)
        if (status === 404) throw new LichessError('not-found', `The account “${username}” was not found on Chess.com.`, { status })
        if (status === 429) throw new LichessError('rate-limited', 'Chess.com is rate limiting requests. Please wait and try again.', { status })
        if (status >= 500) throw new LichessError('server', `Chess.com had a problem (HTTP ${status}).`, { status })
        throw new LichessError('unexpected', `Unexpected response from Chess.com (HTTP ${status}).`, { status })
      }
      const data: any = await res.json()
      return {
        username: data?.username ?? username,
        title: typeof data?.title === 'string' ? data.title : undefined,
        disabled: data?.status === 'closed',
      }
    },
    async *streamGames(username, signal, onProgress) {
      const archivesUrl = `${BASE}/player/${encodeURIComponent(username)}/games/archives`
      const res = await transport.fetch(archivesUrl, { headers: { Accept: 'application/json' }, signal: signal ?? null })
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined)
        throw new LichessError('unexpected', `Could not load Chess.com archives (HTTP ${res.status}).`, { status: res.status })
      }
      const data: any = await res.json()
      const archives: string[] = Array.isArray(data?.archives) ? data.archives : []
      const totalMonths = archives.length
      let gamesScanned = 0
      let monthsScanned = 0
      for (const archiveUrl of archives) {
        if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
        const r = await transport.fetch(archiveUrl, { headers: { Accept: 'application/json' }, signal: signal ?? null })
        if (!r.ok) {
          await r.body?.cancel().catch(() => undefined)
          throw new LichessError('unexpected', `Could not load a Chess.com monthly archive (HTTP ${r.status}).`, { status: r.status })
        }
        const monthData: any = await r.json()
        const games: any[] = Array.isArray(monthData?.games) ? monthData.games : []
        for (const g of games) {
          if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
          gamesScanned++
          onProgress?.({ gamesScanned, estimatedTotal: null })
          yield normalizeChessComGame(g, username)
        }
        monthsScanned++
        onProgress?.({ gamesScanned, estimatedTotal: null })
      }
      // expose months via a side channel is not possible through this callback shape;
      // months progress is reported through gamesScanned only for now.
      void totalMonths
      void monthsScanned
    },
    async resolveTitles(_opponentIds, signal, onProgress) {
      const { index, failedTitles, requests } = await fetchTitledPlayerIndex(transport, signal, onProgress)
      return { titles: index, failedTitles, requests }
    },
    gameUrl: (id) => `https://www.chess.com/game/live/${id}`,
  }
}
