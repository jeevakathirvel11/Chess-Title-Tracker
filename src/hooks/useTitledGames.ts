import { useCallback, useEffect, useRef, useState } from 'react'
import { analyzeUser } from '../services/analyzeUser'
import type { GameProvider } from '../services/providers/types'
import { isAbortError, LichessError } from '../types/lichess'
import type { AnalysisPhase, AnalysisProgress, AnalysisResult, LichessErrorKind } from '../types/lichess'

export interface SearchError {
  kind: LichessErrorKind
  message: string
}

export interface TitledGamesState {
  phase: AnalysisPhase
  username: string
  progress: AnalysisProgress | null
  result: AnalysisResult | null
  error: SearchError | null
  startedAt: number | null
}

const INITIAL: TitledGamesState = {
  phase: 'idle',
  username: '',
  progress: null,
  result: null,
  error: null,
  startedAt: null,
}

function toSearchError(error: unknown): SearchError {
  if (error instanceof LichessError) return { kind: error.kind, message: error.message }
  return { kind: 'unexpected', message: 'Something went wrong. Please try again.' }
}

export function useTitledGames(provider: GameProvider) {
  const [state, setState] = useState<TitledGamesState>(INITIAL)
  const controllerRef = useRef<AbortController | null>(null)
  const lastUsernameRef = useRef('')

  const search = useCallback(
    async (rawUsername: string) => {
      // A new search always cancels the one in flight.
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      const username = rawUsername.trim()
      lastUsernameRef.current = username
      const isCurrent = () => controllerRef.current === controller

      setState({
        phase: 'validating',
        username,
        progress: null,
        result: null,
        error: null,
        startedAt: Date.now(),
      })

      try {
        const result = await analyzeUser(
          username,
          { provider },
          {
            signal: controller.signal,
            onProgress: (progress) => {
              if (isCurrent()) setState((s) => ({ ...s, phase: progress.phase, progress }))
            },
          },
        )
        if (!isCurrent()) return
        setState((s) => ({ ...s, phase: 'complete', progress: null, result }))
      } catch (error) {
        if (!isCurrent()) return
        if (isAbortError(error)) {
          setState((s) => ({ ...s, phase: 'cancelled', progress: null }))
          return
        }
        setState((s) => ({ ...s, phase: 'error', progress: null, error: toSearchError(error) }))
      }
    },
    [provider],
  )

  const cancel = useCallback(() => controllerRef.current?.abort(), [])
  const refresh = useCallback(() => {
    if (lastUsernameRef.current) void search(lastUsernameRef.current)
  }, [search])

  useEffect(() => () => controllerRef.current?.abort(), [])

  return { state, search, cancel, refresh }
}
