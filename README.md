# Chess Title Tracker

Find your games against titled players on Lichess. Enter a public Lichess username and get every available game played against an opponent who holds a Lichess title, with wins/losses/draws from that player's perspective and a link back to each game on Lichess.

> An independent community project. **Not affiliated with or endorsed by Lichess.**

This is a game finder and a small results dashboard, **not** a chess analysis tool. By design there is no board, no PGN/move viewer, no engine analysis, no login/OAuth/token and no database.

## Features

- Username input (Enter submits), validation, friendly errors for unknown/closed accounts
- Streams the full game export (no fixed cap), with live progress, an estimate from the account's game count, cancel, and retry
- Four headline stats: total, wins, losses, draws (`total === wins + losses + draws` always)
- Responsive game list: desktop table, mobile cards. Date (locale), opponent, title badge, colour, result, speed/time control, "View game" (`target="_blank" rel="noopener noreferrer"`)
- Filters: opponent text, title, result, colour, speed, clear-all
- CSV export of the *currently filtered* list (RFC 4180 quoting + spreadsheet formula-injection hardening)
- Refresh analysis; honest "incomplete results" warnings; dark theme with green accent

## Stack

Node.js (Active LTS: **26**, see `.nvmrc`) · npm · React 19 · TypeScript · Vite · Tailwind CSS v4 (`@tailwindcss/vite`) · lucide-react · Vitest + React Testing Library + jest-dom + user-event + jsdom · oxlint · optional Cloudflare Worker (TypeScript, Wrangler) in `worker/`.

