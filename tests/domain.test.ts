import assert from "node:assert/strict";
import test from "node:test";

import {
  DomainError,
  MockArihantProviderAdapter,
  MockSimilarProviderAdapter,
  assertPayeeEligibleForPayout,
  calculateFineGoldAmount,
  checkExposure,
  createBookingConfirmedAccountingEvent,
  createBookingLedgerTransaction,
  createERPOutboxRecord,
  createFineGoldQuote,
  createLedgerTransaction,
  isFinanciallyConfirmed,
  isQuoteExpired,
  isoTimestamp,
  milligrams,
  nonNegativeMilligrams,
  paise,
  paisePerGram,
  postLedgerTransaction,
  signedPaisePerGram,
  transitionBooking,
  type FineGoldBooking,
  type FineGoldQuote,
  type ProviderBookingResult,
  type ProviderQuoteSnapshot,
  type ProviderRateSnapshot,
  type VendorExposureLimit,
  type VendorExposureSnapshot,
  type VendorRateAdjustment,
} from "../lib/domain/index";

const NOW = isoTimestamp("2026-07-14T10:00:00.000Z");
const PLUS_30_SECONDS = isoTimestamp("2026-07-14T10:00:30.000Z");
const PLUS_60_SECONDS = isoTimestamp("2026-07-14T10:01:00.000Z");
const PLUS_2_MINUTES = isoTimestamp("2026-07-14T10:02:00.000Z");

function liveRate(provider: "arihant" | "similar" = "arihant"): ProviderRateSnapshot {
  return {
    id: `${provider}-rate-live-1`,
    provider,
    product: "XAU_999",
    ratePaisePerGram: paisePerGram(865_000),
    observedAt: NOW,
    validUntil: PLUS_2_MINUTES,
    mode: "live",
    live: true,
    tradable: true,
    providerReference: `${provider}:live:rate:1`,
  };
}

function adjustment(
  vendorId = "vendor-1",
  value = -500,
): VendorRateAdjustment {
  return {
    vendorId,
    product: "XAU_999",
    adjustmentPaisePerGram: signedPaisePerGram(value),
    reason: "Contracted vendor spread",
    effectiveFrom: isoTimestamp("2026-07-14T09:00:00.000Z"),
    effectiveUntil: isoTimestamp("2026-07-14T11:00:00.000Z"),
    approvedBy: "owner@example.com",
  };
}

function selectedPayee(vendorId = "vendor-1") {
  return {
    id: `payee-${vendorId}`,
    kind: "vendor" as const,
    legalName: "Vendor One Pvt Ltd",
    vendorId,
    bankAccount: {
      accountHolderName: "Vendor One Pvt Ltd",
      bankName: "HDFC Bank",
      maskedAccountNumber: "XXXXXXXX1234",
      ifsc: "HDFC0001234",
    },
    verificationStatus: "verified" as const,
    verifiedAt: NOW,
    verifiedBy: "finance@example.com",
    active: true,
  };
}

function liveProviderQuote(input: {
  vendorId?: string;
  weight?: number;
  provider?: "arihant" | "similar";
  providerFeePaise?: number;
  taxPaise?: number;
} = {}): ProviderQuoteSnapshot {
  const vendorId = input.vendorId ?? "vendor-1";
  const weight = milligrams(input.weight ?? 1_500);
  const rate = liveRate(input.provider);
  const base = calculateFineGoldAmount(rate.ratePaisePerGram, weight);
  const fee = paise(input.providerFeePaise ?? 0);
  const tax = paise(input.taxPaise ?? 0);
  return {
    providerQuoteId: `${rate.provider}-quote-live-1`,
    provider: rate.provider,
    requestId: "provider-request-1",
    vendorId,
    product: "XAU_999",
    side: "buy",
    fineGoldMilligrams: weight,
    rate,
    providerFeePaise: fee,
    taxPaise: tax,
    providerTotalPaise: paise(base + fee + tax),
    quotedAt: NOW,
    expiresAt: PLUS_2_MINUTES,
    mode: "live",
    live: true,
    tradable: true,
  };
}

