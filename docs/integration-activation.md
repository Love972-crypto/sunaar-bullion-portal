# Provider and ERP activation

Both integration boundaries are intentionally disabled. Environment variables
alone do not supply an implementation, and the included unconfigured adapters
always throw a safe activation error. This prevents mock data or a half-mapped
contract from executing a financial transaction.

## Arihant/provider contract gate

Obtain the official Swagger/OpenAPI file, Postman collection, SDK, or signed API
specification plus sandbox credentials. Do not scrape the provider portal or use
browser automation.

The reviewed contract mapping must document:

- authentication and credential rotation;
- sandbox and production base URLs;
- quote units, purity, currency, fees, tax, timestamp, expiry, and rounding;
- client-reference/idempotency guarantees;
- exact booking request and all success/failure/timeout responses;
- lookup by client reference after an ambiguous timeout;
- provider reference uniqueness and partial-fill behaviour;
- webhook signature algorithm, replay window, event IDs, and IP/network rules;
- delivery events and their ordering guarantees;
- rate limits, maintenance windows, support/escalation, and reconciliation files.

An adapter may report `executionCapability: "live"` only after contract tests
prove all of the following:

1. mg/paise normalization and half-up total rounding match the provider.
2. Expired or changed quotes fail without slippage.
3. Exact quantity is required; partial fill is rejected in V1.
4. Replaying the same client reference creates exactly one booking.
5. Explicit failure creates no ledger entry and releases exposure.
6. Timeout/unknown enters reconciliation and lookup does not execute again.
7. Webhook signatures and event replay deduplication are enforced.
8. Secrets and raw sensitive payloads never reach browser responses or logs.

Activation sequence:

1. Keep `BULLION_EXECUTION_MODE=disabled` while implementing contract tests.
2. Use `shadow` only for non-executing quote comparison and reconciliation.
3. Set the reviewed adapter ID and exact contract version.
4. Complete sandbox and controlled low-quantity live evidence; record Owner and
   finance approvals outside environment files.
5. In the same reviewed code change that installs the contract-tested adapter,
   replace the code-owned `VERIFIED_LIVE_ADAPTER_IMPLEMENTED=false` health gate
   and require the exact `ARIHANT_VERIFIED_ADAPTER_APPROVAL` deployment value.
   Environment values alone must never make a build report live readiness.
6. Set `BULLION_EXECUTION_MODE=live` and the exact
   `ALLOW_LIVE_BULLION_EXECUTION=I_UNDERSTAND_LIVE_FINANCIAL_IMPACT` flag through
   the deployment secret manager.
7. `assertProviderExecutionAllowed` must pass immediately before each execute
   call. Provider database status and vendor mapping/limits must also be live.

Any missing/mismatched setting, non-HTTPS endpoint, disabled mode, shadow-only
adapter, or contract-version mismatch fails closed. Never fall back to a manual
or simulated success. Accounts/Owner can enter a genuinely external booking only
with provider reference, timestamp, exact quantity/rate and ready proof; it is
labelled `externally_confirmed`.

## Provider call sequence

1. Persist normalized quotes with a hash of the allowlisted response fields.
2. Call `reserve_booking_exposure` with the browser's unique idempotency key.
   The quote is consumed atomically and can never back another booking.
3. Read PIN hash material only with the service role, verify PBKDF2 server-side,
   then call `record_booking_transaction_pin_result`. The RPC atomically records
   failure/lock state and binds a successful check to that reserved booking.
   Never accept its `p_succeeded` value from a browser. Five failures lock the
   credential for 15 minutes; a locked credential cannot be reset by a success.
4. Call `begin_provider_execution` exactly once. It rechecks the organization,
   vendor, provider and mapping kill switches plus the recent PIN authorization,
   then claims the outbound attempt. A replay raises and must proceed only to
   lookup/reconciliation—never a second execute. Execute with the immutable
   client reference.
5. Explicit success: verify exact snapshot and call
   `finalize_provider_booking`.
6. Explicit failure: call `resolve_provider_attempt(..., 'provider_failed')`.
7. Timeout/uncertain response: call
   `resolve_provider_attempt(..., 'reconciliation_required')`, then only
   `getBooking(clientReference)` until resolved. Never execute again.

`/api/health` must remain `sandbox`/`contract-pending` until both the deployment
approval and the code-owned verified-adapter gate are present. Merely filling in
credentials is not evidence that a live adapter exists.

## ERP contract gate

Until the cloud ERP is selected, `accounting_outbox` is the durable authority and
`accountingEventsToJson` / `accountingEventsToCsv` provide deterministic,
validated exports. Exporting does not mark an event posted; reconciliation must
record the ERP posting ID.

For the selected ERP, document and test party identifiers, account/tax codes,
booking/payment/reversal mappings, date/time semantics, maximum field lengths,
idempotency, batch size, rate limits, error taxonomy, webhooks/polling, and
reconciliation reports. The connector must return `posted`, `already_posted`,
`rejected`, or retryable `unavailable` without mutating portal bookings.

ERP worker rules:

- Claim pending rows with a database lock/lease and bounded batch.
- Send `idempotency_key` on every attempt and persist the external posting ID.
- Use exponential backoff with jitter for unavailable responses.
- Move permanent validation failures to reconciliation/dead-letter review.
- A failed ERP sync never reverses or edits a confirmed bullion booking.
- ERP callbacks can update posting status only; they cannot alter the booking
  snapshot or ledgers.
- Enable `ERP_CONNECTOR_MODE=live` only when connector ID and contract version
  exactly match the reviewed implementation and every endpoint is HTTPS.

## Notifications

SMS, WhatsApp, and email stay disabled independently until consent, templates,
sender identity, webhook verification, encryption, and retry/deduplication tests
pass. Enqueue only after the business transaction commits. A notification
failure never changes booking, ledger, payment, delivery, or ERP state.
