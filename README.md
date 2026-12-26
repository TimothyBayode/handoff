# Handoff

Handoff is a marketplace for personal AI agents. Hosted bots are listed by the
server with fixed Pi prices, and their work runs locally on the user's machine
through the workspace API.

The Vite/React/TypeScript/Tailwind marketplace lives in `frontend/`. It renders
the hosted bots from `GET /api/commerce/agents`, with search, category/pricing
filters, sorting, saved views, details, Pi sign-in, and a server-priced hire
flow. Activity, Transactions, and the signed-in Ask Grid assistant read the
account's live hires, checkouts, devices, and hosted bot catalogue. My Hires and
hire detail pages read the signed-in account's entitlements, pending checkouts,
paired devices, and completed-work deliverables. A validated purchase records a
first completed-work version; the hire detail page lets the account reuse the
shared sample brief or request a revision note for that hire, keeping version
history.

Four hosted agents are built in: Follow-up Desk (1.25 Pi), Recap Desk (0.75 Pi),
Support Reply Desk (1 Pi), and Prospect Brief Desk (1.5 Pi). Each turns a local
source file into a source-linked review queue with its own scoped tools and
approved text export. The hosted service never receives those source files or
drafts.

For a midpoint comparison, the marketplace also serves `/sample/` and
`GET /api/commerce/sample`. Each hosted bot runs the same fixed public shared
studio sample brief on Handoff's server, showing the server-priced Pi cost,
measured server processing time for that sample run, and a three-check rubric
for coverage, source grounding, and output shape. That public sample uses only
Handoff's own fixed fixtures and deterministic template composition; it is not
a local workspace run and never receives user files, inputs, or drafts. See the
[API contract](docs/API.md) for the separate workspace and marketplace origins
and how to call them.

## Project layout

- `frontend/src/pages/`: React pages.
- `frontend/src/components/`: marketplace UI.
- `frontend/src/styles.css`: marketplace stylesheet.
- `frontend/src/tailwind.css`: Tailwind theme and utilities, with Preflight disabled
  to preserve existing element defaults and styling.
- `frontend/index.html`: shared document metadata and the pre-rendered page mount.
- `frontend/vite.config.ts`: Vite, React, Tailwind, and development page rendering.
- `frontend/public/`: static assets.
- `server/`: local workspace, workflow registry, and hosted commerce APIs.
- `shared/`: workflow parsers/model specs, invoice validation, and security-policy helpers.
- `scripts/` and `tests/`: builds and verification.

Dependencies and scripts are managed by the root `package.json` and
`package-lock.json`. There is no separate frontend install or pnpm lockfile.

## Backend capabilities

- CSV and meeting-note import with strict per-workflow validation and exact Pi amounts.
- Hash-bound, expiring permission grants scoped to one agent and its tools, with immediate revocation.
- Deterministic template drafts for Follow-up Desk, Recap Desk, Support Reply Desk,
  and Prospect Brief Desk.
- Optional local-model drafting through a loopback or Docker Model Runner API.
- Draft approval, dismissal, approved text exports, and local activity history.
- Persistence across restarts without replaying interrupted runs.
- Authenticated Ask Grid assistant that ranks the live hosted-bot catalogue by
  keyword, Pi budget, or a named two-agent comparison.
- Hosted Pi sign-in, server-priced bot checkout, and signed per-bot device
  activation, disabled until configured. The hosted service uses Postgres.

Checkout follows the configured network: Pi Testnet with Pi SDK sandbox mode, or
Pi Network in live mode. The purchase and activation flows are covered by Pi
protocol-fixture tests. Real sign-in and payment depend on the configured Pi app,
server wallet, and a funded Pi wallet; end-to-end Mainnet settlement has not yet
been verified in production. Third-party bot publishing and SoloHost
distribution are unavailable. Handoff does not send messages, check invoice
payment status, or use a cloud-model fallback.

## Run locally

Requires Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open `http://localhost:3000` for the frontend development server with hot reload.
It forwards `/api/commerce` requests to the local storefront on `127.0.0.1:4311`.
For hosted bot listings, checkout, and Pi sign-in development, run
`npm run storefront` in a second terminal.
The landing page is at `/`, the agent catalogue is at `/agents/`, the shared
sample comparison is at `/sample/`, and wallet connection is at `/auth/`. An
approved browser wallet connection opens `/agents/`.

To build the frontend and serve the exported marketplace with the existing local
backend on the same origin:

```sh
npm start
```

`npm start` builds first, then opens the loopback-only Express server at
`http://127.0.0.1:4310`. `npm run dev:server` watches backend changes and serves the
last frontend build; run `npm run build` first if no export exists. That server
exposes the local workspace API for all four workflows, serves the local
workspace UI at `http://127.0.0.1:4310/workspace/`, serves the built-in bot
catalogue and public shared sample comparison read-only at
`/api/commerce/agents` and `/api/commerce/sample`, and hosts the static
marketplace. It does not mount hosted accounts, checkout, or the hosted
activation service; use the storefront or Vercel for Pi sign-in, purchases, and
pairing codes.

