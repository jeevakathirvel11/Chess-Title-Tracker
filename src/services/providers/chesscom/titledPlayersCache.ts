const TITLES = ['GM', 'WGM', 'IM', 'WIM', 'FM', 'WFM', 'NM', 'WNM', 'CM', 'WCM'] as const
const CACHE_KEY = 'chesscom:titled-players:v1'
const TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

interface CachedTitleList {
  title: string
  players: string[]
  etag?: string
  lastModified?: string
  fetchedAt: number
}

interface CacheStore {
  lists: Record<string, CachedTitleList>
}

function loadStore(): CacheStore {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return { lists: {} }
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && parsed.lists) return parsed as CacheStore
  } catch {
    // ignore
  }
  return { lists: {} }
}

function saveStore(store: CacheStore) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(store))
  } catch {
    // ignore quota errors
  }
}

export async function fetchTitledPlayerIndex(
  transport: { fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response> },
  signal?: AbortSignal,
  onProgress?: (done: number, total: number) => void,
): Promise<{ index: Map<string, string>; failedTitles: string[]; requests: number }> {
  const store = loadStore()
  const index = new Map<string, string>()
  const failedTitles: string[] = []
  let requests = 0
  let done = 0
  const total = TITLES.length

  for (const title of TITLES) {
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    const cached = store.lists[title]
    const fresh = cached && Date.now() - cached.fetchedAt < TTL_MS

    if (fresh) {
      for (const p of cached.players) index.set(p.toLowerCase(), title)
      done++
      onProgress?.(done, total)
      continue
    }

    const headers: Record<string, string> = { Accept: 'application/json' }
    if (cached?.etag) headers['If-None-Match'] = cached.etag
    if (cached?.lastModified) headers['If-Modified-Since'] = cached.lastModified

    let res: Response
    try {
      requests++
      res = await transport.fetch(`https://api.chess.com/pub/titled/${title}`, { headers, signal: signal ?? null })
    } catch (e) {
      failedTitles.push(title)
      done++
      onProgress?.(done, total)
      continue
    }

    if (res.status === 304 && cached) {
      // use cached
      for (const p of cached.players) index.set(p.toLowerCase(), title)
      cached.fetchedAt = Date.now()
      store.lists[title] = cached
      done++
      onProgress?.(done, total)
      continue
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined)
      failedTitles.push(title)
      done++
      onProgress?.(done, total)
      continue
    }

    let data: any
    try {
      data = await res.json()
    } catch {
      failedTitles.push(title)
      done++
      onProgress?.(done, total)
      continue
    }
    const players: string[] = Array.isArray(data?.players) ? data.players : []
    for (const p of players) index.set(String(p).toLowerCase(), title)

    const etag = res.headers.get('ETag') ?? undefined
    const lastModified = res.headers.get('Last-Modified') ?? undefined
    store.lists[title] = { title, players, etag, lastModified, fetchedAt: Date.now() }
    done++
    onProgress?.(done, total)
  }

  saveStore(store)
  return { index, failedTitles, requests }
}
