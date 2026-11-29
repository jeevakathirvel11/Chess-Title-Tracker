import { isAbortError, LichessError } from '../types/lichess'
import type { RawUserProfile } from '../types/lichess'

/** Public Lichess origin. Game links always point here, never at a proxy. */
export const LICHESS_ORIGIN = 'https://lichess.org'

/**
 * Where API calls go. Defaults to Lichess directly (its API documents
 * `Access-Control-Allow-Origin: *`). Set VITE_LICHESS_API_BASE to a Worker URL
 * to route through the optional relay in /worker instead.
 */
export function defaultApiBase(): string {
  const configured = import.meta.env.VITE_LICHESS_API_BASE as string | undefined
  return (configured && configured.trim() !== '' ? configured : LICHESS_ORIGIN).replace(/\/+$/, '')
}

/** Lenient shape check; Lichess itself decides whether the account exists. */
export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{2,30}$/

/** Returns a user-facing message, or null if the input looks like a username. */
export function validateUsername(input: string): string | null {
  const value = input.trim()
  if (value === '') return 'Enter a Lichess username.'
  if (!USERNAME_PATTERN.test(value)) {
    return 'Lichess usernames are 2–30 characters: letters, numbers, underscores and hyphens.'
  }
  return null
}

export interface LichessClient {
  getUser(username: string, signal?: AbortSignal): Promise<RawUserProfile>
  /** Opens the NDJSON game export. Metadata only: no moves, no PGN. */
  openGameStream(username: string, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>>
}

export interface ClientOptions {
  baseUrl?: string
  fetchImpl?: typeof fetch
}

/** Parses Retry-After as delta-seconds (the form Lichess uses). */
export function parseRetryAfter(value: string | null): number | undefined {
  if (value === null) return undefined
  const seconds = Number(value.trim())
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined
}

async function toHttpError(response: Response, what: string): Promise<LichessError> {
  // Drain the body so the connection can be released; contents are irrelevant.
  await response.body?.cancel().catch(() => undefined)
  const status = response.status
  if (status === 404) {
    return new LichessError('not-found', `${what} was not found on Lichess.`, { status })
  }
  if (status === 429) {
    return new LichessError(
      'rate-limited',
      'Lichess is rate limiting requests. Please wait about a minute and try again.',
      { status, retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')) },
    )
  }
  if (status >= 500) {
    return new LichessError('server', `Lichess had a problem (HTTP ${status}). Try again shortly.`, {
      status,
    })
  }
  return new LichessError('unexpected', `Unexpected response from Lichess (HTTP ${status}).`, {
    status,
  })
}

export function createLichessClient(options: ClientOptions = {}): LichessClient {
  const baseUrl = (options.baseUrl ?? defaultApiBase()).replace(/\/+$/, '')
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args))

  async function request(url: string, accept: string, signal?: AbortSignal): Promise<Response> {
    try {
      // `Accept` is CORS-safelisted. We deliberately set no other headers:
      // browsers forbid scripts from setting User-Agent.
      return await doFetch(url, { headers: { Accept: accept }, signal: signal ?? null })
    } catch (error) {
      if (isAbortError(error)) throw error
      throw new LichessError(
        'network',
        'Could not reach Lichess. Check your connection and try again.',
        { cause: error },
      )
    }
  }

  return {
    async getUser(username, signal) {
      const url = `${baseUrl}/api/user/${encodeURIComponent(username)}`
      const response = await request(url, 'application/json', signal)
      if (!response.ok) {
        throw await toHttpError(response, `The account “${username}”`)
      }
      try {
        return (await response.json()) as RawUserProfile
      } catch (error) {
        throw new LichessError('unexpected', 'Lichess returned an unreadable profile.', {
          cause: error,
        })
      }
    },

    async openGameStream(username, signal) {
      const params = new URLSearchParams({ moves: 'false', tags: 'false', evals: 'false', opening: 'false', division: 'false', sort: 'dateDesc' })
      const url = `${baseUrl}/api/games/user/${encodeURIComponent(username)}?${params}`
      const response = await request(url, 'application/x-ndjson', signal)
      if (!response.ok) {
        throw await toHttpError(response, `The games for “${username}”`)
      }
      if (!response.body) {
        throw new LichessError('unexpected', 'Lichess returned no game data.')
      }
      return response.body
    },
  }
}
