import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import {
  ActiveView,
  isPortalViewAllowed,
  type Role,
} from "../components/BullionOperationsPortal";
import { ArihantIntegrationConsole } from "../components/ArihantIntegrationConsole";
import { createArihantSandboxRateFeed } from "../lib/integrations/arihant";

const noop = () => {};

function renderRoleView(role: Role, active = "dashboard") {
  return renderToStaticMarkup(
    <ActiveView
      role={role}
      active={active}
      selectedProvider="arihant"
      setSelectedProvider={noop}
      adjustmentPerGram={94}
      setAdjustmentPerGram={noop}
      reduceMotion
      onAnnounce={noop}
    />,
  );
}

test("portal view allowlists fail closed for cross-role panel ids", () => {
  assert.equal(isPortalViewAllowed("owner", "providers"), true);
  assert.equal(isPortalViewAllowed("accounts", "payments"), true);
  assert.equal(isPortalViewAllowed("vendor", "deliveries"), true);
  assert.equal(isPortalViewAllowed("owner", "arihant-api"), true);
  assert.equal(isPortalViewAllowed("accounts", "arihant-api"), false);
  assert.equal(isPortalViewAllowed("vendor", "arihant-api"), false);
  for (const role of ["owner", "accounts", "vendor"] as const) {
    assert.equal(isPortalViewAllowed(role, "arihant-live"), true);
    assert.equal(isPortalViewAllowed(role, "profiles"), true);
  }

  for (const view of ["rates", "bookings", "providers", "limits", "audit", "payments", "reconciliation"]) {
    assert.equal(isPortalViewAllowed("vendor", view), false);
    assert.equal(renderRoleView("vendor", view), "");
  }

  for (const view of ["providers", "limits", "audit", "book", "deliveries"]) {
    assert.equal(isPortalViewAllowed("accounts", view), false);
    assert.equal(renderRoleView("accounts", view), "");
  }
});

test("normalized Arihant console includes screenshot parameters while vendor remains final-only", () => {
  const feed = createArihantSandboxRateFeed("2026-07-14T12:00:00.000Z");
  const ownerHtml = renderToStaticMarkup(
    <ArihantIntegrationConsole
      section="rates"
      role="owner"
      feed={feed}
      loading={false}
      error=""
      onRefresh={noop}
    />,
  );
  assert.match(ownerHtml, /LIVE RATES/);
  assert.match(ownerHtml, /SILVER RATES/);
  assert.match(ownerHtml, /COINS/);
  assert.match(ownerHtml, /GOLD 995 \(1KG\) IND-BIS 23rd JUNE/);
  assert.match(ownerHtml, /Purity \/ fineness/);
  assert.match(ownerHtml, /Contract date/);
  assert.match(ownerHtml, /Price basis/);
  assert.match(ownerHtml, /Quote ID:/);
  assert.match(ownerHtml, /Screenshot reference/);
  assert.match(ownerHtml, /Gold Calculator/);
  assert.match(ownerHtml, /Silver Calculator/);

  const vendorHtml = renderToStaticMarkup(
    <ArihantIntegrationConsole
      section="rates"
      role="vendor"
      feed={feed}
      loading={false}
      error=""
      onRefresh={noop}
    />,
  );
  assert.match(vendorHtml, /Your displayed final rate/);
  assert.match(vendorHtml, /Vendor-safe final-only view/);
  assert.doesNotMatch(vendorHtml, /Quote ID:|Price basis|Screenshot reference|Provider-normalized values/);
});

