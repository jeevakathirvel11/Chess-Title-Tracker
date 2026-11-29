import { LICHESS_ORIGIN } from '../services/lichessClient'

/** Lichess game IDs are 8 alphanumeric characters. */
export const GAME_ID_PATTERN = /^[A-Za-z0-9]{8}$/

export function isValidGameId(id: unknown): id is string {
  return typeof id === 'string' && GAME_ID_PATTERN.test(id)
}

/** Documented game URL format: https://lichess.org/<gameId>. Throws on a bad ID. */
export function gameUrl(id: string): string {
  if (!isValidGameId(id)) throw new Error(`Invalid Lichess game ID: ${JSON.stringify(id)}`)
  return `${LICHESS_ORIGIN}/${id}`
}
