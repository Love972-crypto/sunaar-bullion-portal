# Sunaar Bullion Desk (Portal)

A role-based web portal for Sunaar's bullion desk. It shows live **reference** rates from the Arihant Spot public feed and gives the Owner, Accounts and Vendor roles their own screens for rate booking, exposure limits, payments, deliveries, reconciliation, statements and audit. Today it runs as a **safe sandbox**: no real bullion order or payment can be placed from it.

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20(vinext)-F38020?logo=cloudflare&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)

---

## What problem it solves

A jewellery business buys 999 fine gold (and watches silver and coins) through a bullion supplier, Arihant Spot. Many people are involved:

- the **Owner** wants one view of rates, bookings, open exposure, provider health and the audit trail;
- the **Accounts** team handles settlement, payments, ERP reconciliation and statements;
- **Vendors** (partner jewellers) need to see only their own final Sunaar rate, book gold, and follow their deliveries and statements.

This portal puts all of that in one place, with each role seeing only what it is allowed to see. It also contains the full database design (Supabase/PostgreSQL) and server-side money rules needed for a real booking system later, but **live booking is switched off by design** until an official Arihant API contract is signed and tested.

## Current status (important)

| Area | Status in this code |
| --- | --- |
| Sign-in | Local **demo sign-in** only (three sandbox accounts shown on the sign-in screen). No Supabase login is wired into the UI yet. |
| Arihant rates | **Real** public reference rates (Gold, Silver, Coins), fetched on the server. Marked `shadow`, `live: false`, `tradable: false`. |
| Dashboards, bookings, payments, deliveries, audit | Sandbox data built into the UI to show the workflow. |
| Live booking / rate fixing | **Disabled.** API routes refuse with a clear error code. |
| Database | Full schema + Row Level Security in `supabase/migrations/` (ready to apply, not used by the UI yet). |
| ERP and notifications | Contracts and export helpers exist; connectors are disabled. |

## Features

| Feature | What it does |
| --- | --- |
| Demo access gate | Sign-in screen with three sandbox roles (Owner, Accounts, Vendor). Locks for 60 seconds after 5 wrong tries. Runs fully in the browser. |
| Role-based navigation | Each role gets its own menu. Owner can preview the Accounts and Vendor views. |
| Arihant live reference rates | Server fetches Arihant's public Gold, Silver and Coin feeds, validates every row, and returns a clean normalized JSON. UI refreshes every 15 seconds and keeps the "last known" rows if a refresh fails. |
| Assisted Arihant handoff | Owner/Accounts pick a reference row, side (Buy/Sell) and quantity, copy a handoff note, and open Arihant's own website in a new tab. The final order, login and OTP happen only on Arihant. An order reference typed back in is stored only for that browser tab and stays marked `UNVERIFIED`. |
| Arihant API setup screen | Owner-only screen that shows which server settings are present (redacted, never the values) and runs a "connection test" that always fails closed until a verified adapter exists. |
| Rate desk and booking simulator | Compare providers, let the Owner set a vendor rate cut (Sunaar adjustment), pick quantity, payee and delivery, see GST 3% and a total, then simulate PIN confirmation. Clearly labelled "No live execution". |
| Vendor final-rate view | Vendors see only the final per-gram price, never the base provider rate or Sunaar's margin. |
| Limits and exposure | Shows approved limits, open exposure and available limit per vendor. |
| Payments, ERP reconciliation, statements | Accounts screens for payment allocation, matching with the ERP, and statement exports. |
| Deliveries | Delivery tracking panel in the Vendor menu. |
| Provider health | Owner view of provider status for Arihant and two other sample providers. |
| Audit trail | Owner view of recent audit events. |
| Profile manager | Create, edit and activate/deactivate sandbox profiles, with field-level rules per role (kept in browser memory only). |
| Health endpoint | `/api/health` reports whether persistence, Arihant, ERP and notifications are configured, and whether live booking is allowed (it is not, by default). |
| Domain library | Integer money maths (paise, milligrams), quotes with expiry, exposure checks, double-entry gold/cash ledger, booking state machine, accounting events and CSV/JSON export. |
| Database schema | Supabase migration with invite-only users, vendor limits, single-use quotes, booking state machine, gold and cash ledgers, payments, deliveries, private documents, audit log, ERP outbox, notification outbox and strict RLS. |

