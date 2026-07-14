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

The portal consumes this normalized shape rather than raw provider fields. When
a reviewed adapter is installed, it must allowlist and map the official Arihant
response into the same schema; refreshed provider values can then reflect in the
portal without exposing raw payloads or secrets to the browser. Redacted setup
status is available at `GET /api/integrations/arihant/status`.

## Current sandbox limitation

This build is fail-closed and non-live. The seven Live Rates gold rows and three
spot cards are screenshot reference data; Silver Rates and Coins are synthetic
sandbox examples. Every fixture is marked non-live and non-tradable. The
connection-test route performs no provider request, and no provider order,
payment, or metal movement can execute. Environment values alone cannot enable
live booking.

## Requirements before a real Arihant adapter

Obtain Arihant's official, versioned API documentation (OpenAPI/Swagger,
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
