# Security, identity, and private documents

## Identity model

The portal is invite-only. Supabase Auth proves the phone/email identity;
`organization_memberships` is the sole role and tenant authority. JWT user
metadata is never accepted as a role or vendor id.

- Vendor: phone OTP (`aal1`) and exactly one bound vendor membership.
- Accounts: phone OTP plus verified TOTP (`aal2`).
- Owner: phone OTP plus verified TOTP (`aal2`).
- Suspended/revoked memberships fail every helper and RLS policy immediately.

Disable public sign-up in Supabase. Admin-created Auth users must carry the
short-lived invitation UUID in `app_metadata.portal_invitation_id`; the database
trigger verifies the invited address and consumes it once. The first Owner uses
the documented service-role bootstrap, not a bypass account.

Transaction PINs are separate from login. Hash them only on the server with
`hashTransactionPin`; the database stores salt/digest/iteration metadata and the
deployment stores the pepper. Never log a PIN, accept it in a query string, or
put it in audit metadata. The service verifies the digest and passes only its
boolean result to the service-role-only `record_booking_transaction_pin_result`
RPC. That RPC serializes failures, locks the credential for 15 minutes after five
failures, and records a short-lived booking-bound authorization. A locked account
remains locked even if a concurrent request later reports success. The protected
route must derive the user id from the authenticated actor and must never accept
the verification result from the request body.

## RLS isolation model

Base quote and booking tables contain private commercial components. Vendor
sessions cannot select those tables; they use these projections:

- `vendor_provider_catalog`
- `vendor_effective_limits`
- `vendor_executable_quotes`
- `vendor_rate_bookings`
- `vendor_booking_timeline`

The projections omit base bullion rate, Sunaar adjustment, adapter/contract
configuration, and secret-store identifiers. Ledgers, payments, deliveries,
documents, and reversals use `auth.uid()` membership checks for the row's vendor.
Owner/Accounts access additionally requires an `aal2` JWT. Anonymous users have
no table, view, function, or Storage access.

The vendor projections intentionally use definer-view semantics because their
underlying commercial tables are staff-only. Each projection is a security
barrier and contains its own row-correlated `is_vendor_member(organization_id,
vendor_id)` condition. This is a reviewed exception to the normal
`security_invoker=true` preference; never add a new authenticated definer view
without an equivalent explicit tenant predicate and isolation test.

Before release, exercise at least these tests with real RLS-scoped JWTs:

1. Vendor A can read its safe quote, booking, ledger, payment, delivery, and
   document rows.
2. Vendor A gets zero rows for Vendor B even when it supplies Vendor B's UUID.
3. Vendor A cannot select `provider_quotes`, `rate_bookings`, provider rules,
   mappings, audit, integration inbox, or outbox.
4. Accounts/Owner at `aal1` cannot access staff data; `aal2` restores only their
   assigned organization.
5. An expired/suspended/revoked membership immediately loses access.
6. Replayed idempotency keys return the same booking only for the identical
   request; conflicting reuse fails.
7. UPDATE/DELETE of confirmed financial fields, posted payments, ledger rows,
   booking events, delivery events, reversals, and audit rows fails.
8. A reversal creates opposite linked entries; it never edits the originals.

## Private Storage workflow

The migration creates a non-public `portal-private-documents` bucket with a
10 MB object limit and PDF/JPEG/PNG/WebP allowlist. The path format is:

`<organization-uuid>/<vendor-uuid>/<document-uuid>/<safe-filename>`

Upload workflow:

1. A protected server endpoint authorizes the booking/payment/delivery owner and
   creates `portal_documents` in `pending_upload` with an unpredictable document
   UUID and exact path.
2. The authenticated actor uploads once to that exact path. Storage RLS requires
   the pending metadata row, matching `uploaded_by`, and matching membership.
3. A server worker reads object metadata, checks MIME magic bytes (not only the
   header), scans malware, calculates SHA-256 and size, then marks metadata
   `ready`.
4. Download endpoints authorize the metadata row and issue short-lived signed
   URLs. Do not expose a permanent public URL.
5. Replacement/upsert is disabled. Corrections create a new document and mark
   the superseded metadata `void`; retention deletion uses a reviewed service
   workflow.

Externally confirmed bookings require a ready `booking_proof` row in the same
database transaction. Vendor users cannot create external confirmations.

Storage RLS additionally requires `portal_documents.status = 'ready'` before
object bytes can be read. Pending, unscanned, void, or metadata-only documents
must never be downloadable, including by their uploader.

## Secrets and logging

The service-role key, PIN pepper, provider/ERP credentials, webhook secrets, and
notification credentials are server-only deployment values. Never prefix them
with `NEXT_PUBLIC_`, store them in database JSON, send them to telemetry, or
include them in error responses. `credentials_secret_name` is only a secret-store
identifier.

Allowlist log fields. Provider payloads are reduced to normalized columns plus a
SHA-256 hash. Webhook bodies are hashed after signature verification; raw bodies
should have a short, controlled diagnostic retention only if legal/security
review explicitly approves it.
