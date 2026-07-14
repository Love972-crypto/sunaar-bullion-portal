# Production readiness checklist

The portal is not ready for real bullion execution merely because the UI builds.
Complete this checklist in order and retain evidence for each approval.

## Platform

- Separate Supabase projects and credentials exist for development, staging, and
  production.
- Public Auth sign-up is disabled; phone OTP delivery and TOTP recovery are
  tested without bypass accounts.
- RLS vendor-cross-access tests pass with real JWTs and AAL1/AAL2 sessions.
- Database backups, point-in-time recovery, migration rollback, alerting, and
  restore drills are verified.
- Service-role and integration keys are stored in the deployment secret manager,
  least-privileged, rotated, and absent from builds/logs.
- CSRF/origin checks, body schemas, idempotency, request rate limits, safe error
  mapping, and request IDs protect every write endpoint.
- Private uploads pass size, type, magic-byte, malware, hash, signed-URL, and
  retention tests.

## Financial invariants

- Integer mg/paise calculations and rounding fixtures match agreed examples.
- Per-cut, India-day, outstanding, and pending exposure limits are exercised
  under concurrent requests.
- Duplicate confirmation, delayed webhook, explicit failure, timeout, and
  ambiguous lookup tests preserve exactly-one booking.
- One provider quote can reserve exactly one API booking; a second client or
  idempotency reference is rejected and the consumed quote is never recycled.
- Disabling the organization, vendor, provider, or provider mapping after
  reservation but before execution blocks the outbound claim and releases the
  pending exposure safely.
- PIN failures, lock expiry, concurrent attempts, and a replayed execution claim
  pass database-level tests before a provider adapter is enabled.
- Provider confirmation creates one allocation, one payable, one accounting
  event, and no unbalanced ledger accounts.
- Dispatch/receipt movements preserve total fine gold across accounts.
- Partial/full payments and linked Owner reversals reconcile exactly.
- Confirmed snapshots and append-only records reject UPDATE/DELETE.

## Controlled rollout

1. Contract tests against provider and ERP sandboxes.
2. Shadow quotes with zero execution and daily manual comparison.
3. Owner/Accounts low-quantity controlled execution.
4. Two-vendor pilot with small limits and per-booking reconciliation.
5. Expand only after provider, physical gold, cash, ERP, and notification records
   agree for every pilot transaction.

Monitor stale quotes, provider latency/error/unknown outcomes, reservation age,
reconciliation queue, cash exposure, delivery ageing, outbox backlog, document
scan failures, OTP/MFA/PIN abuse, RLS denials, and notification failures. A kill
switch must set provider mode and provider database status to disabled without
requiring a redeploy.
