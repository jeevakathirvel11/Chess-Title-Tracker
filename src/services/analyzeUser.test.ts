import { describe, expect, it, vi } from 'vitest'
import { fakeClient } from '../test/fakeClient'
import { gid, makeGame, partialPlayer, player, profile } from '../test/fixtures/games'
import { LichessError } from '../types/lichess'
import type { AnalysisProgress } from '../types/lichess'
import { analyzeUser } from './analyzeUser'

const ME = profile('Me', undefined, { count: { all: 100 } })
const noSleep = () => Promise.resolve()
const run = (client: ReturnType<typeof fakeClient>['client'], name = 'me') =>
  analyzeUser(name, { client, sleep: noSleep })

describe('analyzeUser: core flow', () => {
  it('keeps only games against titled opponents and computes W/L/D from my perspective', async () => {
    const { client } = fakeClient({
      user: ME,
      games: [
        makeGame({ id: gid(1), white: player('Me'), black: player('Magnus', 'GM'), winner: 'white' }), // win as white
        makeGame({ id: gid(2), white: player('Hikaru', 'GM'), black: player('Me'), winner: 'white' }), // loss as black
        makeGame({ id: gid(3), white: player('Me'), black: player('Anna', 'WIM'), status: 'draw' }), // draw
        makeGame({ id: gid(4), white: player('Plain'), black: player('Me'), winner: 'black' }), // untitled → dropped
        makeGame({ id: gid(5), white: player('Zed', 'XYZ'), black: player('Me'), winner: 'black' }), // future title → win
      ],
    })
    const r = await run(client)
    expect(r.stats).toEqual({ total: 4, wins: 2, losses: 1, draws: 1, byTitle: expect.any(Object) })
    expect(r.games.map((g) => g.opponentTitle).sort()).toEqual(['GM', 'GM', 'WIM', 'XYZ'])
    expect(r.diagnostics.gamesScanned).toBe(5)
  })

  it('statistics invariant: total === wins + losses + draws', async () => {
    const games = Array.from({ length: 60 }, (_, i) =>
      makeGame({
        id: gid(i + 1),
        white: i % 2 ? player('Me') : player('T', 'IM'),
        black: i % 2 ? player('T', 'IM') : player('Me'),
        status: i % 7 === 0 ? 'draw' : i % 11 === 0 ? 'aborted' : 'mate',
        winner: i % 7 === 0 || i % 11 === 0 ? null : i % 3 ? 'white' : 'black',
      }),
    )
    const { client } = fakeClient({ user: ME, games })
    const { stats } = await run(client)
    expect(stats.total).toBe(stats.wins + stats.losses + stats.draws)
    expect(stats.total).toBeGreaterThan(0)
  })

  it('removes duplicate game IDs', async () => {
    const g = makeGame({ id: gid(1), white: player('Me'), black: player('M', 'GM'), winner: 'white' })
    const { client } = fakeClient({ user: ME, games: [g, g, { ...g }] })
    const r = await run(client)
    expect(r.games).toHaveLength(1)
    expect(r.stats.total).toBe(1)
    expect(r.diagnostics.duplicatesSkipped).toBe(2)
  })

  it('sorts newest first and puts missing timestamps last', async () => {
    const { client } = fakeClient({
      user: ME,
      games: [
        makeGame({ id: gid(1), white: player('Me'), black: player('A', 'GM'), winner: 'white', createdAt: 1000 }),
        makeGame({ id: gid(2), white: player('Me'), black: player('B', 'GM'), winner: 'white', createdAt: null }),
        makeGame({ id: gid(3), white: player('Me'), black: player('C', 'GM'), winner: 'white', createdAt: 3000 }),
        makeGame({ id: gid(4), white: player('Me'), black: player('D', 'GM'), winner: 'white', createdAt: 2000 }),
      ],
    })
    expect((await run(client)).games.map((g) => g.opponent)).toEqual(['C', 'D', 'A', 'B'])
  })

  it('builds links only from validated IDs, to lichess.org', async () => {
    const { client } = fakeClient({
      user: ME,
      games: [
        makeGame({ id: gid(1), white: player('Me'), black: player('A', 'GM'), winner: 'white' }),
        makeGame({ id: 'bad id!!', white: player('Me'), black: player('B', 'GM'), winner: 'white' }),
      ],
    })
    const r = await run(client)
    expect(r.games.map((g) => g.url)).toEqual(['https://lichess.org/game0001'])
    expect(r.diagnostics.skipped['invalid-id']).toBe(1)
  })

  it('excludes aborted, unfinished and unknown-result games from W/L/D and reports them', async () => {
    const t = player('T', 'GM')
    const { client } = fakeClient({
      user: ME,
      games: [
        makeGame({ id: gid(1), white: player('Me'), black: t, status: 'aborted' }),
        makeGame({ id: gid(2), white: player('Me'), black: t, status: 'noStart', winner: 'white' }),
        makeGame({ id: gid(3), white: player('Me'), black: t, status: 'started' }),
        makeGame({ id: gid(4), white: player('Me'), black: t, status: 'unknownFinish' }),
        makeGame({ id: gid(5), white: player('Me'), black: t, status: 'mate' }), // no winner on a decisive status
        makeGame({ id: gid(6), white: player('Me'), black: t, status: 'mate', winner: 'white' }),
      ],
    })
    const r = await run(client)
    expect(r.stats).toEqual({ total: 1, wins: 1, losses: 0, draws: 0, byTitle: expect.any(Object) })
    expect(r.diagnostics.excluded).toEqual({ 'aborted-or-no-start': 2, unfinished: 1, 'unknown-result': 2 })
    expect(r.diagnostics.excludedTotal).toBe(5)
  })

  it('excludes BOT accounts (not a chess title) and says how many', async () => {
    const { client } = fakeClient({
      user: ME,
      games: [
        makeGame({ id: gid(1), white: player('Me'), black: player('Engine', 'BOT'), winner: 'white' }),
        makeGame({ id: gid(2), white: player('Me'), black: player('M', 'GM'), winner: 'white' }),
      ],
    })
    const r = await run(client)
    expect(r.games).toHaveLength(1)
    expect(r.diagnostics.botGamesSkipped).toBe(1)
  })

  it('records malformed lines and continues', async () => {
    const { client } = fakeClient({
      user: ME,
      games: [
        makeGame({ id: gid(1), white: player('Me'), black: player('M', 'GM'), winner: 'white' }),
        '{broken',
        makeGame({ id: gid(2), white: player('Me'), black: player('N', 'IM'), winner: 'black' }),
      ],
    })
    const r = await run(client)
    expect(r.stats.total).toBe(2)
    expect(r.diagnostics.malformedLines).toBe(1)
  })

  it('returns zero stats (and no fabricated data) when there are no titled games', async () => {
    const { client } = fakeClient({ user: ME, games: [makeGame({ white: player('Me'), black: player('P'), winner: 'white' })] })
    const r = await run(client)
    expect(r.stats).toEqual({ total: 0, wins: 0, losses: 0, draws: 0, byTitle: {} })
    expect(r.games).toEqual([])
  })

  it('uses the canonical username returned by Lichess', async () => {
    const { client } = fakeClient({ user: profile('MagNus', undefined, { count: { all: 1 } }), games: [] })
    expect((await run(client, 'magnus')).username).toBe('MagNus')
  })
})

