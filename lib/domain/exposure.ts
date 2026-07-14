import { DomainError } from "./errors";
import { milligrams, paise, safeAddNonNegative, timestampMs } from "./money";
import type {
  ExposureBreachCode,
  ExposureDecision,
  FineGoldQuote,
  IsoTimestamp,
  Payee,
  VendorExposureLimit,
  VendorExposureSnapshot,
} from "./types";

export function checkExposure(input: {
  quote: FineGoldQuote;
  limit: VendorExposureLimit;
  snapshot: VendorExposureSnapshot;
  selectedPayee: Payee;
  at: IsoTimestamp;
}): ExposureDecision {
  const { quote, limit, snapshot, selectedPayee, at } = input;
  if (limit.vendorId !== quote.vendorId || snapshot.vendorId !== quote.vendorId) {
    throw new DomainError(
      "VENDOR_MISMATCH",
      "Quote, limit, and exposure snapshot must belong to the same vendor.",
    );
  }

  const projectedWeight = milligrams(
    safeAddNonNegative(
      snapshot.openFineGoldMilligrams,
      quote.fineGoldMilligrams,
    ),
  );
  const projectedNotional = paise(
    safeAddNonNegative(snapshot.openNotionalPaise, quote.totalAmountPaise),
  );
  const projectedDaily = milligrams(
    safeAddNonNegative(
      snapshot.bookedTodayFineGoldMilligrams,
      quote.fineGoldMilligrams,
    ),
  );
  const atMs = timestampMs(at);
  const effective =
    atMs >= timestampMs(limit.effectiveFrom) &&
    (limit.effectiveUntil === null || atMs < timestampMs(limit.effectiveUntil));
  const breaches: ExposureBreachCode[] = [];

  if (!limit.enabled) breaches.push("trading_disabled");
  if (!effective) breaches.push("limit_not_effective");
  if (!limit.allowedProviders.includes(quote.providerRate.provider)) {
    breaches.push("provider_not_allowed");
  }
  if (!limit.allowedPayeeKinds.includes(selectedPayee.kind)) {
    breaches.push("payee_kind_not_allowed");
  }
  if (quote.fineGoldMilligrams > limit.maxPerCutFineGoldMilligrams) {
    breaches.push("per_cut_weight_limit");
  }
  if (projectedDaily > limit.maxDailyFineGoldMilligrams) {
    breaches.push("daily_weight_limit");
  }
  if (projectedNotional > limit.maxRupeeExposurePaise) {
    breaches.push("rupee_exposure_limit");
  }

  return {
    allowed: breaches.length === 0,
    breaches,
    projectedOpenFineGoldMilligrams: projectedWeight,
    projectedDailyFineGoldMilligrams: projectedDaily,
    projectedOpenNotionalPaise: projectedNotional,
  };
}
