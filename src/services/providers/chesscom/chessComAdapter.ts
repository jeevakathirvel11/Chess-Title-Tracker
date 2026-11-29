import type { RawGame, RawPlayer } from '../../../types/lichess'

const DRAW_RESULTS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'])
const LOSS_RESULTS = new Set(['checkmated', 'timeout', 'resigned', 'abandoned', 'lose'])

function parseTimeControl(tc: string): { clock?: { initial: number; increment: number; totalTime?: number }; daysPerTurn?: number } {
  if (typeof tc !== 'string' || tc === '') return {}
  if (tc.includes('/')) {
    const parts = tc.split('/')
    const seconds = Number(parts[1])
    if (Number.isFinite(seconds) && seconds > 0) {
      const days = Math.round(seconds / 86400)
      if (days > 0) return { daysPerTurn: days }
    }
    return {}
  }
  if (tc.includes('+')) {
    const [a, b] = tc.split('+')
    const initial = Number(a)
    const increment = Number(b)
    if (Number.isFinite(initial) && Number.isFinite(increment)) {
      return { clock: { initial, increment, totalTime: initial } }
    }
    return {}
  }
  const seconds = Number(tc)
  if (Number.isFinite(seconds)) {
    return { clock: { initial: seconds, increment: 0, totalTime: seconds } }
  }
  return {}
}

/** Convert a single Chess.com published-data game into the app's RawGame shape. */
export function normalizeChessComGame(raw: any, searchedUsername: string): RawGame {
  const searched = searchedUsername.toLowerCase()
  const whiteUser = raw?.white?.username
  const blackUser = raw?.black?.username
  const whiteIsMe = typeof whiteUser === 'string' && whiteUser.toLowerCase() === searched
  // searched player must be one of the sides; default white if unknown
  void whiteIsMe

  const whiteResult = String(raw?.white?.result ?? '')
  const blackResult = String(raw?.black?.result ?? '')

  let winner: string | undefined
  let status: string
  if (whiteResult === 'win') {
    winner = 'white'
    status = 'mate'
  } else if (blackResult === 'win') {
    winner = 'black'
    status = 'mate'
  } else if (whiteResult && LOSS_RESULTS.has(whiteResult) && !DRAW_RESULTS.has(blackResult)) {
    // white lost for a decisive reason -> black won
    winner = 'black'
    status = 'mate'
  } else if (blackResult && LOSS_RESULTS.has(blackResult) && !DRAW_RESULTS.has(whiteResult)) {
    winner = 'white'
    status = 'mate'
  } else if (DRAW_RESULTS.has(whiteResult) && DRAW_RESULTS.has(blackResult)) {
    winner = undefined
    status = 'draw'
  } else if (whiteResult === 'abandoned' || blackResult === 'abandoned') {
    status = 'aborted'
    winner = undefined
  } else if (!whiteResult && !blackResult) {
    status = 'started'
    winner = undefined
  } else {
    status = 'unknownFinish'
    winner = undefined
  }

  // Omit `name` so the app treats the opponent metadata as incomplete and
  // resolves the title via the profile endpoint (Chess.com never inlines titles).
  const players = {
    white: { user: { id: String(whiteUser ?? '') } } as RawPlayer,
    black: { user: { id: String(blackUser ?? '') } } as RawPlayer,
  }

  const tc = parseTimeControl(String(raw?.time_control ?? ''))

  return {
    id: String(raw?.uuid ?? raw?.url ?? ''),
    rated: typeof raw?.rated === 'boolean' ? raw.rated : undefined,
    variant: typeof raw?.rules === 'string' ? (raw.rules === 'chess' ? 'standard' : raw.rules) : undefined,
    speed: typeof raw?.time_class === 'string' ? raw.time_class : undefined,
    createdAt: typeof raw?.end_time === 'number' ? raw.end_time * 1000 : undefined,
    status,
    winner,
    players,
    clock: tc.clock,
    daysPerTurn: tc.daysPerTurn,
  }
}