## How it works

```mermaid
flowchart LR
    U["User in browser<br/>Owner / Accounts / Vendor"] --> G["Demo access gate<br/>DemoAccessGate.tsx"]
    G --> P["Operations portal<br/>BullionOperationsPortal.tsx"]
    P -->|"every 15 s"| R["GET /api/integrations/arihant/rates"]
    R --> F["Public feed adapter<br/>lib/integrations/arihant"]
    F -->|"Gold, Silver, Coins"| A["Arihant public<br/>broadcast feed"]
    F --> N["Validated, normalized<br/>rate JSON"]
    N --> P
    P --> H["Assisted handoff<br/>copy note + open Arihant site"]
    H --> W["Arihant website<br/>order placed by a person"]
    P --> S["GET /api/integrations/arihant/status<br/>redacted setup status"]
    P --> B["POST /api/bookings<br/>fail-closed"]
    B -.->|"future, after contract"| DB["Supabase PostgreSQL<br/>RLS + booking RPCs"]
```

Step by step:

1. **Sign in.** `app/page.tsx` renders `SunaarPortalApp`, which wraps everything in `DemoAccessGate`. The user picks one of the sandbox accounts. Checking happens only in the browser (`lib/auth/demo-access.ts`); no network call is made.
2. **Role screens.** `BullionOperationsPortal` builds the menu for the signed-in role (`NAVIGATION` map). A Vendor can never open staff screens (`isPortalViewAllowed`).
3. **Load reference rates.** The portal calls `GET /api/integrations/arihant/rates` on load and every 15 seconds.
4. **Server fetch and validation.** The route calls `fetchArihantPublicRateFeed`, which makes three fixed requests to Arihant's public Gold, Silver and Coin feeds with a timeout (default 3.5 s, max 10 s). It limits payload size and row count, checks every decimal and code with strict patterns, and keeps prices as exact decimal strings. The result is cached for 2 seconds so many users do not flood Arihant.
5. **Normalized contract.** Rows are mapped (`mapping.ts`) into a fixed schema (`arihant-normalized-rates/v1`) with market tabs, spot cards, metal, purity, weight, origin, settlement, buy/sell, high/low and quote status. Raw provider payloads never reach the browser. If Arihant is down, the API returns `502` with `ARIHANT_PUBLIC_FEED_UNAVAILABLE` and **never** substitutes fake prices.
6. **Assisted handoff (Owner/Accounts only).** The user selects a row, side and quantity. The app builds a text note, copies it to the clipboard, and opens Arihant's official Live Rates or Login page. The person completes the order on Arihant. Any reference typed back is saved in `sessionStorage` as `UNVERIFIED`.
7. **Booking simulation.** The rate desk calculates an indicative value (rate × grams + GST + handling) and simulates a PIN step. `POST /api/bookings` checks origin, JSON type, body size and an `Idempotency-Key` header, then always answers `LIVE_BOOKING_DISABLED` (503) or `ARIHANT_CONTRACT_PENDING` (501).
8. **Future live path (designed, not active).** The SQL migration defines the real flow: reserve exposure and consume a single-use quote → verify transaction PIN on the server → claim one provider execution → finalize with ledger, audit and ERP outbox rows, or send unclear results to reconciliation. See `docs/integration-activation.md`.

