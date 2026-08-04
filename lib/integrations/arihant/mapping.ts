import type {
  ArihantDecimal,
  ArihantNormalizedRate,
  ArihantNormalizedSpotCard,
  ArihantProviderDisplayKind,
  ArihantQuoteMetadata,
  ArihantQuoteStatus,
  ArihantRateMappingInput,
  ArihantSpotCardMappingInput,
} from "./types";

const DECIMAL_PATTERN = /^(?:0|[1-9]\d{0,14})(?:\.\d{1,6})?$/;
const SIGNED_DECIMAL_PATTERN = /^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,6})?$/;
const SAFE_IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export class ArihantNormalizationError extends Error {
  readonly code = "ARIHANT_NORMALIZATION_FAILED";

  constructor(message: string) {
    super(message);
    this.name = "ArihantNormalizationError";
  }
}

export interface ArihantMappingContext {
  mode: "sandbox" | "shadow" | "live";
  /** True only inside a code-reviewed, contract-tested provider adapter. */
  verifiedAdapter: boolean;
  providerMarkedTradable: boolean;
  servedAt: string | Date;
}

function safeText(value: string, label: string, maximumLength = 160): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maximumLength) {
    throw new ArihantNormalizationError(`${label} is missing or invalid.`);
  }
  return normalized;
}

function safeIdentifier(value: string, label: string): string {
  const normalized = safeText(value, label, 128);
  if (!SAFE_IDENTIFIER_PATTERN.test(normalized)) {
    throw new ArihantNormalizationError(`${label} contains unsupported characters.`);
  }
  return normalized;
}

function decimal(
  value: ArihantDecimal | null,
  label: string,
  allowSigned = false,
): ArihantDecimal | null {
  if (value === null) return null;
  const pattern = allowSigned ? SIGNED_DECIMAL_PATTERN : DECIMAL_PATTERN;
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new ArihantNormalizationError(
      allowSigned
        ? `${label} must be a decimal string.`
        : `${label} must be a non-negative decimal string.`,
    );
  }
  return value;
}

function optionalText(
  value: string | null | undefined,
  label: string,
  maximumLength: number,
): string | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  return safeText(value, label, maximumLength);
}

function displayKind(
  value: ArihantProviderDisplayKind | undefined,
): ArihantProviderDisplayKind {
  return value ?? "rate_unverified";
}

function allowsSignedReferenceValue(
  dataOrigin: ArihantRateMappingInput["dataOrigin"],
  kind: ArihantProviderDisplayKind,
): boolean {
  return dataOrigin === "public_reference_feed" && kind === "adjustment_unverified";
}

function compareDecimals(left: ArihantDecimal, right: ArihantDecimal): number {
  const [leftInteger, leftFraction = ""] = left.split(".");
  const [rightInteger, rightFraction = ""] = right.split(".");
  const scale = Math.max(leftFraction.length, rightFraction.length);
  const leftScaled = BigInt(leftInteger + leftFraction.padEnd(scale, "0"));
  const rightScaled = BigInt(rightInteger + rightFraction.padEnd(scale, "0"));
  return leftScaled < rightScaled ? -1 : leftScaled > rightScaled ? 1 : 0;
}

function isoTimestamp(value: string | Date, label: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new ArihantNormalizationError(`${label} must be a valid timestamp.`);
  }
  return date.toISOString();
}

function nullableTimestamp(value: string | null): string | null {
  return value === null ? null : isoTimestamp(value, "Provider timestamp");
}

function calendarDate(value: string | null): string | null {
  if (value === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ArihantNormalizationError("Contract date must be an ISO calendar date.");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ArihantNormalizationError("Contract date is not a real calendar date.");
  }
  return value;
}

function quoteMetadata(
  providerQuoteId: string,
  observedAtInput: string | null,
  context: ArihantMappingContext,
): { metadata: ArihantQuoteMetadata; live: boolean; tradable: boolean } {
  const servedAt = isoTimestamp(context.servedAt, "Served timestamp");
  const observedAt = nullableTimestamp(observedAtInput);

  if (context.mode === "live" && !context.verifiedAdapter) {
    throw new ArihantNormalizationError(
      "Live mapping requires a code-reviewed, contract-tested adapter.",
    );
  }
  const live = context.mode === "live" && context.verifiedAdapter;
  let quoteAgeMs: number | null = null;
  let status: ArihantQuoteStatus;

  if (context.mode === "sandbox") {
    status = "sandbox_non_live";
  } else if (observedAt === null) {
    status = "timestamp_unknown";
  } else {
    quoteAgeMs = Math.max(0, Date.parse(servedAt) - Date.parse(observedAt));
    status = quoteAgeMs <= 15_000 ? "fresh" : quoteAgeMs <= 60_000 ? "delayed" : "stale";
  }

  return {
    metadata: {
      providerQuoteId: safeIdentifier(providerQuoteId, "Provider quote id"),
      observedAt,
      quoteAgeMs,
      status,
    },
    live,
    tradable: live && context.providerMarkedTradable && status === "fresh",
  };
}

