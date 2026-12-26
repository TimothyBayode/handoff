# Handoff API

Handoff has two separate surfaces. The marketplace uses hosted account, purchase,
and device APIs. The local workspace uses a loopback server for imports,
permissions, drafts, and exports for its four workflows. The hosted service
never sees those files or outputs. The React marketplace renders the hosted bots
from `/api/commerce/agents` and uses the commerce API for Pi sign-in, checkout,
and account records. The local workspace server also exposes that built-in
catalogue read-only at `/api/commerce/agents`, plus the fixed public shared
sample comparison at `/api/commerce/sample`. That sample uses only Handoff's
fixed public fixtures and never reads user files or local drafts.

| Surface | Development origin | Path |
| --- | --- | --- |
| Marketplace accounts and bot purchases | `http://127.0.0.1:4311` | `/api/commerce/*` |
| Local workspace | `http://127.0.0.1:4310` | `/api/*` |

Use relative URLs from the page served at the matching origin. Do not proxy the
workspace through Vercel or add cross-origin access from the public marketplace.
Open the workspace on the local origin. The Vite hot-reload server does not proxy
either API.

Errors return `{ "code": "...", "error": "..." }`. Use `code` to choose the
next action and `error` as a human-readable explanation. Time fields are Unix
milliseconds unless stated otherwise.

## Marketplace

Start with `GET /api/commerce/config`. It returns `authEnabled`,
`databaseReady`, `checkoutEnabled`, `activationReady`, `sandbox`, `network`, and
`price`. These flags describe configuration. They do not prove database
connectivity or that Pi approved a payment. `price` is an optional configured
override for Follow-up Desk in stroops, or `null`; use `/agents` for the price of
each bot. One Pi is 10,000,000 stroops.

### Sign in

All paths in this section start with `/api/commerce`.

1. `GET /session` returns `{ account: null }` or `{ account, csrf, expires }`.
   The account has `id` and `username` (a string or `null`). Use the ID as the UI's local account key.
   The server identifies the account from its session and verifies the
   app-specific UID with Pi's `/me` endpoint. A client-supplied account ID
   never authorizes an action.
2. Request Pi's `username` scope. Send the returned `accessToken` in the JSON
   body of `POST /auth/pi`. The response is `{ account, csrf, token, expires }`
   and sets an HttpOnly session cookie. The browser checks `/session` for the
   same account before opening the dashboard. The Pi token is used for verification
   and is never stored by Handoff. Request `payments` as well before buying or
   recovering a payment, then exchange the new Pi token for a Handoff session.
3. Send `Content-Type: application/json` and `X-Handoff-CSRF` on authenticated
   writes. Use the cookie with same-origin requests. If the Pi Sandbox blocks
   cookies, send `Authorization: Bearer <session token>` instead. Keep
   the token only in memory, never in browser storage or a URL. Replace the
   token and CSRF value together after re-sign-in. `POST /logout` with `{}`
   ends the session.

The hosted storefront allows the official Pi SDK and its required origins.
The local workspace keeps a separate policy without Pi origins. Use `sandbox`
as returned by config, not a fallback inferred from the page URL.

### Bot catalogue and checkout

`GET /agents` returns the hosted bot catalogue as
`{ agents: [{ id, title, description, category, author, price }] }`.
`price` is a decimal Pi string. Only active bots with a price can be hired.
The client never sets a price.

Four bots are built in, each with a local workflow:

| Agent ID | Title | Category | Default price |
| --- | --- | --- | --- |
| `follow-up-desk` | Follow-up Desk | Productivity | 1.25 Pi |
| `recap-desk` | Recap Desk | Writing & Content | 0.75 Pi |
| `support-reply-desk` | Support Reply Desk | Customer Service | 1 Pi |
| `prospect-brief-desk` | Prospect Brief Desk | Sales | 1.5 Pi |

The operator can override built-in listing fields and prices with
`HANDOFF_HOSTED_AGENTS`, a JSON array of
`{ id, title, description, category, author, price }`. The `id` must be one of
the four supported workflow IDs; unknown IDs are rejected at startup so the
catalogue cannot advertise a bot Handoff cannot run. `HANDOFF_PI_PRICE`
overrides the Follow-up Desk price. Removing an override restores the built-in
listing; existing access records are not changed.

