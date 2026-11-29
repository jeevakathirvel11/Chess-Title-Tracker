// @vitest-environment node
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readNdjson } from './gameStream'
import { createLichessClient } from './lichessClient'

/**
 * Real HTTP, real streaming: a local server imitates the Lichess endpoints and
 * deliberately emits NDJSON in awkward chunks (split mid-record, CRLF, blank
 * lines, no trailing newline). No network access to lichess.org is needed.
 */
let server: Server
let baseUrl = ''
const seen: string[] = []

const records = Array.from({ length: 300 }, (_, i) => ({
  id: `g${String(i).padStart(7, '0')}`,
  status: 'resign',
  winner: i % 2 ? 'white' : 'black',
  players: {
    white: { user: { id: 'me', name: 'Me' }, rating: 1500 },
    black: { user: { id: 'opp', name: 'Opp', title: 'IM' }, rating: 2400 },
  },
}))

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push(req.url ?? '')
    const url = new URL(req.url ?? '/', 'http://x')
    if (url.pathname === '/api/user/me') {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ id: 'me', username: 'Me', count: { all: 300 } }))
    } else if (url.pathname === '/api/user/limited') {
      res.statusCode = 429
      res.setHeader('Retry-After', '60')
      res.end()
    } else if (url.pathname === '/api/games/user/me') {
      res.setHeader('Content-Type', 'application/x-ndjson')
      const text = records.map((r) => JSON.stringify(r)).join('\r\n\r\n') // CRLF + blank lines
      // 37-byte chunks guarantee splits inside records; no trailing newline at the end.
      let offset = 0
      const timer = setInterval(() => {
        if (offset >= text.length) {
          clearInterval(timer)
          res.end()
          return
        }
        res.write(text.slice(offset, offset + 37))
        offset += 37
      }, 0)
    } else {
      res.statusCode = 404
      res.end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

describe('client + NDJSON reader over real HTTP streaming', () => {
  const client = () => createLichessClient({ baseUrl })

  it('fetches the public profile', async () => {
    const user = await client().getUser('me')
    expect(user.count?.all).toBe(300)
  })

  it('streams every record exactly once despite arbitrary chunking', async () => {
    const stream = await client().openGameStream('me')
    const ids: string[] = []
    let malformed = 0
    for await (const item of readNdjson(stream)) {
      if (item.ok) ids.push((item.value as { id: string }).id)
      else malformed++
    }
    expect(malformed).toBe(0)
    expect(ids).toEqual(records.map((r) => r.id))
  })

  it('never asks the server for moves, tags or a max', async () => {
    const gamesRequest = seen.find((u) => u.startsWith('/api/games/user/me'))!
    const params = new URL(gamesRequest, 'http://x').searchParams
    expect(params.get('moves')).toBe('false')
    expect(params.get('tags')).toBe('false')
    expect(params.has('max')).toBe(false)
  })

  it('surfaces a 429 with Retry-After as a rate-limit error', async () => {
    await expect(client().getUser('limited')).rejects.toMatchObject({
      kind: 'rate-limited',
      retryAfterSeconds: 60,
    })
  })

  it('stops promptly when aborted mid-stream', async () => {
    const controller = new AbortController()
    const stream = await client().openGameStream('me', controller.signal)
    let count = 0
    const run = async () => {
      for await (const item of readNdjson(stream, controller.signal)) {
        if (item.ok && ++count === 5) controller.abort()
      }
    }
    await expect(run()).rejects.toThrow()
    expect(count).toBeLessThan(300)
  })
})