## API routes

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Mode (`sandbox` / `live-ready`), integration readiness and safeguards. No secrets. |
| `GET /api/integrations/arihant/rates` | Normalized Arihant public reference rates. |
| `GET /api/integrations/arihant/status` | Redacted Arihant adapter configuration status (which names are set, never values). |
| `POST /api/integrations/arihant/test` | Always returns a fail-closed result; no network call is attempted. |
| `GET /api/quotes?grams=250` | Indicative sandbox quotes from two mock providers (for demos and tests). |
| `POST /api/bookings` | Validates the request shape, then refuses: live booking is disabled. |

## Tech stack

| Layer | Technology |
| --- | --- |
| UI | React 19, Next.js 16 App Router, `lucide-react` icons, `motion` animations |
| Styling | Tailwind CSS 4 + a large custom stylesheet (`app/globals.css`) |
| Build / runtime | `vinext` (Next.js on Vite) + `@cloudflare/vite-plugin`, Cloudflare Workers runtime (`worker/index.ts`) |
| Language | TypeScript 5.9 |
| Validation | Hand-written strict parsers and regex checks (`zod` is listed as a dependency) |
| Database (designed) | Supabase PostgreSQL, Row Level Security, Auth (phone OTP + TOTP), private Storage bucket |
| Tests | Node test runner via `tsx --test`, plus a rendered-HTML test against the built worker |
| Linting | ESLint 9 with `eslint-config-next` |

## Run it locally

**Prerequisites:** Node.js 22.13 or newer, npm.

```bash
npm install
npm run dev
```

Open the address shown in the terminal. The sign-in screen lists the sandbox accounts you can use.

Other commands:

```bash
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm run build       # production build (Cloudflare worker output in dist/)
npm run start       # serve the production build
npm test            # all tests (see below)
```

No environment variables are needed for the sandbox. The Arihant reference rates need outgoing internet access from the server.

## Configuration

Copy `.env.example` to an uncommitted `.env.local` for local work. In production, put values in the hosting platform's secret manager. **Never** put secret values in the browser, in Git, or behind a `NEXT_PUBLIC_` prefix.

| Name | Meaning |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (safe for the browser). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (safe for the browser). |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase key that bypasses RLS. |
| `PORTAL_PIN_PEPPER` | Server-only extra secret mixed into transaction-PIN hashes. |
| `PORTAL_ORIGIN` | Public origin of the portal. |
| `PORTAL_DOCUMENT_BUCKET` | Private Storage bucket for documents (default `portal-private-documents`). |
| `BULLION_EXECUTION_MODE` | `disabled` (default), `shadow` or `live`. |
| `ALLOW_LIVE_BULLION_EXECUTION` | Extra explicit confirmation flag required for live mode. |
| `ARIHANT_VERIFIED_ADAPTER_APPROVAL` | Deployment approval value; useless on its own without the code gate. |
| `ARIHANT_ADAPTER_ID`, `ARIHANT_CONTRACT_VERSION` | Which reviewed adapter and contract version is installed. |
| `ARIHANT_API_BASE_URL`, `ARIHANT_WEBSOCKET_URL`, `ARIHANT_AUTH_URL` | Official Arihant API endpoints (HTTPS only). |
| `ARIHANT_ENVIRONMENT`, `ARIHANT_TIMEZONE` | `sandbox`/`production` and the provider time zone. |
| `ARIHANT_TIMEOUT_MS`, `ARIHANT_REFRESH_INTERVAL_MS` | Future adapter timeout and refresh interval. |
| `ARIHANT_PUBLIC_FEED_TIMEOUT_MS` | Timeout for the public reference feed (1–10000 ms, default 3500). |
| `ARIHANT_INSTRUMENT_PATH`, `ARIHANT_QUOTE_PATH`, `ARIHANT_BOOKING_PATH`, `ARIHANT_STATUS_PATH`, `ARIHANT_DELIVERY_PATH` | Paths from the official API contract. |
| `ARIHANT_ACCOUNT_ID`, `ARIHANT_MEMBER_ID`, `ARIHANT_TERMINAL_ID` | Arihant account identifiers. |
| `ARIHANT_AUTH_METHOD` | Which credential option the contract uses. Leave unused options blank. |
| `ARIHANT_API_KEY`, `ARIHANT_API_SECRET`, `ARIHANT_API_USERNAME`, `ARIHANT_API_PASSWORD`, `ARIHANT_CLIENT_ID`, `ARIHANT_CLIENT_SECRET`, `ARIHANT_TOTP_SECRET`, `ARIHANT_MPIN` | Credential options (server-only). |
| `ARIHANT_WEBHOOK_SECRET` | Secret for verifying Arihant webhooks. |
| `ERP_CONNECTOR_MODE` | `disabled` (default), `export` or `live`. |
| `ERP_CONNECTOR_ID`, `ERP_CONTRACT_VERSION`, `ERP_API_BASE_URL`, `ERP_TENANT_ID`, `ERP_API_KEY`, `ERP_WEBHOOK_SECRET` | Future cloud ERP connector settings. |
| `TWILIO_NOTIFICATIONS_ENABLED`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | SMS notifications (off by default). |
| `META_WHATSAPP_NOTIFICATIONS_ENABLED`, `META_WHATSAPP_PHONE_NUMBER_ID`, `META_WHATSAPP_ACCESS_TOKEN`, `META_WHATSAPP_WEBHOOK_SECRET` | WhatsApp notifications (off by default). |
| `RESEND_NOTIFICATIONS_ENABLED`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Email notifications (off by default). |

