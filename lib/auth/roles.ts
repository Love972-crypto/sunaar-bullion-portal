export const PORTAL_ROLES = ["owner", "accounts", "vendor"] as const;

export type PortalRole = (typeof PORTAL_ROLES)[number];

export const STAFF_ROLES = ["owner", "accounts"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_REQUIREMENTS: Readonly<
  Record<PortalRole, { authentication: "phone-otp"; assurance: "aal1" | "aal2" }>
> = {
  owner: { authentication: "phone-otp", assurance: "aal2" },
  accounts: { authentication: "phone-otp", assurance: "aal2" },
  vendor: { authentication: "phone-otp", assurance: "aal1" },
};

export function isPortalRole(value: unknown): value is PortalRole {
  return typeof value === "string" && (PORTAL_ROLES as readonly string[]).includes(value);
}

export function isStaffRole(role: PortalRole): role is StaffRole {
  return role === "owner" || role === "accounts";
}
