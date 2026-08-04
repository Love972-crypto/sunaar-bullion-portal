import assert from "node:assert/strict";
import test from "node:test";
import {
  createArihantRatesResponse,
  GET as getRates,
} from "../app/api/integrations/arihant/rates/route";
import { GET as getStatus } from "../app/api/integrations/arihant/status/route";
import { POST as testConnection } from "../app/api/integrations/arihant/test/route";
import {
  ArihantNormalizationError,
  ArihantPublicFeedError,
  ARIHANT_PUBLIC_RATE_ENDPOINTS,
  createArihantSandboxRateFeed,
  createFailClosedArihantConnectionTestResult,
  fetchArihantPublicRateFeed,
  getArihantRedactedConfigurationStatus,
  mapArihantRate,
  parseArihantPublicRatePayload,
  type ArihantRateMappingInput,
} from "../lib/integrations/arihant";

const FIXED_TIME = "2026-07-14T12:00:00.000Z";

const GOLD_PUBLIC_PAYLOAD = [
  "\t2580\tGold\t4064.50\t4064.50\t4069.65\t4036.70\t",
  "\t2581\tUSD INR\t95.360\t95.360\t95.390\t95.238\t",
  "\t2582\tGOLD COST\t143800\t143800\t143848\t143365\t",
  "\t2648\tGOLD 995 (1KG) IND-BIS 5th AUG\t142250.00\t142350\t142403\t140765\treference only",
].join("\r\n");

const SILVER_PUBLIC_PAYLOAD = [
  "\t2589\tSILVER\t58.94\t58.94\t59.17\t57.86\t",
  "\t2590\tUSD INR\t95.360\t95.360\t95.410\t95.258\t",
  "\t2591\tSILVER COSTING\t219636\t219636\t220214\t216670\t",
  "\t2592\tSILVER IMPORTED (30KG) T+0\t-\t219236\t220014\t215670\t",
  "\t2723\tSILVER (PREMIUM)\t-\t-1200\t0\t0\tprovider adjustment",
].join("\r\n");

const COIN_PUBLIC_PAYLOAD =
  "\t2619\tGOLD 995 (100gm) RATE CUT 5th AUG\t-\t142350\t142403\t140765\t";

interface RecordedPublicRequest {
  url: string;
  method: string;
  contentType: string | null;
  redirect: RequestRedirect | undefined;
}

function createSuccessfulPublicFeedFetch(): {
  fetchImpl: typeof fetch;
  requests: RecordedPublicRequest[];
} {
  const requests: RecordedPublicRequest[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const headers = new Headers(init?.headers);
    requests.push({
      url,
      method: init?.method ?? "GET",
      contentType: headers.get("content-type"),
      redirect: init?.redirect,
    });
    const payload = url.endsWith("/arihant")
      ? GOLD_PUBLIC_PAYLOAD
      : url.endsWith("/arihantsilver")
        ? SILVER_PUBLIC_PAYLOAD
        : COIN_PUBLIC_PAYLOAD;
    return new Response(payload, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }) as typeof fetch;
  return { fetchImpl, requests };
}

