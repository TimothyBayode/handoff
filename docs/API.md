# Handoff API

Handoff is hosted-first. The marketplace, Pi account, per-job checkout, hosted
job runner, and draft review all run through the hosted commerce API. The local
runtime no longer exposes a workspace API, local model setup, or device
activation; the loopback server only serves the static preview and the public
catalogue/sample endpoints.

| Surface | Development origin | Path |
| --- | --- | --- |
| Hosted marketplace, accounts, checkout, jobs, QR login | `http://127.0.0.1:4311` | `/api/commerce/*` |
| Static preview (catalogue/sample only) | `http://127.0.0.1:4310` | `/api/commerce/agents`, `/api/commerce/sample` |

Use relative URLs from the page served at the matching origin. Errors return
`{ "code": "...", "error": "..." }`; use `code` for branching and `error` as
human-readable copy. Time fields are Unix milliseconds unless stated otherwise.

## Marketplace

`GET /api/commerce/config` returns:

```json
{
  "authEnabled": true,
  "databaseReady": true,
  "checkoutEnabled": true,
  "jobsEnabled": true,
  "aiEnabled": true,
  "network": "Pi Network",
  "sandbox": false,
  "price": null
}
```

These flags describe configuration and database reachability; they do not prove
that Pi approved a payment or that a provider is healthy. `aiEnabled` means all
three hosted provider settings are configured. `jobsEnabled` means hosted AI is
configured and the database is ready. `price` is the optional Follow-up Desk
override in stroops or `null`; use `/agents` for each bot's per-job price. One
Pi is 10,000,000 stroops.

### Sign in and QR desktop login

All paths start with `/api/commerce`.

1. `GET /session` returns `{ account: null }` or `{ account, csrf, expires }`.
   `account` has `id` and `username` (string or `null`). The server identifies
   the account from its session and verifies the app-specific UID with Pi
   `/me`; a client-supplied account ID never authorizes an action.
2. Request Pi's `username` scope; request `payments` too before buying or
   recovering a payment. Send the Pi `accessToken` as JSON to
   `POST /auth/pi`. The response is `{ account, csrf, token, expires }` and sets
   an HttpOnly session cookie. The Pi token is verified and never stored.
3. Send `Content-Type: application/json`, same-origin `Origin`, and
   `X-Handoff-CSRF` on authenticated writes. If Pi Browser withholds cookies,
   send `Authorization: Bearer <session token>` instead. Keep tokens out of URLs
   and persistent browser storage. `POST /logout` with `{}` ends the session.
   Older clients may still send `X-Relay-CSRF` when `X-Handoff-CSRF` is absent.

**Pi login only works in Pi Browser.** For a PC browser, the phone approves the
PC session with a QR code:

| Request | Body and result |
| --- | --- |
| `POST /auth/desktop/start` | Public same-origin JSON request with `{}`. Returns `201 { code, pollToken, expiresAt, approvalUrl }`. Render `approvalUrl` as a QR code on the PC. The URL path to implement is `/auth/desktop/?code=<code>`; `code` is single-use and expires in 5 minutes. Keep `pollToken` on the PC and never put it in the QR. |
| `POST /auth/desktop/approve` | Authenticated phone session plus CSRF, body `{ code }`. The phone first signs in through `POST /auth/pi`, then approves the code. Returns `{ ok: true }`. Invalid, expired, or already used codes return `404 DESKTOP_LOGIN_INVALID`. |
| `POST /auth/desktop/status` | Public same-origin JSON request with `{ pollToken }`. Returns `{ state: "pending" }`, `{ state: "expired" }`, or `{ state: "approved", account, csrf, token, expires }`. Approval consumes the request once, sets the session cookie, and creates a normal 1-hour session with the phone's scopes. Poll every 1-2 seconds while pending. |

Start/status/approve are rate limited. Do not put Pi access tokens, session
tokens, or API keys in a QR code. After approval, the PC can call every account
endpoint with `Authorization: Bearer <token>` or the session cookie.

### Bot catalogue and sample comparison

`GET /agents` returns `{ agents: [{ id, title, description, category, author, price }] }`.
`price` is a decimal Pi string for **one job**. The client never sets a price.
The operator can override fields/prices with `HANDOFF_HOSTED_AGENTS`, a JSON
array of `{ id, title, description, category, author, price }`; `id` must be
one of the four supported workflow IDs. `HANDOFF_PI_PRICE` overrides the
Follow-up Desk price. Existing purchased credits are not changed by overrides.

