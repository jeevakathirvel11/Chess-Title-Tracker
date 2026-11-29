#!/usr/bin/env node
/**
 * Live smoke test against the real Lichess API. Run it from your own machine:
 *
 *   npm run smoke:lichess                 # uses a well-known public account
 *   npm run smoke:lichess -- <username>   # or any public username
 *
 * It checks the assumptions this app's design depends on (see README → "API
 * architecture"): response format, CORS headers, title field, status values.
 * It makes two requests, one at a time, and identifies itself honestly.
 * Exit code is non-zero if any hard check fails.
 */
const username = process.argv[2] ?? 'DrNykterstein'
const BASE = process.env.LICHESS_BASE ?? 'https://lichess.org'
const ORIGIN = 'http://localhost:5173' // what the dev server's browser would send
const UA = 'lichess-titled-games-finder smoke test (+https://github.com/ - local run)'

// Official enums, from github.com/lichess-org/api doc/specs (checked Nov 2026).
const STATUSES = new Set([
  'created', 'started', 'aborted', 'mate', 'resign', 'stalemate', 'timeout', 'draw',
  'outoftime', 'cheat', 'noStart', 'unknownFinish', 'insufficientMaterialClaim', 'variantEnd',
])
const TITLES = new Set(['GM', 'WGM', 'IM', 'WIM', 'FM', 'WFM', 'NM', 'CM', 'WCM', 'WNM', 'LM', 'BOT'])

let failures = 0
const ok = (msg) => console.log(`  ✓ ${msg}`)
const warn = (msg) => console.log(`  ⚠ ${msg}`)
const fail = (msg) => { failures++; console.log(`  ✗ ${msg}`) }

async function main() {
  console.log(`\n[1/2] GET ${BASE}/api/user/${username}`)
  let res
  try {
    res = await fetch(`${BASE}/api/user/${encodeURIComponent(username)}`, {
      headers: { Accept: 'application/json', 'User-Agent': UA, Origin: ORIGIN },
    })
  } catch (e) {
    console.log(`  ✗ Could not reach ${BASE}: ${e.cause?.code ?? e.message}`)
    console.log('    (This sandbox/network may block lichess.org. Run this on a machine that can.)')
    process.exit(2)
  }
  if (res.status === 200) ok('HTTP 200')
  else fail(`HTTP ${res.status}`)
  const acao = res.headers.get('access-control-allow-origin')
  if (acao === '*' || acao === ORIGIN) ok(`CORS: access-control-allow-origin = ${acao}`)
  else fail(`CORS header missing/unexpected (${acao}); browsers would block direct calls → use the Worker relay`)
  const user = await res.json()
  if (user.username) ok(`username = ${user.username}`)
  else fail('no username field')
  if (typeof user.count?.all === 'number') ok(`count.all = ${user.count.all} (used for the progress estimate)`)
  else warn('count.all missing: progress bar will have no total')

  console.log(`\n[2/2] GET ${BASE}/api/games/user/${username}?max=200&moves=false&tags=false (NDJSON)`)
  res = await fetch(
    `${BASE}/api/games/user/${encodeURIComponent(username)}?max=200&moves=false&tags=false`,
    { headers: { Accept: 'application/x-ndjson', 'User-Agent': UA, Origin: ORIGIN } },
  )
  if (res.status === 200) ok('HTTP 200')
  else fail(`HTTP ${res.status}`)
  const ctype = res.headers.get('content-type') ?? ''
  if (ctype.includes('ndjson')) ok(`content-type: ${ctype}`)
  else fail(`expected ndjson, got "${ctype}"`)
  if (res.headers.get('access-control-allow-origin')) ok('CORS header present on game export')
  else fail('no CORS header on game export')

  const text = await res.text()
  const lines = text.split('\n').filter((l) => l.trim() !== '')
  let bad = 0, withTitle = 0, noWinner = 0, hasMoves = 0, hasId = 0, hasBothUsers = 0
  const statuses = {}, unknownStatuses = new Set(), unknownTitles = new Set(), titles = {}
  let sample = null
  for (const line of lines) {
    let g
    try { g = JSON.parse(line) } catch { bad++; continue }
    if (g.id) hasId++
    if (g.moves !== undefined) hasMoves++
    statuses[g.status] = (statuses[g.status] ?? 0) + 1
    if (!STATUSES.has(g.status)) unknownStatuses.add(g.status)
    if (!g.winner) noWinner++
    const w = g.players?.white?.user, b = g.players?.black?.user
    if (w && b) hasBothUsers++
    for (const u of [w, b]) {
      if (u?.title) { withTitle++; titles[u.title] = (titles[u.title] ?? 0) + 1; if (!TITLES.has(u.title)) unknownTitles.add(u.title) }
    }
    sample ??= g
  }
  if (lines.length > 0) ok(`${lines.length} NDJSON lines parsed`)
  else fail('no games returned')
  if (bad === 0) ok('0 malformed lines')
  else fail(`${bad} malformed lines`)
  if (hasId === lines.length - bad) ok('every record has an id')
  else fail('some records lack an id')
  if (hasMoves === 0) ok('moves omitted as requested')
  else fail(`${hasMoves} records still contain moves`)
  console.log(`    statuses: ${JSON.stringify(statuses)}`)
  console.log(`    title values seen on players: ${JSON.stringify(titles)} (${withTitle} total)`)
  console.log(`    records with no "winner": ${noWinner}`)
  if (withTitle > 0) ok('inline title metadata present in the export')
  else warn('no titled players in this sample (try another username)')
  if (unknownStatuses.size === 0) ok('all statuses are in the official enum')
  else warn(`UNKNOWN statuses: ${[...unknownStatuses]} → they will be excluded as "unknown result"`)
  if (unknownTitles.size === 0) ok('all titles are in the official enum')
  else warn(`NEW title codes: ${[...unknownTitles]} → preserved and displayed as-is`)
  console.log(`\nSample record keys: ${sample ? Object.keys(sample).join(', ') : '-'}`)

  console.log(failures === 0 ? '\nAll hard checks passed.\n' : `\n${failures} hard check(s) FAILED.\n`)
  process.exit(failures === 0 ? 0 : 1)
}
main().catch((e) => { console.error(e); process.exit(2) })
