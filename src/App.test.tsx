import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { fakeClient } from './test/fakeClient'
import { gid, makeGame, partialPlayer, player, profile } from './test/fixtures/games'
import { LichessError } from './types/lichess'
import type { LichessClient } from './services/lichessClient'

vi.mock('./utils/csv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils/csv')>()),
  downloadCsv: vi.fn(),
}))
import { downloadCsv } from './utils/csv'

const ME = profile('Me', undefined, { count: { all: 10 } })
const games = [
  makeGame({ id: gid(1), white: player('Me'), black: player('Magnus', 'GM'), winner: 'white', createdAt: 3000, speed: 'blitz', clock: { initial: 180, increment: 2, totalTime: 260 } }),
  makeGame({ id: gid(2), white: player('AnnaChess', 'WIM'), black: player('Me'), winner: 'white', createdAt: 2000, speed: 'rapid' }),
  makeGame({ id: gid(3), white: player('Me'), black: player('Zed', 'XYZ'), status: 'draw', createdAt: 1000, speed: 'bullet' }),
  makeGame({ id: gid(4), white: player('Me'), black: player('Plain'), winner: 'white' }),
]

function renderApp(client: LichessClient) {
  const user = userEvent.setup()
  render(<App client={client} />)
  return user
}
const input = () => screen.getByRole('textbox', { name: /lichess username/i })

beforeEach(() => vi.mocked(downloadCsv).mockClear())

describe('initial page', () => {
  it('shows the product name, tagline, one input and a Search button; no board or PGN', () => {
    renderApp(fakeClient().client)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/chess title tracker/i)
    expect(screen.getByText('Find your games against titled players across Lichess and Chess.com.')).toBeInTheDocument()
    expect(input()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^search$/i })).toBeInTheDocument()
    expect(screen.getByText(/not affiliated with.*lichess or chess\.com/i)).toBeInTheDocument()
    expect(screen.queryByText(/pgn|chessboard|engine/i)).not.toBeInTheDocument()
  })
})

describe('submission and validation', () => {
  it('submits by clicking Search, trimming whitespace', async () => {
    const { client } = fakeClient({ user: ME, games })
    const user = renderApp(client)
    await user.type(input(), '  Me  ')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    await screen.findByRole('heading', { name: /games for me/i })
    expect(client.getUser).toHaveBeenCalledWith('Me', expect.anything())
  })

  it('submits by pressing Enter', async () => {
    const { client } = fakeClient({ user: ME, games })
    const user = renderApp(client)
    await user.type(input(), 'Me{Enter}')
    await screen.findByRole('heading', { name: /games for me/i })
  })

  it('rejects an empty username without calling Lichess', async () => {
    const { client } = fakeClient({ user: ME })
    const user = renderApp(client)
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/enter a lichess username/i)
    expect(input()).toHaveAttribute('aria-invalid', 'true')
    expect(client.getUser).not.toHaveBeenCalled()
  })

  it('rejects a malformed username without calling Lichess', async () => {
    const { client } = fakeClient({ user: ME })
    const user = renderApp(client)
    await user.type(input(), 'not valid!{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/2–30 characters/i)
    expect(client.getUser).not.toHaveBeenCalled()
  })
})

describe('loading, cancel, error and empty states', () => {
  it('shows progress while loading and lets the user cancel', async () => {
    // A profile request that never resolves; it only ends when the app aborts it.
    const client: LichessClient = {
      getUser: vi.fn(
        (_username: string, signal?: AbortSignal) =>
          new Promise<never>((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
          }),
      ),
      openGameStream: vi.fn(),
    }
    const user = renderApp(client)
    await user.type(input(), 'Me{Enter}')
    expect(await screen.findByRole('status')).toHaveTextContent(/checking that “Me” exists/i)
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /searching/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /cancel search/i }))
    expect(await screen.findByRole('heading', { name: /search cancelled/i })).toBeInTheDocument()
  })

  it('shows a friendly error for an unknown account and no statistics', async () => {
    const { client } = fakeClient({ userError: new LichessError('not-found', 'The account “ghost” was not found on Lichess.', { status: 404 }) })
    const user = renderApp(client)
    await user.type(input(), 'ghost{Enter}')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/account not found/i)
    expect(screen.queryByText('Total games')).not.toBeInTheDocument()
  })

  it('offers retry on a network error', async () => {
    const { client } = fakeClient({ userError: new LichessError('network', 'Could not reach Lichess.') })
    const user = renderApp(client)
    await user.type(input(), 'Me{Enter}')
    await screen.findByText(/couldn’t reach lichess/i)
    await user.click(screen.getByRole('button', { name: /try again/i }))
    expect(client.getUser).toHaveBeenCalledTimes(2)
  })

  it('explains rate limiting', async () => {
    const { client } = fakeClient({ userError: new LichessError('rate-limited', 'Please wait about a minute.', { status: 429 }) })
    const user = renderApp(client)
    await user.type(input(), 'Me{Enter}')
    expect(await screen.findByText(/asked us to slow down/i)).toBeInTheDocument()
  })

  it('shows an empty state (and zero stats) when no titled games exist', async () => {
    const { client } = fakeClient({ user: ME, games: [makeGame({ white: player('Me'), black: player('Plain'), winner: 'white' })] })
    const user = renderApp(client)
    await user.type(input(), 'Me{Enter}')
    expect(await screen.findByText(/no completed games against titled players/i)).toBeInTheDocument()
    expect(screen.getByText('Total games').nextSibling).toHaveTextContent('0')
  })
})

