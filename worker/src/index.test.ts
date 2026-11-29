// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleRequest, parseAllowedOrigins } from './index'
import type { Env } from './index'

const SITE = 'https://alice.github.io'
const env: Env = { ALLOWED_ORIGINS: `http://localhost:5173, ${SITE}/ ,*`, PROJECT_URL: 'https://github.com/alice/repo' }
const req = (path: string, init: RequestInit = {}) => new Request(`https://relay.test${path}`, init)
const asSite = { headers: { Origin: SITE } }

afterEach(() => vi.unstubAllGlobals())

function stubUpstream(response: Response) {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => response)
  vi.stubGlobal('fetch', fn)
  return fn
}

describe('origins', () => {
  it('parses exact origins, trims slashes and never honours a wildcard', () => {
    expect([...parseAllowedOrigins(env.ALLOWED_ORIGINS)]).toEqual(['http://localhost:5173', SITE])
    expect(parseAllowedOrigins(undefined).size).toBe(0)
  })

  it('answers preflight for an allowed origin with exactly that origin', async () => {
    const res = await handleRequest(req('/api/user/abc', { method: 'OPTIONS', headers: { Origin: SITE } }), env)
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE)
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, OPTIONS')
    expect(res.headers.get('Vary')).toBe('Origin')
  })

  it('refuses preflight and requests from other origins, without CORS headers', async () => {
    const evil = { headers: { Origin: 'https://evil.example' } }
    const pre = await handleRequest(req('/api/user/abc', { method: 'OPTIONS', ...evil }), env)
    expect(pre.status).toBe(403)
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBeNull()
    const get = await handleRequest(req('/api/user/abc', evil), env)
    expect(get.status).toBe(403)
    expect(get.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  it('does not match origins by prefix or subdomain tricks', async () => {
    for (const origin of [`${SITE}.evil.example`, 'https://evil.alice.github.io', 'http://alice.github.io']) {
      const res = await handleRequest(req('/api/user/abc', { headers: { Origin: origin } }), env)
      expect(res.status, origin).toBe(403)
    }
  })
})

describe('routing and validation', () => {
  it('serves /health', async () => {
    const res = await handleRequest(req('/health', asSite), env)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true })
  })
  it('only allows GET', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      expect((await handleRequest(req('/api/user/abc', { method, ...asSite }), env)).status).toBe(405)
    }
  })
  it('404s everything outside the two routes (no open proxy)', async () => {
    for (const path of ['/', '/api/account', '/api/user/abc/extra', '/api/games/export/_ids', '/api/user', '//evil.example/x']) {
      expect((await handleRequest(req(path, asSite), env)).status, path).toBe(404)
    }
  })
  it('rejects invalid or traversal-style usernames', async () => {
    for (const name of ['a', 'bad%20name', 'a%2Fb', '..%2F..%2Fx', 'x%3Fy', '%E0%A4%A', 'x'.repeat(31)]) {
      expect([400, 404]).toContain((await handleRequest(req(`/api/user/${name}`, asSite), env)).status)
    }
  })
  it('rejects unknown query parameters and bad values on the games route', async () => {
    for (const qs of ['?token=abc', '?moves=maybe', '?max=-1', '?max=1e3', '?sort=random', '?vs=x']) {
      expect((await handleRequest(req(`/api/games/user/abc${qs}`, asSite), env)).status, qs).toBe(400)
    }
  })
  it('rejects any query on the user route', async () => {
    expect((await handleRequest(req('/api/user/abc?trophies=true', asSite), env)).status).toBe(400)
  })
})

describe('proxying', () => {
  it('forwards a games request to the fixed upstream with an honest User-Agent and streams the body', async () => {
    const upstream = stubUpstream(
      new Response('{"id":"a"}\n{"id":"b"}\n', {
        status: 200,
        headers: { 'Content-Type': 'application/x-ndjson', 'Set-Cookie': 'x=1', 'X-Secret': 's' },
      }),
    )
    const res = await handleRequest(req('/api/games/user/Some_User?moves=false&tags=false&sort=dateDesc', { headers: { Origin: SITE, Accept: 'application/x-ndjson' } }), env)
    const [url, init] = upstream.mock.calls[0]!
    expect(url).toBe('https://lichess.org/api/games/user/Some_User?moves=false&tags=false&sort=dateDesc')
    const sent = init!.headers as Record<string, string>
    expect(sent['User-Agent']).toBe('lichess-titled-games-finder (+https://github.com/alice/repo)')
    expect(sent['Accept']).toBe('application/x-ndjson')
    expect(init!.redirect).toBe('manual')
    expect(Object.keys(sent).map((k) => k.toLowerCase())).not.toContain('cookie')

    expect(res.status).toBe(200)
    expect(await res.text()).toBe('{"id":"a"}\n{"id":"b"}\n')
    expect(res.headers.get('Content-Type')).toBe('application/x-ndjson')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE)
    expect(res.headers.get('Set-Cookie')).toBeNull()
    expect(res.headers.get('X-Secret')).toBeNull()
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('proxies the user endpoint and ignores unsupported Accept values', async () => {
    const upstream = stubUpstream(new Response('{"id":"x"}', { headers: { 'Content-Type': 'application/json' } }))
    await handleRequest(req('/api/user/abc', { headers: { Accept: 'text/html' } }), env)
    expect(upstream.mock.calls[0]![0]).toBe('https://lichess.org/api/user/abc')
    expect((upstream.mock.calls[0]![1]!.headers as Record<string, string>)['Accept']).toBe('application/json')
  })

  it('forwards upstream errors and Retry-After', async () => {
    stubUpstream(new Response('', { status: 429, headers: { 'Retry-After': '60' } }))
    const res = await handleRequest(req('/api/user/abc', asSite), env)
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
    expect(res.headers.get('Access-Control-Expose-Headers')).toBe('Retry-After')
  })

  it('turns upstream redirects and network failures into 502', async () => {
    stubUpstream(new Response(null, { status: 302, headers: { Location: 'https://evil.example' } }))
    expect((await handleRequest(req('/api/user/abc', asSite), env)).status).toBe(502)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('boom') }))
    expect((await handleRequest(req('/api/user/abc', asSite), env)).status).toBe(502)
  })

  it('works without a PROJECT_URL', async () => {
    const upstream = stubUpstream(new Response('{}'))
    await handleRequest(req('/api/user/abc'), { ALLOWED_ORIGINS: SITE })
    expect((upstream.mock.calls[0]![1]!.headers as Record<string, string>)['User-Agent']).toBe('lichess-titled-games-finder')
  })
})

describe('rate limiting', () => {
  it('returns 429 with Retry-After when the limiter says no, without calling upstream', async () => {
    const upstream = stubUpstream(new Response('{}'))
    const limited: Env = { ...env, RATE_LIMITER: { limit: async () => ({ success: false }) } }
    const res = await handleRequest(req('/api/user/abc', asSite), limited)
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
    expect(upstream).not.toHaveBeenCalled()
  })
  it('keys the limiter on the client IP', async () => {
    stubUpstream(new Response('{}'))
    const limit = vi.fn(async (_o: { key: string }) => ({ success: true }))
    await handleRequest(req('/api/user/abc', { headers: { 'CF-Connecting-IP': '203.0.113.9' } }), { ...env, RATE_LIMITER: { limit } })
    expect(limit).toHaveBeenCalledWith({ key: '203.0.113.9' })
  })
})
