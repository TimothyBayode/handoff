# Set up hosted Pi sign-in

Handoff already has a Pi sign-in button and a server-side verification endpoint.
This setup is for sign-in and QR desktop pairing on
[the Handoff storefront](https://handoff-xarkgg.vercel.app/). Checkout and
hosted jobs stay off for this first check. Neither an app wallet nor a payment
key is needed for this test.

## Pi app owner

Use the [existing Production app](https://developers.minepi.com/my-apps/6b0e83c566097f5324f21125)
recorded in `.pi-onboard.json`. In Pi Developers, use `https://handoff-xarkgg.vercel.app/`
as the public URL and complete [domain verification](../agents.md#domain-verification-and-listing-the-app-in-the-pi-ecosystem)
if requested. Do not register another Production app or commit the ownership proof.
Open the verified app from Pi Browser for the sign-in test.

## Vercel operator

Connect a persistent Postgres database to the `handoff-xarkgg` project. The
database role must be able to use and create tables in its current schema so the
service can initialize it. Keep any Staging database separate. Do not use the
development PGlite store for hosted accounts.

Set these server-side settings for the Production environment when authorized:

| Setting | Value |
| --- | --- |
| `HANDOFF_COMMERCE_URL` | `https://handoff.timothybayode.xyz` |
| `HANDOFF_PI_AUTH_ENABLED` | `1` |
| `HANDOFF_PI_NETWORK` | `Pi Network` |
| `HANDOFF_PI_SANDBOX` | `0` |
| `HANDOFF_PI_CHECKOUT_ENABLED` | `0` |
| `HANDOFF_SESSION_SECRET` | A stable, randomly generated value of at least 32 characters |
| `HANDOFF_DATABASE_URL` | The Postgres connection URL. A managed `DATABASE_URL` or `POSTGRES_URL` also works. |
| `HANDOFF_DATABASE_CA` | Optional. The provider's root CA in PEM form when it serves a private chain, such as Supabase's `prod-ca-2021.crt`. Literal `\n` escapes are accepted. |
| `HANDOFF_PG_TLS_VERIFY` | `1` |

Store secrets in the server environment only. Do not use `VITE_*` variables,
commit credentials, or send them in chat. See [`.env.example`](../.env.example)
for the disabled defaults.

Before deploying, run `npm run check:pi-auth` with the same settings in your
shell or ignored `.env`. The command checks the network and feature flags, then
queries Postgres over verified TLS to check connectivity and schema permissions.
It does not create tables, change configuration, or contact Pi.

Handoff enables Row Level Security on all of its tables in the database schema.
The server connects directly as the table owner, while Supabase's public
`anon` and `authenticated` API roles are denied access; do not add permissive
policies for those roles. Deploying this version applies the RLS migration on
startup. To resolve a Supabase advisor warning immediately without waiting for a
deployment, run the migration statements from
`server/commerce/database.js` (migration 5) in the Supabase SQL editor.

## Verify the result

1. After the authorized deployment, `GET /api/commerce/config` should report
   `authEnabled: true`, `network: "Pi Network"`, `sandbox: false`,
   `checkoutEnabled: false`, `jobsEnabled: false`, and `aiEnabled: false`.
   Those flags alone do not prove sign-in works.
2. In Pi Browser, open `/auth/` and choose Continue with Pi. Handoff should
   reach `/agents/` after the server verifies the sign-in and confirms the browser
   session. Open the dashboard's profile menu and Profile page to see the signed-in
   Pi account.
3. For PC sign-in, use the QR desktop endpoints in the [API contract](API.md#sign-in-and-qr-desktop-login):
   phone signs in with Pi and approves, then the PC polls and receives its own
   session. Do not move Pi access tokens to the PC.
4. Record the deployment, Pi network, and pass or fail result. Do not record
   access tokens, cookies, or secrets. Testnet checkout and hosted jobs belong to
   a separate Staging test after `HANDOFF_AI_*` provider settings are configured.
