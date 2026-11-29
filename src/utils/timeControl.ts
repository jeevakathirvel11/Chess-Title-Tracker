import type { RawClock } from '../types/lichess'

const FRACTIONS: Record<number, string> = { 15: '¼', 30: '½', 45: '¾' }

/** "3+2", "½+0", "10+0"; correspondence → "3 days/turn". Null if unknown. */
export function formatTimeControl(clock?: RawClock, daysPerTurn?: number): string | null {
  if (
    clock &&
    typeof clock.initial === 'number' &&
    typeof clock.increment === 'number' &&
    Number.isFinite(clock.initial) &&
    Number.isFinite(clock.increment)
  ) {
    const whole = Math.floor(clock.initial / 60)
    const rest = clock.initial % 60
    let label: string
    if (rest === 0) label = String(whole)
    else if (FRACTIONS[rest]) label = (whole > 0 ? String(whole) : '') + FRACTIONS[rest]
    else label = `${clock.initial}s`
    return `${label}+${clock.increment}`
  }
  if (typeof daysPerTurn === 'number' && Number.isFinite(daysPerTurn) && daysPerTurn > 0) {
    return `${daysPerTurn} ${daysPerTurn === 1 ? 'day' : 'days'}/turn`
  }
  return null
}
