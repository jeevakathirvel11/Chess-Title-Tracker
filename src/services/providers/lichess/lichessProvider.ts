import { createLichessClient, validateUsername, LICHESS_ORIGIN } from '../../lichessClient'
import { readNdjson } from '../../gameStream'
import type { LichessClient } from '../../lichessClient'

import type { GameProvider } from '../types'
import type { Transport } from '../../transports/types'
import { createDirectTransport } from '../../transports/types'

export function createLichessProviderFromClient(client: LichessClient): GameProvider {
  return {
    id: 'lichess',
    displayName: 'Lichess',
    validateUsername,
    getUser: (username, signal) => client.getUser(username, signal),
    async *streamGames(username, signal) {
      const stream = await client.openGameStream(username, signal)
      for await (const item of readNdjson(stream, signal)) {
        if (!item.ok) yield { __malformed: true, line: item.line } as any
        else yield item.value as any
      }
    },
    gameUrl: (id) => `${LICHESS_ORIGIN}/${id}`,
  }
}

export function createLichessProvider(transport: Transport = createDirectTransport(), token?: string): GameProvider {
  const authedTransport: Transport = token
    ? { fetch: (input, init) => transport.fetch(input, { ...init, headers: { ...(init?.headers as any), Authorization: `Bearer ${token}` } }) }
    : transport
  const client = createLichessClient({ fetchImpl: (input, init) => authedTransport.fetch(input, init) })
  return {
    id: 'lichess',
    displayName: 'Lichess',
    transport,
    validateUsername,
    getUser: (username, signal) => client.getUser(username, signal),
    async *streamGames(username, signal, onProgress) {
      const stream = await client.openGameStream(username, signal)
      let scanned = 0
      // estimated total is not known here; analyzeUser sets it from getUser beforehand.
      for await (const item of readNdjson(stream, signal)) {
        if (!item.ok) {
          yield { __malformed: true, line: item.line } as any
          continue
        }
        scanned++
        onProgress?.({ gamesScanned: scanned, estimatedTotal: null })
        yield item.value as any
      }
    },
    gameUrl: (id) => `${LICHESS_ORIGIN}/${id}`,
  }
}
