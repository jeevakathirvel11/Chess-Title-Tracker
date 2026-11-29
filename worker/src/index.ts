/**
 * Optional relay to the public Lichess API.
 *
 * Why it exists: Lichess requires an identifying User-Agent, which browsers
 * cannot set. The relay adds one. It is deliberately narrow: GET only, two
 * routes, an allow-list of query parameters, one fixed upstream host, exact-origin
 * CORS. It stores nothing and needs no token.
 */
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export interface Env {
  /** Comma-separated exact origins, e.g. "http://localhost:5173,https://me.github.io". */
  ALLOWED_ORIGINS: string
  /** Optional project URL included in the User-Agent. */
  PROJECT_URL?: string
  /** Optional Workers Rate Limiting binding. */
  RATE_LIMITER?: RateLimiter
}

const UPSTREAM = 'https://lichess.org'
const USERNAME = /^[A-Za-z0-9_-]{2,30}$/
const USER_ROUTE = /^\/api\/user\/([^/]+)$/
const GAMES_ROUTE = /^\/api\/games\/user\/([^/]+)$/

const BOOLEAN_PARAMS = new Set(['moves', 'tags', 'pgnInJson', 'clocks', 'evals', 'opening', 'division', 'ongoing', 'finished'])
const INTEGER_PARAMS = new Set(['since', 'until', 'max'])
const ACCEPT_ALLOWED = new Set(['application/json', 'application/x-ndjson'])

export function parseAllowedOrigins(value: string | undefined): Set<string> {
  const origins = (value ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o !== '' && o !== '*') // a wildcard is never honoured
  return new Set(origins)
}

function corsHeaders(origin: string | null, allowed: Set<string>): Headers {
  const headers = new Headers({ Vary: 'Origin' })
  if (origin && allowed.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS')
    headers.set('Access-Control-Allow-Headers', 'Accept')
    headers.set('Access-Control-Expose-Headers', 'Retry-After')
    headers.set('Access-Control-Max-Age', '86400')
  }
  return headers
}

function json(body: unknown, status: number, extra: Headers): Response {
  const headers = new Headers(extra)
  headers.set('Content-Type', 'application/json')
  headers.set('Cache-Control', 'no-store')
  return new Response(JSON.stringify(body), { status, headers })
}

/** Returns a validated query string for the games route, or null if anything is off. */
function validateGamesQuery(params: URLSearchParams): URLSearchParams | null {
  const out = new URLSearchParams()
  for (const [key, value] of params) {
    if (BOOLEAN_PARAMS.has(key)) {
      if (value !== 'true' && value !== 'false') return null
    } else if (INTEGER_PARAMS.has(key)) {
      if (!/^\d{1,16}$/.test(value)) return null
    } else if (key === 'sort') {
      if (value !== 'dateAsc' && value !== 'dateDesc') return null
    } else {
      return null // unknown parameter: reject rather than forward
    }
    out.append(key, value)
  }
  return out
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const origin = request.headers.get('Origin')
  const allowed = parseAllowedOrigins(env.ALLOWED_ORIGINS)
  const cors = corsHeaders(origin, allowed)
  const originOk = origin === null || allowed.has(origin)

  if (request.method === 'OPTIONS') {
    return originOk && origin !== null
      ? new Response(null, { status: 204, headers: cors })
      : json({ error: 'Origin not allowed' }, 403, cors)
  }
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, cors)

  if (url.pathname === '/health') return json({ ok: true, service: 'lichess-titled-games-relay' }, 200, cors)

  // Browsers from other sites are refused; origin-less clients (curl) are allowed
  // because everything served here is public, read-only data.
  if (!originOk) return json({ error: 'Origin not allowed' }, 403, cors)

  const userMatch = USER_ROUTE.exec(url.pathname)
  const gamesMatch = GAMES_ROUTE.exec(url.pathname)
  const match = userMatch ?? gamesMatch
  if (!match) return json({ error: 'Not found' }, 404, cors)

  let username: string
  try {
    username = decodeURIComponent(match[1] ?? '')
  } catch {
    return json({ error: 'Invalid username' }, 400, cors)
  }
  if (!USERNAME.test(username)) return json({ error: 'Invalid username' }, 400, cors)

  let upstreamUrl: string
  let defaultAccept: string
  if (userMatch) {
    if ([...url.searchParams].length > 0) return json({ error: 'Unsupported query parameter' }, 400, cors)
    upstreamUrl = `${UPSTREAM}/api/user/${encodeURIComponent(username)}`
    defaultAccept = 'application/json'
  } else {
    const query = validateGamesQuery(url.searchParams)
    if (!query) return json({ error: 'Unsupported query parameter' }, 400, cors)
    const qs = query.toString()
    upstreamUrl = `${UPSTREAM}/api/games/user/${encodeURIComponent(username)}${qs ? `?${qs}` : ''}`
    defaultAccept = 'application/x-ndjson'
  }

  if (env.RATE_LIMITER) {
    const key = request.headers.get('CF-Connecting-IP') ?? 'unknown'
    const { success } = await env.RATE_LIMITER.limit({ key })
    if (!success) {
      const headers = new Headers(cors)
      headers.set('Retry-After', '60')
      return json({ error: 'Too many requests. Please wait a minute.' }, 429, headers)
    }
  }

  const requestedAccept = request.headers.get('Accept')?.split(',')[0]?.trim() ?? ''
  const userAgent = `lichess-titled-games-finder${env.PROJECT_URL ? ` (+${env.PROJECT_URL})` : ''}`

  let upstream: Response
  try {
    upstream = await fetch(upstreamUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Accept: ACCEPT_ALLOWED.has(requestedAccept) ? requestedAccept : defaultAccept,
        'User-Agent': userAgent,
      },
    })
  } catch {
    return json({ error: 'Could not reach Lichess' }, 502, cors)
  }
  if (upstream.status >= 300 && upstream.status < 400) {
    return json({ error: 'Unexpected redirect from Lichess' }, 502, cors)
  }

  // Stream the body straight through; forward only a few safe headers.
  const headers = new Headers(cors)
  for (const name of ['Content-Type', 'Retry-After']) {
    const value = upstream.headers.get(name)
    if (value) headers.set(name, value)
  }
  headers.set('Cache-Control', 'no-store')
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(upstream.body, { status: upstream.status, headers })
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handleRequest(request, env),
}
