import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import {
  ActiveView,
  isPortalViewAllowed,
  type Role,
} from "../components/BullionOperationsPortal";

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

  for (const view of ["rates", "bookings", "providers", "limits", "audit", "payments", "reconciliation"]) {
    assert.equal(isPortalViewAllowed("vendor", view), false);
    assert.equal(renderRoleView("vendor", view), "");
  }

  for (const view of ["providers", "limits", "audit", "book", "deliveries"]) {
    assert.equal(isPortalViewAllowed("accounts", view), false);
    assert.equal(renderRoleView("accounts", view), "");
  }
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