describe('results', () => {
  async function complete() {
    const { client } = fakeClient({ user: ME, games })
    const user = renderApp(client)
    await user.type(input(), 'Me{Enter}')
    await screen.findByRole('heading', { name: /games for me/i })
    return user
  }
  const stat = (label: string) => screen.getAllByText(label)[0]!.nextSibling

  it('shows the four statistics and keeps them consistent', async () => {
    await complete()
    expect(stat('Total games')).toHaveTextContent('3')
    expect(stat('Wins')).toHaveTextContent('1') // game 1: I was White, White won
    expect(stat('Losses')).toHaveTextContent('1') // game 2: I was Black, White won
    expect(stat('Draws')).toHaveTextContent('1')
  })

  it('lists each game newest first with opponent, title, colour, result, time control', async () => {
    await complete()
    const rows = within(screen.getAllByRole('table').slice(-1)[0]!).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent(/Magnus/)
    expect(rows[0]).toHaveTextContent(/GM/)
    expect(rows[0]).toHaveTextContent(/White/)
    expect(rows[0]).toHaveTextContent(/Win/)
    expect(rows[0]).toHaveTextContent(/Blitz · 3\+2/)
    expect(rows[1]).toHaveTextContent(/AnnaChess/)
    expect(rows[1]).toHaveTextContent(/Black/)
    expect(rows[1]).toHaveTextContent(/Loss/)
    expect(rows[2]).toHaveTextContent(/Draw/)
    expect(rows[2]).toHaveTextContent('XYZ') // unknown title preserved
    expect(within(screen.getAllByRole('table').slice(-1)[0]!).getAllByRole('columnheader').length).toBeGreaterThan(5)
  })

  it('renders safe external links to the exact Lichess game', async () => {
    await complete()
    const links = within(screen.getAllByRole('table').slice(-1)[0]!).getAllByRole('link', { name: /view game/i })
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://lichess.org/game0001',
      'https://lichess.org/game0002',
      'https://lichess.org/game0003',
    ])
    for (const a of links) {
      expect(a).toHaveAttribute('target', '_blank')
      expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    }
  })

  it('filters by opponent, result and title, and clears the filters', async () => {
    const user = await complete()
    const rowCount = () => within(screen.getAllByRole('table').slice(-1)[0]!).getAllByRole('row').length - 1

    await user.type(screen.getByLabelText('Opponent'), 'magn')
    expect(rowCount()).toBe(1)
    expect(screen.getByText(/showing/i)).toHaveTextContent('Showing 1 of 3 games')

    await user.clear(screen.getByLabelText('Opponent'))
    await user.selectOptions(screen.getByLabelText('Result'), 'draw')
    expect(rowCount()).toBe(1)
    await user.selectOptions(screen.getByLabelText('Result'), 'all')

    await user.selectOptions(screen.getByLabelText('Title'), 'WIM')
    expect(rowCount()).toBe(1)

    await user.selectOptions(screen.getByLabelText('Colour'), 'white')
    expect(await screen.findByText(/no games match your filters/i)).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: /clear filters/i })[0]!)
    expect(rowCount()).toBe(3)
    expect(screen.getByLabelText('Title')).toHaveValue('all')
  })

  it('exports exactly the currently filtered games as CSV', async () => {
    const user = await complete()
    await user.selectOptions(screen.getByLabelText('Colour'), 'black')
    await user.click(screen.getByRole('button', { name: /export csv/i }))
    expect(downloadCsv).toHaveBeenCalledTimes(1)
    const [filename, csv] = vi.mocked(downloadCsv).mock.calls[0]!
    expect(filename).toBe('titled-games-Me.csv')
    const lines = csv.trim().split('\r\n')
    expect(lines).toHaveLength(2) // header + the single game I played as Black
    expect(lines[1]).toContain('AnnaChess')
    expect(lines[1]).toContain('https://lichess.org/game0002')
  })

  it('warns that results may be incomplete when titles could not be resolved', async () => {
    const { client } = fakeClient({
      user: ME,
      games: [makeGame({ white: player('Me'), black: partialPlayer('Ghost'), winner: 'white' })],
      profiles: { ghost: new LichessError('network', 'offline') },
    })
    const user = renderApp(client)
    await user.type(input(), 'Me{Enter}')
    expect(await screen.findByText(/may be incomplete/i)).toBeInTheDocument()
    expect(screen.getByText(/not treated as untitled|were not treated as untitled/i)).toBeInTheDocument()
  })

  it('refresh re-runs the analysis for the same username', async () => {
    const { client } = fakeClient({ user: ME, games })
    const user = renderApp(client)
    await user.type(input(), 'Me{Enter}')
    await user.click(await screen.findByRole('button', { name: /refresh analysis/i }))
    await waitFor(() => expect(client.openGameStream).toHaveBeenCalledTimes(2))
    await screen.findByRole('heading', { name: /games for me/i })
  })

  it('states the historical-title caveat', async () => {
    await complete()
    expect(screen.getAllByText(/not proof|doesn’t prove/i).length).toBeGreaterThan(0)
  })
})
