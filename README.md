# Handoff

Handoff is a marketplace for personal AI agents that run locally. The public
storefront is a sample preview. Follow-up Desk keeps invoice work on your machine.

The Vite/React/TypeScript/Tailwind marketplace lives in `frontend/`. It displays labelled sample
agent listings with search, category/pricing filters, sorting, saved views, and
agent details. Navigation, additional metadata filters, publishing, accounts,
checkout, and agent launches are preview-only until backend integration is ready.

Follow-up Desk turns a Pi invoice register into a source-linked follow-up queue.
Its local API supports scoped grants, drafting, review, and approved exports.
See the [API contract](docs/API.md) for the separate workspace and marketplace
origins and how to call them. The marketplace still shows sample data.

## Project layout

- `frontend/src/pages/`: React pages.
- `frontend/src/components/`: marketplace UI.
- `frontend/src/styles.css`: marketplace stylesheet.
- `frontend/src/tailwind.css`: Tailwind theme and utilities, with Preflight disabled
  to preserve existing element defaults and styling.
- `frontend/index.html`: shared document metadata and the pre-rendered page mount.
- `frontend/vite.config.ts`: Vite, React, Tailwind, and development page rendering.
- `frontend/public/`: static assets.
- `server/`: local workspace and hosted commerce APIs.
- `shared/`: invoice validation and frontend security-policy helpers.
- `scripts/` and `tests/`: builds and verification.

Dependencies and scripts are managed by the root `package.json` and
`package-lock.json`. There is no separate frontend install or pnpm lockfile.

## Backend capabilities

- CSV import with strict validation and exact Pi amounts.
- Hash-bound, expiring permission grants with immediate revocation.
- Deterministic overdue detection and explicitly labelled template drafts.
- Optional local-model drafting through a loopback or Docker Model Runner API.
- Draft approval, dismissal, approved text exports, and local activity history.
- Persistence across restarts without replaying interrupted runs.
- Hosted Pi sign-in, server-verified Testnet checkout, and signed device
  activation, disabled until configured. The hosted service uses Postgres.

The purchase flow is tested with Pi protocol fixtures. Real Pi sign-in and a
Testnet payment still need platform verification. Mainnet checkout, third-party
publishing, and SoloHost distribution are unavailable. Handoff does not send
messages or check invoice payment status, and there is no cloud-model fallback.

## Run locally

Requires Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open `http://localhost:3000` for the frontend development server with hot reload.
It forwards `/api/commerce` requests to the local storefront on `127.0.0.1:4311`.
For Pi sign-in development, run `npm run storefront` in a second terminal.
The landing page is at `/`, the agent catalogue is at `/agents/`, and wallet
connection is at `/auth/`. An approved browser wallet connection opens `/agents/`.

To build the frontend and serve the exported marketplace with the existing local
backend on the same origin:

```sh
npm start
```

`npm start` builds first, then opens the loopback-only Express server at
`http://127.0.0.1:4310`. `npm run dev:server` watches backend changes and serves the
last frontend build; run `npm run build` first if no export exists. The marketplace
remains a sample preview in either mode and does not import invoices or start runs.

`npm run storefront` serves the commerce API at `http://127.0.0.1:4311`. A frontend
build is only needed if you want to open the marketplace on that port instead of
through Vite. Pi sign-in is disabled by default. For a local Pi Sandbox test, use a
Staging app and set `HANDOFF_PI_AUTH_ENABLED=1`, `HANDOFF_PI_NETWORK=Pi Testnet`,
`HANDOFF_PI_SANDBOX=1`, and a local `HANDOFF_SESSION_SECRET` of at least 32 characters
in `.env`. Keep `HANDOFF_COMMERCE_URL` at its local default and leave external
database URLs unset to use the separate PGlite store. The storefront does not
expose workspace routes.

With Docker and Compose, `docker compose up --build` serves the local workspace
API and sample marketplace at `http://127.0.0.1:18431`. Its named data volume
survives `docker compose down`. On Docker Desktop with Model Runner enabled, use
`docker compose -f compose.yaml -f compose.model.yaml up --build` to include
SmolLM2. The first launch downloads the model and uses the same data volume.

Run `npm run probe:desktop` with a local Docker engine and a current Docker
Compose. It builds a disposable workspace on a free loopback port, checks that
only an approved synthetic draft can be exported, and replaces the container
to check that the named volume kept the records. It removes the test resources
afterward. The check parses the Model Runner config without running inference.

### Backend invoice format

```csv
invoice_id,customer,amount_pi,due_date,status
INV-101,Studio North,12.5,2026-11-20,unpaid
INV-102,Amara,8,2026-11-28,paid
```

Dates use YYYY-MM-DD in UTC. Status is `unpaid`, `paid`, or `void`. Amounts have
at most seven decimal places. Registers are limited to 256 KB and 500 invoices.
Selected registers must not contain overlapping invoice IDs.

Use the `HANDOFF_*` settings in `.env.example`. Existing `RELAY_*` settings are
still read when the corresponding `HANDOFF_*` setting is absent. New workspace
installs use `data/handoff.db`. If that file is absent, an existing `data/relay.db`
is reused. The local database is not encrypted. Use operating-system access
controls and disk encryption. The runtime is for one operator, not a shared host.

