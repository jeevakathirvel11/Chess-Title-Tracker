/** Abstraction over the actual HTTP mechanism. Providers depend on this, never on `fetch` directly. */
export interface Transport {
  fetch(input: string | URL | Request, init?: RequestInit): Promise<Response>
}

export function createDirectTransport(fetchImpl: typeof fetch = fetch): Transport {
  return { fetch: (input, init) => fetchImpl(input as RequestInfo, init) }
}
