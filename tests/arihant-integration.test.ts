import assert from "node:assert/strict";
import test from "node:test";
import { GET as getRates } from "../app/api/integrations/arihant/rates/route";
import { GET as getStatus } from "../app/api/integrations/arihant/status/route";
import { POST as testConnection } from "../app/api/integrations/arihant/test/route";
import {
  ArihantNormalizationError,
  createArihantSandboxRateFeed,
  createFailClosedArihantConnectionTestResult,
  getArihantRedactedConfigurationStatus,
  mapArihantRate,
  type ArihantRateMappingInput,
} from "../lib/integrations/arihant";

const FIXED_TIME = "2026-07-14T12:00:00.000Z";

test("sandbox feed preserves screenshot rows and exposes every normalized parameter", () => {
  const feed = createArihantSandboxRateFeed(FIXED_TIME);
  const referenceRates = feed.rates.filter(
    (rate) => rate.dataOrigin === "reference_screenshot",
  );

  assert.equal(feed.mode, "sandbox");
  assert.equal(feed.live, false);
  assert.equal(feed.tradable, false);
  assert.equal(feed.sourceTimestampVerified, false);
  assert.deepEqual(
    feed.marketTabs.map((tab) => tab.id),
    ["live_rates", "silver_rates", "coins"],
  );
  assert.equal(referenceRates.length, 7);
  assert.equal(feed.spotCards.length, 3);
  assert.deepEqual(
    feed.spotCards.map((card) => [card.value, card.low, card.high]),
    [
      ["4185.55", "4137.05", "4219.30"],
      ["94.614", "94.230", "94.753"],
      ["148470", "147240", "149241"],
    ],
  );

  const first = referenceRates[0];
  assert.equal(first?.marketTab, "live_rates");
  assert.equal(first?.category, "gold");
  assert.equal(first?.instrument.code, "XAU995-1KG-IND-BIS-23JUN");
  assert.equal(first?.instrument.name, "GOLD 995 (1KG) IND-BIS 23rd JUNE");
  assert.equal(first?.instrument.metal, "gold");
  assert.equal(first?.instrument.purityFineness, 995);
  assert.equal(first?.instrument.weightValue, "1");
  assert.equal(first?.instrument.weightUnit, "kg");
  assert.equal(first?.instrument.origin, "india");
  assert.equal(first?.instrument.bisCertified, true);
  assert.equal(first?.instrument.imported, false);
  assert.equal(first?.instrument.contractLabel, "23rd JUNE");
  assert.equal(first?.instrument.contractDate, null);
  assert.equal(first?.instrument.settlement, "dated_contract");
  assert.equal(first?.instrument.gstIncluded, false);
  assert.equal(first?.buy, null);
  assert.equal(first?.sell, "146171");
  assert.equal(first?.low, "144899");
  assert.equal(first?.high, "146930");
  assert.match(first?.quote.providerQuoteId ?? "", /^sandbox-reference-/);
  assert.equal(first?.quote.observedAt, null);
  assert.equal(first?.quote.quoteAgeMs, null);
  assert.equal(first?.quote.status, "sandbox_non_live");

  const imported = referenceRates.find(
    (rate) => rate.instrument.code === "XAU999-1KG-IMPORTED-T0",
  );
  assert.equal(imported?.instrument.name, "GOLD 999 (1kg) IMPORTED T+0");
  assert.equal(imported?.instrument.purityFineness, 999);
  assert.equal(imported?.instrument.origin, "imported");
  assert.equal(imported?.instrument.imported, true);

  for (const item of [...feed.rates, ...feed.spotCards]) {
    assert.equal(item.live, false);
    assert.equal(item.tradable, false);
    assert.equal(item.quote.status, "sandbox_non_live");
    assert.equal(item.quote.observedAt, null);
    assert.equal(item.quote.quoteAgeMs, null);
    assert.match(item.quote.providerQuoteId, /^sandbox-/);
  }
});

test("silver and coin tabs have clearly synthetic, non-live fixtures", () => {
  const feed = createArihantSandboxRateFeed(FIXED_TIME);
  const silver = feed.rates.filter((rate) => rate.marketTab === "silver_rates");
  const coins = feed.rates.filter((rate) => rate.marketTab === "coins");

  assert.equal(silver.length, 2);
  assert.equal(coins.length, 2);
  for (const rate of [...silver, ...coins]) {
    assert.equal(rate.dataOrigin, "synthetic_sandbox");
    assert.match(rate.instrument.name, /SANDBOX/);
    assert.match(rate.quote.providerQuoteId, /^sandbox-synthetic-/);
    assert.equal(rate.live, false);
    assert.equal(rate.tradable, false);
  }
  assert.match(feed.disclosure, /Silver Rates and Coins are clearly synthetic/);
});

function mappingInput(overrides: Partial<ArihantRateMappingInput> = {}): ArihantRateMappingInput {
  return {
    dataOrigin: "verified_provider",
    marketTab: "live_rates",
    category: "gold",
    instrumentCode: "XAU999-100G-T0",
    instrumentName: "Gold 999 100g T+0",
    metal: "gold",
    purityFineness: 999,
    weightValue: "100",
    weightUnit: "g",
    origin: "india",
    bisCertified: true,
    imported: false,
    contractLabel: null,
    contractDate: null,
    settlement: "t_plus_0",
    gstIncluded: false,
    currency: "INR",
    priceBasis: "per_100_grams",
    buy: "146700.25",
    sell: "146800.25",
    low: "145000",
    high: "147000",
    providerQuoteId: "provider-quote-001",
    observedAt: "2026-07-14T11:59:55.000Z",
    ...overrides,
  };
}

