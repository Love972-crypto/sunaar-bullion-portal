# Supabase persistence

`migrations/202607140001_portal_core.sql` is the authoritative V1 schema for the
bullion portal. It creates the organization and invite model, vendor/provider
configuration, immutable quote snapshots, booking state machine, gold and cash
ledgers, payments, delivery events, private document metadata, audit history,
integration inboxes, ERP outbox, notification outbox, RLS, and the private
Storage bucket.

## Apply safely

1. Create a separate non-production Supabase project for the portal.
2. In Auth settings, disable public user sign-up. Enable phone OTP and TOTP MFA.
3. Link the Supabase CLI to the non-production project and run a migration dry
   run/diff before `supabase db push`.
4. Run the RLS isolation checks in `../docs/security-and-storage.md` with two
   different vendor users before any sandbox provider test.
5. Generate current TypeScript database types from the applied project; do not
   hand-edit generated output.
6. Repeat the migration and isolation tests in staging before production.

No sample organization, provider quote, booking, or credential is seeded. A
live-looking provider must never exist without a reviewed adapter and real
sandbox/live activation record.

## First owner bootstrap

Bootstrap is intentionally an administrative server procedure, not a public
signup flow:

1. Using a trusted service-role script, insert the organization and a short-lived
   `owner` row in `portal_invitations` (either phone or email, never both).
2. Create the Supabase Auth user with Admin Auth and include
   `app_metadata.portal_invitation_id` equal to that invitation UUID.
3. The `handle_invited_auth_user` trigger verifies target identity, consumes the
   invitation, creates the profile, and activates the membership atomically.
4. Enrol and verify a TOTP factor before allowing Owner pages or operations.
5. Remove the one-off bootstrap script and rotate any credential exposed to its
   runtime.

Normal Owner, Accounts, and Vendor users follow the same invitation metadata
path. Never create memberships from browser-supplied role or vendor values.

## Transaction boundaries

- `reserve_booking_exposure` locks the vendor, checks the current rule/mapping,
  per-cut limit, India-day usage, outstanding cash exposure, pending exposure,
  quote expiry, and idempotency key before atomically consuming a single-use
  quote and reserving.
- The application verifies the transaction PIN server-side and records the
  boolean result through `record_booking_transaction_pin_result`. The RPC
  serializes failures/lockout and binds success to the reserved booking.
- `begin_provider_execution` is service-role-only, rejects a replayed claim, and
  immediately rechecks organization/vendor/provider/mapping kill switches and
  the recent PIN authorization before permitting the one outbound call.
- `finalize_provider_booking` accepts an exact provider match only. It atomically
  records confirmation, allocation, gold/cash ledgers, audit, and ERP outbox.
- An ambiguous provider response is recorded as `reconciliation_required` and is
  looked up by the existing client reference. It is never blindly re-executed.
- Payment, delivery, and reversal functions post all related ledger/outbox rows
  in the same transaction.

Service-role RPCs are not browser APIs. A server route must authenticate the
actor, enforce origin/CSRF/rate limits, validate the body, and write a request id
before calling one.