function quote(input: {
  providerQuote?: ProviderQuoteSnapshot;
  vendorId?: string;
  weight?: number;
  adjustmentValue?: number;
  ttlSeconds?: number;
} = {}): FineGoldQuote {
  const vendorId = input.vendorId ?? "vendor-1";
  const weight = input.weight ?? 1_500;
  return createFineGoldQuote({
    id: "quote-1",
    vendorId,
    side: "buy",
    fineGoldMilligrams: milligrams(weight),
    providerQuote:
      input.providerQuote ?? liveProviderQuote({ vendorId, weight }),
    vendorAdjustment: adjustment(vendorId, input.adjustmentValue ?? -500),
    quotedAt: NOW,
    ttlSeconds: input.ttlSeconds,
  });
}

function exposureLimit(vendorId = "vendor-1"): VendorExposureLimit {
  return {
    vendorId,
    enabled: true,
    maxPerCutFineGoldMilligrams: milligrams(50_000),
    maxDailyFineGoldMilligrams: milligrams(100_000),
    maxRupeeExposurePaise: paise(100_000_000),
    allowedProviders: ["arihant", "similar"],
    allowedPayeeKinds: ["vendor", "provider"],
    effectiveFrom: isoTimestamp("2026-07-14T00:00:00.000Z"),
    effectiveUntil: isoTimestamp("2026-07-15T00:00:00.000Z"),
  };
}

function exposureSnapshot(vendorId = "vendor-1"): VendorExposureSnapshot {
  return {
    vendorId,
    businessDate: "2026-07-14",
    bookedTodayFineGoldMilligrams: nonNegativeMilligrams(0),
    openFineGoldMilligrams: nonNegativeMilligrams(0),
    openNotionalPaise: paise(0),
    measuredAt: NOW,
  };
}

function createLiveBooking(): FineGoldBooking {
  return transitionBooking(null, {
    kind: "create",
    idempotencyKey: "create-booking-001",
    bookingId: "booking-1",
    quote: quote(),
    selectedPayee: selectedPayee(),
    exposureLimit: exposureLimit(),
    exposureSnapshot: exposureSnapshot(),
    at: PLUS_30_SECONDS,
  }).booking;
}

function liveConfirmation(
  overrides: Partial<ProviderBookingResult> = {},
): ProviderBookingResult {
  return {
    bookingId: "booking-1",
    provider: "arihant",
    providerBookingId: "ARI-LIVE-1001",
    providerReference: "arihant:live:booking:1001",
    outcome: "confirmed",
    mode: "live",
    live: true,
    confirmed: true,
    respondedAt: PLUS_30_SECONDS,
    message: "Live booking confirmed.",
    ...overrides,
  };
}

function confirmBooking(pending = createLiveBooking()): FineGoldBooking {
  return transitionBooking(pending, {
    kind: "record_provider_result",
    idempotencyKey: "confirm-booking-001",
    result: liveConfirmation(),
    at: PLUS_30_SECONDS,
  }).booking;
}

test("uses integer paise and milligram math with half-away-from-zero rounding", () => {
  assert.equal(calculateFineGoldAmount(paisePerGram(865_000), milligrams(1_500)), 1_297_500);
  assert.equal(calculateFineGoldAmount(paisePerGram(1), milligrams(500)), 1);

  const calculated = quote();
  assert.equal(calculated.baseRatePaisePerGram, 865_000);
  assert.equal(calculated.effectiveRatePaisePerGram, 864_500);
  assert.equal(calculated.baseAmountPaise, 1_297_500);
  assert.equal(calculated.adjustmentAmountPaise, -750);
  assert.equal(calculated.metalAmountPaise, 1_296_750);
  assert.equal(calculated.totalAmountPaise, 1_296_750);
});