### Shared sample comparison

`GET /sample` is public and needs no account session. It runs the same fixed
public shared studio sample brief for every active hosted bot and returns
`{ id, title, today, basis, comparisons }`. Each comparison has
`{ id, title, description, category, author, price, delivery_ms, quality, itemCount, report, content }`:

- `price` is the bot's server-catalogue Pi price.
- `delivery_ms` is measured server processing time for that sample run only. It
  excludes network time, queueing, and Pi checkout.
- `quality` is `{ passed, total, checks }` for three deterministic checks:
  coverage of the qualifying sample items, source grounding (each draft cites
  its sample row or line and keeps the sample fields), and output shape.
- `report` is the workflow's sample analysis report; `content` is the composed
  sample export.

The sample is deterministic template composition over Handoff's fixed fixtures.
It is a comparison aid, not a local workspace run, and does not accept user
inputs or send local files or drafts to the hosted service. The local workspace
server serves the same read-only payload at `/api/commerce/sample`.

### Checkout

| Request | Result |
| --- | --- |
| `GET /purchases` | `{ entitlements, pending, deliverables }`. Current access, unfinished intents, and completed-work versions for this account. |
| `POST /intents` with `{ agent }` | `201 { id, agent, amount, memo, metadata }`. `agent` defaults to `follow-up-desk`. Use the returned amount (in Pi), memo, and metadata verbatim for SDK checkout. |
| `POST /payments/:id/approve` with `{}` | `{ paymentId, state }`. Approval allows the SDK flow to proceed. It does not grant access. |
| `POST /payments/:id/complete` with `{ txid }` | `{ entitlement }` only after the server confirms a completed and verified payment with Pi. |
| `POST /payments/:id/recover` with `{}` | Reconciles an incomplete SDK payment. Returns the existing or newly verified entitlement. |
| `POST /ask` with `{ message, previousMessages? }` | Ask Grid answer from the live catalogue: `{ id, answer, recommendations, suggestedAction? }`. Requires the account session and CSRF header. Returns up to four matching bots and `suggestedAction: "view"` when recommendations exist. Messages must be 1–2,000 characters. |

In payment routes, `:id` is the Pi payment identifier, not the purchase intent ID.
Callbacks can be retried. A verified purchase grants one 30-day access record
for that bot; retrying does not extend it. On `PAYMENT_PENDING` or an uncertain
provider response, check the existing payment rather than starting another. A
confirmed `PAYMENT_CANCELLED` does not grant access. Use `/purchases` to display
the server's account state. Checkout follows the configured network: Pi Testnet
with SDK sandbox mode, or Pi Network in live mode.
New checkouts use the Handoff memo. An older purchase keeps its original memo
so it can still be recovered.

An entitlement in `GET /purchases` has `id`, `agent`, `network`,
`starts_at`, `expires_at`, `amount_stroops`, `memo`, `txid`, and
`completed_at`; each hire records the bot it paid for in `agent`. A pending
intent has `id`, `payment_id` (or `null`), `state`, `agent`, `network`,
`amount_stroops`, `memo`, `created_at`, and `expires_at`. Treat stroop values as
integers and avoid fractional Pi for comparisons.

A deliverable in `GET /purchases` has `id`, `entitlement_id`, `agent`,
`source`, `version`, `request`, `content`, `quality`, `delivery_ms`, and
`created_at`. A verified purchase settlement records version 1 using the shared
sample brief (`source: "shared-studio-sample-v1"`). Reuse and revision create
successive versions up to 20 per hire; exceeding the limit returns
`409 DELIVERY_VERSION_LIMIT`. Invalid revision notes return
`400 BAD_REVISION`. Deliverables are account-owned: another account receives
`404 DELIVERABLE_NOT_FOUND`, and both write routes require the account session
and CSRF header. The UI exposes these controls on each active hire's detail
page so a signed-in user can compare bots on `/sample/`, then reuse the brief
or request a revision from their order history.

