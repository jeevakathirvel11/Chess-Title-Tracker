import { Search } from 'lucide-react'
import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import type { ProviderId } from '../services/providers/types'

interface Props {
  busy: boolean
  provider: ProviderId
  onProviderChange: (provider: ProviderId) => void
  validateUsername: (input: string) => string | null
  onSearch: (username: string) => void
  defaultValue?: string
}
export function UsernameSearch({ busy, provider, onProviderChange, validateUsername, onSearch, defaultValue = '' }: Props) {
  const [value, setValue] = useState(defaultValue)
  const [error, setError] = useState<string | null>(null)
  const inputId = useId()
  const errorId = useId()
  const providerId = useId()

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const problem = validateUsername(value)
    setError(problem)
    if (problem) return
    onSearch(value.trim())
  }

  const label = provider === 'chesscom' ? 'Chess.com username' : 'Lichess username'
  const placeholder = provider === 'chesscom' ? 'e.g. Hikaru' : 'e.g. DrNykterstein'

  return (
    <form onSubmit={handleSubmit} noValidate className="w-full">
      <div className="mb-2 flex items-center gap-2">
        <label htmlFor={providerId} className="text-sm font-medium text-muted">Platform</label>
        <select
          id={providerId}
          value={provider}
          onChange={(e) => onProviderChange(e.target.value as ProviderId)}
          disabled={busy}
          className="rounded-lg border border-line bg-elevated px-3 py-1.5 text-sm text-fg"
        >
          <option value="lichess">Lichess</option>
          <option value="chesscom">Chess.com</option>
        </select>
      </div>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-muted">
        {label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={inputId}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={busy}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-w-0 flex-1 rounded-lg border border-line bg-elevated px-4 py-3 text-base text-fg placeholder:text-muted/70 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-6 py-3 font-semibold text-bg transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Search aria-hidden="true" className="size-4" />
          {busy ? 'Searching…' : 'Search'}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-2 text-sm text-loss">
          {error}
        </p>
      )}
    </form>
  )
}
