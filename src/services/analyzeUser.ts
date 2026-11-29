import { calculateStats } from '../domain/calculateStats'

import { inspectGame } from '../domain/inspectGame'
import type { CandidateGame } from '../domain/inspectGame'
import { sortGamesNewestFirst } from '../domain/sortGames'
import { isValidGameId } from '../domain/gameUrl'
import { isTitledPlayer } from '../domain/title'
import { isAbortError, LichessError } from '../types/lichess'
import type {
  AnalysisProgress,
  AnalysisResult,
  Diagnostics,
  RawGame,
  TitledGame,
} from '../types/lichess'


import type { LichessClient } from './lichessClient'
import type { GameProvider } from './providers/types'
import { createLichessProvider, createLichessProviderFromClient } from './providers/lichess/lichessProvider'



import { createTitleResolver } from './titleResolver'
import type { SleepFn, TitleLookup } from './titleResolver'

export interface AnalyzeDeps {
  provider?: GameProvider
  client?: LichessClient
  sleep?: SleepFn
  now?: () => number
}

export interface AnalyzeOptions {
  signal?: AbortSignal
  onProgress?: (progress: AnalysisProgress) => void
}

/** Progress is throttled so a 20 games/second stream does not flood React. */
const PROGRESS_INTERVAL_MS = 150

function emptyDiagnostics(): Diagnostics {
  return {
    gamesScanned: 0,
    duplicatesSkipped: 0,
    malformedLines: 0,
    skipped: {
      'missing-id': 0,
      'invalid-id': 0,
      'missing-players': 0,
      'player-not-found': 0,
      'opponent-not-a-user': 0,
    },
    excluded: { 'aborted-or-no-start': 0, unfinished: 0, 'unknown-result': 0 },
    excludedTotal: 0,
    botGamesSkipped: 0,
    unresolvedOpponents: [],
    streamInterruptedMessage: null,
  }
}