| Request | Result |
| --- | --- |
| `POST /deliverables/:id/reuse` with `{}` | `201 { deliverable }`. Starts a fresh version by re-running the fixed shared sample brief for that hire's bot and clears revision history in the new version. |
| `POST /deliverables/:id/revise` with `{ request }` | `201 { deliverable }`. Validates a 3-280 character revision note, re-runs the shared sample, and prepends accumulated revision-request lines to the new version content. |

### Device activation

Use this only when `activationReady` is true and `/purchases` shows an active
entitlement for the bot you want to use. My Hires exposes pairing-code
creation, paired-device status, and revocation in the marketplace UI.

- `POST /devices/pairing` with `{ agent }` returns `201 { code, expiresAt }`.
  `agent` defaults to `follow-up-desk`; the account needs a current entitlement
  for that bot, and a purchase for one bot cannot pair a device for another. A
  code is single-use and expires in ten minutes. The user enters it in the local
  workspace. Do not log it or put it in a URL.
- `GET /devices` returns `{ devices }` with `id`, `name`, `created_at`,
  `last_seen_at`, `revoked_at`, and the bot `agent` it was paired for.
  `POST /devices/:id/revoke` with `{}` revokes
  that device, leaving earlier local drafts intact.
- The local runtime calls hosted `/devices/claim` and `/devices/status` itself.
  The browser only calls the local `/api/activation` routes below. Private
  device keys and signed device records never pass through the browser UI.
- A signed device record includes the bot `agent` and is bound to the local
  device key. Claiming a new pairing for a different bot replaces the device's
  active entitlement and invalidates its previous bot-scoped record.

## Local workspace

The local runtime serves a pre-rendered workspace UI at `/workspace/` for the
loopback operator. It uses the endpoints below and is excluded from the hosted
Vercel deployment; the hosted marketplace does not serve it.

Open a session with `GET /api/bootstrap`. It returns `mode: "local"`, `csrf`,
`model`, `activation`, and the workspace snapshot (`imports`, `grants`, `runs`,
`drafts`, `events`). It sets a local HttpOnly cookie. For writes, send the cookie,
JSON, and `X-Handoff-CSRF`; browsers supply the required same-origin `Origin`
header. The commerce session is not used for workspace requests.
Existing clients can still send `X-Relay-CSRF` when `X-Handoff-CSRF` is absent.
This also applies to marketplace requests.

| Request | Body and result |
| --- | --- |
| `GET /api/workspace` | Current snapshot and activation status. |
| `GET /api/model` | `{ configured, available, name }`. Show Local AI only when available. |
| `POST /api/imports` | `{ name, content, agent }`. `agent` defaults to `follow-up-desk`. Returns `201 { id, name, agent, count, digest }`. |
| `POST /api/grants` | `{ inputIds, tools, days, maxRuns, maxDrafts }`. Returns the scoped grant with status `201`. |
| `POST /api/grants/:id/revoke` | `{}` returns `{ ok: true }`. Later actions and exports under this grant are refused. |
| `POST /api/runs` | `{ grantId, mode }`, where `mode` is `template` or `local-model`. Returns `201 { runId, report }`. Fetch the snapshot for drafts. |
| `PATCH /api/drafts/:id` | `{ state }` with `approved`, `dismissed`, or `pending`. Returns `{ ok: true }`. |
| `POST /api/exports` | `{ grantId, draftIds }`. Returns `201 { id, url }` for explicitly approved, unchanged drafts under that grant. |
| `GET` the returned export `url` | Downloads an approved text export. The grant must still be active. |
| `GET /api/activation` | Checks current device status. An active, unexpired signed record can work offline. |
| `POST /api/activation/claim` | `{ code, name }`. Returns `201` with public activation status. The runtime makes and retains the local key. `npm run claim:activation` wraps this endpoint for the local shell. |

### Workflows, tools, and exports

Grants cover one to three exact imports from the same agent, have a one-to-seven
day expiry, and allow at most 50 runs and five drafts per run. Every grant must
include the workflow's read tool; optional tools must also belong to that same
workflow. Imports or tools for another agent are refused.