### Why live booking stays off

Live booking needs **all** of these at once: `BULLION_EXECUTION_MODE=live`, the exact `ALLOW_LIVE_BULLION_EXECUTION` confirmation, all Supabase and Arihant settings, the exact `ARIHANT_VERIFIED_ADAPTER_APPROVAL` value, **and** a code constant (`VERIFIED_LIVE_ADAPTER_IMPLEMENTED` in `app/api/health/route.ts`, `VERIFIED_ARIHANT_ADAPTER_INSTALLED` in `lib/integrations/arihant/server-config.ts`) that is `false` in this build. Filling in environment values alone can never turn on live trading.

## Database (Supabase)

`supabase/migrations/202607140001_portal_core.sql` is the full V1 schema. Highlights:

- **Tables:** organizations, user profiles, vendors, providers, invitations, memberships, transaction PIN credentials, vendor-provider mappings/rules/limits, provider quotes, rate bookings, booking events and reversals, gold and cash ledger entries, payments, delivery events, portal documents, audit log, integration inbox, accounting outbox, notification outbox.
- **Key functions:** `reserve_booking_exposure`, `record_booking_transaction_pin_result`, `begin_provider_execution`, `resolve_provider_attempt`, `finalize_provider_booking`, `record_booking_payment`, `record_delivery_event`, `reverse_rate_booking`, `expire_stale_booking_reservations`.
- **Vendor-safe views:** `vendor_provider_catalog`, `vendor_effective_limits`, `vendor_executable_quotes`, `vendor_rate_bookings`, `vendor_booking_timeline` (hide base rate and Sunaar margin).
- **Security model:** invite-only sign-up, Vendor = phone OTP, Owner/Accounts = phone OTP + TOTP (`aal2`), append-only financial records, private document bucket (10 MB, PDF/JPEG/PNG/WebP).

How to apply it safely is in `supabase/README.md`. Security rules are in `docs/security-and-storage.md`.

## Tests

```bash
npm test
```

This runs, in order:

| Script | What it checks |
| --- | --- |
| `test:domain` | Money/weight maths, quotes, exposure, ledger and booking state machine (`tests/domain.test.ts`). |
| `test:arihant` | Public feed parsing and normalization, redacted status, assisted handoff rules. |
| `test:demo` | Demo sign-in, lockout and profile editing rules. |
| `test:portal` | Role isolation: a Vendor cannot reach staff screens or data. |
| build + `rendered-html.test.mjs` | Builds the worker and checks the rendered HTML and security headers. |

## Deploy