| Agent ID | Title | Category | Default price per job |
| --- | --- | --- | --- |
| `follow-up-desk` | Follow-up Desk | Productivity | 1.25 Pi |
| `recap-desk` | Recap Desk | Writing & Content | 0.75 Pi |
| `support-reply-desk` | Support Reply Desk | Customer Service | 1 Pi |
| `prospect-brief-desk` | Prospect Brief Desk | Sales | 1.5 Pi |

`GET /sample` remains public and needs no session. It returns
`{ id, title, today, basis, comparisons }` from the fixed shared studio sample
brief. Each comparison has `{ id, title, description, category, author, price,
delivery_ms, quality, itemCount, report, content }`. `delivery_ms` is measured
server processing for that deterministic sample run only and excludes network
time and Pi checkout. The sample uses only Handoff's fixed fixtures, accepts no
user input, and is not a hosted job.

### Checkout: one payment = one job credit

| Request | Result |
| --- | --- |
| `GET /purchases` | `{ credits, pending }` for this account. `credits` includes available and exhausted credits; `pending` lists open/approved purchase intents. |
| `POST /intents` with `{ agent }` | `201 { id, agent, amount, memo, metadata }`. `agent` defaults to `follow-up-desk`. Use the returned amount, memo, and metadata verbatim for Pi SDK checkout. |
| `POST /payments/:id/approve` with `{}` | `{ paymentId, state }`. Approval allows checkout to proceed; it grants no credit. |
| `POST /payments/:id/complete` with `{ txid }` | `{ credit }` only after the server verifies a completed blockchain payment with Pi. |
| `POST /payments/:id/recover` with `{}` | Reconciles an incomplete SDK payment and returns the existing or newly created `{ credit }`. |
| `POST /ask` with `{ message, previousMessages? }` | Ask Grid answer from the live catalogue: `{ id, answer, recommendations, suggestedAction? }`. Requires session + CSRF. Messages are 1-2,000 characters. |

In payment routes, `:id` is the Pi payment identifier, not the intent ID.
Callbacks can be retried. A verified payment creates exactly **one job credit**
for that bot; retrying does not create or extend another one. One payment cannot
fund a second credit. On `PAYMENT_PENDING` or an uncertain provider response,
check the existing payment rather than starting another. A confirmed
`PAYMENT_CANCELLED` grants no credit and closes the intent so the user can
start a fresh purchase. The memo is `Handoff <Bot Title> / 1 job`; older
purchases keep their original memo so they can still be recovered.

A credit in `GET /purchases` has:

```json
{
  "id": "credit-id",
  "agent": "follow-up-desk",
  "network": "Pi Network",
  "total": 1,
  "used": 0,
  "remaining": 1,
  "created_at": 1790000000000,
  "amount_stroops": "12500000",
  "memo": "Handoff Follow-up Desk / 1 job",
  "txid": "…",
  "completed_at": 1790000000000
}
```

Treat stroop values as integers. A pending intent has `id`, `payment_id` (or
`null`), `state`, `agent`, `network`, `amount_stroops`, `memo`,
`created_at`, and `expires_at`.

Migration 7 converts any unexpired legacy 30-day access records into one job
credit each; the old access/device/deliverable tables are no longer used by the
API.

### Hosted jobs

All job endpoints require an account session. Writes also require CSRF.
`POST /jobs` accepts JSON; the request body limit is 400 KB and `content` is
limited to 256 KB. Uploaded content is stored in Postgres for review/export and
is deleted when the job expires (default 30 days, `HANDOFF_JOB_RETENTION_DAYS`).

| Request | Body and result |
| --- | --- |
| `GET /jobs` | `{ jobs }` summaries, newest first, up to 100: each has `id`, `agent`, `name`, `state`, `report`, `error_code`, `created_at`, `started_at`, `finished_at`, `expires_at`, `draft_count`, `approved_count`. |
| `POST /jobs` | `{ agent, name, content, idempotencyKey? }` (or `Idempotency-Key` header). Validates input, reserves one credit for that bot, calls the hosted provider, stores drafts, and returns `201 { job, drafts, credit, replayed: false }`. A repeated idempotency key returns the existing result as `200 { …, replayed: true }` without consuming another credit or calling the provider again. |
| `GET /jobs/:id` | `{ job, drafts }` for an account-owned job. |
| `PATCH /jobs/:id/drafts/:draftId` | `{ state }` where `state` is `pending`, `approved`, or `dismissed`. Returns `{ draft }`. |
| `POST /jobs/:id/export` | `{ draftIds }` with 1-50 unique approved draft IDs from this job. Returns `201 { id, url, filename }`. |
| `GET /jobs/:id/exports/:exportId` | Downloads the approved text export as `text/plain` with `Content-Disposition: attachment`. Requires the account session (cookie or Bearer). |