## Local AI

Set `HANDOFF_MODEL_URL` to a local OpenAI-compatible endpoint that supports JSON
Schema output and `HANDOFF_MODEL_NAME` to its model ID. Restart the backend and
check `/api/model` before choosing `local-model`. Handoff sends only batch row
numbers and days overdue to the model. It validates the follow-up questions and
inserts invoice IDs, customer names, due dates, and amounts from the register.
Only loopback and Docker Model Runner endpoints are accepted.

A missing or failed model does not turn into a cloud or template run. Templates
are a separate, explicit drafting method. The sample marketplace does not test
inference or verify that the desktop package is installed.

## Vercel

`npm run build` builds the Vite browser assets and pre-renders the React pages
into `frontend/out/`. `npm run build:vercel` also packages the isolated Node
commerce function alongside the static files in `.vercel/output/`. Keep the
Vercel project root at the repository root. The build command in `vercel.json`
generates the Build Output API artifact and routes only `/api/commerce/*` to the
function.
The generated deployment configuration includes a strict content policy for
self-hosted assets and the official Pi SDK, and returns 404 for unknown routes.
Arbitrary inline scripts and eval remain blocked. No documents, database, or
runtime data are included. Vercel never receives the local SQLite
workspace or the development PGlite store. Hosted commerce needs a persistent
Postgres URL with TLS verification.
The Vercel project follows `main`. Unknown routes return 404 rather than serving
the marketplace as a workspace API response. Generated build output is ignored
by Git. The build-only renderer in `frontend/.ssr/` is neither deployed nor served
by Express. Pre-rendering preserves the original initial HTML and the website's
appearance when JavaScript is disabled. Native page links and in-memory state
behavior are unchanged. Analytics and remote-avatar requests are not included.
Agent avatars are generated locally from their listing titles using [DiceBear](https://www.dicebear.com/)
and the [Bottts style by Pablo Stanley](https://bottts.com/). See the
[avatar license notice](frontend/public/dicebear-license.txt).

## Pi integration handoff

Both frontend and backend contributors should read [`agents.md`](agents.md)
before Pi integration. The frontend owner registers or selects the Pi app and
shares its app ID/network through `.pi-onboard.json` once selected. Backend keys,
wallet seeds, and private environment values must never be added to frontend
code, public environment variables, Git, logs, or chat. Redacted `.env.example`
files can be shared; real environment files and Pi validation keys stay ignored.
Use the [hosted Pi sign-in guide](docs/PI_AUTH_SETUP.md) to set up Postgres and
verify sign-in without enabling checkout or activation.

See `.env.example` for the server settings. `HANDOFF_PI_AUTH_ENABLED`,
`HANDOFF_PI_CHECKOUT_ENABLED`, and `HANDOFF_DEVICE_ACTIVATION_ENABLED` are off by
default. Set `HANDOFF_DATABASE_URL` or a managed `DATABASE_URL`/`POSTGRES_URL`
before enabling hosted sign-in. Testnet checkout also needs a Staging app
wallet, its public merchant address, the server API key, and an explicit price.
For signed activation, give the workspace only the exact commerce origin,
entitlement public key, and matching key ID. The signing key stays on the
commerce service.

## Verification

```sh
npm test
npm run check
npm run build:vercel
npm run probe
```

`npm run check` checks JavaScript syntax and runs the frontend TypeScript checker.
Backend tests use real SQLite, embedded Postgres, and HTTP fixtures. The commerce
artifact test loads the bundled function independently and checks the route,
default-off flags, and workspace isolation.
The browser probe tests the exported marketplace on both the local backend host
and a static host, including mobile layouts, filtering, sorting, saved views,
details, privacy links, CSP, and the absence of backend/third-party requests.

`tests/fixtures/frontend-ui.json` records the current UI source, stylesheet,
assets, and React/icon-library versions. If a saved framework-migration reference
is available, `npm run parity` compares the pre-migration export with the current
build; subsequent design changes are expected to differ. The comparison covers
93 screenshots and UI-state
snapshots, including eight viewport widths, native dialogs and focus, filters,
sorting, saved views, theme/navigation controls, browser history, document
metadata, public route responses, and JavaScript-disabled rendering. Pixel
comparison has zero tolerance; Chromium's first-capture compositor warm-up is
applied equally to the reference and candidate.

Reference exports and screenshots are local verifier artifacts, not production
assets or committed data. `HANDOFF_UI_BASELINE` can point to a saved reference
directory; otherwise the verifier reads the ignored
`probe-shots/migration-baseline.json` produced during the migration.

Install Puppeteer on the verifier or set `HANDOFF_PUPPETEER_PATH` to an existing ESM
module, and set
`PUPPETEER_EXECUTABLE_PATH` to the Chromium binary if needed. Screenshots are
written to ignored `probe-shots/`. No browser library is a production dependency.

GitHub Actions runs the syntax/type checks, SQLite/HTTP tests, marketplace build,
and real-browser probe on Node.js 24 for pushes to `main` and pull requests. After
deploying the new frontend, verify the deployed preview as well as the local build:

```sh
HANDOFF_PREVIEW_URL=https://your-preview.example npm run probe
```
