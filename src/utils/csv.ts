import type { TitledGame } from '../types/lichess'

const HEADER = ['Date (UTC)', 'Opponent', 'Opponent title', 'Colour', 'Result', 'Speed', 'Time control', 'Game URL']

/**
 * RFC 4180 escaping (quote fields containing commas, quotes or line breaks;
 * double embedded quotes) plus spreadsheet formula-injection hardening: a cell
 * starting with = + - @ tab or CR is prefixed with an apostrophe.
 */
export function escapeCsvCell(value: string): string {
  let cell = value
  if (/^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`
  return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell
}

const RESULT_LABEL = { win: 'Win', loss: 'Loss', draw: 'Draw' } as const

export function gamesToCsv(games: readonly TitledGame[]): string {
  const rows = games.map((g) => [
    g.playedAt === null ? '' : new Date(g.playedAt).toISOString(),
    g.opponent,
    g.opponentTitle,
    g.color === 'white' ? 'White' : 'Black',
    RESULT_LABEL[g.result],
    g.speed ?? '',
    g.timeControl ?? '',
    g.url,
  ])
  return [HEADER, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n'
}

export function csvFilename(username: string): string {
  const safe = username.replace(/[^A-Za-z0-9_-]/g, '_')
  return `titled-games-${safe}.csv`
}

/** Triggers a browser download. A BOM is prepended so Excel reads UTF-8 correctly. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