One job = one run of one bot on one input, producing up to five drafts.
Reviewing and exporting those drafts is included; running again or revising
needs another credit. Jobs are account-owned: another account receives `404`.
A failed provider call or invalid model output marks the job `failed` and
refunds the reserved credit. Invalid input or input with no qualifying items
never reserves a credit.

Status errors:

- `402 NO_JOB_CREDIT`: no remaining credit for that bot; buy one first.
- `422 NO_DRAFTS`: valid input but nothing qualifies; no credit used.
- `503 AI_DISABLED`: hosted AI is not configured on the deployment.
- `503 MODEL_UNAVAILABLE`: provider failed or timed out; credit refunded.
- `502 MODEL_OUTPUT_INVALID`: provider returned invalid structured text; credit refunded.
- `403 APPROVAL_REQUIRED`: export included an unapproved draft.
- `404 JOB_NOT_FOUND`, `404 DRAFT_NOT_FOUND`, `404 EXPORT_NOT_FOUND`.
- Workflow input errors keep their codes: `BAD_CSV`, `BAD_NOTES`, `BAD_INPUT`, `TOO_LARGE`.

A job object has `id`, `agent`, `name`, `state` (`running`, `completed`,
`failed`), `report`, `error_code`, timestamps, and `expires_at`. `report`
contains the workflow analysis fields below plus `omittedDrafts` when more
candidates existed than the five-draft limit. A draft has `id`, `job_id`,
`input_name`, `item_id`, `item_label`, `source_row`, `body`, `meta`,
`state`, and `created_at`. `item_id`/`item_label` carry the invoice ID and
customer, recap line ID and kind label, ticket ID and customer, or prospect ID
and company. `meta` carries workflow fields such as invoice amount/due/overdue
days, recap kind/owner/due/line, ticket priority/age/received date, or prospect
facts/questions/outreach angle.

### Workflow inputs and reports

- **Follow-up Desk:** CSV header `invoice_id,customer,amount_pi,due_date,status`.
  Dates YYYY-MM-DD UTC; status `unpaid`, `paid`, or `void`; amounts positive
  with at most seven decimals. Unpaid invoices due on or before today qualify.
  Report: `today`, `due`, `totalStroops`, `paidCount`, `futureCount`.
- **Recap Desk:** plain text/Markdown notes up to 256 KB and 4000 lines. Optional
  `Meeting:`/`# title`, `Date:`, `Attendees:` context lines. Lines starting
  with `Decision:`, `Action:`, `Question:`, or ending in `?` become items;
  actions may carry `@owner` and `due YYYY-MM-DD`. Report: `today`, `total`,
  `decisions`, `actions`, `openQuestions`, `contexts`.
- **Support Reply Desk:** CSV header `ticket_id,customer,message,received_at,status`.
  Status `open`, `waiting`, or `closed`. Open tickets are ranked high, medium,
  or low by urgency terms and age (3+ days high); closed/waiting produce no
  drafts. Report: `today`, `total`, `awaitingReply`, `high`, `medium`, `low`,
  `waiting`, `closed`.
- **Prospect Brief Desk:** CSV header `prospect_id,company,contact,notes`. Split
  notes on `;`, `|`, or newlines. `question:`/`open question:` or trailing
  `?` become questions; `angle:`/`next step:` sets outreach angle; other
  fragments are facts. Report: `today`, `total`, `withQuestions`,
  `withExplicitAngle`.

CSV inputs are limited to 256 KB, 500 data rows, and 2048-character fields.
Model text never sets Pi amounts, IDs, or identities; Handoff validates the
provider's JSON Schema output and composes the final draft locally on the server.

### Hosted AI provider and privacy

The provider endpoint and key are server-only:

```
HANDOFF_AI_BASE_URL=https://provider.example/v1
HANDOFF_AI_API_KEY=…          # server secret only
HANDOFF_AI_MODEL=…            # provider model ID
```

Set all three together or leave all three empty. HTTPS is required except
loopback HTTP for local tests. The provider receives only the minimal draft rows
for the selected workflow: Follow-up gets `{ row, overdue_days }`; Recap gets
`{ row, kind, text }`; Support gets `{ row, priority, age_days, message }`;
Prospect gets `{ row, facts, questions }`. Handoff inserts IDs, customers,
amounts, dates, and source markers after validating the model output. Provider
failures never fall back to templates or another provider.

Unlike the old local-only mode, successful hosted jobs send those draft rows to
the configured provider and store uploaded content/drafts on Handoff's server
until retention expiry. The frontend should clearly tell the user that inputs
are uploaded and draft rows are sent to the hosted AI provider, with retention set by
`HANDOFF_JOB_RETENTION_DAYS` (1-365, default 30).