The app builds to a Cloudflare Worker with `vinext` (`npm run build`, output in `dist/`). `.openai/hosting.json` and `build/sites-vite-plugin.ts` package hosting metadata for the "Sites" hosting target. Security headers (CSP, `X-Frame-Options: DENY`, `nosniff`, Referrer and Permissions policies) are set in `next.config.ts`. Search engines are told not to index the site.

## Folder map

```text
.
├── app/
│   ├── page.tsx                 # Home page: renders the portal app
│   ├── layout.tsx               # HTML shell, page metadata, no-index
│   ├── globals.css              # All portal styles
│   └── api/
│       ├── health/              # Readiness and safeguards report
│       ├── quotes/              # Sandbox quotes from mock providers
│       ├── bookings/            # Fail-closed booking endpoint
│       └── integrations/arihant/
│           ├── rates/           # Normalized public reference rates
│           ├── status/          # Redacted adapter configuration status
│           └── test/            # Fail-closed connection test
├── components/
│   ├── SunaarPortalApp.tsx      # Root: demo gate + portal
│   ├── DemoAccessGate.tsx       # Sandbox sign-in screen
│   ├── BullionOperationsPortal.tsx  # Role menus, dashboards, rate desk, panels
│   ├── ArihantIntegrationConsole.tsx # Live rates tables + API setup screen
│   ├── ArihantAssistedBooking.tsx    # Copy note and open Arihant website
│   └── ProfileManager.tsx       # Sandbox profile admin
├── lib/
│   ├── auth/                    # Roles, demo sign-in, demo profiles, Supabase actor check, PIN hashing
│   ├── domain/                  # Money, quotes, exposure, ledger, bookings, ERP events, mock providers
│   ├── integrations/
│   │   ├── arihant/             # Public feed fetcher, mapping, types, redacted config, test fixture
│   │   ├── config.ts            # Fail-closed execution / ERP mode checks
│   │   ├── contracts.ts         # Provider adapter and ERP connector interfaces
│   │   ├── disabled.ts          # Unconfigured adapters that always refuse
│   │   └── accounting-export.ts # Accounting events to CSV / JSON
│   └── supabase/                # Env readers and server-side Supabase clients
├── supabase/
│   ├── README.md                # How to apply the schema and bootstrap the first Owner
│   └── migrations/              # Full PostgreSQL schema, RLS, RPCs, views
├── docs/
│   ├── integration-activation.md # Ordered checklist before any live adapter
│   ├── production-readiness.md   # Platform and financial checks before release
│   └── security-and-storage.md   # Identity, RLS isolation, private documents
├── tests/                       # Node test files
├── worker/index.ts              # Cloudflare Worker entry
├── build/sites-vite-plugin.ts   # Copies hosting metadata into dist after build
├── .env.example                 # All configuration names (no values)
├── next.config.ts               # Security headers
└── vite.config.ts               # vinext + Cloudflare plugin setup
```

## Good to know

- **Nothing here places a real order.** Every booking path is a simulation or refuses with an error code. Real Arihant orders happen only on Arihant's own website, done by a person.
- **The demo accounts are public on purpose.** They live in `lib/auth/demo-access.ts`, are shown on the sign-in screen, and work only in the browser sandbox. Never reuse them anywhere real.
- **Rates are reference only.** Arihant's public feed has no provider timestamp or tradable guarantee, so rows are always labelled `timestamp_unknown`, `shadow`, not tradable.
- **Supabase is not wired into the UI yet.** The schema, RLS and server clients are ready, but the screens still use sandbox data. Apply the migration only to a separate non-production project first.
- **Do not scrape or automate Arihant.** The docs require an official, versioned API contract and sandbox credentials before a real adapter is written.
- **Before going live,** follow `docs/integration-activation.md` and `docs/production-readiness.md` in order.
- **Related repos:** `sunaar-bullion-android` and `sunaar-bullion-extension` are vendor-side tools that report Arihant BUY attempts to a separate n8n + Google Sheets collector. This portal does not call that collector; it is the office-side desk.
