import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import {
  ARIHANT_HANDOFF_SESSION_KEY,
  ARIHANT_LIVE_RATES_URL,
  ARIHANT_LOGIN_URL,
  ArihantAssistedBooking,
  buildArihantHandoffSummary,
} from "../components/ArihantAssistedBooking";
import { createArihantSandboxRateFeed } from "../lib/integrations/arihant";

const feed = createArihantSandboxRateFeed("2026-08-04T08:00:00.000Z");
const sellOnlyRate = feed.rates[0];

test("assisted handoff fails closed without a selected rate or explicit permission", () => {
  const noRateHtml = renderToStaticMarkup(
    <ArihantAssistedBooking
      rate={null}
      role="vendor"
      canUseAssistedBooking
    />,
  );
  assert.match(noRateHtml, /Select an Arihant rate before preparing a handoff/);

  const deniedHtml = renderToStaticMarkup(
    <ArihantAssistedBooking
      rate={sellOnlyRate}
      role="vendor"
      canUseAssistedBooking={false}
    />,
  );
  assert.match(deniedHtml, /does not have permission/);
  assert.match(deniedHtml, /Nothing has been sent to Arihant/);
  assert.doesNotMatch(deniedHtml, /Quantity in quoted price-basis units/);
});

test("only provider-display sides with a supplied price are selectable", () => {
  const html = renderToStaticMarkup(
    <ArihantAssistedBooking
      rate={sellOnlyRate}
      role="owner"
      canUseAssistedBooking
    />,
  );

  assert.match(html, /Choose provider-display rate side/);
  assert.match(html, /type="radio"[^>]*disabled=""[^>]*value="buy"/);
  assert.match(html, /Provider-display BUY side — unavailable/);
  assert.match(html, /type="radio"[^>]*checked=""[^>]*value="sell"/);
  assert.match(html, /Provider-display SELL side/);
  assert.match(html, /not an executable customer quote/);
  assert.match(html, /No total is calculated/);
  assert.match(html, /public feed.*unit and price-basis contract is\s*unverified/);
  assert.doesNotMatch(html, /Indicative multiplication/);
});

test("copied handoff summary is an explicit non-order and does not invent a total", () => {
  const twoSidedRate = { ...sellOnlyRate, buy: "141737" };
  const summary = buildArihantHandoffSummary({
    rate: twoSidedRate,
    side: "buy",
    quantity: "2.5",
  });

  assert.match(summary, /^ARIHANT ASSISTED HANDOFF — NOT AN ORDER/);
  assert.match(summary, /Selected provider-display side: BUY/);
  assert.match(summary, /Quantity: 2\.5 quoted unit\(s\)/);
  assert.match(summary, /Displayed rate: ₹1,41,737/);
  assert.match(summary, /No total is calculated/);
  assert.match(summary, /must be reviewed and confirmed on Arihant/);
  assert.match(summary, /not proof of booking, execution or confirmation/);
  assert.doesNotMatch(summary, /354342\.5|Indicative multiplication/);

  assert.throws(
    () =>
      buildArihantHandoffSummary({
        rate: sellOnlyRate,
        side: "buy",
        quantity: "1",
      }),
    /buy price is not available/,
  );
});

test("implementation only performs a safe browser handoff and stores an unverified session reference", async () => {
  const source = await readFile(
    new URL("../components/ArihantAssistedBooking.tsx", import.meta.url),
    "utf8",
  );

  assert.equal(ARIHANT_LIVE_RATES_URL, "https://www.arihantspot.com/LiveRates.html");
  assert.equal(ARIHANT_LOGIN_URL, "https://arihantspot.com/www/Login.htm");
  assert.equal(ARIHANT_HANDOFF_SESSION_KEY, "arihant-assisted-handoff:v1");

  assert.match(source, /target="_blank"/);
  assert.match(source, /rel="noopener noreferrer"/);
  assert.match(source, /className="arihant-assisted-booking"/);
  assert.match(source, /className="arihant-assisted-booking__review"/);
  assert.match(source, /className="arihant-assisted-booking__reference-fieldset"/);
  assert.match(source, /verificationStatus: "unverified"/);
  assert.match(source, /window\.sessionStorage\.setItem/);
  assert.match(source, /UNVERIFIED reference saved for this browser tab only/);
  assert.match(source, /never captures an OTP or password and never sends an order/);

  assert.doesNotMatch(source, /\bfetch\s*\(/);
  assert.doesNotMatch(source, /XMLHttpRequest|WebSocket|sendBeacon/);
  assert.doesNotMatch(source, /<input[^>]+type="password"/);
  assert.doesNotMatch(source, /\/api\/.*(?:order|booking)/i);
});