test("snapshots provider fee and tax into subtotal and final quote total", () => {
  const calculated = quote({
    providerQuote: liveProviderQuote({ providerFeePaise: 2_000, taxPaise: 3_000 }),
  });
  assert.equal(calculated.metalAmountPaise, 1_296_750);
  assert.equal(calculated.providerFeePaise, 2_000);
  assert.equal(calculated.taxPaise, 3_000);
  assert.equal(calculated.subtotalPaise, 1_298_750);
  assert.equal(calculated.totalAmountPaise, 1_301_750);
});

test("caps quote validity and treats the expiry instant as expired", () => {
  const calculated = quote({ ttlSeconds: 60 });
  assert.equal(calculated.expiresAt, PLUS_60_SECONDS);
  assert.equal(isQuoteExpired(calculated, PLUS_30_SECONDS), false);
  assert.equal(isQuoteExpired(calculated, PLUS_60_SECONDS), true);

  assert.throws(
    () => quote({ ttlSeconds: 301 }),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_QUOTE_TTL",
  );
});

test("checks per-cut, daily grams, and projected rupee exposure", () => {
  const calculated = quote();
  const allowed = checkExposure({
    quote: calculated,
    limit: exposureLimit(),
    snapshot: exposureSnapshot(),
    selectedPayee: selectedPayee(),
    at: PLUS_30_SECONDS,
  });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.projectedOpenFineGoldMilligrams, 1_500);
  assert.equal(allowed.projectedDailyFineGoldMilligrams, 1_500);
  assert.equal(allowed.projectedOpenNotionalPaise, 1_296_750);

  const restrictive = {
    ...exposureLimit(),
    maxPerCutFineGoldMilligrams: milligrams(1_000),
    maxDailyFineGoldMilligrams: milligrams(1_000),
    maxRupeeExposurePaise: paise(1_000_000),
  };
  const denied = checkExposure({
    quote: calculated,
    limit: restrictive,
    snapshot: exposureSnapshot(),
    selectedPayee: selectedPayee(),
    at: PLUS_30_SECONDS,
  });
  assert.equal(denied.allowed, false);
  assert.deepEqual(denied.breaches, [
    "per_cut_weight_limit",
    "daily_weight_limit",
    "rupee_exposure_limit",
  ]);
});

test("enforces provider and payee-kind allowlists before live exposure is reserved", () => {
  const calculated = quote();
  const restricted = {
    ...exposureLimit(),
    allowedProviders: ["similar" as const],
    allowedPayeeKinds: ["provider" as const],
  };
  const denied = checkExposure({
    quote: calculated,
    limit: restricted,
    snapshot: exposureSnapshot(),
    selectedPayee: selectedPayee(),
    at: PLUS_30_SECONDS,
  });
  assert.equal(denied.allowed, false);
  assert.deepEqual(denied.breaches, [
    "provider_not_allowed",
    "payee_kind_not_allowed",
  ]);

  assert.throws(
    () =>
      transitionBooking(null, {
        kind: "create",
        idempotencyKey: "inactive-payee-001",
        bookingId: "booking-inactive-payee",
        quote: calculated,
        selectedPayee: { ...selectedPayee(), active: false },
        exposureLimit: exposureLimit(),
        exposureSnapshot: exposureSnapshot(),
        at: PLUS_30_SECONDS,
      }),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_PAYEE",
  );
});

