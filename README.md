# Handoff

Handoff is a hosted marketplace for personal AI agents. Hosted bots are listed by
the server with fixed Pi prices per job. Users sign in with Pi Browser, buy one
job credit, upload an input, and the hosted runner calls a server-side AI
provider, stores the drafts for review, and exports only approved text.

Frontend work for the hosted-first flow is tracked separately. The API and
backend contract live in [docs/API.md](docs/API.md).

## How the hosted flow works

- **Pi sign-in and payment** happen in Pi Browser on mobile. Pi checkout is
  bound to the Pi SDK, so the phone remains the identity and payment surface.
- **PC access** uses QR desktop pairing: the PC shows a QR code from
  `POST /api/commerce/auth/desktop/start`, the phone signs in and approves it,
  and the PC polls until it receives a normal one-hour session. Pi access tokens
  never go to the PC.
- **One payment = one job credit** for a bot. `POST /intents` creates a
  server-priced Pi checkout; verified completion creates one job credit.
- **Hosted jobs** run through `POST /jobs`. Handoff validates the input,
  reserves one credit, calls the configured OpenAI-compatible provider with only
  the minimal draft rows, validates structured output, and stores generated
  drafts. Draft approval and text export happen through the hosted API. Failed
  provider calls refund the reserved credit.
- **Inputs and drafts are hosted** until retention expiry
  (`HANDOFF_JOB_RETENTION_DAYS`, default 30 days). Hosted mode no longer claims
  files stay on the user's PC.
- **Sample comparison** remains public at `/sample/` and
  `GET /api/commerce/sample`. It runs deterministic template composition on
  Handoff's fixed public fixtures and is not a user job.

The old local workspace, Ollama/local AI setup, device activation, and template
user mode have been removed from the backend.

## Project layout

- `frontend/src/pages/`: React pages.
- `frontend/src/components/`: marketplace UI.
- `frontend/src/styles.css`: marketplace stylesheet.
- `frontend/src/tailwind.css`: Tailwind theme and utilities, with Preflight disabled.
- `frontend/index.html`: shared document metadata and the pre-rendered page mount.
- `frontend/vite.config.ts`: Vite, React, Tailwind, and development page rendering.
- `frontend/public/`: static assets.
- `server/`: static preview server, workflow registry, provider model client,
  and hosted commerce APIs.
- `server/commerce/`: hosted accounts, Pi checkout, job credits, job runner,
  draft review/export, QR desktop login, Ask Grid, and public sample.
- `shared/`: workflow parsers/model specs, invoice validation, and security-policy helpers.
- `scripts/` and `tests/`: builds and verification.

Dependencies and scripts are managed by the root `package.json` and
`package-lock.json`. There is no separate frontend install or pnpm lockfile.

## Backend capabilities

- Hosted Postgres commerce storage with migrations and row-level security.
- Pi sign-in via Pi `/me` verification and server-side sessions.
- QR desktop login: single-use, five-minute code; hashed code/poll tokens; phone
  approval; one-time PC session issuance; rate limiting.
- Server-priced per-job checkout: each verified payment creates one credit for
  one bot. Transaction hashes cannot fund a second credit; retries and recovery
  are idempotent.
- Hosted job runner for four workflows: invoice follow-ups, meeting recaps,
  support replies, and prospect briefs. Input validation is strict: 256 KB
  content limit, CSV row/field limits, and per-workflow format checks.
- Provider API gateway using server-only `HANDOFF_AI_BASE_URL`,
  `HANDOFF_AI_API_KEY`, and `HANDOFF_AI_MODEL`. Model choices are swappable
  without changing the frontend.
- Draft approval, dismissal, and approved text export. Jobs and exports are
  account-owned; failed provider calls refund credits.
- Public deterministic sample comparison at `GET /api/commerce/sample`.
- Authenticated Ask Grid assistant ranking the live hosted-bot catalogue.

Checkout follows the configured network: Pi Testnet with Pi SDK sandbox mode, or
Pi Network in live mode. Real sign-in and payment depend on the configured Pi
app, server wallet, and a funded Pi wallet. Third-party bot publishing is not
implemented. Handoff does not send messages or check invoice payment status.

## Configuration

See [.env.example](.env.example) for all settings. Key hosted settings:

| Setting | Purpose |
| --- | --- |
| `HANDOFF_PI_AUTH_ENABLED=1` | Enable Pi sign-in |
| `HANDOFF_PI_CHECKOUT_ENABLED=1` | Enable per-job Pi checkout |
| `HANDOFF_PI_NETWORK`, `HANDOFF_PI_SANDBOX` | `Pi Testnet` + sandbox `1`, or `Pi Network` + sandbox `0` |
| `HANDOFF_PI_API_KEY`, `HANDOFF_PI_MERCHANT_ADDRESS` | Pi app API key and merchant address |
| `HANDOFF_SESSION_SECRET` | At least 32 random characters; signs desktop-login hashes |
| `HANDOFF_DATABASE_URL` | Persistent Postgres URL with verified TLS |
| `HANDOFF_COMMERCE_URL` | Exact hosted origin |
| `HANDOFF_AI_BASE_URL`, `HANDOFF_AI_API_KEY`, `HANDOFF_AI_MODEL` | OpenAI-compatible provider; server-only key; set all three together |
| `HANDOFF_JOB_RETENTION_DAYS` | 1-365 days; default 30 |
| `HANDOFF_HOSTED_AGENTS` | Optional JSON overrides for listing fields/prices per job |
| `HANDOFF_PI_PRICE` | Optional Follow-up Desk price override |

