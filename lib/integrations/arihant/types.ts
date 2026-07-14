/**
 * Provider-neutral, allowlisted representation of the Arihant rate screen.
 *
 * Decimal market values stay as strings so an adapter never introduces binary
 * floating-point rounding before the provider's official unit/rounding rules
 * have been reviewed.
 */
export type ArihantDecimal = string;

export type ArihantMarketTab = "live_rates" | "silver_rates" | "coins";
export type ArihantMarketCategory = "spot" | "gold" | "silver" | "coin";
export type ArihantMetal = "gold" | "silver";
export type ArihantWeightUnit = "g" | "kg" | "oz" | "tola" | "unspecified";
export type ArihantOrigin = "india" | "imported" | "unspecified";
export type ArihantSettlement =
  | "t_plus_0"
  | "dated_contract"
  | "unspecified";
export type ArihantPriceBasis =
  | "per_gram"
  | "per_10_grams"
  | "per_100_grams"
  | "per_kilogram"
  | "per_troy_ounce"
  | "fx_pair"
  | "provider_display_unit_unverified";
export type ArihantQuoteStatus =
  | "fresh"
  | "delayed"
  | "stale"
  | "timestamp_unknown"
  | "unavailable"
  | "sandbox_non_live";
export type ArihantDataOrigin =
  | "reference_screenshot"
  | "synthetic_sandbox"
  | "verified_provider";

export interface ArihantMarketTabDefinition {
  id: ArihantMarketTab;
  label: string;
  available: boolean;
}

export interface ArihantNormalizedInstrument {
  code: string;
  name: string;
  metal: ArihantMetal;
  purityFineness: number | null;
  purityLabel: string | null;
  weightValue: ArihantDecimal | null;
  weightUnit: ArihantWeightUnit;
  origin: ArihantOrigin;
  bisCertified: boolean | null;
  imported: boolean | null;
  contractLabel: string | null;
  /** Null until an official feed supplies an unambiguous ISO calendar date. */
  contractDate: string | null;
  settlement: ArihantSettlement;
  gstIncluded: boolean;
}

export interface ArihantQuoteMetadata {
  providerQuoteId: string;
  /** The provider timestamp, never the time at which this API served a fixture. */
  observedAt: string | null;
  quoteAgeMs: number | null;
  status: ArihantQuoteStatus;
}

export interface ArihantNormalizedRate {
  dataOrigin: ArihantDataOrigin;
  marketTab: ArihantMarketTab;
  category: ArihantMarketCategory;
  instrument: ArihantNormalizedInstrument;
  currency: "INR" | null;
  priceBasis: ArihantPriceBasis;
  buy: ArihantDecimal | null;
  sell: ArihantDecimal | null;
  low: ArihantDecimal | null;
  high: ArihantDecimal | null;
  quote: ArihantQuoteMetadata;
  live: boolean;
  tradable: boolean;
}

export interface ArihantNormalizedSpotCard {
  id: string;
  dataOrigin: ArihantDataOrigin;
  marketTab: ArihantMarketTab;
  category: "spot";
  code: string;
  name: string;
  metal: ArihantMetal | null;
  currency: "INR" | "USD" | null;
  priceBasis: ArihantPriceBasis;
  value: ArihantDecimal;
  low: ArihantDecimal | null;
  high: ArihantDecimal | null;
  quote: ArihantQuoteMetadata;
  live: boolean;
  tradable: boolean;
}

export interface ArihantNormalizedRateFeed {
  schemaVersion: "arihant-normalized-rates/v1";
  provider: "arihant";
  mode: "sandbox" | "shadow" | "live";
  source: "mixed_sandbox_fixture" | "verified_adapter";
  live: boolean;
  tradable: boolean;
  servedAt: string;
  sourceTimestampVerified: boolean;
  defaultMarketTab: ArihantMarketTab;
  marketTabs: readonly ArihantMarketTabDefinition[];
  spotCards: readonly ArihantNormalizedSpotCard[];
  rates: readonly ArihantNormalizedRate[];
  disclosure: string;
}

/**
 * Allowlisted intermediate shape. A future reviewed adapter must map its exact
 * versioned provider response into this shape; raw provider payloads must not
 * be forwarded to browser code.
 */
export interface ArihantRateMappingInput {
  dataOrigin: ArihantDataOrigin;
  marketTab: ArihantMarketTab;
  category: ArihantMarketCategory;
  instrumentCode: string;
  instrumentName: string;
  metal: ArihantMetal;
  purityFineness: number | null;
  purityLabel?: string | null;
  weightValue: ArihantDecimal | null;
  weightUnit: ArihantWeightUnit;
  origin: ArihantOrigin;
  bisCertified: boolean | null;
  imported: boolean | null;
  contractLabel: string | null;
  contractDate: string | null;
  settlement: ArihantSettlement;
  gstIncluded: boolean;
  currency: "INR" | null;
  priceBasis: ArihantPriceBasis;
  buy: ArihantDecimal | null;
  sell: ArihantDecimal | null;
  low: ArihantDecimal | null;
  high: ArihantDecimal | null;
  providerQuoteId: string;
  observedAt: string | null;
}

export interface ArihantSpotCardMappingInput {
  id: string;
  dataOrigin: ArihantDataOrigin;
  marketTab: ArihantMarketTab;
  code: string;
  name: string;
  metal: ArihantMetal | null;
  currency: "INR" | "USD" | null;
  priceBasis: ArihantPriceBasis;
  value: ArihantDecimal;
  low: ArihantDecimal | null;
  high: ArihantDecimal | null;
  providerQuoteId: string;
  observedAt: string | null;
}
