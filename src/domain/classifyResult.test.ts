import { describe, expect, it } from 'vitest'
import { classifyResult } from './classifyResult'

const result = (r: 'win' | 'loss' | 'draw') => ({ kind: 'result', result: r })
const excluded = (reason: string) => ({ kind: 'excluded', reason })

describe('classifyResult: decisive games from the searched player’s perspective', () => {
  it('White player wins when winner is white', () => {
    expect(classifyResult('mate', 'white', 'white')).toEqual(result('win'))
  })
  it('Black player wins when winner is black', () => {
    expect(classifyResult('resign', 'black', 'black')).toEqual(result('win'))
  })
  it('White player loses when winner is black', () => {
    expect(classifyResult('mate', 'black', 'white')).toEqual(result('loss'))
  })
  it('Black player loses when winner is white', () => {
    expect(classifyResult('resign', 'white', 'black')).toEqual(result('loss'))
  })
  it.each(['mate', 'resign', 'timeout', 'outoftime', 'cheat', 'variantEnd', 'stalemate'])(
    'counts %s with a winner as decisive',
    (status) => {
      expect(classifyResult(status, 'white', 'white')).toEqual(result('win'))
      expect(classifyResult(status, 'white', 'black')).toEqual(result('loss'))
    },
  )
  it('treats Antichess-style stalemate WITH a winner as decisive, not a draw', () => {
    expect(classifyResult('stalemate', 'black', 'black')).toEqual(result('win'))
  })
})

describe('classifyResult: confirmed draws', () => {
  it.each(['draw', 'stalemate', 'insufficientMaterialClaim'])('%s with no winner is a draw', (status) => {
    expect(classifyResult(status, undefined, 'white')).toEqual(result('draw'))
    expect(classifyResult(status, undefined, 'black')).toEqual(result('draw'))
  })
  it('outoftime with no winner is a draw (opponent has insufficient material)', () => {
    expect(classifyResult('outoftime', undefined, 'white')).toEqual(result('draw'))
  })
})

describe('classifyResult: exclusions (never counted as draws)', () => {
  it.each(['aborted', 'noStart'])('%s is excluded even if a winner is present', (status) => {
    expect(classifyResult(status, undefined, 'white')).toEqual(excluded('aborted-or-no-start'))
    expect(classifyResult(status, 'black', 'white')).toEqual(excluded('aborted-or-no-start'))
  })
  it.each(['created', 'started'])('%s is unfinished', (status) => {
    expect(classifyResult(status, undefined, 'white')).toEqual(excluded('unfinished'))
  })
  it('does not assume a missing winner means a draw for non-draw statuses', () => {
    for (const status of ['mate', 'resign', 'timeout', 'cheat', 'variantEnd', 'unknownFinish']) {
      expect(classifyResult(status, undefined, 'white'), status).toEqual(excluded('unknown-result'))
    }
  })
  it('excludes unknownFinish even with a winner', () => {
    expect(classifyResult('unknownFinish', 'white', 'white')).toEqual(excluded('unknown-result'))
  })
  it('excludes contradictory records: a draw status that names a winner', () => {
    expect(classifyResult('draw', 'white', 'white')).toEqual(excluded('unknown-result'))
    expect(classifyResult('insufficientMaterialClaim', 'black', 'white')).toEqual(excluded('unknown-result'))
  })
  it('excludes unknown, missing and non-string statuses', () => {
    expect(classifyResult('someFutureStatus', 'white', 'white')).toEqual(excluded('unknown-result'))
    expect(classifyResult(undefined, 'white', 'white')).toEqual(excluded('unknown-result'))
    expect(classifyResult(42, 'white', 'white')).toEqual(excluded('unknown-result'))
  })
  it('excludes an invalid winner value', () => {
    expect(classifyResult('mate', 'purple', 'white')).toEqual(excluded('unknown-result'))
    expect(classifyResult('mate', '', 'white')).toEqual(excluded('unknown-result'))
  })
})
