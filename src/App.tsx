import { useEffect, useState } from 'react'
import { clearAuth, getStoredToken, getStoredUser, handleCallback, startAuth } from './services/lichessOAuth'
import { ErrorState } from './components/ErrorState'
import { LoadingState } from './components/LoadingState'
import { Results } from './components/Results'
import { UsernameSearch } from './components/UsernameSearch'
import { useTitledGames } from './hooks/useTitledGames'
import { createLichessProvider, createLichessProviderFromClient } from './services/providers/lichess/lichessProvider'
import { createChessComProvider } from './services/providers/chesscom/chessComProvider'
import { createDirectTransport } from './services/transports/types'
import type { GameProvider } from './services/providers/types'
import type { ProviderId } from './services/providers/types'

const BUSY = new Set(['validating', 'fetching', 'resolving', 'processing'])

export default function App({ provider, client }: { provider?: GameProvider; client?: any }) {
  const [providerId, setProviderId] = useState<ProviderId>('lichess')
  const [lichessUser, setLichessUser] = useState<string | null>(() => getStoredUser())
  const [lichessToken, setLichessToken] = useState<string | null>(() => getStoredToken()?.accessToken ?? null)

  useEffect(() => {
    handleCallback()
      .then((r) => {
        if (r) {
          setLichessUser(r.username)
          setLichessToken(getStoredToken()?.accessToken ?? null)
        }
      })
      .catch(() => clearAuth())
  }, [])

  const activeProvider =
    provider ??
    (client ? createLichessProviderFromClient(client) : null) ??
    (providerId === 'chesscom'
      ? createChessComProvider(createDirectTransport())
      : createLichessProvider(createDirectTransport(), lichessToken ?? undefined))
  const { state, search, cancel, refresh } = useTitledGames(activeProvider)
  const busy = BUSY.has(state.phase)

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Chess <span className="text-accent">Title Tracker</span>
        </h1>
        <p className="mt-2 text-lg text-muted">Find your games against titled players across Lichess and Chess.com.</p>
      </header>

      <div className="mb-6 rounded-xl border border-line bg-surface p-4 sm:p-5">
        <UsernameSearch
          busy={busy}
          provider={providerId}
          onProviderChange={setProviderId}
          validateUsername={activeProvider.validateUsername}
          onSearch={(u) => void search(u)}
        />
        {providerId === 'lichess' && (
          <div className="mt-4 flex flex-col gap-3 rounded-lg border border-line bg-elevated/40 p-3 sm:flex-row sm:items-center">
            {lichessUser ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-2 w-2 rounded-full bg-win" aria-hidden="true" />
                  <span className="font-medium">Connected to Lichess</span>
                  <span className="text-muted">({lichessUser})</span>
                </div>
                <button
                  type="button"
                  onClick={() => { clearAuth(); setLichessUser(null); setLichessToken(null) }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:border-loss/40 hover:bg-loss/10 hover:text-loss"
                >
                  <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void startAuth()}
                  className="inline-flex items-center gap-2 rounded-md bg-[#3a3f47] px-4 py-2 text-sm font-semibold text-fg shadow-sm ring-1 ring-line transition-colors hover:bg-[#434952] hover:ring-accent/40"
                >
                  <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14.5v-9l6 4.5-6 4.5z" />
                  </svg>
                  Connect Lichess
                  <span className="rounded bg-black/20 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">Optional</span>
                </button>
                <span className="text-xs text-muted">
                  Increase speed to 30 games/s for other players and 60 games/s for your own games (vs 20 games/s anonymous).
                  Authentication is completely optional.
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <main className="flex-1" aria-live="polite">
        {busy && (
          <LoadingState
            progress={state.progress}
            phase={state.phase}
            username={state.username}
            startedAt={state.startedAt}
            onCancel={cancel}
          />
        )}
        {state.phase === 'error' && state.error && <ErrorState error={state.error} onRetry={refresh} />}
        {state.phase === 'cancelled' && (
          <section role="status" className="rounded-xl border border-line bg-surface p-6">
            <h2 className="text-lg font-semibold">Search cancelled</h2>
            <p className="mt-1 text-muted">No results were kept. Search again whenever you like.</p>
          </section>
        )}
        {state.phase === 'complete' && state.result && (
          <Results key={state.result.completedAt} result={state.result} onRefresh={refresh} />
        )}
        {state.phase === 'idle' && (
          <p className="text-muted">
            Enter a public username on the selected platform. The site retrieves the account’s available games,
            identifies games played against titled opponents, and shows your wins, losses and draws with links back
            to each game.
          </p>
        )}
      </main>

      <footer className="mt-10 space-y-1.5 border-t border-line pt-5 text-xs text-muted">
        <p>
          <strong className="font-semibold text-fg">Privacy:</strong> no sign-in is required. Your username is sent to
          the selected chess platform to retrieve publicly available account and game data. Chess.com title lists are
          cached locally in your browser for up to six hours.
        </p>
        <p>
          <strong className="font-semibold text-fg">Titles:</strong> classification uses the title information currently
          provided by the selected platform. It does not establish that an opponent held the same title when an older
          game was played.
        </p>
        <p>An independent community project, not affiliated with, endorsed by, or sponsored by Lichess or Chess.com.</p>
      </footer>
    </div>
  )
}