describe('analyzeUser: title fallback for incomplete opponent metadata', () => {
  const ghostGames = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      makeGame({ id: gid(i + 1), white: player('Me'), black: partialPlayer('Ghost'), winner: 'white' }),
    )

  it('resolves via the profile endpoint, requesting each opponent once (cache)', async () => {
    const { client, profileCalls } = fakeClient({
      user: ME,
      games: ghostGames(5),
      profiles: { ghost: profile('Ghost', 'GM') },
    })
    const r = await run(client)
    expect(r.stats.total).toBe(5)
    expect(r.games.every((g) => g.opponentTitle === 'GM')).toBe(true)
    expect(profileCalls).toEqual(['ghost'])
  })

  it('does NOT look up opponents whose metadata is complete (avoids thousands of requests)', async () => {
    const { client, profileCalls } = fakeClient({
      user: ME,
      games: [makeGame({ white: player('Me'), black: player('Plain'), winner: 'white' })],
    })
    await run(client)
    expect(profileCalls).toEqual([])
  })

  it('drops a verified-untitled fallback opponent', async () => {
    const { client } = fakeClient({ user: ME, games: ghostGames(2), profiles: { ghost: profile('Ghost') } })
    const r = await run(client)
    expect(r.stats.total).toBe(0)
    expect(r.diagnostics.unresolvedOpponents).toEqual([])
  })

  it('reports unresolved opponents honestly instead of calling them untitled', async () => {
    const { client } = fakeClient({
      user: ME,
      games: ghostGames(3),
      profiles: { ghost: new LichessError('network', 'offline') },
    })
    const r = await run(client)
    expect(r.stats.total).toBe(0)
    expect(r.diagnostics.unresolvedOpponents).toEqual(['ghost'])
  })

  it('recovers after a 429 by waiting then retrying', async () => {
    const limited = new LichessError('rate-limited', 'x', { status: 429, retryAfterSeconds: 3 })
    const { client } = fakeClient({ user: ME, games: ghostGames(1), profiles: { ghost: limited } })
    const sleep = vi.fn(noSleep)
    // First call throws 429; make the second succeed.
    const original = client.getUser as ReturnType<typeof vi.fn>
    let calls = 0
    original.mockImplementation(async (u: string) => {
      if (u.toLowerCase() === 'me') return ME
      if (++calls === 1) throw limited
      return profile('Ghost', 'FM')
    })
    const r = await analyzeUser('me', { client, sleep })
    expect(sleep).toHaveBeenCalledWith(3000, undefined)
    expect(r.stats.total).toBe(1)
  })
})

