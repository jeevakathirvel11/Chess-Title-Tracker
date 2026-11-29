import { normalizeTitle } from '../domain/title'
import { isAbortError, LichessError } from '../types/lichess'
import type { RawUserProfile } from '../types/lichess'

export type TitleLookup =
  | { status: 'resolved'; /** undefined = verified untitled */ title: string | undefined }
  | { status: 'unresolved'; reason: string }

export type SleepFn = (ms: number, signal?: AbortSignal) => Promise<void>

export const defaultSleep: SleepFn = (ms, signal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('The operation was aborted.', 'AbortError'))
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })

export interface TitleResolverOptions {
  fetchProfile: (id: string, signal?: AbortSignal) => Promise<RawUserProfile>
  sleep?: SleepFn
  /** Retries after a 429 before giving up on that opponent. Default 2. */
  maxRetries?: number
  /** Wait used when Lichess sends no Retry-After. Default 60 (official guidance). */
  defaultBackoffSeconds?: number
  /** Upper bound on any single wait. Default 120. */
  maxBackoffSeconds?: number
  /** Called with seconds while waiting out a rate limit, and null when done. */
  onWait?: (seconds: number | null) => void
}

export interface TitleResolver {
  resolve(id: string, signal?: AbortSignal): Promise<TitleLookup>
  /** Network requests actually issued (cache hits excluded). */
  requestCount(): number
}

/**
 * Looks up opponent titles via the public user endpoint.
 *  - Results are cached per analysis, so each opponent is requested once.
 *  - Requests run strictly one at a time (Lichess: "only make one request at a time").
 *  - A 429 waits (Retry-After, else 60 s), retries a bounded number of times,
 *    and if still limited, stops issuing requests: remaining lookups are
 *    reported as unresolved rather than hammering the API.
 *  - Failures are NEVER turned into "untitled": they come back as unresolved.
 */
export function createTitleResolver(options: TitleResolverOptions): TitleResolver {
  const sleep = options.sleep ?? defaultSleep
  const maxRetries = options.maxRetries ?? 2
  const defaultBackoff = options.defaultBackoffSeconds ?? 60
  const maxBackoff = options.maxBackoffSeconds ?? 120

  const cache = new Map<string, Promise<TitleLookup>>()
  let chain: Promise<unknown> = Promise.resolve()
  let requests = 0
  let rateLimitExhausted = false

  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = chain.then(task, task)
    chain = run.catch(() => undefined)
    return run
  }

  async function lookup(id: string, signal?: AbortSignal): Promise<TitleLookup> {
    if (rateLimitExhausted) {
      return { status: 'unresolved', reason: 'Lichess rate limit reached; lookup skipped.' }
    }
    for (let attempt = 0; ; attempt++) {
      try {
        requests++
        const profile = await options.fetchProfile(id, signal)
        if (profile.disabled) {
          return { status: 'unresolved', reason: 'This account is closed.' }
        }
        return { status: 'resolved', title: normalizeTitle(profile.title) }
      } catch (error) {
        if (isAbortError(error)) throw error
        if (error instanceof LichessError && error.kind === 'rate-limited') {
          if (attempt >= maxRetries) {
            rateLimitExhausted = true
            return { status: 'unresolved', reason: 'Rate limited by Lichess.' }
          }
          const seconds = Math.min(error.retryAfterSeconds ?? defaultBackoff, maxBackoff)
          options.onWait?.(seconds)
          try {
            await sleep(seconds * 1000, signal)
          } finally {
            options.onWait?.(null)
          }
          continue
        }
        if (error instanceof LichessError && error.kind === 'not-found') {
          return { status: 'unresolved', reason: 'Account not found.' }
        }
        return {
          status: 'unresolved',
          reason: error instanceof Error ? error.message : 'Lookup failed.',
        }
      }
    }
  }

  return {
    resolve(id, signal) {
      const key = id.toLowerCase()
      const cached = cache.get(key)
      if (cached) return cached
      const promise = enqueue(() => lookup(key, signal))
      cache.set(key, promise)
      return promise
    },
    requestCount: () => requests,
  }
}
