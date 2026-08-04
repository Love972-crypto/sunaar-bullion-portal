import { mapArihantRate, mapArihantSpotCard } from "./mapping";
import type {
  ArihantDataOrigin,
  ArihantMarketCategory,
  ArihantMarketTab,
  ArihantMetal,
  ArihantNormalizedRateFeed,
  ArihantOrigin,
  ArihantProviderDisplayKind,
  ArihantRateMappingInput,
  ArihantSettlement,
  ArihantSpotCardMappingInput,
  ArihantWeightUnit,
} from "./types";

const PUBLIC_FEED_BASE_URL =
  "https://bcast.arihantspot.in/VOTSBroadcastStreaming/Services/xml";
const MAX_PAYLOAD_CHARACTERS = 256_000;
const MAX_ROWS_PER_TAB = 250;
const DEFAULT_TIMEOUT_MS = 3_500;
const MAX_TIMEOUT_MS = 10_000;
const PROVIDER_DECIMAL_PATTERN = /^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,6})?$/;
const PROVIDER_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const UNSAFE_TEXT_CONTROL_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export const ARIHANT_PUBLIC_RATE_ENDPOINTS = Object.freeze({
  gold: Object.freeze({
    label: "Gold",
    marketTab: "live_rates" as const,
    method: "GET" as const,
    url: `${PUBLIC_FEED_BASE_URL}/GetLiveRateByTemplateID/arihant`,
  }),
  silver: Object.freeze({
    label: "Silver",
    marketTab: "silver_rates" as const,
    method: "GET" as const,
    url: `${PUBLIC_FEED_BASE_URL}/GetLiveRateByTemplateID/arihantsilver`,
  }),
  coins: Object.freeze({
    label: "Coin",
    marketTab: "coins" as const,
    method: "POST" as const,
    url: `${PUBLIC_FEED_BASE_URL}/GetLiveRateByTemplateID/arihantcoins`,
  }),
});

type ArihantPublicEndpoint =
  (typeof ARIHANT_PUBLIC_RATE_ENDPOINTS)[keyof typeof ARIHANT_PUBLIC_RATE_ENDPOINTS];

export type ArihantPublicFeedErrorCode =
  | "ARIHANT_PUBLIC_FEED_INVALID_PAYLOAD"
  | "ARIHANT_PUBLIC_FEED_HTTP_ERROR"
  | "ARIHANT_PUBLIC_FEED_TIMEOUT"
  | "ARIHANT_PUBLIC_FEED_UNAVAILABLE";

export class ArihantPublicFeedError extends Error {
  constructor(
    readonly code: ArihantPublicFeedErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ArihantPublicFeedError";
  }
}

export interface ArihantPublicRateRow {
  code: string;
  name: string;
  buy: string | null;
  sell: string | null;
  high: string | null;
  low: string | null;
  message: string | null;
}

export interface ArihantPublicFeedOptions {
  fetchImpl?: typeof fetch;
  servedAt?: string | Date;
  timeoutMs?: number;
}

function invalidPayload(message: string): never {
  throw new ArihantPublicFeedError(
    "ARIHANT_PUBLIC_FEED_INVALID_PAYLOAD",
    message,
  );
}

function providerText(
  value: string,
  label: string,
  maximumLength: number,
): string {
  const normalized = value.trim();
  if (
    !normalized ||
    normalized.length > maximumLength ||
    UNSAFE_TEXT_CONTROL_PATTERN.test(normalized)
  ) {
    invalidPayload(`${label} is missing or invalid.`);
  }
  return normalized;
}

function providerOptionalText(
  value: string,
  label: string,
  maximumLength: number,
): string | null {
  if (value.trim() === "") return null;
  return providerText(value, label, maximumLength);
}

function providerDecimal(value: string, label: string): string | null {
  const normalized = value.trim();
  if (normalized === "" || normalized === "-") return null;
  if (!PROVIDER_DECIMAL_PATTERN.test(normalized)) {
    invalidPayload(`${label} is not a supported decimal value.`);
  }
  return normalized;
}

/**
 * Parse the provider's leading-tab TSV rows without converting decimals to
 * JavaScript numbers. Any structural ambiguity rejects the complete payload;
 * callers can then mark that public tab unavailable without substituting data.
 */