| Agent ID | Accepted `content` | Tools | Export filename prefix |
| --- | --- | --- | --- |
| `follow-up-desk` | invoice CSV | `read_invoices` (required), `draft_reminders`, `export_drafts` | `handoff-follow-ups` |
| `recap-desk` | meeting notes | `read_notes` (required), `draft_recap`, `export_recap` | `handoff-recap` |
| `support-reply-desk` | support ticket CSV | `read_tickets` (required), `draft_replies`, `export_replies` | `handoff-support-replies` |
| `prospect-brief-desk` | prospect CSV | `read_prospects` (required), `draft_briefs`, `export_briefs` | `handoff-prospect-briefs` |

Input formats and limits:

- **Follow-up Desk:** header `invoice_id,customer,amount_pi,due_date,status`.
  Dates are YYYY-MM-DD in UTC; status is `unpaid`, `paid`, or `void`; amounts
  are positive with at most seven decimals. Unpaid invoices due on or before
  today become overdue candidates. Report: `today`, `due`, `totalStroops`,
  `paidCount`, `futureCount`.
- **Recap Desk:** plain-text or Markdown notes up to 256 KB and 4000 lines.
  Optional `Meeting:`/`# title`, `Date:`, and `Attendees:` lines set context.
  Recognize `Decision:`, `Action:`, `Question:`, and lines ending in `?`;
  actions may carry `@owner` and `due YYYY-MM-DD`. Report: `today`, `total`,
  `decisions`, `actions`, `openQuestions`, `contexts`. Export source is the
  input name and line number.
- **Support Reply Desk:** header `ticket_id,customer,message,received_at,status`.
  Status is `open`, `waiting`, or `closed`. Open tickets are ranked high,
  medium, or low by urgency words and age (3+ days is high); closed and waiting
  tickets do not produce drafts. Report: `today`, `total`, `awaitingReply`,
  `high`, `medium`, `low`, `waiting`, `closed`. Export includes ticket ID,
  priority, customer, source row, and reply.
- **Prospect Brief Desk:** header `prospect_id,company,contact,notes`. Split
  notes on `;`, `|`, or newlines. Fragments with `question:`/`open question:`
  or a trailing `?` become questions; `angle:`/`next step:` sets an explicit
  outreach angle; other fragments are facts. Report: `today`, `total`,
  `withQuestions`, `withExplicitAngle`. Export includes the brief and input row.

CSV imports are limited to 256 KB, 500 data rows, and 2048-character fields.
Selected imports must not contain overlapping invoice, ticket, or prospect IDs.
Every completed run report includes `omittedDrafts` when the grant's
`maxDrafts` was smaller than the candidate count.

Use `drafts[].id` for review and export. Each draft has `run_id`, `grant_id`,
`input_id`, `invoice_id`, `customer`, `source_row`, `mode`, `body`,
`approved_digest`, `state`, and `meta`. The generic `invoice_id` and
`customer` columns hold the workflow item ID and label (for example recap
line `L5` with its kind label, ticket ID/customer, or prospect ID/company). `meta` carries
workflow fields: invoice amount/due/overdue days, recap kind/owner/due/line,
ticket priority/age/received date, or prospect facts/questions/outreach angle.
Only an explicit review action changes approval status; an export requires every
selected draft to be approved and unchanged. Export downloads must still pass an
active grant and matching input hashes, including after revocation.

Use `template` only when the user chose deterministic templates. It records
clearly labelled template drafts and does not call the model. Use `local-model`
only when `/api/model` reports available and the plan calls for model drafting;
if the model is missing or fails, show the error and keep the template choice
separate. Model text never sets Pi amounts or identities, changes the grant,
approves a draft, or sends a message.

The local model request sends only the selected draft rows needed by that
workflow: Follow-up Desk gets `{ row, overdue_days }`; Recap Desk gets
`{ row, kind, text }`; Support Reply Desk gets
`{ row, priority, age_days, message }`; Prospect Brief Desk gets
`{ row, facts, questions }`. Model output must match the requested JSON Schema,
item count, row order, and text constraints; otherwise the run fails with
`MODEL_OUTPUT_INVALID` and saves no drafts. A failed/revoked run is recorded in
the activity history.

When activation is configured, `local-model` requires an active signed device
activation whose `agent` matches the grant's workflow. An entitlement or
activation for another bot cannot unlock local AI. Templates still work without
activation. Keep source files, drafts, workspace cookies, and local exports away
from the hosted marketplace.
