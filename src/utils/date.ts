/** Formats an epoch-ms timestamp in the visitor's locale; "—" when unknown. */
export function formatDateTime(timestamp: number | null, locale?: string): string {
  if (timestamp === null) return '—'
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(timestamp),
  )
}