export function parseArihantPublicRatePayload(
  payload: string,
): readonly ArihantPublicRateRow[] {
  if (typeof payload !== "string" || payload.length > MAX_PAYLOAD_CHARACTERS) {
    invalidPayload("Provider payload is missing or too large.");
  }

  const normalizedPayload = payload.replace(/^\uFEFF/, "");
  if (/^\s*<(?:!doctype|html|body)\b/i.test(normalizedPayload)) {
    invalidPayload("Provider returned markup instead of a rate feed.");
  }

  const lines = normalizedPayload
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim() !== "");
  if (lines.length === 0 || lines.length > MAX_ROWS_PER_TAB) {
    invalidPayload("Provider payload has an invalid row count.");
  }

  const seenCodes = new Set<string>();
  return lines.map((line, index) => {
    const columns = line.split("\t");
    if (columns[0]?.trim() === "") columns.shift();
    if (columns.length !== 6 && columns.length !== 7) {
      invalidPayload(`Provider row ${index + 1} has an invalid column count.`);
    }

    const [rawCode, rawName, rawBuy, rawSell, rawHigh, rawLow, rawMessage = ""] =
      columns;
    const code = providerText(rawCode, `Provider row ${index + 1} code`, 128);
    if (!PROVIDER_CODE_PATTERN.test(code)) {
      invalidPayload(`Provider row ${index + 1} code is unsupported.`);
    }
    if (seenCodes.has(code)) {
      invalidPayload(`Provider row ${index + 1} repeats code ${code}.`);
    }
    seenCodes.add(code);

    const buy = providerDecimal(rawBuy, `Provider row ${index + 1} buy`);
    const sell = providerDecimal(rawSell, `Provider row ${index + 1} sell`);
    if (buy === null && sell === null) {
      invalidPayload(`Provider row ${index + 1} has neither buy nor sell.`);
    }

    return {
      code,
      name: providerText(rawName, `Provider row ${index + 1} name`, 160),
      buy,
      sell,
      high: providerDecimal(rawHigh, `Provider row ${index + 1} high`),
      low: providerDecimal(rawLow, `Provider row ${index + 1} low`),
      message: providerOptionalText(
        rawMessage,
        `Provider row ${index + 1} message`,
        512,
      ),
    };
  });
}

function safeTimeout(value: number | undefined): number {
  const timeout = value ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > MAX_TIMEOUT_MS) {
    throw new TypeError(
      `timeoutMs must be an integer from 1 to ${MAX_TIMEOUT_MS}.`,
    );
  }
  return timeout;
}

function normalizedServedAt(value: string | Date | undefined): string {
  const date = value === undefined ? new Date() : value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("servedAt must be a valid timestamp.");
  }
  return date.toISOString();
}