test("mapping is exact-decimal, freshness-aware, and rejects unsafe live/reference data", () => {
  const mapped = mapArihantRate(mappingInput(), {
    mode: "live",
    verifiedAdapter: true,
    providerMarkedTradable: true,
    servedAt: FIXED_TIME,
  });
  assert.equal(mapped.buy, "146700.25");
  assert.equal(mapped.quote.quoteAgeMs, 5_000);
  assert.equal(mapped.quote.status, "fresh");
  assert.equal(mapped.live, true);
  assert.equal(mapped.tradable, true);

  assert.throws(
    () =>
      mapArihantRate(mappingInput(), {
        mode: "live",
        verifiedAdapter: false,
        providerMarkedTradable: true,
        servedAt: FIXED_TIME,
      }),
    (error: unknown) => error instanceof ArihantNormalizationError,
  );
  assert.throws(
    () =>
      mapArihantRate(mappingInput({ dataOrigin: "reference_screenshot" }), {
        mode: "live",
        verifiedAdapter: true,
        providerMarkedTradable: true,
        servedAt: FIXED_TIME,
      }),
    (error: unknown) => error instanceof ArihantNormalizationError,
  );
  assert.throws(
    () =>
      mapArihantRate(mappingInput({ sell: "-1" }), {
        mode: "shadow",
        verifiedAdapter: false,
        providerMarkedTradable: false,
        servedAt: FIXED_TIME,
      }),
    (error: unknown) => error instanceof ArihantNormalizationError,
  );
});

test("configuration status is useful but never returns endpoint, account, or secrets", () => {
  const environment = {
    BULLION_EXECUTION_MODE: "shadow",
    ARIHANT_ADAPTER_ID: "review-candidate-adapter",
    ARIHANT_CONTRACT_VERSION: "candidate-v1",
    ARIHANT_API_BASE_URL: "https://secret-provider.example/private",
    ARIHANT_ACCOUNT_ID: "sensitive-account-123",
    ARIHANT_AUTH_METHOD: "candidate-api-key",
    ARIHANT_API_KEY: "secret-api-key-value",
    ARIHANT_WEBHOOK_SECRET: "secret-webhook-value",
  };
  const status = getArihantRedactedConfigurationStatus(environment);
  const serialized = JSON.stringify(status);

  assert.equal(status.endpointConfigured, true);
  assert.equal(status.endpointValidHttps, true);
  assert.equal(status.accountConfigured, true);
  assert.equal(status.credentialsConfigured, true);
  assert.equal(status.credentialOptions.apiKeyConfigured, true);
  assert.equal(status.verifiedAdapterInstalled, false);
  assert.equal(status.connectionTestAvailable, false);
  assert.equal(status.liveExecutionReady, false);
  const sensitiveValues = [
    environment.ARIHANT_API_BASE_URL,
    environment.ARIHANT_ACCOUNT_ID,
    environment.ARIHANT_API_KEY,
    environment.ARIHANT_WEBHOOK_SECRET,
  ];
  for (const sensitiveValue of sensitiveValues) {
    assert.equal(serialized.includes(sensitiveValue), false);
  }

  const connection = createFailClosedArihantConnectionTestResult(
    environment,
    FIXED_TIME,
  );
  assert.equal(connection.code, "ARIHANT_ADAPTER_NOT_VERIFIED");
  assert.equal(connection.connected, false);
  assert.equal(connection.attempted, false);
  assert.equal(connection.safeguards.credentialsAcceptedFromRequest, false);
  assert.equal(connection.safeguards.secretsReturned, false);
  assert.equal(connection.safeguards.networkRequestAttempted, false);
  const connectionJson = JSON.stringify(connection);
  for (const sensitiveValue of sensitiveValues) {
    assert.equal(connectionJson.includes(sensitiveValue), false);
  }
});

test("server routes return no-store sandbox data and a fail-closed connection test", async () => {
  const ratesResponse = await getRates();
  const ratesBody = await ratesResponse.json();
  assert.equal(ratesResponse.status, 200);
  assert.equal(ratesResponse.headers.get("cache-control"), "no-store");
  assert.equal(ratesResponse.headers.get("x-arihant-data-source"), "sandbox-fixture");
  assert.equal(ratesBody.ok, true);
  assert.equal(ratesBody.mode, "sandbox");
  assert.equal(ratesBody.rates.length, 11);

  const statusResponse = await getStatus();
  const statusBody = await statusResponse.json();
  assert.equal(statusResponse.status, 200);
  assert.equal(statusResponse.headers.get("cache-control"), "no-store");
  assert.equal(statusBody.status.verifiedAdapterInstalled, false);

  const connectionResponse = await testConnection();
  const connectionBody = await connectionResponse.json();
  assert.equal(connectionResponse.status, 503);
  assert.equal(connectionResponse.headers.get("cache-control"), "no-store");
  assert.equal(
    connectionResponse.headers.get("x-arihant-connection-attempted"),
    "false",
  );
  assert.equal(connectionBody.ok, false);
  assert.equal(connectionBody.connected, false);
  assert.equal(connectionBody.attempted, false);
});