describe('analyzeUser: errors, interruption and cancellation', () => {
  it('rejects invalid usernames before any network call', async () => {
    const { client } = fakeClient({ user: ME })
    await expect(run(client, 'bad name!')).rejects.toMatchObject({ kind: 'invalid-username' })
    await expect(run(client, '   ')).rejects.toMatchObject({ kind: 'invalid-username' })
    expect(client.getUser).not.toHaveBeenCalled()
  })

  it('propagates not-found for unknown accounts', async () => {
    const { client } = fakeClient({ userError: new LichessError('not-found', 'nope', { status: 404 }) })
    await expect(run(client, 'nobody')).rejects.toMatchObject({ kind: 'not-found' })
  })

  it('rejects closed accounts with a clear error', async () => {
    const { client } = fakeClient({ user: profile('Me', undefined, { disabled: true }) })
    await expect(run(client)).rejects.toMatchObject({ kind: 'account-closed' })
  })

  it('keeps partial results and flags them when the stream breaks mid-way', async () => {
    const games = Array.from({ length: 4 }, (_, i) =>
      makeGame({ id: gid(i + 1), white: player('Me'), black: player('M', 'GM'), winner: 'white' }),
    )
    const { client } = fakeClient({ user: ME, games, failStreamAfter: 3 })
    const r = await run(client)
    expect(r.stats.total).toBe(3)
    expect(r.diagnostics.streamInterruptedMessage).toMatch(/interrupted after 3 games/)
  })

  it('throws (no fake empty result) if the stream fails before any game arrives', async () => {
    const { client } = fakeClient({ user: ME, games: [], failStreamAfter: 0 })
    await expect(run(client)).rejects.toMatchObject({ kind: 'network' })
  })

  it('stops with an AbortError when cancelled', async () => {
    const controller = new AbortController()
    const { client } = fakeClient({
      user: ME,
      games: Array.from({ length: 50 }, (_, i) =>
        makeGame({ id: gid(i + 1), white: player('Me'), black: player('M', 'GM'), winner: 'white' }),
      ),
    })
    const promise = analyzeUser('me', { client }, {
      signal: controller.signal,
      onProgress: (p) => { if (p.phase === 'fetching' && p.gamesScanned >= 0) controller.abort() },
    })
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('analyzeUser: progress', () => {
  it('reports phases in order, ending in processing, with the estimated total', async () => {
    const { client } = fakeClient({
      user: ME,
      games: [makeGame({ white: player('Me'), black: partialPlayer('Ghost'), winner: 'white' })],
      profiles: { ghost: profile('Ghost', 'GM') },
    })
    const seen: AnalysisProgress[] = []
    await analyzeUser('me', { client, sleep: noSleep, now: () => 0 }, { onProgress: (p) => seen.push(p) })
    const phases = seen.map((p) => p.phase).filter((p, i, a) => a.indexOf(p) === i)
    expect(phases).toEqual(['validating', 'fetching', 'resolving', 'processing'])
    expect(seen.at(-1)!.estimatedTotal).toBe(100)
  })
})