async function readLimitedResponseText(response: Response): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_PAYLOAD_CHARACTERS) {
      invalidPayload("Provider payload is too large.");
    }
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let receivedBytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      receivedBytes += value.byteLength;
      if (receivedBytes > MAX_PAYLOAD_CHARACTERS) {
        await reader.cancel("Arihant public payload exceeded the byte limit.");
        invalidPayload("Provider payload is too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

async function fetchEndpoint(
  endpoint: ArihantPublicEndpoint,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const isPost = endpoint.method === "POST";
    const response = await fetchImpl(endpoint.url, {
      method: endpoint.method,
      body: isPost ? "" : undefined,
      cache: "no-store",
      credentials: "omit",
      // Cloudflare Workers supports manual redirect handling at the edge. Any
      // 3xx remains non-ok below, so the fixed allowlisted endpoint is never
      // followed to another host.
      redirect: "manual",
      headers: {
        Accept: "text/plain",
        ...(isPost
          ? { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" }
          : {}),
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new ArihantPublicFeedError(
        "ARIHANT_PUBLIC_FEED_HTTP_ERROR",
        `Arihant public feed returned HTTP ${response.status}.`,
      );
    }
    const contentLength = Number(response.headers.get("content-length"));
    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_PAYLOAD_CHARACTERS
    ) {
      invalidPayload("Provider payload is too large.");
    }
    return await readLimitedResponseText(response);
  } catch (error) {
    if (error instanceof ArihantPublicFeedError) throw error;
    if (controller.signal.aborted) {
      throw new ArihantPublicFeedError(
        "ARIHANT_PUBLIC_FEED_TIMEOUT",
        "Arihant public feed timed out.",
      );
    }
    throw new ArihantPublicFeedError(
      "ARIHANT_PUBLIC_FEED_UNAVAILABLE",
      "Arihant public feed is unavailable.",
    );
  } finally {
    clearTimeout(timeout);
  }
}

function providerDisplayKind(
  row: ArihantPublicRateRow,
): ArihantProviderDisplayKind {
  const values = [row.buy, row.sell, row.high, row.low];
  return /\bPREMIUM\b/i.test(row.name) ||
    values.some((value) => value?.startsWith("-"))
    ? "adjustment_unverified"
    : "rate_unverified";
}

function metalForRow(
  marketTab: ArihantMarketTab,
  name: string,
): ArihantMetal {
  if (marketTab === "silver_rates") return "silver";
  if (/\bSILVER\b/i.test(name)) return "silver";
  if (marketTab === "live_rates" || /\bGOLD\b/i.test(name)) return "gold";
  invalidPayload("Coin row does not identify its metal.");
}

function categoryForTab(marketTab: ArihantMarketTab): ArihantMarketCategory {
  if (marketTab === "silver_rates") return "silver";
  if (marketTab === "coins") return "coin";
  return "gold";
}

function purityForName(name: string): number | null {
  const match = name.match(/(?:^|\D)(995|999)(?:\D|$)/);
  return match ? Number(match[1]) : null;
}

function weightForName(name: string): {
  weightValue: string | null;
  weightUnit: ArihantWeightUnit;
} {
  const match = name.match(/\b(\d+(?:\.\d+)?)\s*(KG|GM|G)\b(?!\s*\*)/i);
  if (!match) return { weightValue: null, weightUnit: "unspecified" };
  return {
    weightValue: match[1] ?? null,
    weightUnit: match[2]?.toUpperCase() === "KG" ? "kg" : "g",
  };
}

function originForName(name: string): {
  origin: ArihantOrigin;
  imported: boolean | null;
} {
  if (/\bIMP(?:ORTED)?\b/i.test(name)) {
    return { origin: "imported", imported: true };
  }
  if (/\bIND(?:IAN)?\b/i.test(name)) {
    return { origin: "india", imported: false };
  }
  return { origin: "unspecified", imported: null };
}

function contractForName(name: string): {
  contractLabel: string | null;
  settlement: ArihantSettlement;
} {
  if (/\bT\s*\+\s*0\b/i.test(name)) {
    return { contractLabel: null, settlement: "t_plus_0" };
  }
  const dated = name.match(
    /\b\d{1,2}(?:ST|ND|RD|TH)?(?:\s*-\s*\d{1,2}(?:ST|ND|RD|TH)?)?\s+[A-Z]{3,9}\b/i,
  );
  return dated
    ? { contractLabel: dated[0], settlement: "dated_contract" }
    : { contractLabel: null, settlement: "unspecified" };
}

function quoteId(
  marketTab: ArihantMarketTab,
  code: string,
  index: number,
): string {
  return `public-${marketTab}-${code}-${index + 1}`;
}

function rateMappingInput(
  row: ArihantPublicRateRow,
  marketTab: ArihantMarketTab,
  index: number,
): ArihantRateMappingInput {
  const weight = weightForName(row.name);
  const origin = originForName(row.name);
  const contract = contractForName(row.name);
  const purity = purityForName(row.name);
  const displayKind = providerDisplayKind(row);
  return {
    dataOrigin: "public_reference_feed",
    marketTab,
    category: categoryForTab(marketTab),
    instrumentCode: row.code,
    instrumentName: row.name,
    metal: metalForRow(marketTab, row.name),
    purityFineness: purity,
    purityLabel: purity?.toString() ?? null,
    ...weight,
    ...origin,
    bisCertified: /\bBIS\b/i.test(row.name) ? true : null,
    ...contract,
    contractDate: null,
    gstIncluded: /\bWITH\s+GST\b/i.test(row.name) ? true : null,
    currency:
      displayKind === "adjustment_unverified" || /\bUSD\s+INR\b/i.test(row.name)
        ? null
        : "INR",
    priceBasis: "provider_display_unit_unverified",
    buy: row.buy,
    sell: row.sell,
    low: row.low,
    high: row.high,
    providerMessage: row.message,
    providerDisplayKind: displayKind,
    providerQuoteId: quoteId(marketTab, row.code, index),
    observedAt: null,
  };
}

function isSpotRow(
  marketTab: ArihantMarketTab,
  name: string,
): boolean {
  if (marketTab === "live_rates") {
    return /^(?:GOLD|USD INR|GOLD COST(?:ING)?)$/i.test(name.trim());
  }
  if (marketTab === "silver_rates") {
    return /^(?:SILVER|USD INR|SILVER COST(?:ING)?)$/i.test(name.trim());
  }
  return false;
}

function spotMappingInput(
  row: ArihantPublicRateRow,
  marketTab: ArihantMarketTab,
  index: number,
): ArihantSpotCardMappingInput {
  const upperName = row.name.toUpperCase();
  const value = row.sell ?? row.buy;
  if (value === null) invalidPayload("Spot row has no display value.");
  return {
    id: `public-spot-${marketTab}-${row.code}-${index + 1}`,
    dataOrigin: "public_reference_feed" as ArihantDataOrigin,
    marketTab,
    code: row.code,
    name: row.name,
    metal: upperName === "GOLD" ? "gold" : upperName === "SILVER" ? "silver" : null,
    currency: /COST(?:ING)?$/.test(upperName) ? "INR" : null,
    priceBasis: "provider_display_unit_unverified",
    value,
    buy: row.buy,
    sell: row.sell,
    low: row.low,
    high: row.high,
    providerMessage: row.message,
    providerDisplayKind: providerDisplayKind(row),
    providerQuoteId: quoteId(marketTab, row.code, index),
    observedAt: null,
  };
}

export async function fetchArihantPublicRateFeed(
  options: ArihantPublicFeedOptions = {},
): Promise<ArihantNormalizedRateFeed> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new ArihantPublicFeedError(
      "ARIHANT_PUBLIC_FEED_UNAVAILABLE",
      "Arihant public feed transport is unavailable.",
    );
  }
  const servedAt = normalizedServedAt(options.servedAt);
  const timeoutMs = safeTimeout(options.timeoutMs);
  const endpoints = Object.values(ARIHANT_PUBLIC_RATE_ENDPOINTS);
  const results = await Promise.allSettled(
    endpoints.map(async (endpoint) => ({
      endpoint,
      rows: parseArihantPublicRatePayload(
        await fetchEndpoint(endpoint, fetchImpl, timeoutMs),
      ),
    })),
  );
  const successfulResults = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  if (successfulResults.length === 0) {
    const firstFailure = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (firstFailure?.reason instanceof ArihantPublicFeedError) {
      throw firstFailure.reason;
    }
    throw new ArihantPublicFeedError(
      "ARIHANT_PUBLIC_FEED_UNAVAILABLE",
      "Arihant public feeds are unavailable.",
    );
  }
  const availableTabs = new Set(
    successfulResults.map(({ endpoint }) => endpoint.marketTab),
  );
  const warnings = results.flatMap((result, index) =>
    result.status === "rejected"
      ? [
          `${endpoints[index]!.label} public reference feed is temporarily unavailable.`,
        ]
      : [],
  );
  const partial = warnings.length > 0;
  const rowsByTab = successfulResults.map(({ endpoint, rows }) => ({
    marketTab: endpoint.marketTab,
    rows,
  }));
  const context = {
    mode: "shadow" as const,
    verifiedAdapter: false,
    providerMarkedTradable: false,
    servedAt,
  };

  const spotCards = rowsByTab.flatMap(({ marketTab, rows }) =>
    rows.flatMap((row, index) =>
      isSpotRow(marketTab, row.name)
        ? [mapArihantSpotCard(spotMappingInput(row, marketTab, index), context)]
        : [],
    ),
  );
  const rates = rowsByTab.flatMap(({ marketTab, rows }) =>
    rows.flatMap((row, index) =>
      isSpotRow(marketTab, row.name)
        ? []
        : [mapArihantRate(rateMappingInput(row, marketTab, index), context)],
    ),
  );

  return {
    schemaVersion: "arihant-normalized-rates/v1",
    provider: "arihant",
    mode: "shadow",
    source: "public_reference_feed",
    live: false,
    tradable: false,
    servedAt,
    sourceTimestampVerified: false,
    partial,
    warnings,
    defaultMarketTab:
      endpoints.find((endpoint) => availableTabs.has(endpoint.marketTab))!
        .marketTab,
    marketTabs: [
      {
        id: "live_rates",
        label: "LIVE RATES",
        available: availableTabs.has("live_rates"),
      },
      {
        id: "silver_rates",
        label: "SILVER RATES",
        available: availableTabs.has("silver_rates"),
      },
      { id: "coins", label: "COINS", available: availableTabs.has("coins") },
    ],
    spotCards,
    rates,
    disclosure:
      "PUBLIC LIVE-REFERENCE DISPLAY ONLY; NON-EXECUTABLE. Values come from Arihant's public broadcast feed, which supplies no provider timestamp or documented price/unit basis. Purity, weight, origin, BIS, GST and settlement fields are parsed only when stated in a provider display label and remain unverified. Signed PREMIUM values are provider-displayed adjustments with unverified units, not inferred prices. No rate-fix, booking, login, or order request is made; every value is non-tradable." +
      (partial
        ? " One or more rate tabs are temporarily unavailable; no sandbox values were substituted."
        : ""),
  };
}
