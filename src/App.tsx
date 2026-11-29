import { useState } from 'react'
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
  const activeProvider =
    provider ??
    (client ? createLichessProviderFromClient(client) : null) ??
    (providerId === 'chesscom'
      ? createChessComProvider(createDirectTransport())
      : createLichessProvider(createDirectTransport()))
  const { state, search, cancel, refresh } = useTitledGames(activeProvider)
  const busy = BUSY.has(state.phase)

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Chess <span className="text-accent">Title Tracker</span>
        </h1>
        <p className="mt-2 text-lg text-muted">Find your games against titled players on Lichess.</p>
      </header>

      <div className="mb-6 rounded-xl border border-line bg-surface p-4 sm:p-5">
        <UsernameSearch
          busy={busy}
          provider={providerId}
          onProviderChange={setProviderId}
          validateUsername={activeProvider.validateUsername}
          onSearch={(u) => void search(u)}
        />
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
            Enter a public Lichess username. The site fetches the account’s available games, keeps those played
            against opponents who hold a Lichess title, and shows your wins, losses and draws with links back to
            each game.
          </p>
        )}
      </main>

      <footer className="mt-10 space-y-1.5 border-t border-line pt-5 text-xs text-muted">
        <p>
          <strong className="font-semibold text-fg">Privacy:</strong> no sign-in and no Lichess token. The username
          you enter is sent to Lichess to fetch public account and game data. This site stores nothing.
        </p>
        <p>
          <strong className="font-semibold text-fg">Titles:</strong> classification uses the title metadata Lichess
          currently returns; it doesn’t prove the opponent held that title when the game was played.
        </p>
        <p>An independent community project, not affiliated with or endorsed by Lichess.</p>
      </footer>
    </div>
  )
}
