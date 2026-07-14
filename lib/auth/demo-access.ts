import type { PortalRole } from "./roles";

/**
 * Public, local-only credentials for the interactive sandbox.
 *
 * These values are intentionally visible in the UI and source. They must never
 * be accepted by a production route or used as Supabase credentials.
 */
export interface DemoAccount {
  readonly accountId: string;
  readonly profileId: string;
  readonly loginId: string;
  readonly password: string;
  readonly role: PortalRole;
  readonly roleLabel: string;
  readonly name: string;
  readonly company: string;
  readonly description: string;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = Object.freeze([
  {
    accountId: "sandbox-owner",
    profileId: "profile-owner-demo",
    loginId: "SUN-OWNER-01",
    password: "Sunaar@2026!",
    role: "owner",
    roleLabel: "Owner",
    name: "Arjun Mehta",
    company: "Sunaar Group",
    description: "Full sandbox oversight, profile administration and controls.",
  },
  {
    accountId: "sandbox-accounts",
    profileId: "profile-accounts-demo",
    loginId: "SUN-ACCOUNTS-01",
    password: "Accounts@2026!",
    role: "accounts",
    roleLabel: "Accounts",
    name: "Mira Shah",
    company: "Sunaar Finance",
    description: "Sandbox settlement, payments and reconciliation workspace.",
  },
  {
    accountId: "sandbox-vendor",
    profileId: "profile-vendor-demo",
    loginId: "KAPOOR-VENDOR-01",
    password: "Vendor@2026!",
    role: "vendor",
    roleLabel: "Vendor",
    name: "Rohan Kapoor",
    company: "Kapoor Jewels",
    description: "Vendor-scoped sandbox booking, delivery and statement access.",
  },
]);

export const DEMO_MAX_FAILED_ATTEMPTS = 5;
export const DEMO_LOCKOUT_DURATION_MS = 60_000;

export interface ActiveDemoSession {
  readonly mode: "local-sandbox";
  readonly sessionId: string;
  readonly accountId: string;
  readonly profileId: string;
  readonly role: PortalRole;
  readonly name: string;
  readonly company: string;
  readonly signedInAt: string;
}

export interface DemoAccessAttemptState {
  readonly failedAttempts: number;
  readonly lockedUntil: number | null;
}

export const INITIAL_DEMO_ACCESS_STATE: DemoAccessAttemptState = Object.freeze({
  failedAttempts: 0,
  lockedUntil: null,
});

export type DemoSignInFailureCode =
  | "LOGIN_ID_REQUIRED"
  | "PASSWORD_REQUIRED"
  | "INVALID_CREDENTIALS"
  | "LOCKED";

export type DemoSignInResult =
  | {
      readonly ok: true;
      readonly session: ActiveDemoSession;
      readonly state: DemoAccessAttemptState;
    }
  | {
      readonly ok: false;
      readonly code: DemoSignInFailureCode;
      readonly message: string;
      readonly remainingAttempts: number;
      readonly state: DemoAccessAttemptState;
    };

function normalizedLoginId(value: string): string {
  return value.trim().toUpperCase();
}

function activeAttemptState(
  state: DemoAccessAttemptState,
  now: number,
): DemoAccessAttemptState {
  if (state.lockedUntil !== null && state.lockedUntil <= now) {
    return INITIAL_DEMO_ACCESS_STATE;
  }
  return state;
}

function createSession(account: DemoAccount, now: number): ActiveDemoSession {
  return Object.freeze({
    mode: "local-sandbox",
    sessionId: `demo:${account.accountId}:${now}`,
    accountId: account.accountId,
    profileId: account.profileId,
    role: account.role,
    name: account.name,
    company: account.company,
    signedInAt: new Date(now).toISOString(),
  });
}

/**
 * Authenticates against the deliberately public demo credential list.
 * This function performs no network request and creates no production session.
 */
export function authenticateDemoAccount(
  loginId: string,
  password: string,
  previousState: DemoAccessAttemptState = INITIAL_DEMO_ACCESS_STATE,
  now = Date.now(),
): DemoSignInResult {
  const state = activeAttemptState(previousState, now);

  if (state.lockedUntil !== null && state.lockedUntil > now) {
    const seconds = Math.max(1, Math.ceil((state.lockedUntil - now) / 1_000));
    return {
      ok: false,
      code: "LOCKED",
      message: `Demo access is temporarily locked. Try again in ${seconds} seconds.`,
      remainingAttempts: 0,
      state,
    };
  }

  if (!loginId.trim()) {
    return {
      ok: false,
      code: "LOGIN_ID_REQUIRED",
      message: "Enter a demo login ID.",
      remainingAttempts: DEMO_MAX_FAILED_ATTEMPTS - state.failedAttempts,
      state,
    };
  }

  if (!password) {
    return {
      ok: false,
      code: "PASSWORD_REQUIRED",
      message: "Enter the displayed demo password.",
      remainingAttempts: DEMO_MAX_FAILED_ATTEMPTS - state.failedAttempts,
      state,
    };
  }

  const account = DEMO_ACCOUNTS.find(
    (candidate) => candidate.loginId === normalizedLoginId(loginId),
  );

  if (account && account.password === password) {
    return {
      ok: true,
      session: createSession(account, now),
      state: INITIAL_DEMO_ACCESS_STATE,
    };
  }

  const failedAttempts = state.failedAttempts + 1;
  const shouldLock = failedAttempts >= DEMO_MAX_FAILED_ATTEMPTS;
  const nextState: DemoAccessAttemptState = Object.freeze({
    failedAttempts,
    lockedUntil: shouldLock ? now + DEMO_LOCKOUT_DURATION_MS : null,
  });
  const remainingAttempts = Math.max(0, DEMO_MAX_FAILED_ATTEMPTS - failedAttempts);

  return {
    ok: false,
    code: shouldLock ? "LOCKED" : "INVALID_CREDENTIALS",
    message: shouldLock
      ? "Too many unsuccessful attempts. Demo access is locked for 60 seconds."
      : `Those demo credentials do not match. ${remainingAttempts} attempt${remainingAttempts === 1 ? "" : "s"} remaining.`,
    remainingAttempts,
    state: nextState,
  };
}

export function getDemoAccountForSession(
  session: ActiveDemoSession,
): DemoAccount | undefined {
  return DEMO_ACCOUNTS.find((account) => account.accountId === session.accountId);
}

export function formatDemoCredential(account: DemoAccount): string {
  return `Demo only — ID: ${account.loginId} | Password: ${account.password}`;
}
