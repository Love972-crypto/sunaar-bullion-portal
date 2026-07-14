import assert from "node:assert/strict";
import test from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { DemoAccessGate } from "../components/DemoAccessGate";
import { ProfileManager } from "../components/ProfileManager";
import {
  DEMO_ACCOUNTS,
  DEMO_LOCKOUT_DURATION_MS,
  INITIAL_DEMO_ACCESS_STATE,
  authenticateDemoAccount,
  type ActiveDemoSession,
} from "../lib/auth/demo-access";
import {
  INITIAL_DEMO_PROFILES,
  createDemoProfile,
  emptyDemoProfileDraft,
  setDemoProfileStatus,
  updateDemoProfile,
} from "../lib/auth/demo-profiles";

const NOW = Date.parse("2026-07-14T10:00:00.000Z");

function signIn(role: "owner" | "accounts" | "vendor"): ActiveDemoSession {
  const account = DEMO_ACCOUNTS.find((candidate) => candidate.role === role);
  assert.ok(account);
  const result = authenticateDemoAccount(
    account.loginId,
    account.password,
    INITIAL_DEMO_ACCESS_STATE,
    NOW,
  );
  assert.equal(result.ok, true);
  return result.session;
}

test("the three explicitly public demo credentials create role-bearing local sessions", () => {
  assert.deepEqual(
    DEMO_ACCOUNTS.map(({ loginId, password, role }) => ({ loginId, password, role })),
    [
      { loginId: "SUN-OWNER-01", password: "Sunaar@2026!", role: "owner" },
      {
        loginId: "SUN-ACCOUNTS-01",
        password: "Accounts@2026!",
        role: "accounts",
      },
      {
        loginId: "KAPOOR-VENDOR-01",
        password: "Vendor@2026!",
        role: "vendor",
      },
    ],
  );

  for (const account of DEMO_ACCOUNTS) {
    const result = authenticateDemoAccount(
      account.loginId.toLowerCase(),
      account.password,
      INITIAL_DEMO_ACCESS_STATE,
      NOW,
    );
    assert.equal(result.ok, true);
    assert.equal(result.session.mode, "local-sandbox");
    assert.equal(result.session.role, account.role);
    assert.equal(result.session.name, account.name);
    assert.equal(result.session.company, account.company);
    assert.equal(result.session.profileId, account.profileId);
    assert.doesNotMatch(JSON.stringify(result.session), /password|Sunaar@2026|Accounts@2026|Vendor@2026/);
  }
});

test("validation is non-punitive and five bad attempts trigger a timed lockout", () => {
  const missingId = authenticateDemoAccount("", "anything", INITIAL_DEMO_ACCESS_STATE, NOW);
  assert.equal(missingId.ok, false);
  assert.equal(missingId.code, "LOGIN_ID_REQUIRED");
  assert.equal(missingId.state.failedAttempts, 0);

  let state = INITIAL_DEMO_ACCESS_STATE;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const result = authenticateDemoAccount("SUN-OWNER-01", "wrong", state, NOW);
    assert.equal(result.ok, false);
    state = result.state;
    assert.equal(state.failedAttempts, attempt);
    assert.equal(result.code, attempt === 5 ? "LOCKED" : "INVALID_CREDENTIALS");
  }

  const rejectedWhileLocked = authenticateDemoAccount(
    "SUN-OWNER-01",
    "Sunaar@2026!",
    state,
    NOW + 10_000,
  );
  assert.equal(rejectedWhileLocked.ok, false);
  assert.equal(rejectedWhileLocked.code, "LOCKED");

  const acceptedAfterLockout = authenticateDemoAccount(
    "SUN-OWNER-01",
    "Sunaar@2026!",
    state,
    NOW + DEMO_LOCKOUT_DURATION_MS,
  );
  assert.equal(acceptedAfterLockout.ok, true);
});