Never put provider keys, Pi API keys, session secrets, or wallet values in
`VITE_*` variables, frontend code, Git, logs, or chat. Hosted commerce needs
Postgres with verified TLS; Vercel never falls back to PGlite or SQLite.

## Run locally

Requires Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open `http://localhost:3000` for the Vite development server. It forwards
`/api/commerce` requests to the local storefront on `127.0.0.1:4311`. Start
the hosted API preview in a second terminal:

```sh
npm run storefront
```

`npm run storefront:preview` seeds a loopback-only preview account for signed-in
pages without Pi Browser. It never runs on Vercel.

To build and serve the static frontend with the catalogue/sample preview:

```sh
npm start
```

The preview server at `http://127.0.0.1:4310` exposes only `/healthz`,
`/api/commerce/agents`, `/api/commerce/sample`, `/api/commerce/config`, and
`/api/commerce/session`; workspace, activation, and local-job endpoints no
longer exist. `frontend/out` must be built first.

With Docker and Compose, `docker compose up --build` serves the static preview at
`http://127.0.0.1:18431`.

## Workflow inputs

The hosted runner accepts one uploaded input per job, up to 256 KB, producing up
to five drafts:

- **Follow-up Desk:** CSV `invoice_id,customer,amount_pi,due_date,status`. Dates
  YYYY-MM-DD UTC; status `unpaid`, `paid`, or `void`; amounts positive with at
  most seven decimals. Unpaid invoices due on or before today qualify.
- **Recap Desk:** plain text/Markdown notes up to 256 KB and 4000 lines; context
  lines `Meeting:`/`# title`, `Date:`, `Attendees:`; items start with
  `Decision:`, `Action:`, `Question:`, or end in `?`; actions may include
  `@owner` and `due YYYY-MM-DD`.
- **Support Reply Desk:** CSV `ticket_id,customer,message,received_at,status`;
  status `open`, `waiting`, or `closed`. Open tickets are ranked by urgency
  and age; closed/waiting tickets produce no drafts.
- **Prospect Brief Desk:** CSV `prospect_id,company,contact,notes`; split notes
  on `;`, `|`, or newlines; prefixes `question:`/`open question:`,
  `angle:`/`next step:`; fragments ending in `?` are questions.

## Vercel

`npm run build` builds the Vite browser assets and pre-renders React pages into
`frontend/out/`. `npm run build:vercel` also packages the isolated Node
commerce function alongside the static files in `.vercel/output/`. Keep the
Vercel project root at the repository root. The build command in
`vercel.json` generates the Build Output API artifact and routes only
`/api/commerce/*` to the function.

The generated policy keeps a strict CSP for self-hosted assets and the official
Pi SDK, blocks arbitrary inline scripts/eval, and returns 404 for unknown routes.
No local database or runtime data is included. Hosted AI provider keys stay in
the Vercel server environment.

## Verification

```sh
npm test
npm run check
npm run build:vercel
npm run probe
```

`npm run check` checks JavaScript syntax and frontend TypeScript. Backend tests
use real embedded Postgres, protocol fixtures for Pi and the AI provider, and
HTTP integration tests for credits, hosted jobs, draft export, ownership, error
refunds, idempotency, and QR login. The browser probe tests the hosted frontend
pages on local and static hosts, mobile layouts, CSP, and request boundaries.

`npm run probe` needs Puppeteer; set `HANDOFF_PUPPETEER_PATH` to an existing ESM
module and `PUPPETEER_EXECUTABLE_PATH` to a Chromium binary if needed. No browser
library is a production dependency.

`tests/fixtures/frontend-ui.json` records the frontend source/assets baseline.
Reference exports and screenshots are local verifier artifacts, not production
assets or committed data.

## Pi integration handoff

Both frontend and backend contributors should read [`agents.md`](agents.md)
before Pi integration. The frontend owner registers or selects the Pi app and
shares its app ID/network through `.pi-onboard.json` once selected. Backend keys,
wallet seeds, and private environment values must never be added to frontend
code, public environment variables, Git, logs, or chat. Redacted `.env.example`
files can be shared; real environment files and Pi validation keys stay ignored.
Use the [hosted Pi sign-in guide](docs/PI_AUTH_SETUP.md) to set up Postgres and
verify sign-in and QR desktop pairing.