function assertRange(low: ArihantDecimal | null, high: ArihantDecimal | null): void {
  if (low !== null && high !== null && compareDecimals(low, high) > 0) {
    throw new ArihantNormalizationError("Low cannot be greater than high.");
  }
}

export function mapArihantRate(
  input: ArihantRateMappingInput,
  context: ArihantMappingContext,
): ArihantNormalizedRate {
  if (context.mode === "live" && input.dataOrigin !== "verified_provider") {
    throw new ArihantNormalizationError(
      "Live rates must originate from the verified provider adapter.",
    );
  }
  const providerDisplayKind = displayKind(input.providerDisplayKind);
  const allowSigned = allowsSignedReferenceValue(
    input.dataOrigin,
    providerDisplayKind,
  );
  const buy = decimal(input.buy, "Buy", allowSigned);
  const sell = decimal(input.sell, "Sell", allowSigned);
  const low = decimal(input.low, "Low", allowSigned);
  const high = decimal(input.high, "High", allowSigned);
  if (buy === null && sell === null) {
    throw new ArihantNormalizationError("At least one of buy or sell must be present.");
  }
  assertRange(low, high);

  if (
    input.purityFineness !== null &&
    (!Number.isInteger(input.purityFineness) ||
      input.purityFineness < 1 ||
      input.purityFineness > 999)
  ) {
    throw new ArihantNormalizationError("Purity fineness must be an integer from 1 to 999.");
  }
  if (input.origin === "imported" && input.imported !== true) {
    throw new ArihantNormalizationError("Imported origin must carry imported=true.");
  }
  if (input.origin === "india" && input.imported === true) {
    throw new ArihantNormalizationError("India origin cannot carry imported=true.");
  }
  if (input.settlement === "dated_contract" && !input.contractLabel?.trim()) {
    throw new ArihantNormalizationError("A dated contract requires its provider label.");
  }

  const quote = quoteMetadata(input.providerQuoteId, input.observedAt, context);
  return {
    dataOrigin: input.dataOrigin,
    marketTab: input.marketTab,
    category: input.category,
    instrument: {
      code: safeIdentifier(input.instrumentCode, "Instrument code"),
      name: safeText(input.instrumentName, "Instrument name"),
      metal: input.metal,
      purityFineness: input.purityFineness,
      purityLabel:
        input.purityLabel === null
          ? null
          : input.purityLabel === undefined
            ? input.purityFineness?.toString() ?? null
            : safeText(input.purityLabel, "Purity label", 32),
      weightValue: decimal(input.weightValue, "Weight"),
      weightUnit: input.weightUnit,
      origin: input.origin,
      bisCertified: input.bisCertified,
      imported: input.imported,
      contractLabel:
        input.contractLabel === null
          ? null
          : safeText(input.contractLabel, "Contract label", 64),
      contractDate: calendarDate(input.contractDate),
      settlement: input.settlement,
      gstIncluded: input.gstIncluded,
    },
    currency: input.currency,
    priceBasis: input.priceBasis,
    buy,
    sell,
    low,
    high,
    providerMessage: optionalText(input.providerMessage, "Provider message", 512),
    providerDisplayKind,
    quote: quote.metadata,
    live: quote.live,
    tradable: quote.tradable,
  };
}

export function mapArihantSpotCard(
  input: ArihantSpotCardMappingInput,
  context: ArihantMappingContext,
): ArihantNormalizedSpotCard {
  if (context.mode === "live" && input.dataOrigin !== "verified_provider") {
    throw new ArihantNormalizationError(
      "Live spot cards must originate from the verified provider adapter.",
    );
  }
  const providerDisplayKind = displayKind(input.providerDisplayKind);
  const allowSigned =
    input.dataOrigin === "public_reference_feed" &&
    providerDisplayKind === "adjustment_unverified";
  const value = decimal(input.value, "Spot value", allowSigned);
  const buy = decimal(input.buy ?? null, "Spot buy", allowSigned);
  const sell = decimal(input.sell ?? null, "Spot sell", allowSigned);
  const low = decimal(input.low, "Spot low", allowSigned);
  const high = decimal(input.high, "Spot high", allowSigned);
  if (value === null) {
    throw new ArihantNormalizationError("Spot value is required.");
  }
  assertRange(low, high);
  const quote = quoteMetadata(input.providerQuoteId, input.observedAt, context);

  return {
    id: safeIdentifier(input.id, "Spot card id"),
    dataOrigin: input.dataOrigin,
    marketTab: input.marketTab,
    category: "spot",
    code: safeIdentifier(input.code, "Spot card code"),
    name: safeText(input.name, "Spot card name"),
    metal: input.metal,
    currency: input.currency,
    priceBasis: input.priceBasis,
    value,
    buy,
    sell,
    low,
    high,
    providerMessage: optionalText(input.providerMessage, "Provider message", 512),
    providerDisplayKind,
    quote: quote.metadata,
    live: quote.live,
    tradable: quote.tradable,
  };
}