test("sandbox feed preserves screenshot rows and exposes every normalized parameter", () => {
  const feed = createArihantSandboxRateFeed(FIXED_TIME);
  const referenceRates = feed.rates.filter(
    (rate) => rate.dataOrigin === "reference_screenshot",
  );

  assert.equal(feed.mode, "sandbox");
  assert.equal(feed.live, false);
  assert.equal(feed.tradable, false);
  assert.equal(feed.sourceTimestampVerified, false);
  assert.equal(feed.partial, false);
  assert.deepEqual(feed.warnings, []);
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

test("public TSV parser preserves exact decimals, placeholders, and messages", () => {
  const rows = parseArihantPublicRatePayload(
    "\uFEFF\t2648\tGOLD 995 (1KG) IND-BIS 5th AUG\t142250.00\t142350\t142403\t140765\tpublic reference\r\n" +
      "\t2723\tSILVER (PREMIUM)\t-\t-1200\t0\t0\tprovider adjustment\r\n",
  );

  assert.deepEqual(rows, [
    {
      code: "2648",
      name: "GOLD 995 (1KG) IND-BIS 5th AUG",
      buy: "142250.00",
      sell: "142350",
      high: "142403",
      low: "140765",
      message: "public reference",
    },
    {
      code: "2723",
      name: "SILVER (PREMIUM)",
      buy: null,
      sell: "-1200",
      high: "0",
      low: "0",
      message: "provider adjustment",
    },
  ]);

  assert.equal(
    parseArihantPublicRatePayload("\t7\tGold\t100.00\t101\t102\t99")[0]
      ?.message,
    null,
  );
});

test("public TSV parser rejects markup, malformed rows, and duplicate codes", () => {
  assert.throws(
    () => parseArihantPublicRatePayload("<!doctype html><html></html>"),
    (error: unknown) =>
      error instanceof ArihantPublicFeedError &&
      error.code === "ARIHANT_PUBLIC_FEED_INVALID_PAYLOAD",
  );
  assert.throws(
    () => parseArihantPublicRatePayload("\t1\tGold\t100\t101\t102"),
    (error: unknown) => error instanceof ArihantPublicFeedError,
  );
  assert.throws(
    () =>
      parseArihantPublicRatePayload(
        "\t1\tGold\t100\t101\t102\t99\t\n\t1\tGold again\t100\t101\t102\t99\t",
      ),
    (error: unknown) => error instanceof ArihantPublicFeedError,
  );
});

test("public fetcher uses exact methods and returns non-executable normalized reference data", async () => {
  const mock = createSuccessfulPublicFeedFetch();
  const feed = await fetchArihantPublicRateFeed({
    fetchImpl: mock.fetchImpl,
    servedAt: FIXED_TIME,
    timeoutMs: 100,
  });

  assert.equal(feed.mode, "shadow");
  assert.equal(feed.source, "public_reference_feed");
  assert.equal(feed.live, false);
  assert.equal(feed.tradable, false);
  assert.equal(feed.sourceTimestampVerified, false);
  assert.equal(feed.partial, false);
  assert.deepEqual(feed.warnings, []);
  assert.equal(feed.spotCards.length, 6);
  assert.equal(feed.rates.length, 4);
  assert.match(feed.disclosure, /PUBLIC LIVE-REFERENCE DISPLAY ONLY/);
  assert.match(feed.disclosure, /Signed PREMIUM values.*adjustments/);
  assert.match(feed.disclosure, /No rate-fix, booking, login, or order request/);

  assert.deepEqual(
    mock.requests.map((request) => [request.url, request.method]),
    [
      [ARIHANT_PUBLIC_RATE_ENDPOINTS.gold.url, "GET"],
      [ARIHANT_PUBLIC_RATE_ENDPOINTS.silver.url, "GET"],
      [ARIHANT_PUBLIC_RATE_ENDPOINTS.coins.url, "POST"],
    ],
  );
  assert.equal(mock.requests[0]?.contentType, null);
  for (const request of mock.requests) assert.equal(request.redirect, "manual");
  assert.equal(
    mock.requests[2]?.contentType,
    "application/x-www-form-urlencoded; charset=UTF-8",
  );
  assert.equal(
    ARIHANT_PUBLIC_RATE_ENDPOINTS.coins.url,
    "https://bcast.arihantspot.in/VOTSBroadcastStreaming/Services/xml/GetLiveRateByTemplateID/arihantcoins",
  );

  const gold = feed.rates.find((rate) => rate.instrument.code === "2648");
  assert.equal(gold?.dataOrigin, "public_reference_feed");
  assert.equal(gold?.buy, "142250.00");
  assert.equal(gold?.sell, "142350");
  assert.equal(gold?.high, "142403");
  assert.equal(gold?.low, "140765");
  assert.equal(gold?.providerMessage, "reference only");
  assert.equal(gold?.providerDisplayKind, "rate_unverified");
  assert.equal(gold?.instrument.purityFineness, 995);
  assert.equal(gold?.instrument.weightValue, "1");
  assert.equal(gold?.instrument.weightUnit, "kg");
  assert.equal(gold?.instrument.origin, "india");
  assert.equal(gold?.instrument.bisCertified, true);
  assert.equal(gold?.instrument.gstIncluded, null);
  assert.equal(gold?.instrument.contractLabel, "5th AUG");
  assert.equal(gold?.instrument.contractDate, null);
  assert.equal(gold?.instrument.settlement, "dated_contract");
  assert.equal(gold?.priceBasis, "provider_display_unit_unverified");

  const adjustment = feed.rates.find(
    (rate) => rate.instrument.code === "2723",
  );
  assert.equal(adjustment?.sell, "-1200");
  assert.equal(adjustment?.providerDisplayKind, "adjustment_unverified");
  assert.equal(adjustment?.currency, null);
  assert.equal(adjustment?.providerMessage, "provider adjustment");
  assert.equal(adjustment?.priceBasis, "provider_display_unit_unverified");

  const spot = feed.spotCards.find((card) => card.code === "2580");
  assert.equal(spot?.buy, "4064.50");
  assert.equal(spot?.sell, "4064.50");
  for (const item of [...feed.rates, ...feed.spotCards]) {
    assert.equal(item.live, false);
    assert.equal(item.tradable, false);
    assert.equal(item.quote.observedAt, null);
    assert.equal(item.quote.quoteAgeMs, null);
    assert.equal(item.quote.status, "timestamp_unknown");
    assert.match(item.quote.providerQuoteId, /^public-/);
  }
});

test("public fetcher aborts on its short timeout", async () => {
  const hangingFetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(
        "abort",
        () => reject(new Error("aborted")),
        { once: true },
      );
    })) as typeof fetch;

  await assert.rejects(
    fetchArihantPublicRateFeed({
      fetchImpl: hangingFetch,
      servedAt: FIXED_TIME,
      timeoutMs: 5,
    }),
    (error: unknown) =>
      error instanceof ArihantPublicFeedError &&
      error.code === "ARIHANT_PUBLIC_FEED_TIMEOUT",
  );
});