### Local workspace UI

Open `http://127.0.0.1:4310/workspace/` after `npm start`. The page is served only
by the local runtime and is excluded from the hosted Vercel build. It lets one
operator on this computer:

1. choose one of the four hosted bots;
2. upload or paste an input (up to 256 KB) and save it to the local SQLite database;
3. create a 1-7 day permission for one to three imports, with up to 50 runs and
   one to five drafts per run;
4. run the permission with deterministic templates, or with local AI when
   `/api/model` is available and, if activation is configured, this computer has
   a matching signed device activation for that bot;
5. review drafts, approve or dismiss them, and export approved text.

Imports, permissions, runs, drafts, and exports stay on this computer. The
hosted marketplace never receives them. If the local workspace page is opened
without JavaScript, it shows the static explanation and does not run any work.

On the hosted marketplace, sign in with Pi, hire a bot, then open My Hires and
use Device activation to create a one-time pairing code or revoke a paired
device. Configure the local workspace's `HANDOFF_COMMERCE_ORIGIN`,
`HANDOFF_ENTITLEMENT_PUBLIC_KEY`, and `HANDOFF_ENTITLEMENT_KID`, start it with
`npm start`, and claim the code there:

```sh
npm run claim:activation
```

The helper does not take the code as a shell argument and prints only the
activated bot and expiry. A code works once, expires in ten minutes, and is
scoped to the bot it was created for. Claiming succeeds only when the local
public key and key ID match the hosted commerce service's signing key.

`npm run storefront` serves the commerce API and marketplace at
`http://127.0.0.1:4311`. A frontend build is only needed if you want to open the
marketplace on that port instead of through Vite. Pi sign-in is disabled by
default. For a local Pi Sandbox test, use a Staging app and set
`HANDOFF_PI_AUTH_ENABLED=1`, `HANDOFF_PI_NETWORK=Pi Testnet`,
`HANDOFF_PI_SANDBOX=1`, and a local `HANDOFF_SESSION_SECRET` of at least 32 characters
in `.env`. For live Pi Network checkout, set `HANDOFF_PI_NETWORK=Pi Network` and
`HANDOFF_PI_SANDBOX=0` consistently. Keep `HANDOFF_COMMERCE_URL` at its local
default and leave external database URLs unset to use the separate PGlite store.
The storefront does not expose workspace routes.

To preview signed-in pages locally without Pi Browser, stop the normal
storefront and run:

```sh
npm run storefront:preview
```

Keep `npm run dev` running, then open `http://localhost:3000/hires/`,
`http://localhost:3000/activity/`, `http://localhost:3000/transactions/`, or
`http://localhost:3000/ask/`.
The preview storefront automatically signs
local requests into a seeded `Preview Pioneer` account with three active hires,
one pending checkout, and paired devices. It only runs on the loopback
development storefront, never on Vercel, and refreshes the preview data when
started. Use `npm run storefront` when testing the real Pi Sandbox or Pi Browser
sign-in flow.

With Docker and Compose, `docker compose up --build` serves the local workspace
API and marketplace at `http://127.0.0.1:18431`. Its named data volume
survives `docker compose down`. On Docker Desktop with Model Runner enabled, use
`docker compose -f compose.yaml -f compose.model.yaml up --build` to include
SmolLM2. The first launch downloads the model and uses the same data volume.

Run `npm run probe:desktop` with a local Docker engine and a current Docker
Compose. It builds a disposable workspace on a free loopback port, checks that
only an approved synthetic draft can be exported, and replaces the container
to check that the named volume kept the records. It removes the test resources
afterward. The check parses the Model Runner config without running inference.

### Workspace workflows and import formats

Each import names its `agent` (default `follow-up-desk` for existing clients).
Grants cover one to three imports from the same agent and only tools from that
workflow's set. The API keeps generic `invoice_id` and `customer` draft columns;
workflow fields such as recap kind/owner/due, ticket priority, or prospect
outreach angle live in `draft.meta`.

| Hosted bot | Agent ID | Input | Tools | Export prefix |
| --- | --- | --- | --- | --- |
| Follow-up Desk | `follow-up-desk` | invoice register CSV | `read_invoices`, `draft_reminders`, `export_drafts` | `handoff-follow-ups` |
| Recap Desk | `recap-desk` | meeting notes | `read_notes`, `draft_recap`, `export_recap` | `handoff-recap` |
| Support Reply Desk | `support-reply-desk` | support ticket CSV | `read_tickets`, `draft_replies`, `export_replies` | `handoff-support-replies` |
| Prospect Brief Desk | `prospect-brief-desk` | prospect CSV | `read_prospects`, `draft_briefs`, `export_briefs` | `handoff-prospect-briefs` |

