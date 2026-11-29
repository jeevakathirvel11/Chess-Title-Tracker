/**
 * Incremental NDJSON reader. The Lichess game export is newline-delimited
 * JSON, never a single JSON document, and can be hundreds of thousands of lines
 * long, so it is decoded and parsed chunk by chunk.
 *
 * Handles: chunk boundaries inside a line (or inside a multi-byte character),
 * CRLF, blank lines, malformed lines (reported, not fatal), and a final line
 * with no trailing newline.
 */
export type NdjsonItem = { ok: true; value: unknown } | { ok: false; line: string }

function parseLine(line: string): NdjsonItem | null {
  const trimmed = line.endsWith('\r') ? line.slice(0, -1) : line
  if (trimmed.trim() === '') return null
  try {
    const value: unknown = JSON.parse(trimmed)
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return { ok: true, value }
    }
    return { ok: false, line: trimmed }
  } catch {
    return { ok: false, line: trimmed }
  }
}

export async function* readNdjson(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<NdjsonItem> {
  const reader = stream.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  try {
    for (;;) {
      if (signal?.aborted) {
        throw signal.reason instanceof Error
          ? signal.reason
          : new DOMException('The operation was aborted.', 'AbortError')
      }
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const item = parseLine(line)
        if (item) yield item
      }
    }
    buffer += decoder.decode()
    const last = parseLine(buffer)
    if (last) yield last
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
