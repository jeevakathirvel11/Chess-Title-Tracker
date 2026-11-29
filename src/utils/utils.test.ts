import { describe, expect, it } from 'vitest'
import { csvFilename, escapeCsvCell, gamesToCsv } from './csv'
import { formatDateTime } from './date'
import { formatTimeControl } from './timeControl'
import type { TitledGame } from '../types/lichess'

const game = (over: Partial<TitledGame> = {}): TitledGame => ({
  id: 'game0001',
  url: 'https://lichess.org/game0001',
  playedAt: Date.UTC(2026, 0, 15, 12, 30),
  opponent: 'Magnus',
  opponentTitle: 'GM',
  color: 'white',
  result: 'win',
  speed: 'blitz',
  timeControl: '3+2',
  rated: true,
  variant: 'standard',
  ...over,
})

describe('CSV', () => {
  it('escapes commas, quotes and newlines (RFC 4180)', () => {
    expect(escapeCsvCell('plain')).toBe('plain')
    expect(escapeCsvCell('a,b')).toBe('"a,b"')
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""')
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"')
    expect(escapeCsvCell('cr\rlf')).toBe('"cr\rlf"')
  })

  it('neutralises spreadsheet formula injection', () => {
    for (const evil of ['=SUM(A1)', '+1', '-1', '@cmd', '\tTAB']) {
      expect(escapeCsvCell(evil).replace(/^"/, '').startsWith("'"), evil).toBe(true)
    }
  })

  it('writes a header and one CRLF row per game with all required columns', () => {
    const csv = gamesToCsv([game(), game({ id: 'game0002', url: 'https://lichess.org/game0002', result: 'draw', color: 'black' })])
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('Date (UTC),Opponent,Opponent title,Colour,Result,Speed,Time control,Game URL')
    expect(lines[1]).toBe('2026-01-15T12:30:00.000Z,Magnus,GM,White,Win,blitz,3+2,https://lichess.org/game0001')
    expect(lines[2]).toContain(',Black,Draw,')
    expect(lines[3]).toBe('') // trailing CRLF
  })

  it('handles unknown date/speed/time control and awkward opponent names', () => {
    const csv = gamesToCsv([game({ playedAt: null, speed: null, timeControl: null, opponent: 'a,"b"' })])
    expect(csv.split('\r\n')[1]).toBe(',"a,""b""",GM,White,Win,,,https://lichess.org/game0001')
  })

  it('builds a safe filename', () => {
    expect(csvFilename('Some_User-1')).toBe('titled-games-Some_User-1.csv')
    expect(csvFilename('../evil')).toBe('titled-games-___evil.csv')
  })
})

describe('formatTimeControl', () => {
  it('formats common controls', () => {
    expect(formatTimeControl({ initial: 180, increment: 2 })).toBe('3+2')
    expect(formatTimeControl({ initial: 600, increment: 0 })).toBe('10+0')
    expect(formatTimeControl({ initial: 30, increment: 0 })).toBe('½+0')
    expect(formatTimeControl({ initial: 15, increment: 0 })).toBe('¼+0')
    expect(formatTimeControl({ initial: 90, increment: 0 })).toBe('1½+0')
    expect(formatTimeControl({ initial: 100, increment: 1 })).toBe('100s+1')
  })
  it('formats correspondence and unknowns', () => {
    expect(formatTimeControl(undefined, 3)).toBe('3 days/turn')
    expect(formatTimeControl(undefined, 1)).toBe('1 day/turn')
    expect(formatTimeControl(undefined, undefined)).toBeNull()
    expect(formatTimeControl({ initial: 60 }, undefined)).toBeNull()
  })
})

describe('formatDateTime', () => {
  it('shows a dash for unknown dates and formats real ones in the given locale', () => {
    expect(formatDateTime(null)).toBe('—')
    expect(formatDateTime(Date.UTC(2026, 0, 15, 12, 30), 'en-US')).toMatch(/2026/)
  })
})