test("Arihant and similar mock adapters label every read and write as sandbox non-live", async () => {
  for (const provider of [
    new MockArihantProviderAdapter(),
    new MockSimilarProviderAdapter({ ratePaisePerGram: 866_000 }),
  ]) {
    const providerQuote = await provider.quote({
      requestId: `request-${provider.name}`,
      vendorId: "vendor-1",
      product: "XAU_999",
      side: "buy",
      fineGoldMilligrams: milligrams(1_500),
      requestedAt: NOW,
    });
    assert.equal(providerQuote.mode, "sandbox");
    assert.equal(providerQuote.live, false);
    assert.equal(providerQuote.tradable, false);

    const sandboxQuote = quote({ providerQuote });
    assert.equal(sandboxQuote.mode, "sandbox");
    assert.equal(sandboxQuote.live, false);
    assert.equal(sandboxQuote.nonLiveReason, "sandbox_provider");

    const write = await provider.execute({
      bookingId: `booking-${provider.name}`,
      quote: sandboxQuote,
      selectedPayee: selectedPayee(),
      requestedAt: PLUS_30_SECONDS,
    });
    assert.equal(write.outcome, "sandbox_recorded");
    assert.equal(write.mode, "sandbox");
    assert.equal(write.live, false);
    assert.equal(write.confirmed, false);
    assert.equal(write.providerBookingId, null);

    const status = await provider.getBooking("sandbox-provider-id", PLUS_30_SECONDS);
    const delivery = await provider.getDelivery("sandbox-provider-id", PLUS_30_SECONDS);
    assert.equal(status.status, "sandbox_non_live");
    assert.equal(status.live, false);
    assert.equal(delivery.status, "not_allocated");
    assert.equal(delivery.live, false);
  }
});

