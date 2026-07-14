import { isFinanciallyConfirmed } from "./bookings";
import { DomainError } from "./errors";
import type {
  ERPAccountingEvent,
  ERPOutboxRecord,
  FineGoldBooking,
  IsoTimestamp,
  LedgerTransaction,
} from "./types";

export function createBookingConfirmedAccountingEvent(input: {
  id: string;
  booking: FineGoldBooking;
  occurredAt: IsoTimestamp;
  correlationId: string;
}): Extract<ERPAccountingEvent, { type: "bullion.booking.confirmed" }> {
  if (!isFinanciallyConfirmed(input.booking)) {
    throw new DomainError(
      "PROVIDER_CONFIRMATION_REQUIRED",
      "ERP confirmation events require a live provider-confirmed booking.",
    );
  }
  const confirmation = input.booking.providerConfirmation;
  if (!confirmation?.providerBookingId) {
    throw new DomainError(
      "PROVIDER_CONFIRMATION_REQUIRED",
      "Provider booking id is required for ERP export.",
    );
  }
  return {
    id: input.id,
    version: 1,
    type: "bullion.booking.confirmed",
    occurredAt: input.occurredAt,
    correlationId: input.correlationId,
    payload: {
      bookingId: input.booking.id,
      vendorId: input.booking.quote.vendorId,
      provider: confirmation.provider,
      providerBookingId: confirmation.providerBookingId,
      fineGoldMilligrams: input.booking.quote.fineGoldMilligrams,
      amountPaise: input.booking.quote.totalAmountPaise,
      providerFeePaise: input.booking.quote.providerFeePaise,
      taxPaise: input.booking.quote.taxPaise,
      payeeId: input.booking.selectedPayee.id,
    },
  };
}

export function createLedgerPostedAccountingEvent(input: {
  id: string;
  transaction: LedgerTransaction;
  occurredAt: IsoTimestamp;
  correlationId: string;
}): Extract<ERPAccountingEvent, { type: "bullion.ledger.posted" }> {
  if (input.transaction.status !== "posted") {
    throw new DomainError(
      "INVALID_LEDGER",
      "Only posted ledger transactions can be exported to ERP.",
    );
  }
  return {
    id: input.id,
    version: 1,
    type: "bullion.ledger.posted",
    occurredAt: input.occurredAt,
    correlationId: input.correlationId,
    payload: {
      transactionId: input.transaction.id,
      bookingId: input.transaction.bookingId,
    },
  };
}

export function createERPOutboxRecord(input: {
  id: string;
  event: ERPAccountingEvent;
  createdAt: IsoTimestamp;
}): ERPOutboxRecord {
  if (!input.id.trim() || !input.event.id.trim()) {
    throw new DomainError(
      "INVALID_LEDGER",
      "Outbox and event ids are required.",
    );
  }
  return {
    id: input.id.trim(),
    destination: "erp",
    event: input.event,
    status: "pending",
    attempts: 0,
    createdAt: input.createdAt,
    nextAttemptAt: input.createdAt,
    deliveredAt: null,
    lastError: null,
    idempotencyKey: `erp:${input.event.id}:v${input.event.version}`,
  };
}