test("public fetcher rejects oversized chunked bodies before buffering them", async () => {
  const oversizedFetch = (async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(128_001).fill(49));
        controller.enqueue(new Uint8Array(128_001).fill(49));
        controller.close();
      },
    });
    return new Response(body, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }) as typeof fetch;

  await assert.rejects(
    fetchArihantPublicRateFeed({
      fetchImpl: oversizedFetch,
      servedAt: FIXED_TIME,
      timeoutMs: 100,
    }),
    (error: unknown) =>
      error instanceof ArihantPublicFeedError &&
      error.code === "ARIHANT_PUBLIC_FEED_INVALID_PAYLOAD",
  );
});

test("public fetcher returns successful tabs with explicit partial warnings", async () => {
  const mock = createSuccessfulPublicFeedFetch();
  const partialFetch = (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (url === ARIHANT_PUBLIC_RATE_ENDPOINTS.silver.url) {
      throw new Error("silver unavailable");
    }
    return mock.fetchImpl(input, init);
  }) as typeof fetch;

  const feed = await fetchArihantPublicRateFeed({
    fetchImpl: partialFetch,
    servedAt: FIXED_TIME,
    timeoutMs: 100,
  });
  assert.equal(feed.partial, true);
  assert.deepEqual(feed.warnings, [
    "Silver public reference feed is temporarily unavailable.",
  ]);
  assert.equal(
    feed.marketTabs.find((tab) => tab.id === "silver_rates")?.available,
    false,
  );
  assert.equal(
    feed.marketTabs.find((tab) => tab.id === "live_rates")?.available,
    true,
  );
  assert.equal(
    feed.rates.some((rate) => rate.marketTab === "silver_rates"),
    false,
  );
  assert.match(feed.disclosure, /no sandbox values were substituted/);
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

test("rates route exposes public reference data and never substitutes sandbox values", async () => {
  const mock = createSuccessfulPublicFeedFetch();
  const ratesResponse = await createArihantRatesResponse({
    fetchImpl: mock.fetchImpl,
    servedAt: FIXED_TIME,
    timeoutMs: 100,
  });
  const ratesBody = await ratesResponse.json();
  assert.equal(ratesResponse.status, 200);
  assert.equal(ratesResponse.headers.get("cache-control"), "no-store");
  assert.equal(
    ratesResponse.headers.get("x-arihant-data-source"),
    "public-reference-feed",
  );
  assert.equal(
    ratesResponse.headers.get("x-sunaar-booking-mode"),
    "reference-only",
  );
  assert.equal(
    ratesResponse.headers.get("x-arihant-rate-fix-available"),
    "false",
  );
  assert.equal(ratesBody.ok, true);
  assert.equal(ratesBody.mode, "shadow");
  assert.equal(ratesBody.source, "public_reference_feed");
  assert.equal(ratesBody.live, false);
  assert.equal(ratesBody.tradable, false);
  assert.equal(ratesBody.partial, false);
  assert.deepEqual(ratesBody.warnings, []);
  assert.equal(ratesBody.fallback.active, false);

  const unavailableFetch = (async () => {
    throw new Error("provider unavailable");
  }) as typeof fetch;
  const unavailableResponse = await createArihantRatesResponse({
    fetchImpl: unavailableFetch,
    servedAt: FIXED_TIME,
    timeoutMs: 100,
  });
  const unavailableBody = await unavailableResponse.json();
  assert.equal(unavailableResponse.status, 502);
  assert.equal(
    unavailableResponse.headers.get("x-arihant-data-source"),
    "public-reference-unavailable",
  );
  assert.equal(
    unavailableResponse.headers.get("x-arihant-public-feed-fallback"),
    "false",
  );
  assert.equal(
    unavailableResponse.headers.get("x-arihant-rate-fix-available"),
    "false",
  );
  assert.equal(unavailableBody.ok, false);
  assert.equal(unavailableBody.mode, "shadow");
  assert.equal(unavailableBody.source, "public_reference_feed");
  assert.equal(unavailableBody.fallback.active, false);
  assert.equal(
    unavailableBody.code,
    "ARIHANT_PUBLIC_FEED_UNAVAILABLE",
  );
  assert.match(unavailableBody.message, /No sandbox values were substituted/);
  assert.equal("rates" in unavailableBody, false);
});

test("default rates route single-flights concurrent provider requests", async (context) => {
  const mock = createSuccessfulPublicFeedFetch();
  let providerRequests = 0;
  context.mock.method(
    globalThis,
    "fetch",
    (async (input: RequestInfo | URL, init?: RequestInit) => {
      providerRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return mock.fetchImpl(input, init);
    }) as typeof fetch,
  );

  const [first, second] = await Promise.all([getRates(), getRates()]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(providerRequests, 3);

  const cached = await getRates();
  assert.equal(cached.status, 200);
  assert.equal(providerRequests, 3);
});

test("status and connection-test routes remain fail-closed", async () => {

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
