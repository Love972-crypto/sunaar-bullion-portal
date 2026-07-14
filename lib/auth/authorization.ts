import type { SupabaseClient, User } from "@supabase/supabase-js";

import { isPortalRole, isStaffRole, type PortalRole } from "./roles";

export interface PortalActor {
  user: User;
  organizationId: string;
  role: PortalRole;
  vendorId: string | null;
  assuranceLevel: "aal1" | "aal2";
}

export class PortalAuthorizationError extends Error {
  readonly code:
    | "AUTHENTICATION_REQUIRED"
    | "INVITATION_REQUIRED"
    | "MFA_REQUIRED"
    | "ROLE_FORBIDDEN";

  constructor(code: PortalAuthorizationError["code"], message: string) {
    super(message);
    this.name = "PortalAuthorizationError";
    this.code = code;
  }
}

/**
 * Resolves identity from Supabase Auth and membership from RLS-protected data.
 * The database remains the authority; app metadata is never trusted for roles.
 */
export async function requirePortalActor(
  supabase: SupabaseClient,
  organizationId: string,
): Promise<PortalActor> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    throw new PortalAuthorizationError("AUTHENTICATION_REQUIRED", "Sign-in is required.");
  }

  const { data: aalData, error: aalError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalError) {
    throw new PortalAuthorizationError("AUTHENTICATION_REQUIRED", "Unable to verify session assurance.");
  }
  const assuranceLevel = aalData.currentLevel === "aal2" ? "aal2" : "aal1";

  const { data: membership, error: membershipError } = await supabase
    .from("organization_memberships")
    .select("organization_id, role, vendor_id, status")
    .eq("organization_id", organizationId)
    .eq("user_id", authData.user.id)
    .eq("status", "active")
    .maybeSingle();

  if (membershipError || !membership || !isPortalRole(membership.role)) {
    throw new PortalAuthorizationError(
      "INVITATION_REQUIRED",
      "An active invitation-backed portal membership is required.",
    );
  }

  if (isStaffRole(membership.role) && assuranceLevel !== "aal2") {
    throw new PortalAuthorizationError(
      "MFA_REQUIRED",
      "Owner and Accounts sessions require a verified TOTP factor.",
    );
  }

  return {
    user: authData.user,
    organizationId: membership.organization_id,
    role: membership.role,
    vendorId: membership.vendor_id,
    assuranceLevel,
  };
}

export function requireRole(actor: PortalActor, allowed: readonly PortalRole[]): void {
  if (!allowed.includes(actor.role)) {
    throw new PortalAuthorizationError("ROLE_FORBIDDEN", "This action is not permitted for your role.");
  }
}
