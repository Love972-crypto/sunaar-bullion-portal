# Sunaar Bullion Desk

React 19 operations portal for Sunaar's bullion rates, booking, vendor exposure,
delivery, payments, reconciliation, profiles, and audit workflows.

## Demo credentials

These credentials are intentionally public and work only in the local sandbox.
They are not Supabase or Arihant credentials and must never be reused in production.

| Role | Login ID | Password |
| --- | --- | --- |
| Owner | `SUN-OWNER-01` | `Sunaar@2026!` |
| Accounts | `SUN-ACCOUNTS-01` | `Accounts@2026!` |
| Vendor | `KAPOOR-VENDOR-01` | `Vendor@2026!` |

## Arihant API Setup

Sign in with the **Owner** demo account, then open **Owner sidebar → Arihant API
Setup**. The screen shows only redacted configuration status and requirements;
it never displays stored credential values.

Provider credentials belong only in server environment configuration:

- for local development, copy the required names from `.env.example` into an
  uncommitted `.env.local`;
- for deployment, use the hosting platform's encrypted secret manager;
- never paste an API key, password, client secret, or webhook secret into the
  browser, a profile, source code, Git, screenshots, or support messages.

The relevant names are `ARIHANT_API_BASE_URL`, `ARIHANT_ACCOUNT_ID`,
`ARIHANT_AUTH_METHOD`, the exact contract-approved credential option
(`ARIHANT_API_KEY`, username/password, or client ID/secret),
`ARIHANT_ADAPTER_ID`, `ARIHANT_CONTRACT_VERSION`, and
`ARIHANT_WEBHOOK_SECRET`. Unused credential options must remain blank.

## Rates data contract

`GET /api/integrations/arihant/rates` is the normalized UI contract. It returns
market tabs, spot cards, and instruments with code/name, metal, purity,
weight/unit, origin/BIS/imported flags, contract/settlement, GST, buy/sell,
low/high, provider quote ID, timestamp, quote age/status, and data origin.

The server adapter reads Arihant's public Gold, Silver, and Coin broadcast
endpoints, validates their tab-delimited rows, preserves decimal strings exactly,
and maps only allowlisted fields into this contract. Raw payloads never reach the
browser. Public rows are always `mode: shadow`, `live: false`, `tradable: false`,
and `timestamp_unknown`: the feed publishes changing display values but no
provider timestamp, documented unit contract, or executable quote guarantee.
Signed premium rows remain explicitly labelled unverified adjustments rather
than prices.

The three fixed upstream requests are:

- Gold (`GET`): `https://bcast.arihantspot.in/VOTSBroadcastStreaming/Services/xml/GetLiveRateByTemplateID/arihant`
- Silver (`GET`): `https://bcast.arihantspot.in/VOTSBroadcastStreaming/Services/xml/GetLiveRateByTemplateID/arihantsilver`
- Coins (`POST`): `https://bcast.arihantspot.in/VOTSBroadcastStreaming/Services/xml/GetLiveRateByTemplateID/arihantcoins`

If Arihant is unavailable, the API fails clearly instead of replacing real rows
with demo prices. A browser that already has a successful response may continue
showing it as **last known**, but assisted handoff remains disabled until a
refresh succeeds.

## Assisted Arihant website handoff

Owner and Accounts sessions can select a public reference row, choose the
provider-displayed Buy or Sell side, enter a quantity, and copy a handoff note.
The app then opens Arihant's official Live Rates or Login page in a separate tab.
Final direction, current price, OTP/login, and Buy confirmation happen only on
Arihant.

The app never captures an Arihant password or OTP, calls an undocumented order
endpoint, calculates a total from an unverified price basis, or reports a booking
as successful. An Arihant reference entered after the external flow is stored
only for the current browser tab and remains visibly `UNVERIFIED`. Vendor sessions
retain their final-only Sunaar rate view and cannot access this handoff.

The screenshot fixture remains available only to deterministic tests. Redacted
future contract-adapter setup status is available at
`GET /api/integrations/arihant/status`.

## Requirements before a real Arihant adapter

For direct rate fixing or in-app orders, obtain Arihant's official, versioned API documentation (OpenAPI/Swagger,
Postman collection, or signed specification), authorized sandbox credentials,
production credentials, exact authentication rules, rate units and rounding,
quote timestamps/expiry, booking idempotency and lookup behavior, error schemas,
webhook signature rules, and delivery/reconciliation contracts. Then implement
and contract-test the adapter, complete sandbox verification and approvals, and
only afterward change the code-owned verified-adapter gate. Do not infer
endpoints or scrape/browser-automate the provider portal.

The ordered activation checklist is in `docs/integration-activation.md`; broader
production safeguards are in `docs/production-readiness.md`.

## Stack and commands

- Next.js / React 19 / TypeScript
- Supabase PostgreSQL, RLS, Auth, and private Storage schema
- Server-only bullion provider and ERP contracts
- Cloudflare vinext runtime for Sites hosting

```bash
npm install
npm run dev
npm run lint
npm run typecheck
npm test
```
