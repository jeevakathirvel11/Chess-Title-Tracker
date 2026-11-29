import { vi } from 'vitest'
import { validateUsername as lichessValidateUsername } from '../services/lichessClient'
import type { LichessClient } from '../services/lichessClient'
import type { LichessError, RawGame, RawUserProfile } from '../types/lichess'
import { streamFromChunks } from './helpers'

export interface FakeClientOptions {
  /** Profile of the searched user (omit → 404-style error via `userError`). */
  user?: RawUserProfile
  userError?: Error
  /** Games to stream. Strings are emitted as raw lines (to inject malformed ones). */
  games?: (RawGame | string)[]
  /** Fail the stream after emitting this many lines. */
  failStreamAfter?: number
  streamError?: Error
  /** Responses for opponent profile lookups, keyed by lowercase id. */
  profiles?: Record<string, RawUserProfile | LichessError | Error>
}

export function fakeClient(options: FakeClientOptions = {}) {
  const profileCalls: string[] = []
  const client: LichessClient = {
    getUser: vi.fn(async (username: string) => {
      const key = username.toLowerCase()
      if (options.user && key === (options.user.username ?? options.user.id ?? '').toLowerCase()) {
        return options.user
      }
      profileCalls.push(key)
      const entry = options.profiles?.[key]
      if (entry instanceof Error) throw entry
      if (entry) return entry
      if (options.userError) throw options.userError
      throw new Error(`unexpected getUser(${username})`)
    }),
    openGameStream: vi.fn(async () => {
      const lines = (options.games ?? []).map((g) => (typeof g === 'string' ? g : JSON.stringify(g)))
      if (options.failStreamAfter !== undefined) {
        const encoder = new TextEncoder()
        const head = lines.slice(0, options.failStreamAfter).map((l) => l + '\n')
        let i = 0
        return new ReadableStream<Uint8Array>({
          pull(controller) {
            if (i < head.length) controller.enqueue(encoder.encode(head[i++]))
            else controller.error(options.streamError ?? new TypeError('network error'))
          },
        })
      }
      return streamFromChunks([lines.join('\n') + (lines.length ? '\n' : '')])
    }),
  }
  const provider = {
    id: 'lichess' as const,
    displayName: 'Lichess',
    validateUsername: (input: string) => lichessValidateUsername(input),
    getUser: client.getUser,
    async *streamGames(username: string, signal?: AbortSignal) {
      const stream = await client.openGameStream(username, signal)
      const { readNdjson } = await import('../services/gameStream')
      for await (const item of readNdjson(stream, signal)) {
        if (!item.ok) yield { __malformed: true, line: item.line } as any
        else yield item.value as any
      }
    },
    gameUrl: (id: string) => `https://lichess.org/${id}`,
  }
  return { client, provider, profileCalls }
}
