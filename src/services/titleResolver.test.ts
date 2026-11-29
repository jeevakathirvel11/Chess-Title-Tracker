import { describe, expect, it, vi } from 'vitest'
import { profile } from '../test/fixtures/games'
import { LichessError } from '../types/lichess'
import type { RawUserProfile } from '../types/lichess'
import { createTitleResolver } from './titleResolver'

const noSleep = () => Promise.resolve()

describe('createTitleResolver', () => {
  it('resolves a title from the public profile (fallback lookup)', async () => {
    const fetchProfile = vi.fn(async () => profile('Ghost', 'WGM'))
    const resolver = createTitleResolver({ fetchProfile, sleep: noSleep })
    expect(await resolver.resolve('ghost')).toEqual({ status: 'resolved', title: 'WGM' })
  })

  it('reports a verified untitled account as resolved with no title', async () => {
    const resolver = createTitleResolver({ fetchProfile: async () => profile('Plain'), sleep: noSleep })
    expect(await resolver.resolve('plain')).toEqual({ status: 'resolved', title: undefined })
  })

  it('preserves unknown/future title codes', async () => {
    const resolver = createTitleResolver({ fetchProfile: async () => profile('Z', 'ZZZ'), sleep: noSleep })
    expect(await resolver.resolve('z')).toEqual({ status: 'resolved', title: 'ZZZ' })
  })

  it('caches: the same opponent is requested only once, case-insensitively', async () => {
    const fetchProfile = vi.fn(async () => profile('Ghost', 'GM'))
    const resolver = createTitleResolver({ fetchProfile, sleep: noSleep })
    await Promise.all([resolver.resolve('ghost'), resolver.resolve('GHOST'), resolver.resolve('Ghost')])
    await resolver.resolve('ghost')
    expect(fetchProfile).toHaveBeenCalledTimes(1)
    expect(resolver.requestCount()).toBe(1)
  })

  it('never runs two requests at once, even if callers fire them in parallel', async () => {
    let active = 0
    let maxActive = 0
    const fetchProfile = vi.fn(async (id: string): Promise<RawUserProfile> => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((r) => setTimeout(r, 5))
      active--
      return profile(id)
    })
    const resolver = createTitleResolver({ fetchProfile, sleep: noSleep })
    await Promise.all(['a', 'b', 'c', 'd', 'e'].map((id) => resolver.resolve(id)))
    expect(maxActive).toBe(1)
    expect(fetchProfile).toHaveBeenCalledTimes(5)
  })

  it('on 429, waits for Retry-After then retries and succeeds', async () => {
    const fetchProfile = vi
      .fn<(id: string) => Promise<RawUserProfile>>()
      .mockRejectedValueOnce(new LichessError('rate-limited', 'slow down', { status: 429, retryAfterSeconds: 7 }))
      .mockResolvedValueOnce(profile('Ghost', 'IM'))
    const sleep = vi.fn(noSleep)
    const waits: (number | null)[] = []
    const resolver = createTitleResolver({ fetchProfile, sleep, onWait: (s) => waits.push(s) })
    expect(await resolver.resolve('ghost')).toEqual({ status: 'resolved', title: 'IM' })
    expect(sleep).toHaveBeenCalledWith(7000, undefined)
    expect(waits).toEqual([7, null])
  })

  it('uses a conservative 60 s default wait and caps absurd Retry-After values', async () => {
    const sleeps: number[] = []
    const sleep = async (ms: number) => void sleeps.push(ms)
    const fetchProfile = vi
      .fn<(id: string) => Promise<RawUserProfile>>()
      .mockRejectedValueOnce(new LichessError('rate-limited', 'x', { status: 429 }))
      .mockRejectedValueOnce(new LichessError('rate-limited', 'x', { status: 429, retryAfterSeconds: 99999 }))
      .mockResolvedValueOnce(profile('Ghost'))
    await createTitleResolver({ fetchProfile, sleep }).resolve('ghost')
    expect(sleeps).toEqual([60_000, 120_000])
  })

  it('gives up after bounded retries and then stops sending requests altogether', async () => {
    const fetchProfile = vi.fn(async (): Promise<RawUserProfile> => {
      throw new LichessError('rate-limited', 'x', { status: 429, retryAfterSeconds: 1 })
    })
    const resolver = createTitleResolver({ fetchProfile, sleep: noSleep, maxRetries: 2 })
    const first = await resolver.resolve('a')
    expect(first.status).toBe('unresolved')
    expect(fetchProfile).toHaveBeenCalledTimes(3) // 1 try + 2 retries
    const second = await resolver.resolve('b')
    expect(second.status).toBe('unresolved')
    expect(fetchProfile).toHaveBeenCalledTimes(3) // no further requests
  })

  it('reports failures as unresolved, never as untitled', async () => {
    const down = createTitleResolver({
      fetchProfile: async () => { throw new LichessError('network', 'offline') },
      sleep: noSleep,
    })
    expect(await down.resolve('x')).toMatchObject({ status: 'unresolved' })
    const gone = createTitleResolver({
      fetchProfile: async () => { throw new LichessError('not-found', 'gone', { status: 404 }) },
      sleep: noSleep,
    })
    expect(await gone.resolve('x')).toMatchObject({ status: 'unresolved' })
    const closed = createTitleResolver({ fetchProfile: async () => profile('x', undefined, { disabled: true }), sleep: noSleep })
    expect(await closed.resolve('x')).toMatchObject({ status: 'unresolved' })
  })

  it('propagates cancellation instead of swallowing it', async () => {
    const abort = new DOMException('aborted', 'AbortError')
    const resolver = createTitleResolver({ fetchProfile: async () => { throw abort }, sleep: noSleep })
    await expect(resolver.resolve('x')).rejects.toBe(abort)
  })
})
