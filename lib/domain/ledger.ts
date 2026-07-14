import { isFinanciallyConfirmed } from "./bookings";
import { DomainError } from "./errors";
import type {
  FineGoldBooking,
  IsoTimestamp,
  LedgerEntry,
  LedgerTransaction,
  Payee,
} from "./types";

export function assertPayeeEligibleForPayout(payee: Payee): void {
  const bank = payee.bankAccount;
  if (
    !payee.active ||
    payee.verificationStatus !== "verified" ||
    !payee.verifiedAt ||
    !payee.verifiedBy ||
    !bank.accountHolderName.trim() ||
    !bank.bankName.trim() ||
    !/^X{4,}\d{4}$/.test(bank.maskedAccountNumber) ||
    !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bank.ifsc)
  ) {
    throw new DomainError(
      "INVALID_PAYEE",
      "Payout payee must be active, verified, and have valid masked bank details.",
    );
  }
}

function validateEntries(entries: readonly LedgerEntry[]): void {
  if (entries.length < 2) {
    throw new DomainError(
      "INVALID_LEDGER",
      "A ledger transaction requires at least two entries.",
    );
  }
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) {
    throw new DomainError("INVALID_LEDGER", "Ledger entry ids must be unique.");
  }

  let debits = BigInt(0);
  let credits = BigInt(0);
  for (const entry of entries) {
    if (
      !entry.id.trim() ||
      !entry.accountCode.trim() ||
      !entry.memo.trim() ||
      !Number.isSafeInteger(entry.amountPaise) ||
      entry.amountPaise <= 0
    ) {
      throw new DomainError(
        "INVALID_LEDGER",
        "Ledger entries require ids, accounts, memos, and positive integer paise.",
      );
    }
    if (entry.direction === "debit") debits += BigInt(entry.amountPaise);
    else credits += BigInt(entry.amountPaise);
  }
  if (debits !== credits) {
    throw new DomainError(
      "UNBALANCED_LEDGER",
      "Ledger debits and credits must balance exactly in paise.",
    );
  }
}

export function createLedgerTransaction(input: {
  id: string;
  bookingId?: string | null;
  entries: readonly LedgerEntry[];
  occurredAt: IsoTimestamp;
  correlationId: string;
}): LedgerTransaction {
  if (!input.id.trim() || !input.correlationId.trim()) {
    throw new DomainError(
      "INVALID_LEDGER",
      "Ledger transaction id and correlation id are required.",
    );
  }
  validateEntries(input.entries);
  const bookingId = input.bookingId ?? null;
  if (
    bookingId &&
    input.entries.some(
      (entry) => entry.bookingId !== null && entry.bookingId !== bookingId,
    )
  ) {
    throw new DomainError(
      "INVALID_LEDGER",
      "Ledger entries cannot reference a different booking.",
    );
  }
  return {
    id: input.id.trim(),
    currency: "INR",
    bookingId,
    status: "pending",
    entries: input.entries.map((entry) => ({ ...entry })),
    occurredAt: input.occurredAt,
    correlationId: input.correlationId.trim(),
  };
}

export function createBookingLedgerTransaction(input: {
  id: string;
  booking: FineGoldBooking;
  entries: readonly LedgerEntry[];
  occurredAt: IsoTimestamp;
  correlationId: string;
}): LedgerTransaction {
  if (!isFinanciallyConfirmed(input.booking)) {
    throw new DomainError(
      "PROVIDER_CONFIRMATION_REQUIRED",
      "Ledger posting requires a live provider-confirmed financial booking.",
    );
  }
  if (
    input.entries.some(
      (entry) =>
        entry.bookingId !== null && entry.bookingId !== input.booking.id,
    )
  ) {
    throw new DomainError(
      "INVALID_LEDGER",
      "All booking ledger entries must reference the same booking.",
    );
  }
  return createLedgerTransaction({
    id: input.id,
    bookingId: input.booking.id,
    entries: input.entries,
    occurredAt: input.occurredAt,
    correlationId: input.correlationId,
  });
}

export function postLedgerTransaction(
  transaction: LedgerTransaction,
): LedgerTransaction {
  if (transaction.status !== "pending") {
    throw new DomainError(
      "INVALID_LEDGER",
      "Only pending ledger transactions can be posted.",
    );
  }
  validateEntries(transaction.entries);
  return { ...transaction, status: "posted" };
}