test("Arihant API Setup documents every slot and is owner-only", () => {
  const feed = createArihantSandboxRateFeed("2026-07-14T12:00:00.000Z");
  const ownerHtml = renderToStaticMarkup(
    <ArihantIntegrationConsole
      section="api"
      role="owner"
      feed={feed}
      loading={false}
      error=""
      onRefresh={noop}
    />,
  );
  for (const environmentName of [
    "ARIHANT_API_BASE_URL",
    "ARIHANT_WEBSOCKET_URL",
    "ARIHANT_AUTH_URL",
    "ARIHANT_INSTRUMENT_PATH",
    "ARIHANT_QUOTE_PATH",
    "ARIHANT_BOOKING_PATH",
    "ARIHANT_STATUS_PATH",
    "ARIHANT_DELIVERY_PATH",
    "ARIHANT_ACCOUNT_ID",
    "ARIHANT_CLIENT_ID",
    "ARIHANT_MEMBER_ID",
    "ARIHANT_TERMINAL_ID",
    "ARIHANT_API_KEY",
    "ARIHANT_API_SECRET",
    "ARIHANT_API_PASSWORD",
    "ARIHANT_TOTP_SECRET",
    "ARIHANT_MPIN",
    "ARIHANT_WEBHOOK_SECRET",
  ]) {
    assert.match(ownerHtml, new RegExp(environmentName));
  }
  assert.match(ownerHtml, /Secrets never enter this browser form/);
  assert.match(ownerHtml, /Connection &amp; runtime/);

  const vendorHtml = renderToStaticMarkup(
    <ArihantIntegrationConsole
      section="api"
      role="vendor"
      feed={feed}
      loading={false}
      error=""
      onRefresh={noop}
    />,
  );
  assert.match(vendorHtml, /restricted to the signed-in Owner/);
  assert.doesNotMatch(vendorHtml, /ARIHANT_API_KEY|Server-only secrets/);
});

test("vendor dashboard renders final-only, vendor-scoped panels", () => {
  const html = renderRoleView("vendor");

  assert.match(html, /aria-label="Vendor key metrics"/);
  assert.match(html, /Your 999 fine-gold rate/);
  assert.match(html, /only the final executable sandbox price/);
  assert.match(html, /Your limit &amp; exposure/);
  assert.match(html, /Delivery control/);
  assert.match(html, /Kapoor Jewels/);
  assert.match(html, /Sandbox/);

  assert.doesNotMatch(html, /aria-label="Owner key metrics"/);
  assert.doesNotMatch(html, /Private provider rates plus/);
  assert.doesNotMatch(html, /Provider base/);
  assert.doesNotMatch(html, /Sunaar adjustment/);
  assert.doesNotMatch(html, /Vendor rate-cut control/);
  assert.doesNotMatch(html, /id="vendor-rate-adjustment"/);
  assert.doesNotMatch(html, /Provider health/);
  assert.doesNotMatch(html, /Vendor limits &amp; exposure/);
  assert.doesNotMatch(html, /Recent sandbox bookings/);
  assert.doesNotMatch(html, /Mahira Ornaments|Navkar Jewels|Aadya Gold Works/);
});

test("vendor statements contain only the vendor's own report set", () => {
  const html = renderRoleView("vendor", "statements");

  assert.match(html, /Your Kapoor Jewels sandbox ledger/);
  assert.match(html, /Kapoor Jewels ledger/);
  assert.match(html, /Kapoor Jewels purchases/);
  assert.match(html, /Kapoor Jewels deliveries/);
  assert.match(html, /Export mine/);
  assert.doesNotMatch(html, /Payment allocation|Tax &amp; settlement|₹52\.18Cr|Export all/);
});

test("accounts panels exclude owner-only commercial and limit controls", () => {
  const html = renderRoleView("accounts");

  assert.match(html, /aria-label="Accounts key metrics"/);
  assert.match(html, /Payment allocation/);
  assert.match(html, /Reconciliation control/);
  assert.match(html, /Statements &amp; exports/);
  assert.match(html, /Sandbox/);

  assert.doesNotMatch(html, /Vendor rate-cut control/);
  assert.doesNotMatch(html, /id="vendor-rate-adjustment"/);
  assert.doesNotMatch(html, /Provider mapping/);
  assert.doesNotMatch(html, /Limit policy/);
  assert.doesNotMatch(html, /Vendor limits &amp; exposure/);
});

test("owner retains its private commercial controls", () => {
  const html = renderRoleView("owner");

  assert.match(html, /aria-label="Owner key metrics"/);
  assert.match(html, /Vendor rate-cut control/);
  assert.match(html, /id="vendor-rate-adjustment"/);
  assert.match(html, /Provider base/);
  assert.match(html, /Sunaar adjustment/);
  assert.match(html, /Vendor limits &amp; exposure/);
});

test("role changes do not retain an exiting privileged subtree", async () => {
  const source = await readFile(
    new URL("../components/BullionOperationsPortal.tsx", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /<AnimatePresence mode="wait">/);
});
