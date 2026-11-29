import { describe, expect, it } from 'vitest'
import { gid, makeGame, partialPlayer, player } from '../test/fixtures/games'
import { inspectGame } from './inspectGame'
import type { CandidateGame } from './inspectGame'

function inspected(raw: Parameters<typeof inspectGame>[0], user = 'Me'): CandidateGame {
  const r = inspectGame(raw, user)
  if (r.kind !== 'inspected') throw new Error(`expected inspected, got skip: ${r.reason}`)
  return r.game
}

describe('inspectGame: sides', () => {
  it('identifies the searched user as White and the other player as opponent', () => {
    const g = inspected(makeGame({ white: player('Me'), black: player('Magnus', 'GM'), winner: 'white' }))
    expect(g.color).toBe('white')
    expect(g.opponentName).toBe('Magnus')
    expect(g.inlineTitle).toBe('GM')
    expect(g.classification).toEqual({ kind: 'result', result: 'win' })
  })

  it('identifies the searched user as Black', () => {
    const g = inspected(makeGame({ white: player('Magnus', 'GM'), black: player('Me'), winner: 'white' }))
    expect(g.color).toBe('black')
    expect(g.classification).toEqual({ kind: 'result', result: 'loss' })
  })

  it('matches usernames case-insensitively, by id or name', () => {
    expect(inspected(makeGame({ white: player('ME'), black: player('X', 'IM') }), 'me').color).toBe('white')
    expect(inspected(makeGame({ white: player('X', 'IM'), black: player('me') }), 'ME').color).toBe('black')
  })
})

describe('inspectGame: titles', () => {
  it('reports no inline title for an untitled opponent with full metadata (no lookup needed)', () => {
    const g = inspected(makeGame({ white: player('Me'), black: player('Plain') }))
    expect(g.inlineTitle).toBeUndefined()
    expect(g.titleNeedsLookup).toBe(false)
  })

  it('preserves an unknown/future title code exactly', () => {
    const g = inspected(makeGame({ white: player('Me'), black: player('Zed', 'XYZ') }))
    expect(g.inlineTitle).toBe('XYZ')
  })

  it('flags a lookup when the opponent user object is incomplete (no name, no title)', () => {
    const g = inspected(makeGame({ white: player('Me'), black: partialPlayer('Ghost') }))
    expect(g.titleNeedsLookup).toBe(true)
    expect(g.opponentName).toBe('ghost')
  })

  it('does not request a lookup when an incomplete record still carries a title', () => {
    const g = inspected(makeGame({ white: player('Me'), black: partialPlayer('Ghost', 'FM') }))
    expect(g.titleNeedsLookup).toBe(false)
    expect(g.inlineTitle).toBe('FM')
  })

  it('ignores blank titles', () => {
    const raw = makeGame({ white: player('Me'), black: player('Blank') })
    raw.players!.black!.user!.title = '   '
    expect(inspected(raw).inlineTitle).toBeUndefined()
  })
})

describe('inspectGame: malformed and ambiguous records are skipped with a reason', () => {
  it('requires an id', () => {
    const raw = makeGame({ white: player('Me'), black: player('X', 'GM') })
    delete raw.id
    expect(inspectGame(raw, 'Me')).toEqual({ kind: 'skipped', reason: 'missing-id' })
  })
  it('rejects an invalid id (never builds a link from it)', () => {
    for (const id of ['short', 'has space', 'waytoolong1', '../../x12', 'abc!defg']) {
      const raw = makeGame({ id, white: player('Me'), black: player('X', 'GM') })
      expect(inspectGame(raw, 'Me'), id).toEqual({ kind: 'skipped', reason: 'invalid-id' })
    }
  })
  it('requires both player objects', () => {
    const raw = makeGame({ white: player('Me'), black: player('X', 'GM') })
    delete raw.players!.black
    expect(inspectGame(raw, 'Me')).toEqual({ kind: 'skipped', reason: 'missing-players' })
    expect(inspectGame({ id: gid(1) }, 'Me')).toEqual({ kind: 'skipped', reason: 'missing-players' })
  })
  it('skips (does not guess) when neither side is the searched user', () => {
    const raw = makeGame({ white: player('A'), black: player('B', 'GM') })
    expect(inspectGame(raw, 'Me')).toEqual({ kind: 'skipped', reason: 'player-not-found' })
  })
  it('skips when both sides match the searched user', () => {
    const raw = makeGame({ white: player('Me'), black: player('me') })
    expect(inspectGame(raw, 'Me')).toEqual({ kind: 'skipped', reason: 'player-not-found' })
  })
  it('skips Stockfish and anonymous opponents', () => {
    const ai = makeGame({ white: player('Me'), black: { aiLevel: 5 } })
    const anon = makeGame({ white: player('Me'), black: { rating: 1500 } })
    expect(inspectGame(ai, 'Me')).toEqual({ kind: 'skipped', reason: 'opponent-not-a-user' })
    expect(inspectGame(anon, 'Me')).toEqual({ kind: 'skipped', reason: 'opponent-not-a-user' })
  })
})

describe('inspectGame: metadata', () => {
  it('keeps a valid timestamp and nulls a missing/invalid one', () => {
    expect(inspected(makeGame({ white: player('Me'), black: player('X', 'GM'), createdAt: 1234567890000 })).playedAt).toBe(1234567890000)
    expect(inspected(makeGame({ white: player('Me'), black: player('X', 'GM'), createdAt: null })).playedAt).toBeNull()
    const bad = makeGame({ white: player('Me'), black: player('X', 'GM') })
    bad.createdAt = Number.NaN
    expect(inspected(bad).playedAt).toBeNull()
  })
  it('formats the time control from the clock', () => {
    const g = inspected(makeGame({ white: player('Me'), black: player('X', 'GM'), clock: { initial: 180, increment: 2, totalTime: 260 } }))
    expect(g.timeControl).toBe('3+2')
  })
})
