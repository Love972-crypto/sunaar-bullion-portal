import { DomainError } from "./errors";
import type {
  Brand,
  IsoTimestamp,
  Milligrams,
  Paise,
  PaisePerGram,
  SignedPaisePerGram,
} from "./types";

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const MILLIGRAMS_PER_GRAM = BigInt(1_000);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new DomainError("INVALID_INTEGER", `${label} must be a safe integer.`);
  }
}

export function paise(value: number): Paise {
  assertSafeInteger(value, "Paise");
  if (value < 0) {
    throw new DomainError("INVALID_INTEGER", "Paise cannot be negative.");
  }
  return value as Paise;
}

export function paisePerGram(value: number): PaisePerGram {
  assertSafeInteger(value, "Paise per gram");
  if (value <= 0) {
    throw new DomainError("INVALID_RATE", "Paise per gram must be positive.");
  }
  return value as PaisePerGram;
}

export function signedPaisePerGram(value: number): SignedPaisePerGram {
  assertSafeInteger(value, "Rate adjustment");
  return value as SignedPaisePerGram;
}

export function milligrams(value: number): Milligrams {
  assertSafeInteger(value, "Milligrams");
  if (value <= 0) {
    throw new DomainError("INVALID_WEIGHT", "Fine-gold milligrams must be positive.");
  }
  return value as Milligrams;
}

export function nonNegativeMilligrams(value: number): Milligrams {
  assertSafeInteger(value, "Milligrams");
  if (value < 0) {
    throw new DomainError("INVALID_WEIGHT", "Milligrams cannot be negative.");
  }
  return value as Milligrams;
}

export function isoTimestamp(value: string | Date): IsoTimestamp {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new DomainError("INVALID_TIMESTAMP", "Timestamp must be a valid ISO date-time.");
  }
  return date.toISOString() as IsoTimestamp;
}

export function timestampMs(value: IsoTimestamp): number {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    throw new DomainError("INVALID_TIMESTAMP", "Timestamp must be a valid ISO date-time.");
  }
  return parsed;
}

function safeBigIntToNumber(value: bigint, label: string): number {
  const absolute = value < ZERO ? -value : value;
  if (absolute > MAX_SAFE_BIGINT) {
    throw new DomainError("INVALID_INTEGER", `${label} exceeds the safe integer range.`);
  }
  return Number(value);
}

/** Rounds halves away from zero and never uses floating-point money math. */
export function roundRatio(numerator: bigint, denominator: bigint): number {
  if (denominator <= ZERO) {
    throw new DomainError("INVALID_INTEGER", "The rounding denominator must be positive.");
  }

  const negative = numerator < ZERO;
  const absolute = negative ? -numerator : numerator;
  const quotient = absolute / denominator;
  const remainder = absolute % denominator;
  const rounded = remainder * TWO >= denominator ? quotient + ONE : quotient;
  return safeBigIntToNumber(negative ? -rounded : rounded, "Rounded amount");
}

export function calculateFineGoldAmount(
  rate: PaisePerGram,
  weight: Milligrams,
): Paise {
  return paise(
    roundRatio(BigInt(rate) * BigInt(weight), MILLIGRAMS_PER_GRAM),
  );
}

export function addRateAdjustment(
  baseRate: PaisePerGram,
  adjustment: SignedPaisePerGram,
): PaisePerGram {
  const result = BigInt(baseRate) + BigInt(adjustment);
  if (result <= ZERO || result > MAX_SAFE_BIGINT) {
    throw new DomainError(
      "INVALID_ADJUSTMENT",
      "The vendor adjustment must leave a positive, safe effective rate.",
    );
  }
  return paisePerGram(Number(result));
}

export function signedPaise(value: number): Brand<number, "SignedPaise"> {
  assertSafeInteger(value, "Signed paise");
  return value as Brand<number, "SignedPaise">;
}

export function safeAddNonNegative(left: number, right: number): number {
  assertSafeInteger(left, "Left operand");
  assertSafeInteger(right, "Right operand");
  if (left < 0 || right < 0) {
    throw new DomainError("INVALID_INTEGER", "Operands cannot be negative.");
  }
  return safeBigIntToNumber(BigInt(left) + BigInt(right), "Integer sum");
}
