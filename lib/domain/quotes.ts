import { DomainError } from "./errors";
import {
  addRateAdjustment,
  calculateFineGoldAmount,
  isoTimestamp,
  paise,
  safeAddNonNegative,
  signedPaise,
  timestampMs,
} from "./money";
import type {
  FineGoldQuote,
  IsoTimestamp,
  Milligrams,
  ProviderQuoteSnapshot,
  TradeSide,
  VendorRateAdjustment,
} from "./types";

export const DEFAULT_QUOTE_TTL_SECONDS = 60;
export const MAX_QUOTE_TTL_SECONDS = 300;

export interface CreateFineGoldQuoteInput {
  id: string;
  vendorId: string;
  side: TradeSide;
  fineGoldMilligrams: Milligrams;
  providerQuote: ProviderQuoteSnapshot;
  vendorAdjustment: VendorRateAdjustment;
  quotedAt: IsoTimestamp;
  ttlSeconds?: number;
}

function assertNonEmpty(value: string, label: string): void {
  if (!value.trim()) {
    throw new DomainError("INVALID_INTEGER", `${label} is required.`);
  }
}

export function isQuoteExpired(
  quote: FineGoldQuote,
  at: IsoTimestamp,
): boolean {
  return timestampMs(at) >= timestampMs(quote.expiresAt);
}

export function createFineGoldQuote(
  input: CreateFineGoldQuoteInput,
): FineGoldQuote {
  assertNonEmpty(input.id, "Quote id");
  assertNonEmpty(input.vendorId, "Vendor id");

  const providerQuote = input.providerQuote;
  const providerRate = providerQuote.rate;
  if (providerRate.product !== "XAU_999" || providerQuote.product !== "XAU_999") {
    throw new DomainError("INVALID_RATE", "Only XAU_999 rates can price this quote.");
  }
  if (
    providerQuote.vendorId !== input.vendorId ||
    providerQuote.side !== input.side ||
    providerQuote.fineGoldMilligrams !== input.fineGoldMilligrams ||
    providerQuote.provider !== providerRate.provider
  ) {
    throw new DomainError(
      "VENDOR_MISMATCH",
      "Provider quote must match vendor, side, weight, and rate provider.",
    );
  }
  if (
    input.vendorAdjustment.vendorId !== input.vendorId ||
    input.vendorAdjustment.product !== "XAU_999"
  ) {
    throw new DomainError(
      "VENDOR_MISMATCH",
      "The rate adjustment must belong to the quoted vendor and product.",
    );
  }

  const quotedAtMs = timestampMs(input.quotedAt);
  if (
    quotedAtMs < timestampMs(providerRate.observedAt) ||
    quotedAtMs >= timestampMs(providerRate.validUntil) ||
    quotedAtMs < timestampMs(providerQuote.quotedAt) ||
    quotedAtMs >= timestampMs(providerQuote.expiresAt)
  ) {
    throw new DomainError("RATE_EXPIRED", "The provider rate has expired.");
  }
  if (
    !input.vendorAdjustment.reason.trim() ||
    !input.vendorAdjustment.approvedBy.trim()
  ) {
    throw new DomainError(
      "INVALID_ADJUSTMENT",
      "Vendor adjustment reason and approver are required.",
    );
  }
  if (
    quotedAtMs < timestampMs(input.vendorAdjustment.effectiveFrom) ||
    (input.vendorAdjustment.effectiveUntil !== null &&
      quotedAtMs >= timestampMs(input.vendorAdjustment.effectiveUntil))
  ) {
    throw new DomainError(
      "ADJUSTMENT_NOT_EFFECTIVE",
      "The vendor adjustment is not effective at quote time.",
    );
  }

  const ttlSeconds = input.ttlSeconds ?? DEFAULT_QUOTE_TTL_SECONDS;
  if (
    !Number.isSafeInteger(ttlSeconds) ||
    ttlSeconds <= 0 ||
    ttlSeconds > MAX_QUOTE_TTL_SECONDS
  ) {
    throw new DomainError(
      "INVALID_QUOTE_TTL",
      `Quote TTL must be an integer from 1 to ${MAX_QUOTE_TTL_SECONDS} seconds.`,
    );
  }

  const requestedExpiry = quotedAtMs + ttlSeconds * 1_000;
  const expiryMs = Math.min(
    requestedExpiry,
    timestampMs(providerRate.validUntil),
    timestampMs(providerQuote.expiresAt),
    input.vendorAdjustment.effectiveUntil === null
      ? requestedExpiry
      : timestampMs(input.vendorAdjustment.effectiveUntil),
  );
  if (expiryMs <= quotedAtMs) {
    throw new DomainError("RATE_EXPIRED", "No positive quote validity remains.");
  }

  const effectiveRate = addRateAdjustment(
    providerRate.ratePaisePerGram,
    input.vendorAdjustment.adjustmentPaisePerGram,
  );
  const baseAmount = calculateFineGoldAmount(
    providerRate.ratePaisePerGram,
    input.fineGoldMilligrams,
  );
  const totalAmount = calculateFineGoldAmount(
    effectiveRate,
    input.fineGoldMilligrams,
  );
  const expectedProviderTotal = safeAddNonNegative(
    safeAddNonNegative(baseAmount, providerQuote.providerFeePaise),
    providerQuote.taxPaise,
  );
  if (providerQuote.providerTotalPaise !== expectedProviderTotal) {
    throw new DomainError(
      "INVALID_RATE",
      "Provider quote fee, tax, and total snapshot is inconsistent.",
    );
  }
  const subtotal = paise(
    safeAddNonNegative(totalAmount, providerQuote.providerFeePaise),
  );
  const finalTotal = paise(safeAddNonNegative(subtotal, providerQuote.taxPaise));
  const live =
    providerQuote.mode === "live" &&
    providerQuote.live &&
    providerQuote.tradable &&
    providerRate.mode === "live" &&
    providerRate.live &&
    providerRate.tradable;

  return {
    id: input.id.trim(),
    vendorId: input.vendorId.trim(),
    product: "XAU_999",
    side: input.side,
    fineGoldMilligrams: input.fineGoldMilligrams,
    currency: "INR",
    baseRatePaisePerGram: providerRate.ratePaisePerGram,
    vendorAdjustmentPaisePerGram:
      input.vendorAdjustment.adjustmentPaisePerGram,
    effectiveRatePaisePerGram: effectiveRate,
    baseAmountPaise: baseAmount,
    adjustmentAmountPaise: signedPaise(totalAmount - baseAmount),
    metalAmountPaise: totalAmount,
    providerFeePaise: providerQuote.providerFeePaise,
    taxPaise: providerQuote.taxPaise,
    subtotalPaise: subtotal,
    totalAmountPaise: finalTotal,
    quotedAt: input.quotedAt,
    expiresAt: isoTimestamp(new Date(expiryMs)),
    providerRate,
    providerQuoteId: providerQuote.providerQuoteId,
    mode: live ? "live" : "sandbox",
    live,
    nonLiveReason: live
      ? null
      : providerQuote.mode === "sandbox" || !providerQuote.live
        ? "sandbox_provider"
        : "non_tradable_rate",
  };
}
