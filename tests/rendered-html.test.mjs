import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

async function loadWorker() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker;
}

async function request(path, init = {}) {
  const worker = await loadWorker();
  return worker.fetch(
    new Request(`http://localhost${path}`, init),
    {
      ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the protected Sunaar demo sign-in without starter artifacts", async () => {
  const response = await request("/", { headers: { accept: "text/html" } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");

  const html = await response.text();
  assert.match(html, /<title>Sunaar Bullion Control/);
  assert.match(html, /Sunaar bullion operations/i);
  assert.match(html, /Sign in to the bullion operations sandbox/);
  assert.match(html, /SUN-OWNER-01/);
  assert.match(html, /Sunaar@2026!/);
  assert.match(html, /SUN-ACCOUNTS-01/);
  assert.match(html, /Accounts@2026!/);
  assert.match(html, /KAPOOR-VENDOR-01/);
  assert.match(html, /Vendor@2026!/);
  assert.match(html, /Enter sandbox/);
  assert.doesNotMatch(html, /ARIHANT_API_KEY|ARIHANT_WEBHOOK_SECRET/);
  assert.match(html, /name="robots" content="noindex, nofollow, nocache"/);
  assert.match(html, /property="og:image" content="http:\/\/localhost:3001\/og\.png"/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Your site is taking shape/);
  assert.doesNotMatch(html, /C:\\Users\\|C:\/Users\//);
});

test("sandbox APIs expose final-only quotes and fail closed for bookings", async () => {
  const healthResponse = await request("/api/health");
  assert.equal(healthResponse.status, 200);
  const health = await healthResponse.json();
  assert.equal(health.mode, "sandbox");
  assert.equal(health.liveBookingEnabled, false);
  assert.equal(health.safeguards.providerConfirmationRequired, true);

  const quotesResponse = await request("/api/quotes?grams=250");
  assert.equal(quotesResponse.status, 200);
  const quotesPayload = await quotesResponse.json();
  assert.equal(quotesPayload.mode, "sandbox");
  assert.equal(quotesPayload.financialBookingAllowed, false);
  assert.equal(quotesPayload.quotes.length, 2);
  for (const quote of quotesPayload.quotes) {
    assert.equal(quote.live, false);
    assert.equal(typeof quote.finalRatePaisePerGram, "number");
    assert.ok(!("baseRatePaisePerGram" in quote));
    assert.ok(!("adjustmentPaisePerGram" in quote));
  }

  const invalidQuoteResponse = await request("/api/quotes?grams=5000.001");
  assert.equal(invalidQuoteResponse.status, 400);

  const missingKeyResponse = await request("/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quoteId: "sandbox" }),
  });
  assert.equal(missingKeyResponse.status, 400);
  assert.equal((await missingKeyResponse.json()).code, "IDEMPOTENCY_KEY_REQUIRED");

  const blockedResponse = await request("/api/bookings", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": "sandbox-booking-0001",
    },
    body: JSON.stringify({ quoteId: "sandbox" }),
  });
  assert.equal(blockedResponse.status, 503);
  assert.equal((await blockedResponse.json()).code, "LIVE_BOOKING_DISABLED");
});

test("ships production social assets and no disposable preview bundle", async () => {
  const [publicFiles, packageJson, socialImage] = await Promise.all([
    readdir(new URL("../public/", import.meta.url)),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../public/og.png", import.meta.url)),
  ]);

  assert.deepEqual(publicFiles.sort(), ["favicon.png", "og.png"]);
  assert.equal(socialImage.subarray(1, 4).toString("ascii"), "PNG");
  assert.equal(socialImage.readUInt32BE(16), 1200);
  assert.equal(socialImage.readUInt32BE(20), 630);
  assert.doesNotMatch(packageJson, /drizzle|react-loading-skeleton/);
  await assert.rejects(access(new URL("../app/_sites-preview/", import.meta.url)));
  await assert.rejects(access(new URL("../public/_sites-preview/", import.meta.url)));
});