Playwright was intentionally **not** added (optional in the spec; browser downloads weren't possible in the build environment).

## Local development

```bash
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` / `preview` | Dev server / serve the production build |
| `npm test` / `test:watch` | Run the unit, component and Worker tests |
| `npm run lint` | oxlint |
| `npm run typecheck` | `tsc -b` |
| `npm run build` | Typecheck + production build to `dist/` |
| `npm run check` | lint + typecheck + test + build |
| `npm run smoke:lichess [-- user]` | **Live** check of the real Lichess API (run on your machine) |

### Environment

| Variable | Purpose |
|---|---|
| `VITE_LICHESS_API_BASE` | Optional. Worker URL to route API calls through. Empty/unset = call `https://lichess.org` directly. Public value, not a secret. |
| `VITE_BASE` | Set by CI to the Pages base path. Defaults to `/`. Never hardcoded. |

## API architecture and decisions

Checked against the official OpenAPI spec (`lichess-org/api`) and server source (`lichess-org/lila`) in Nov 2026.

- `GET /api/user/{username}`: validates the account; `count.all` gives a progress estimate.
- `GET /api/games/user/{username}?moves=false&tags=false`, `Accept: application/x-ndjson`: **NDJSON**, newest first, parsed incrementally (handles chunk boundaries, CRLF, blank/malformed lines, missing final newline). No `max`, so all games are fetched. Moves/PGN are never requested or stored.
- **Throughput:** Lichess throttles anonymous exports to ~20 games/second. A 6,000-game account takes about five minutes. The UI says so.
- **Direct vs Worker:** both official endpoints document `Access-Control-Allow-Origin: *`, so the **default is direct browser → Lichess** (simplest; rate limits are per visitor). Lichess also says requests *must* carry an identifying `User-Agent`, which browsers can't set, so a **narrow optional Worker** is included. Use it by deploying it and setting `VITE_LICHESS_API_BASE`. Trade-off: all visitors then share the Worker's egress, which may share rate limits.
- **Not verified live.** The build environment could not reach `lichess.org`. Everything was built against the official schemas and tested with mocks plus a local streaming HTTP server. **Run `npm run smoke:lichess` once** to confirm CORS, NDJSON and title fields from a machine with access. If it reports a CORS failure, deploy the Worker.

### Title detection

- Titles come **inline** in the export (`players.*.user.title`); per the official schema the field "only appears if the user is a titled player or a bot", so absent = untitled for a well-formed user.
- **Fallback lookup:** the public user endpoint is called only when an opponent's metadata is *incomplete* (user object with no `name`). Looking up every untitled opponent would mean thousands of requests per search, against Lichess's "one request at a time" rule. Lookups are strictly sequential, cached per analysis, and on HTTP 429 wait `Retry-After` (default 60 s, max 120 s), retry at most twice, then stop sending requests.
- Lookup failures are reported as **unresolved**, never silently treated as untitled; those games are excluded and a warning is shown.
- Any non-empty title is kept as returned (unknown future codes preserved).
- **`BOT` is excluded.** The official schema lists `BOT` in the title enum for bot accounts. It isn't a chess title, so bot opponents aren't "titled players" here. The count is tracked in diagnostics. This is a product decision; change `isTitledPlayer` in `src/domain/title.ts` to include them.
- Titles are current Lichess metadata, not proof of the title held on the game date. This is stated in the UI.

### Result classification

From the searched player's side (case-insensitive username match; ambiguous records are skipped, not guessed). Verified against the official `GameStatusName` enum and lila's `Finisher`/`Drawer`:

| Outcome | Rule |
|---|---|
| Win / Loss | `winner` present with `mate`, `resign`, `timeout`, `outoftime`, `cheat`, `variantEnd` or `stalemate` (Antichess awards stalemate to the stalemated side) |
| Draw | no `winner` with `draw`, `stalemate`, `insufficientMaterialClaim`, **or `outoftime`** (lila records a flag-fall against insufficient material as `outoftime` with no winner) |
| Excluded | `aborted`, `noStart` (even with a winner), `created`, `started`, `unknownFinish`, unknown statuses, contradictory records |

A missing `winner` is never assumed to be a draw. Excluded games vs titled players are shown separately and not counted.

## Deploy the site to GitHub Pages

1. Create an empty GitHub repository (any name).
2. Push:
   ```bash
   git init -b main        # skip if already a repo
   git add -A
   git commit -m "Initial commit"
   git remote add origin https://github.com/<owner>/<repo>.git
   git push -u origin main
   ```
3. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. The workflow (`.github/workflows/deploy.yml`) runs install, lint, typecheck, tests, build, then deploys only if all pass. It sets the Vite base path from the actual repository name.
5. The site URL is `https://<owner>.github.io/<repo>/` (it depends on your owner and repository name).

Actions are pinned to full commit SHAs (verified with `git ls-remote`): checkout v7.0.1, setup-node v7.1.0, configure-pages v6.0.0, upload-pages-artifact v5.0.0, deploy-pages v5.0.1. CI uses Node 26.

## Optional: Cloudflare Worker relay

Only needed if direct browser access fails the smoke test, or you want an app-identifying `User-Agent`. Details in `worker/`:

- Read-only; `GET` + `OPTIONS` only; routes `/api/user/:name`, `/api/games/user/:name`, `/health`
- Username validated; query parameters allow-listed and value-checked; one fixed upstream host; redirects refused; cookies/secrets never forwarded
- CORS only for exact origins in `ALLOWED_ORIGINS` (wildcards ignored); preflight handled
- Streams the NDJSON body through unbuffered; honest `User-Agent`
- Per-client rate limit via Workers' Rate Limiting binding (120 req/60 s, edit in `wrangler.jsonc`)

```bash
cd worker
npm install
# 1. Edit wrangler.jsonc: replace YOUR-GITHUB-USERNAME in ALLOWED_ORIGINS (origin = https://<owner>.github.io, no repo path); optionally set PROJECT_URL
npx wrangler login                      # authenticate (or set CLOUDFLARE_API_TOKEN in your shell, never in git)
npx wrangler dev                        # local test on http://localhost:8787
npx wrangler deploy                     # publishes; prints the https://….workers.dev URL
curl https://<your-worker>.workers.dev/health   # smoke test → {"ok":true,...}
```

Then set a **repository variable** (Settings → Secrets and variables → Actions → Variables) `LICHESS_API_BASE` = your Worker URL and re-run the workflow. (For local dev set `VITE_LICHESS_API_BASE` in `.env.local`.) The Worker URL is public, which is why it's locked to two routes, exact origins and a rate limit, so it can't become an open proxy.

## Privacy

No sign-in and no Lichess token. The username you enter is sent to Lichess (directly, or via your Worker) to fetch public account and game data. This project stores nothing server-side and has no database or analytics.

## Known limitations

- Very large histories are slow because Lichess throttles the export (~20 games/s anonymous).
- Closed accounts can't be searched; opponents whose accounts were closed may be "unresolved" only if their metadata was incomplete.
- Title classification is current metadata, not historical.
- Live Lichess behaviour (CORS, streaming, header requirements) must be confirmed with `npm run smoke:lichess`.
- Worker rate-limit counters are per Cloudflare location, so they are approximate.
