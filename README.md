# Sunaar Bullion Desk

Separate React 19 operations portal for Sunaar's 999 fine-gold rate booking,
vendor exposure, delivery, payments, reconciliation and audit workflows.

## Current deployment mode

This build is an intentionally **fail-closed private sandbox**:

- Arihant and alternate provider quotes are simulated and clearly labelled.
- No provider order, payment or metal movement can execute.
- `/api/bookings` rejects writes until a reviewed provider adapter is installed.
- Environment values alone cannot turn on live booking.

The portal demonstrates Owner, Accounts and Vendor dashboards, including the
Owner's versioned ₹/gram adjustment, final-only vendor quotes, provider/payee
selection, three-decimal gram quantities, transaction-PIN confirmation,
payments, deliveries, ERP reconciliation and audit views.

## Stack

- Next.js / React 19 / TypeScript
- Motion for accessible UI transitions
- Supabase PostgreSQL, RLS, Auth and private Storage schema
- Server-only bullion provider and ERP connector contracts
- Cloudflare vinext runtime for Sites hosting

## Commands

```bash
npm install
npm run dev
npm run lint
npm run typecheck
npm test
```

`npm test` covers integer paise/milligram calculations, quote expiry, exposure,
idempotency, provider ambiguity, ledgers, delivery transitions, fail-closed API
behavior and production server rendering.

## Live activation

Do not enable live flags from this repository alone. Complete the official
Arihant contract mapping, Supabase project bootstrap, real-JWT RLS tests and ERP
connector verification first. The ordered checklist is in
`docs/integration-activation.md`; production safeguards are in
`docs/production-readiness.md`.
