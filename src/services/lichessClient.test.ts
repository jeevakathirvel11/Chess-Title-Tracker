import { describe, expect, it, vi } from 'vitest'
import { jsonResponse, ndjsonResponse } from '../test/helpers'
import { LichessError } from '../types/lichess'
import {
  createLichessClient,
  parseRetryAfter,
  validateUsername,
} from './lichessClient'

function clientWith(fetchImpl: typeof fetch, baseUrl = 'https://lichess.org') {
  return createLichessClient({ baseUrl, fetchImpl })
}

describe('validateUsername', () => {
  it('rejects empty and whitespace-only input', () => {
    expect(validateUsername('')).toMatch(/enter a lichess username/i)
    expect(validateUsername('   ')).toMatch(/enter a lichess username/i)
  })
  it('rejects characters that are not valid in usernames', () => {
    for (const bad of ['a', 'bad name', 'a/b', 'x?y=1', 'name#frag', '../etc', 'x'.repeat(31)]) {
      expect(validateUsername(bad), bad).not.toBeNull()
    }
  })
  it('accepts normal usernames, trimming whitespace', () => {
    for (const ok of ['DrNykterstein', ' magnus_c ', 'a-b', 'User123']) {
      expect(validateUsername(ok), ok).toBeNull()
    }
  })
})

describe('parseRetryAfter', () => {
  it('parses seconds and ignores junk', () => {
    expect(parseRetryAfter('60')).toBe(60)
    expect(parseRetryAfter(' 5 ')).toBe(5)
    expect(parseRetryAfter(null)).toBeUndefined()
    expect(parseRetryAfter('soon')).toBeUndefined()
    expect(parseRetryAfter('-3')).toBeUndefined()
  })
})

describe('createLichessClient.getUser', () => {
  it('requests the public user endpoint with an Accept header only', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: 'x' }))
    await clientWith(fetchImpl).getUser('Some_User')
    const [url, init] = fetchImpl.mock.calls[0]!
    expect(url).toBe('https://lichess.org/api/user/Some_User')
    expect(init?.headers).toEqual({ Accept: 'application/json' })
  })

  it('URL-encodes the username and tolerates a trailing slash on the base', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}))
    await clientWith(fetchImpl, 'https://relay.example.dev/').getUser('a b/c')
    expect(fetchImpl.mock.calls[0]![0]).toBe('https://relay.example.dev/api/user/a%20b%2Fc')
  })

  it.each([
    [404, 'not-found'],
    [429, 'rate-limited'],
    [503, 'server'],
    [418, 'unexpected'],
  ])('maps HTTP %i to %s', async (status, kind) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status }))
    await expect(clientWith(fetchImpl).getUser('x')).rejects.toMatchObject({ kind, status })
  })

  it('carries Retry-After on rate limits', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('', { status: 429, headers: { 'Retry-After': '75' } }))
    await expect(clientWith(fetchImpl).getUser('x')).rejects.toMatchObject({
      kind: 'rate-limited',
      retryAfterSeconds: 75,
    })
  })

  it('maps a fetch rejection to a network error', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    const error = await clientWith(fetchImpl)
      .getUser('x')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LichessError)
    expect(error).toMatchObject({ kind: 'network' })
  })

  it('lets AbortError through untouched so callers can tell cancellation apart', async () => {
    const abort = new DOMException('aborted', 'AbortError')
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(abort)
    await expect(clientWith(fetchImpl).getUser('x')).rejects.toBe(abort)
  })

  it('reports an unreadable body as unexpected', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>', { status: 200 }))
    await expect(clientWith(fetchImpl).getUser('x')).rejects.toMatchObject({ kind: 'unexpected' })
  })
})

describe('createLichessClient.openGameStream', () => {
  it('asks for NDJSON without moves or tags and without any max cap', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(ndjsonResponse([{ id: 'a' }]))
    await clientWith(fetchImpl).openGameStream('Some_User')
    const [url, init] = fetchImpl.mock.calls[0]!
    const parsed = new URL(String(url))
    expect(parsed.pathname).toBe('/api/games/user/Some_User')
    expect(parsed.searchParams.get('moves')).toBe('false')
    expect(parsed.searchParams.get('tags')).toBe('false')
    expect(parsed.searchParams.has('max')).toBe(false)
    expect(init?.headers).toEqual({ Accept: 'application/x-ndjson' })
  })

  it('returns a readable body stream', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(ndjsonResponse([{ id: 'a' }]))
    const stream = await clientWith(fetchImpl).openGameStream('x')
    const text = await new Response(stream).text()
    expect(text).toContain('"id":"a"')
  })

  it('maps 404 and 429 for the game export too', async () => {
    const f404 = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 404 }))
    await expect(clientWith(f404).openGameStream('x')).rejects.toMatchObject({ kind: 'not-found' })
    const f429 = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 429 }))
    await expect(clientWith(f429).openGameStream('x')).rejects.toMatchObject({
      kind: 'rate-limited',
    })
  })
})
