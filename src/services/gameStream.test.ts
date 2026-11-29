import { describe, expect, it } from 'vitest'
import { streamFromChunks } from '../test/helpers'
import { readNdjson } from './gameStream'
import type { NdjsonItem } from './gameStream'

async function collect(
  chunks: (string | Uint8Array)[],
  signal?: AbortSignal,
): Promise<NdjsonItem[]> {
  const out: NdjsonItem[] = []
  for await (const item of readNdjson(streamFromChunks(chunks), signal)) out.push(item)
  return out
}

describe('readNdjson', () => {
  it('parses one object per line', async () => {
    const items = await collect(['{"id":"a"}\n{"id":"b"}\n'])
    expect(items).toEqual([
      { ok: true, value: { id: 'a' } },
      { ok: true, value: { id: 'b' } },
    ])
  })

  it('reassembles a record split across chunk boundaries', async () => {
    const items = await collect(['{"id":"ab', 'cd","n":', '1}\n{"id":"x"}', '\n'])
    expect(items).toEqual([
      { ok: true, value: { id: 'abcd', n: 1 } },
      { ok: true, value: { id: 'x' } },
    ])
  })

  it('handles a multi-byte character split between chunks', async () => {
    const bytes = new TextEncoder().encode('{"name":"Zoë"}\n')
    const cut = bytes.indexOf(0xc3) + 1 // splits the two bytes of "ë"
    const items = await collect([bytes.slice(0, cut), bytes.slice(cut)])
    expect(items).toEqual([{ ok: true, value: { name: 'Zoë' } }])
  })

  it('accepts CRLF line endings', async () => {
    const items = await collect(['{"id":"a"}\r\n{"id":"b"}\r\n'])
    expect(items.map((i) => i.ok)).toEqual([true, true])
  })

  it('skips blank and whitespace-only lines', async () => {
    const items = await collect(['\n\n{"id":"a"}\n   \n\r\n{"id":"b"}\n\n'])
    expect(items).toHaveLength(2)
  })

  it('parses a final line with no trailing newline', async () => {
    const items = await collect(['{"id":"a"}\n{"id":"last"}'])
    expect(items).toEqual([
      { ok: true, value: { id: 'a' } },
      { ok: true, value: { id: 'last' } },
    ])
  })

  it('reports malformed lines without stopping the stream', async () => {
    const items = await collect(['{"id":"a"}\n{not json\n{"id":"c"}\n'])
    expect(items).toEqual([
      { ok: true, value: { id: 'a' } },
      { ok: false, line: '{not json' },
      { ok: true, value: { id: 'c' } },
    ])
  })

  it('treats valid JSON that is not an object as malformed', async () => {
    const items = await collect(['[1,2]\n42\n"str"\nnull\n{"id":"a"}\n'])
    expect(items.map((i) => i.ok)).toEqual([false, false, false, false, true])
  })

  it('reports a truncated final line as malformed', async () => {
    const items = await collect(['{"id":"a"}\n{"id":"trunc'])
    expect(items[1]).toEqual({ ok: false, line: '{"id":"trunc' })
  })

  it('stops with an AbortError when the signal is aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(collect(['{"id":"a"}\n'], controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
  })
})
