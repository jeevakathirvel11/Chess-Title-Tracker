const AUTH_URL = 'https://lichess.org/oauth'
const TOKEN_URL = 'https://lichess.org/api/token'
const ACCOUNT_URL = 'https://lichess.org/api/account'
const SCOPES = 'preference:read'

function base64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let str = ''
  for (const b of bytes) str += String.fromCharCode(b)
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomString(len = 64): string {
  const arr = new Uint8Array(len)
  crypto.getRandomValues(arr)
  return Array.from(arr, (b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'[b % 66]).join('')
}

export interface OAuthToken {
  accessToken: string
  expiresAt: number
}

let memoryToken: OAuthToken | null = null
let memoryUser: string | null = null

export function getStoredToken(): OAuthToken | null {
  if (memoryToken && memoryToken.expiresAt > Date.now()) return memoryToken
  try {
    const raw = sessionStorage.getItem('lichess_token')
    if (raw) {
      const t = JSON.parse(raw) as OAuthToken
      if (t.expiresAt > Date.now()) {
        memoryToken = t
        return t
      }
    }
  } catch {
    // ignore
  }
  return null
}

export function getStoredUser(): string | null {
  if (memoryUser) return memoryUser
  try {
    return sessionStorage.getItem('lichess_user')
  } catch {
    return null
  }
}

export function clearAuth() {
  memoryToken = null
  memoryUser = null
  try {
    sessionStorage.removeItem('lichess_token')
    sessionStorage.removeItem('lichess_user')
    sessionStorage.removeItem('lichess_verifier')
    sessionStorage.removeItem('lichess_state')
  } catch {
    // ignore
  }
}

export async function startAuth() {
  const verifier = randomString(64)
  const state = randomString(32)
  sessionStorage.setItem('lichess_verifier', verifier)
  sessionStorage.setItem('lichess_state', state)
  const challenge = base64Url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const clientId = window.location.origin
  const redirectUri = window.location.origin + window.location.pathname
  const url = new URL(AUTH_URL)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('scope', SCOPES)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('state', state)
  window.location.assign(url.toString())
}

export async function handleCallback(): Promise<{ username: string } | null> {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  const state = params.get('state')
  if (!code) return null
  const expectedState = sessionStorage.getItem('lichess_state')
  if (!state || state !== expectedState) {
    clearAuth()
    throw new Error('OAuth state mismatch')
  }
  const verifier = sessionStorage.getItem('lichess_verifier')
  if (!verifier) throw new Error('Missing PKCE verifier')
  const clientId = window.location.origin
  const redirectUri = window.location.origin + window.location.pathname
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
  })
  if (!res.ok) {
    clearAuth()
    throw new Error('Token exchange failed')
  }
  const data = await res.json()
  const token: OAuthToken = { accessToken: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 }
  memoryToken = token
  sessionStorage.setItem('lichess_token', JSON.stringify(token))
  sessionStorage.removeItem('lichess_verifier')
  sessionStorage.removeItem('lichess_state')
  // fetch account
  const accRes = await fetch(ACCOUNT_URL, { headers: { Authorization: `Bearer ${token.accessToken}` } })
  if (!accRes.ok) {
    clearAuth()
    throw new Error('Failed to fetch account')
  }
  const acc = await accRes.json()
  memoryUser = acc.username
  sessionStorage.setItem('lichess_user', acc.username)
  // clean URL
  window.history.replaceState({}, '', redirectUri)
  return { username: acc.username }
}

export async function fetchAccount(token: OAuthToken): Promise<string | null> {
  try {
    const res = await fetch(ACCOUNT_URL, { headers: { Authorization: `Bearer ${token.accessToken}` } })
    if (!res.ok) return null
    const acc = await res.json()
    return acc.username ?? null
  } catch {
    return null
  }
}