export async function analyzeUser(
  rawUsername: string,
  deps: AnalyzeDeps,
  options: AnalyzeOptions = {},
): Promise<AnalysisResult> {
  const now = deps.now ?? Date.now

  const provider: GameProvider =
    deps.provider ??
    (deps.client ? createLichessProviderFromClient(deps.client) : createLichessProvider())
  const { signal, onProgress } = options

  const username = rawUsername.trim()
  const problem = provider.validateUsername(username)
  if (problem) throw new LichessError('invalid-username', problem)

  const progress: AnalysisProgress = {
    phase: 'validating',
    gamesScanned: 0,
    estimatedTotal: null,
    candidatesFound: 0,
    resolvedProfiles: 0,
    pendingProfiles: 0,
    waitSeconds: null,
    monthsScanned: 0,
    monthsTotal: null,
  }
  let lastEmit = Number.NEGATIVE_INFINITY
  const emit = (force = false) => {
    const t = now()
    if (force || t - lastEmit >= PROGRESS_INTERVAL_MS) {
      lastEmit = t
      onProgress?.({ ...progress })
    }
  }
  emit(true)

  // 1. Validate the account via the public user endpoint.
  const profile = await provider.getUser(username, signal)
  if (profile.disabled) {
    throw new LichessError('account-closed', `The account “${username}” is closed on Lichess.`)
  }
  const canonical = profile.username && profile.username !== '' ? profile.username : username
  progress.estimatedTotal =
    typeof profile.count?.all === 'number' && profile.count.all > 0 ? profile.count.all : null

  // 2. Stream every game, keeping only candidates against titled (or unresolvable) opponents.
  progress.phase = 'fetching'
  emit(true)
  const diagnostics = emptyDiagnostics()
  const candidates: CandidateGame[] = []
  const seenIds = new Set<string>()

  try {
    for await (const raw of provider.streamGames(canonical, signal)) {
      if (raw && (raw as any).__malformed) {
        diagnostics.malformedLines++
        continue
      }
      progress.gamesScanned++
      const item = { ok: true as const, value: raw }
      const validId = provider.id === 'chesscom' ? (id: unknown) => typeof id === 'string' && id !== '' : isValidGameId
      const inspected = inspectGame(item.value as RawGame, canonical, validId)
      if (inspected.kind === 'skipped') {
        diagnostics.skipped[inspected.reason]++
      } else {
        const game = inspected.game
        if (game.inlineTitle !== undefined && !isTitledPlayer(game.inlineTitle)) {
          diagnostics.botGamesSkipped++
        } else if (game.inlineTitle !== undefined || game.titleNeedsLookup) {
          if (seenIds.has(game.id)) {
            diagnostics.duplicatesSkipped++
          } else {
            seenIds.add(game.id)
            candidates.push(game)
            progress.candidatesFound = candidates.length
          }
        }
        // else: well-formed opponent whose user object carries no title → untitled.
      }
      emit()
    }
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) throw error
    if (progress.gamesScanned === 0) {
      throw error instanceof LichessError
        ? error
        : new LichessError('network', 'The game download failed. Please try again.', { cause: error })
    }
    diagnostics.streamInterruptedMessage =
      `The download was interrupted after ${progress.gamesScanned.toLocaleString('en-US')} games, ` +
      `so these results cover only the games received.`
  }
  diagnostics.gamesScanned = progress.gamesScanned

  // 3. Resolve titles.
  const toResolve = [...new Set(candidates.filter((c) => c.titleNeedsLookup).map((c) => c.opponentId))]
  const lookups = new Map<string, TitleLookup>()
  let bulkFailedTitles: string[] = []
  if (toResolve.length > 0 && provider.resolveTitles) {
    progress.phase = 'resolving'
    progress.pendingProfiles = toResolve.length
    emit(true)
    try {
      const { titles, failedTitles } = await provider.resolveTitles(toResolve, signal, (done, total) => {
        progress.resolvedProfiles = done
        // reuse pendingProfiles to show remaining title lists
        progress.pendingProfiles = total - done
        emit(true)
      })
      bulkFailedTitles = failedTitles
      for (const id of toResolve) {
        const t = titles.get(id.toLowerCase())
        if (t !== undefined) {
          lookups.set(id, { status: 'resolved', title: t })
        } else if (failedTitles.length === 0) {
          lookups.set(id, { status: 'resolved', title: undefined }) // confirmed untitled
        } else {
          lookups.set(id, { status: 'unresolved', reason: `Title lists unavailable: ${failedTitles.join(', ')}` })
        }
      }
      progress.resolvedProfiles = toResolve.length
      progress.pendingProfiles = 0
      emit(true)
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw error
      // fall through to individual lookups
      bulkFailedTitles = ['ALL']
    }
  }

  // Fallback: individual profile lookups for unresolved opponents (or Lichess incomplete metadata).
  const stillUnresolved = toResolve.filter((id) => {
    const l = lookups.get(id)
    return !l || l.status === 'unresolved'
  })
  if (stillUnresolved.length > 0 && !(provider.resolveTitles && bulkFailedTitles.length === 0)) {
    progress.phase = 'resolving'
    progress.pendingProfiles = stillUnresolved.length
    progress.resolvedProfiles = toResolve.length - stillUnresolved.length
    emit(true)
    const resolver = createTitleResolver({
      fetchProfile: (id, s) => provider.getUser(id, s),
      ...(deps.sleep ? { sleep: deps.sleep } : {}),
      onWait: (seconds) => {
        progress.waitSeconds = seconds
        emit(true)
      },
    })
    for (const id of stillUnresolved) {
      signal?.throwIfAborted()
      lookups.set(id, await resolver.resolve(id, signal))
      progress.resolvedProfiles++
      progress.pendingProfiles--
      emit(true)
    }
  }

  // 4. Classify, build the final list, compute stats.
  progress.phase = 'processing'
  emit(true)
  const games: TitledGame[] = []
  const unresolved = new Set<string>()
  for (const c of candidates) {
    let title = c.inlineTitle
    if (title === undefined) {
      const lookup = lookups.get(c.opponentId)
      if (!lookup || lookup.status === 'unresolved') {
        unresolved.add(c.opponentName)
        continue // never silently counted as untitled
      }
      title = lookup.title
      if (title === undefined) continue // verified untitled
      if (!isTitledPlayer(title)) {
        diagnostics.botGamesSkipped++
        continue
      }
    }
    if (c.classification.kind === 'excluded') {
      diagnostics.excluded[c.classification.reason]++
      diagnostics.excludedTotal++
      continue
    }
    games.push({
      id: c.id,
      url: provider.gameUrl(c.id),
      playedAt: c.playedAt,
      opponent: c.opponentName,
      opponentTitle: title,
      color: c.color,
      result: c.classification.result,
      speed: c.speed,
      timeControl: c.timeControl,
      rated: c.rated,
      variant: c.variant,
    })
  }
  diagnostics.unresolvedOpponents = [...unresolved].sort((a, b) => a.localeCompare(b))

  const sorted = sortGamesNewestFirst(games)
  return {
    username: canonical,
    games: sorted,
    stats: calculateStats(sorted),
    diagnostics,
    completedAt: now(),
  }
}