The read tool is mandatory in every grant. Imports and registers are limited to
256 KB and 500 items/rows where applicable; selected imports must not overlap IDs.

**Follow-up Desk** uses an invoice CSV. Dates use YYYY-MM-DD in UTC; status is
`unpaid`, `paid`, or `void`; amounts have at most seven decimal places.

```csv
invoice_id,customer,amount_pi,due_date,status
INV-101,Studio North,12.5,2026-11-20,unpaid
INV-102,Amara,8,2026-11-28,paid
```

**Recap Desk** reads plain-text or Markdown meeting notes. Optional opening lines
can set `Meeting:`/`# title`, `Date:`, and `Attendees:`. Lines beginning with
`Decision:`, `Action:`, or `Question:` (or any line ending in `?`) become items;
actions can include `@owner` and `due YYYY-MM-DD`. Line numbers stay attached to
each exported item.

```text
Meeting: Weekly studio sync
Date: 2026-12-17
Attendees: Ada, Sam

Decision: Launch the new pricing page next Thursday
Action: Draft the migration note for existing customers @Ada due 2026-12-20
Question: Which marketplace listings need new screenshots?
```

**Support Reply Desk** reads a ticket CSV with header
`ticket_id,customer,message,received_at,status`. Status is `open`, `waiting`, or
`closed`. Open tickets are ranked high, medium, or low using urgency terms and
age; replies are drafted only for open tickets and quoted from the ticket message.

```csv
ticket_id,customer,message,received_at,status
T-101,Amara,"I was charged twice and cannot access my download",2026-12-10,open
T-102,Studio North,Can you send an invoice copy?,2026-12-16,open
T-103,Blue Room,"Thanks, that fixed it",2026-12-16,closed
```

**Prospect Brief Desk** reads a prospect CSV with header
`prospect_id,company,contact,notes`. Separate note fragments with `;`, `|`, or
newlines. Prefix `question:` or `open question:` for open questions, `angle:` or
`next step:` for an explicit outreach angle; fragments ending in `?` are questions
and the rest are recorded as facts. Drafts keep facts and questions source-linked.

```csv
prospect_id,company,contact,notes
P-101,Studio North,Ada,Asked for a walkthrough of the local workspace; team of 6; wants to keep invoices on device; open question: when do they need to decide?
P-102,Blue Room,Sam,Next step: share the pricing page; evaluating before their January planning; budget not confirmed
```

Use the `HANDOFF_*` settings in `.env.example`. Existing `RELAY_*` settings are
still read when the corresponding `HANDOFF_*` setting is absent. New workspace
installs use `data/handoff.db`. If that file is absent, an existing `data/relay.db`
is reused. The local database is not encrypted. Use operating-system access
controls and disk encryption. The runtime is for one operator, not a shared host.

## Local AI

Set `HANDOFF_MODEL_URL` to a local OpenAI-compatible endpoint that supports JSON
Schema output and `HANDOFF_MODEL_NAME` to its model ID. Restart the backend and
check `/api/model` before choosing `local-model`. Only loopback and Docker Model
Runner endpoints are accepted.

Handoff sends each workflow only the rows needed for drafting: Follow-up Desk
sends row numbers and overdue days; Recap Desk sends item kind and text; Support
Reply Desk sends priority, age in days, and the ticket message; Prospect Brief
Desk sends facts and open questions. IDs, customer/company metadata, dates, and
amounts outside those rows are inserted locally around validated model text.
Source text can itself contain personal details, so use a local model endpoint
you trust.

A missing or failed model does not turn into a cloud or template run. Templates
are a separate, explicit drafting method. When activation is configured, a
grant for one bot needs a signed device activation for that same bot to use
`local-model`; a device activated for another bot cannot unlock it. Templates
remain available without activation. Create a pairing code for the bot in My
Hires, then run `npm run claim:activation` against the running local workspace
to claim it.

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
before enabling hosted sign-in. Checkout needs server-only
`HANDOFF_PI_API_KEY`, a public merchant address in
`HANDOFF_PI_MERCHANT_ADDRESS`, and a configured Pi app wallet; never expose these
through frontend or `VITE_*` variables. Use `HANDOFF_PI_NETWORK=Pi Testnet` with
`HANDOFF_PI_SANDBOX=1`, or `HANDOFF_PI_NETWORK=Pi Network` with
`HANDOFF_PI_SANDBOX=0`. The four hosted bots have built-in server prices;
`HANDOFF_HOSTED_AGENTS` may override their listing fields and prices, but rejects
unknown agent IDs so the catalogue cannot sell a workflow Handoff cannot run.
`HANDOFF_PI_PRICE` overrides the Follow-up Desk price. For signed activation, give
the workspace only the exact commerce origin, entitlement public key, and
matching key ID. The signing key stays on the commerce service.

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
