export type DomainErrorCode =
  | "INVALID_INTEGER"
  | "INVALID_TIMESTAMP"
  | "INVALID_RATE"
  | "INVALID_WEIGHT"
  | "INVALID_ADJUSTMENT"
  | "INVALID_QUOTE_TTL"
  | "QUOTE_EXPIRED"
  | "RATE_EXPIRED"
  | "ADJUSTMENT_NOT_EFFECTIVE"
  | "VENDOR_MISMATCH"
  | "EXPOSURE_LIMIT_EXCEEDED"
  | "BOOKING_NOT_FOUND"
  | "BOOKING_ALREADY_EXISTS"
  | "INVALID_BOOKING_TRANSITION"
  | "PROVIDER_CONFIRMATION_REQUIRED"
  | "PROVIDER_MISMATCH"
  | "IDEMPOTENCY_CONFLICT"
  | "INVALID_PAYEE"
  | "UNBALANCED_LEDGER"
  | "INVALID_LEDGER";

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
