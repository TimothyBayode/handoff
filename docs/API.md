# Handoff API

Handoff has two separate surfaces. The marketplace uses hosted account, purchase,
and device APIs. The local workspace uses a loopback server for invoices,
permissions, drafts, and exports. The hosted service never sees those files or
outputs. The React marketplace shows sample listings. Its sign-in page uses
the commerce API. The marketplace still needs to display the signed-in account
and add checkout and device controls.

| Surface | Development origin | Path |
| --- | --- | --- |
| Marketplace accounts and bot purchases | `http://127.0.0.1:4311` | `/api/commerce/*` |
| Follow-up Desk workspace | `http://127.0.0.1:4310` | `/api/*` |

Use relative URLs from the page served at the matching origin. Do not proxy the
workspace through Vercel or add cross-origin access from the public marketplace.
Open the workspace on the local origin. The Vite hot-reload server does not proxy
either API.

Errors return `{ "code": "...", "error": "..." }`. Use `code` to choose the
next action and `error` as a human-readable explanation. Time fields are Unix
milliseconds unless stated otherwise.

## Marketplace

Start with `GET /api/commerce/config`. It returns `authEnabled`,
`checkoutEnabled`, `activationReady`, `sandbox`, `network`, and `price`.
These flags describe configuration. They do not prove database connectivity or
that Pi approved a payment. `price` is a decimal string in stroops, or `null`
when checkout is off. One Pi is 10,000,000 stroops.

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

The operator registers hosted bots with `HANDOFF_HOSTED_AGENTS`, a JSON array of
`{ id, title, description, category, author, price }`. `HANDOFF_PI_PRICE` prices
the built-in Follow-up Desk. A bot removed from configuration stops being listed
and cannot be hired again; existing access records are not changed.

| Request | Result |
| --- | --- |
| `GET /purchases` | `{ entitlements, pending }`. Current access and unfinished intents for this account. |
| `POST /intents` with `{ agent }` | `201 { id, agent, amount, memo, metadata }`. `agent` defaults to `follow-up-desk`. Use the returned amount (in Pi), memo, and metadata verbatim for SDK checkout. |
| `POST /payments/:id/approve` with `{}` | `{ paymentId, state }`. Approval allows the SDK flow to proceed. It does not grant access. |
| `POST /payments/:id/complete` with `{ txid }` | `{ entitlement }` only after the server confirms a completed and verified payment with Pi. |
| `POST /payments/:id/recover` with `{}` | Reconciles an incomplete SDK payment. Returns the existing or newly verified entitlement. |

In payment routes, `:id` is the Pi payment identifier, not the purchase intent ID.
Callbacks can be retried. A verified purchase grants one 30-day access record
for that bot; retrying does not extend it. On `PAYMENT_PENDING` or an uncertain
provider response, check the existing payment rather than starting another. A
confirmed `PAYMENT_CANCELLED` does not grant access. Use `/purchases` to display
the server's account state. Checkout follows the configured network: Pi Testnet
with SDK sandbox mode, or Pi Network in live mode.
New checkouts use the Handoff memo. An older purchase keeps its original memo
so it can still be recovered.

An entitlement in `GET /purchases` has `id`, `agent`, `network`, `starts_at`,
and `expires_at`; each hire records the bot it paid for in `agent`. The first agent ID is `follow-up-desk`. A pending intent has
`id`, `payment_id` (or `null`), `state`, `amount_stroops`, and `created_at`.
Treat stroop values as integers and avoid fractional Pi for comparisons.

### Device activation

Use this only when `activationReady` is true and `/purchases` shows an active
entitlement.

- `POST /devices/pairing` with `{}` returns `201 { code, expiresAt }`. A code is
  single-use and expires in ten minutes. The user enters it in the local
  workspace. Do not log it or put it in a URL.
- `GET /devices` returns `{ devices }` with `id`, `name`, `created_at`,
  `last_seen_at`, and `revoked_at`. `POST /devices/:id/revoke` with `{}` revokes
  that device, leaving earlier local drafts intact.
- The local runtime calls hosted `/devices/claim` and `/devices/status` itself.
  The browser only calls the local `/api/activation` routes below. Private
  device keys and signed device records never pass through the browser UI.

## Local workspace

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
| `POST /api/imports` | `{ name, content }`, where `content` is CSV text. Returns `201 { id, name, count, digest }`. |
| `POST /api/grants` | `{ inputIds, tools, days, maxRuns, maxDrafts }`. Returns the scoped grant with status `201`. |
| `POST /api/grants/:id/revoke` | `{}` returns `{ ok: true }`. Later actions and exports under this grant are refused. |
| `POST /api/runs` | `{ grantId, mode }`, where `mode` is `template` or `local-model`. Returns `201 { runId, report }`. Fetch the snapshot for drafts. |
| `PATCH /api/drafts/:id` | `{ state }` with `approved`, `dismissed`, or `pending`. Returns `{ ok: true }`. |
| `POST /api/exports` | `{ grantId, draftIds }`. Returns `201 { id, url }` for explicitly approved, unchanged drafts under that grant. |
| `GET` the returned export `url` | Downloads an approved text export. The grant must still be active. |
| `GET /api/activation` | Checks current device status. An active, unexpired signed record can work offline. |
| `POST /api/activation/claim` | `{ code, name }`. Returns `201` with public activation status. The runtime makes and retains the local key. |

Use `runs[].report.totalStroops` for the due total and `runs[].report.due` for
its source rows. Use `drafts[].id` for review and export. Each draft has a
`run_id`, `grant_id`, `invoice_id`, `source_row`, `mode`, `body`, and `state`.
Only an explicit review action changes its approval status.

Grants cover one to three exact imports, have a one-to-seven-day expiry, and
allow at most 50 runs and five drafts per run. Use `read_invoices` to scope the
inputs, `draft_reminders` to generate drafts, and `export_drafts` for exports.
Use `template` only when the user chose templates. If Local AI fails, show the
error and keep the template choice separate. Model text never sets the amount,
changes the grant, approves a draft, or sends a message.

When activation is configured, an inactive device cannot use `local-model`.
Templates still work. Keep invoice bodies, workspace cookies, and local exports
away from the hosted marketplace.
