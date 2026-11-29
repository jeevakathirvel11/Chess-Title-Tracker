/** Lichess marks bot accounts with the title "BOT". It is not a chess title. */
export const BOT_TITLE = 'BOT'

/**
 * Returns the title exactly as Lichess supplied it (trimmed), or undefined if
 * there is none. Unknown/future codes are preserved: no hardcoded allow-list.
 */
export function normalizeTitle(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/** A "titled player" has a non-empty title that is not the BOT marker. */
export function isTitledPlayer(title: string | undefined): title is string {
  return title !== undefined && title.toUpperCase() !== BOT_TITLE
}

/** Display ordering: official codes by prestige first, then unknown codes A–Z. */
const KNOWN_ORDER = ['GM', 'WGM', 'IM', 'WIM', 'FM', 'WFM', 'NM', 'CM', 'WCM', 'WNM', 'LM']

export function compareTitles(a: string, b: string): number {
  const ia = KNOWN_ORDER.indexOf(a.toUpperCase())
  const ib = KNOWN_ORDER.indexOf(b.toUpperCase())
  if (ia !== -1 && ib !== -1) return ia - ib
  if (ia !== -1) return -1
  if (ib !== -1) return 1
  return a.localeCompare(b)
}