test("profile policy permits owner administration and limits other roles to own contact fields", () => {
  const owner = signIn("owner");
  const accounts = signIn("accounts");
  const vendor = signIn("vendor");
  const vendorProfile = INITIAL_DEMO_PROFILES.find(
    (profile) => profile.id === vendor.profileId,
  );
  const accountsProfile = INITIAL_DEMO_PROFILES.find(
    (profile) => profile.id === accounts.profileId,
  );
  assert.ok(vendorProfile);
  assert.ok(accountsProfile);

  const draft = {
    ...emptyDemoProfileDraft(),
    name: "New Vendor",
    company: "New Vendor Jewels",
    mobile: "+91 98765 43210",
    email: "new.vendor@example.com",
  };
  const created = createDemoProfile(owner, draft, INITIAL_DEMO_PROFILES, NOW);
  assert.equal(created.role, "vendor");
  assert.equal(created.status, "active");

  assert.throws(
    () => createDemoProfile(accounts, draft, INITIAL_DEMO_PROFILES, NOW),
    /Only the Owner demo role can create profiles/,
  );

  const selfEdited = updateDemoProfile(
    vendor,
    vendorProfile,
    { mobile: "+91 98888 77777", email: "rohan.updated@example.com" },
    NOW,
  );
  assert.equal(selfEdited.mobile, "+91 98888 77777");
  assert.equal(selfEdited.email, "rohan.updated@example.com");

  assert.throws(
    () => updateDemoProfile(vendor, vendorProfile, { role: "owner" }, NOW),
    /contact and notification fields only/,
  );
  assert.throws(
    () => updateDemoProfile(vendor, accountsProfile, { email: "hijack@example.com" }, NOW),
    /only your own sandbox profile/,
  );
  assert.throws(
    () => setDemoProfileStatus(accounts, vendorProfile, "inactive", NOW),
    /Only the Owner demo role can activate or deactivate profiles/,
  );

  const deactivated = setDemoProfileStatus(owner, vendorProfile, "inactive", NOW);
  assert.equal(deactivated.status, "inactive");
});

test("access gate visibly identifies sandbox credentials and exposes session plus logout", () => {
  const signedOut = renderToStaticMarkup(<DemoAccessGate />);
  assert.match(signedOut, /Local sandbox · demo access/);
  assert.match(signedOut, /Nothing entered here authenticates against Arihant, Supabase or a production system/);
  assert.match(signedOut, /SUN-OWNER-01/);
  assert.match(signedOut, /Sunaar@2026!/);
  assert.match(signedOut, /SUN-ACCOUNTS-01/);
  assert.match(signedOut, /Accounts@2026!/);
  assert.match(signedOut, /KAPOOR-VENDOR-01/);
  assert.match(signedOut, /Vendor@2026!/);

  const vendor = signIn("vendor");
  const signedIn = renderToStaticMarkup(
    <DemoAccessGate initialSession={vendor}>
      {(session, actions) => (
        <div data-child-role={session.role} data-has-logout={typeof actions.logout === "function"}>
          Authorized portal subtree
        </div>
      )}
    </DemoAccessGate>,
  );
  assert.match(signedIn, /data-session-role="vendor"/);
  assert.match(signedIn, /data-child-role="vendor"/);
  assert.match(signedIn, /data-has-logout="true"/);
  assert.match(signedIn, /Authorized portal subtree/);
  assert.match(signedIn, /Log out/);
});

test("profile manager hides owner controls and unrelated identities from a vendor", () => {
  const ownerHtml = renderToStaticMarkup(<ProfileManager session={signIn("owner")} />);
  assert.match(ownerHtml, /Create profile/);
  assert.match(ownerHtml, /Deactivate profile/);
  assert.match(ownerHtml, /Arjun Mehta/);
  assert.match(ownerHtml, /Mira Shah/);
  assert.match(ownerHtml, /Rohan Kapoor/);
  assert.match(ownerHtml, /Provider account reference/);
  assert.match(ownerHtml, /Delivery reference/);

  const vendorHtml = renderToStaticMarkup(<ProfileManager session={signIn("vendor")} />);
  assert.match(vendorHtml, /You may edit only your own name, mobile, email and notification preferences/);
  assert.match(vendorHtml, /Rohan Kapoor/);
  assert.match(vendorHtml, /Kapoor Jewels/);
  assert.doesNotMatch(vendorHtml, /Create profile|Deactivate profile|Activate profile/);
  assert.doesNotMatch(vendorHtml, /Arjun Mehta|Mira Shah/);
});