test("sandbox booking records can never transition into financial bookings", async () => {
  const provider = new MockArihantProviderAdapter();
  const providerQuote = await provider.quote({
    requestId: "sandbox-request-1",
    vendorId: "vendor-1",
    product: "XAU_999",
    side: "buy",
    fineGoldMilligrams: milligrams(1_500),
    requestedAt: NOW,
  });
  const sandboxQuote = quote({ providerQuote });
  const created = transitionBooking(null, {
    kind: "create",
    idempotencyKey: "sandbox-create-001",
    bookingId: "sandbox-booking-1",
    quote: sandboxQuote,
    selectedPayee: selectedPayee(),
    exposureLimit: exposureLimit(),
    exposureSnapshot: exposureSnapshot(),
    at: PLUS_30_SECONDS,
  });
  assert.equal(created.booking.status, "sandbox_non_live");
  assert.equal(created.booking.financialState, "non_live");
  assert.equal(created.booking.exposureState, "not_reserved");
  assert.equal(isFinanciallyConfirmed(created.booking), false);

  assert.throws(
    () =>
      transitionBooking(created.booking, {
        kind: "record_provider_result",
        idempotencyKey: "sandbox-confirm-001",
        result: liveConfirmation({ bookingId: created.booking.id }),
        at: PLUS_30_SECONDS,
      }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "INVALID_BOOKING_TRANSITION",
  );
});

test("live create stays unconfirmed until a matching live provider confirmation arrives", () => {
  const pending = createLiveBooking();
  assert.equal(pending.status, "pending_provider_confirmation");
  assert.equal(pending.financialState, "unconfirmed");
  assert.equal(pending.exposureState, "reserved");
  assert.equal(isFinanciallyConfirmed(pending), false);

  assert.throws(
    () =>
      transitionBooking(pending, {
        kind: "record_provider_result",
        idempotencyKey: "confirm-booking-bad",
        result: liveConfirmation({
          mode: "sandbox",
          live: false,
          confirmed: false,
          providerBookingId: null,
        }),
        at: PLUS_30_SECONDS,
      }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "PROVIDER_CONFIRMATION_REQUIRED",
  );

  const confirmed = confirmBooking(pending);
  assert.equal(confirmed.status, "confirmed");
  assert.equal(confirmed.financialState, "confirmed");
  assert.equal(confirmed.exposureState, "consumed");
  assert.equal(isFinanciallyConfirmed(confirmed), true);
});

test("booking commands replay idempotently and reject key reuse with a changed payload", () => {
  const pending = createLiveBooking();
  const command = {
    kind: "record_provider_result" as const,
    idempotencyKey: "confirm-idempotent-001",
    result: liveConfirmation(),
    at: PLUS_30_SECONDS,
  };
  const first = transitionBooking(pending, command);
  const replay = transitionBooking(first.booking, command);
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.events.length, 0);
  assert.deepEqual(replay.booking, first.booking);

  assert.throws(
    () =>
      transitionBooking(first.booking, {
        ...command,
        result: { ...command.result, providerReference: "changed-reference" },
      }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "IDEMPOTENCY_CONFLICT",
  );
});

test("ambiguous provider execution enters reconciliation without financial confirmation", () => {
  const pending = createLiveBooking();
  const reconciled = transitionBooking(pending, {
    kind: "record_provider_result",
    idempotencyKey: "reconcile-booking-001",
    result: liveConfirmation({
      providerBookingId: null,
      providerReference: "arihant:live:unknown:1",
      outcome: "reconciliation_required",
      confirmed: false,
      message: "Provider timed out after accepting the request; status is unknown.",
    }),
    at: PLUS_30_SECONDS,
  });
  assert.equal(reconciled.booking.status, "reconciliation_required");
  assert.equal(reconciled.booking.financialState, "unconfirmed");
  assert.equal(reconciled.booking.exposureState, "reserved");
  assert.equal(isFinanciallyConfirmed(reconciled.booking), false);
  assert.equal(reconciled.events[0]?.financial, false);
});

test("delivery advances allocated, dispatched, received and cannot skip a state", () => {
  const confirmed = confirmBooking();
  const baseDelivery = {
    provider: "arihant" as const,
    providerBookingId: "ARI-LIVE-1001",
    mode: "live" as const,
    live: true,
    checkedAt: PLUS_30_SECONDS,
    allocationReference: "ALLOC-1001",
    trackingReference: null,
    dispatchedAt: null,
    receivedAt: null,
    exceptionReason: null,
  };

  assert.throws(
    () =>
      transitionBooking(confirmed, {
        kind: "record_delivery",
        idempotencyKey: "delivery-skip-001",
        result: {
          ...baseDelivery,
          status: "dispatched",
          trackingReference: "TRACK-1001",
          dispatchedAt: PLUS_30_SECONDS,
        },
        at: PLUS_30_SECONDS,
      }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "INVALID_BOOKING_TRANSITION",
  );

  const allocated = transitionBooking(confirmed, {
    kind: "record_delivery",
    idempotencyKey: "delivery-allocate-001",
    result: { ...baseDelivery, status: "allocated" },
    at: PLUS_30_SECONDS,
  }).booking;
  const dispatched = transitionBooking(allocated, {
    kind: "record_delivery",
    idempotencyKey: "delivery-dispatch-001",
    result: {
      ...baseDelivery,
      status: "dispatched",
      trackingReference: "TRACK-1001",
      dispatchedAt: PLUS_30_SECONDS,
    },
    at: PLUS_30_SECONDS,
  }).booking;
  const received = transitionBooking(dispatched, {
    kind: "record_delivery",
    idempotencyKey: "delivery-received-001",
    result: {
      ...baseDelivery,
      status: "received",
      trackingReference: "TRACK-1001",
      dispatchedAt: PLUS_30_SECONDS,
      receivedAt: PLUS_60_SECONDS,
    },
    at: PLUS_60_SECONDS,
  }).booking;

  assert.equal(allocated.deliveryStatus, "allocated");
  assert.equal(dispatched.deliveryStatus, "dispatched");
  assert.equal(received.deliveryStatus, "received");
  assert.equal(isFinanciallyConfirmed(received), true);
});

test("expired quotes and breached exposure cannot create live bookings", () => {
  assert.throws(
    () =>
      transitionBooking(null, {
        kind: "create",
        idempotencyKey: "expired-create-001",
        bookingId: "booking-expired",
        quote: quote({ ttlSeconds: 30 }),
        selectedPayee: selectedPayee(),
        exposureLimit: exposureLimit(),
        exposureSnapshot: exposureSnapshot(),
        at: PLUS_60_SECONDS,
      }),
    (error: unknown) => error instanceof DomainError && error.code === "QUOTE_EXPIRED",
  );

  const restrictive = {
    ...exposureLimit(),
    maxPerCutFineGoldMilligrams: milligrams(1_000),
  };
  assert.throws(
    () =>
      transitionBooking(null, {
        kind: "create",
        idempotencyKey: "exposure-create-001",
        bookingId: "booking-exposure",
        quote: quote(),
        selectedPayee: selectedPayee(),
        exposureLimit: restrictive,
        exposureSnapshot: exposureSnapshot(),
        at: PLUS_30_SECONDS,
      }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "EXPOSURE_LIMIT_EXCEEDED",
  );
});

test("ledger and ERP outbox are gated by live provider confirmation and exact balance", () => {
  const pending = createLiveBooking();
  const amount = pending.quote.totalAmountPaise;
  const entries = [
    {
      id: "entry-debit",
      accountCode: "VENDOR_RECEIVABLE",
      direction: "debit" as const,
      amountPaise: amount,
      vendorId: pending.quote.vendorId,
      payeeId: null,
      bookingId: pending.id,
      memo: "Fine-gold booking receivable",
    },
    {
      id: "entry-credit",
      accountCode: "GOLD_BOOKING_CLEARING",
      direction: "credit" as const,
      amountPaise: amount,
      vendorId: pending.quote.vendorId,
      payeeId: null,
      bookingId: pending.id,
      memo: "Fine-gold booking clearing",
    },
  ];

  assert.throws(
    () =>
      createBookingLedgerTransaction({
        id: "ledger-pending",
        booking: pending,
        entries,
        occurredAt: PLUS_30_SECONDS,
        correlationId: "corr-booking-1",
      }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "PROVIDER_CONFIRMATION_REQUIRED",
  );

  assert.throws(
    () =>
      createLedgerTransaction({
        id: "ledger-unbalanced",
        entries: [{ ...entries[0], amountPaise: paise(amount + 1) }, entries[1]],
        occurredAt: PLUS_30_SECONDS,
        correlationId: "corr-unbalanced",
      }),
    (error: unknown) => error instanceof DomainError && error.code === "UNBALANCED_LEDGER",
  );

  const confirmed = confirmBooking(pending);
  const transaction = postLedgerTransaction(
    createBookingLedgerTransaction({
      id: "ledger-confirmed",
      booking: confirmed,
      entries,
      occurredAt: PLUS_30_SECONDS,
      correlationId: "corr-booking-1",
    }),
  );
  const accountingEvent = createBookingConfirmedAccountingEvent({
    id: "event-booking-confirmed-1",
    booking: confirmed,
    occurredAt: PLUS_30_SECONDS,
    correlationId: "corr-booking-1",
  });
  const outbox = createERPOutboxRecord({
    id: "outbox-1",
    event: accountingEvent,
    createdAt: PLUS_30_SECONDS,
  });
  assert.equal(transaction.status, "posted");
  assert.equal(accountingEvent.type, "bullion.booking.confirmed");
  assert.equal(outbox.status, "pending");
  assert.equal(outbox.attempts, 0);
  assert.equal(outbox.idempotencyKey, "erp:event-booking-confirmed-1:v1");
});

test("payout payees require active verified bank details", () => {
  const verified = {
    id: "payee-1",
    kind: "vendor" as const,
    legalName: "Vendor One Pvt Ltd",
    vendorId: "vendor-1",
    bankAccount: {
      accountHolderName: "Vendor One Pvt Ltd",
      bankName: "HDFC Bank",
      maskedAccountNumber: "XXXXXXXX1234",
      ifsc: "HDFC0001234",
    },
    verificationStatus: "verified" as const,
    verifiedAt: NOW,
    verifiedBy: "finance@example.com",
    active: true,
  };
  assert.doesNotThrow(() => assertPayeeEligibleForPayout(verified));
  assert.throws(
    () => assertPayeeEligibleForPayout({ ...verified, verificationStatus: "pending" }),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_PAYEE",
  );
});
