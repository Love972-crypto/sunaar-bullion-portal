import { isPortalRole, type PortalRole } from "./roles";
import type { ActiveDemoSession } from "./demo-access";

export type DemoProfileStatus = "active" | "inactive";

export interface DemoNotificationPreferences {
  rateAlerts: boolean;
  bookingUpdates: boolean;
  paymentUpdates: boolean;
  deliveryUpdates: boolean;
  email: boolean;
  sms: boolean;
}

export interface DemoProfile {
  id: string;
  role: PortalRole;
  name: string;
  company: string;
  mobile: string;
  email: string;
  providerAccountReference: string;
  deliveryReference: string;
  notificationPreferences: DemoNotificationPreferences;
  status: DemoProfileStatus;
  createdAt: string;
  updatedAt: string;
}

export type DemoProfileDraft = Pick<
  DemoProfile,
  | "role"
  | "name"
  | "company"
  | "mobile"
  | "email"
  | "providerAccountReference"
  | "deliveryReference"
  | "notificationPreferences"
>;

export type DemoProfileEditableField = keyof DemoProfileDraft;

const SELF_CONTACT_FIELDS: readonly DemoProfileEditableField[] = Object.freeze([
  "name",
  "mobile",
  "email",
  "notificationPreferences",
]);

const OWNER_EDITABLE_FIELDS: readonly DemoProfileEditableField[] = Object.freeze([
  "role",
  "name",
  "company",
  "mobile",
  "email",
  "providerAccountReference",
  "deliveryReference",
  "notificationPreferences",
]);

export const DEFAULT_DEMO_NOTIFICATION_PREFERENCES: DemoNotificationPreferences =
  Object.freeze({
    rateAlerts: true,
    bookingUpdates: true,
    paymentUpdates: true,
    deliveryUpdates: true,
    email: true,
    sms: false,
  });

export const INITIAL_DEMO_PROFILES: readonly DemoProfile[] = Object.freeze([
  {
    id: "profile-owner-demo",
    role: "owner",
    name: "Arjun Mehta",
    company: "Sunaar Group",
    mobile: "+91 90000 10001",
    email: "owner.demo@sunaar.example",
    providerAccountReference: "ARIHANT-DEMO-MASTER",
    deliveryReference: "SUN-HO-DEMO",
    notificationPreferences: { ...DEFAULT_DEMO_NOTIFICATION_PREFERENCES, sms: true },
    status: "active",
    createdAt: "2026-07-14T00:00:00.000Z",
    updatedAt: "2026-07-14T00:00:00.000Z",
  },
  {
    id: "profile-accounts-demo",
    role: "accounts",
    name: "Mira Shah",
    company: "Sunaar Finance",
    mobile: "+91 90000 10002",
    email: "accounts.demo@sunaar.example",
    providerAccountReference: "ARIHANT-DEMO-FINANCE",
    deliveryReference: "SUN-FIN-DEMO",
    notificationPreferences: {
      ...DEFAULT_DEMO_NOTIFICATION_PREFERENCES,
      rateAlerts: false,
      sms: true,
    },
    status: "active",
    createdAt: "2026-07-14T00:00:00.000Z",
    updatedAt: "2026-07-14T00:00:00.000Z",
  },
  {
    id: "profile-vendor-demo",
    role: "vendor",
    name: "Rohan Kapoor",
    company: "Kapoor Jewels",
    mobile: "+91 90000 10003",
    email: "vendor.demo@kapoor.example",
    providerAccountReference: "ARIHANT-DEMO-KAPOOR",
    deliveryReference: "KJ-DELIVERY-DEMO",
    notificationPreferences: {
      ...DEFAULT_DEMO_NOTIFICATION_PREFERENCES,
      paymentUpdates: false,
    },
    status: "active",
    createdAt: "2026-07-14T00:00:00.000Z",
    updatedAt: "2026-07-14T00:00:00.000Z",
  },
]);

export class DemoProfilePolicyError extends Error {
  readonly code:
    | "OWNER_REQUIRED"
    | "PROFILE_FORBIDDEN"
    | "FIELD_FORBIDDEN"
    | "INVALID_PROFILE";

  constructor(code: DemoProfilePolicyError["code"], message: string) {
    super(message);
    this.name = "DemoProfilePolicyError";
    this.code = code;
  }
}

export function canCreateDemoProfile(session: ActiveDemoSession): boolean {
  return session.role === "owner";
}

export function canChangeDemoProfileStatus(
  session: ActiveDemoSession,
  profile: DemoProfile,
): boolean {
  void profile;
  return session.role === "owner";
}

export function editableDemoProfileFields(
  session: ActiveDemoSession,
  profile: DemoProfile,
): readonly DemoProfileEditableField[] {
  if (session.role === "owner") return OWNER_EDITABLE_FIELDS;
  if (session.profileId === profile.id && profile.status === "active") {
    return SELF_CONTACT_FIELDS;
  }
  return [];
}

export function canEditDemoProfileField(
  session: ActiveDemoSession,
  profile: DemoProfile,
  field: DemoProfileEditableField,
): boolean {
  return editableDemoProfileFields(session, profile).includes(field);
}

function cleanText(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function validateDraft(draft: DemoProfileDraft): DemoProfileDraft {
  const normalized: DemoProfileDraft = {
    role: draft.role,
    name: cleanText(draft.name),
    company: cleanText(draft.company),
    mobile: cleanText(draft.mobile),
    email: draft.email.trim().toLowerCase(),
    providerAccountReference: cleanText(draft.providerAccountReference),
    deliveryReference: cleanText(draft.deliveryReference),
    notificationPreferences: { ...draft.notificationPreferences },
  };

  if (!isPortalRole(normalized.role)) {
    throw new DemoProfilePolicyError("INVALID_PROFILE", "Choose a valid portal role.");
  }
  if (normalized.name.length < 2 || normalized.name.length > 80) {
    throw new DemoProfilePolicyError(
      "INVALID_PROFILE",
      "Name must contain between 2 and 80 characters.",
    );
  }
  if (normalized.company.length < 2 || normalized.company.length > 100) {
    throw new DemoProfilePolicyError(
      "INVALID_PROFILE",
      "Company must contain between 2 and 100 characters.",
    );
  }
  if (!/^\+?[0-9][0-9\s-]{7,17}$/.test(normalized.mobile)) {
    throw new DemoProfilePolicyError(
      "INVALID_PROFILE",
      "Enter a valid mobile number with 8 to 18 digits/characters.",
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)) {
    throw new DemoProfilePolicyError("INVALID_PROFILE", "Enter a valid email address.");
  }
  if (normalized.providerAccountReference.length > 80) {
    throw new DemoProfilePolicyError(
      "INVALID_PROFILE",
      "Provider account reference cannot exceed 80 characters.",
    );
  }
  if (normalized.deliveryReference.length > 80) {
    throw new DemoProfilePolicyError(
      "INVALID_PROFILE",
      "Delivery reference cannot exceed 80 characters.",
    );
  }
  if (
    Object.values(normalized.notificationPreferences).some(
      (preference) => typeof preference !== "boolean",
    )
  ) {
    throw new DemoProfilePolicyError(
      "INVALID_PROFILE",
      "Notification preferences must be enabled or disabled.",
    );
  }

  return normalized;
}

function sameValue(left: unknown, right: unknown): boolean {
  if (typeof left === "object" && typeof right === "object") {
    return JSON.stringify(left) === JSON.stringify(right);
  }
  return left === right;
}

export function createDemoProfile(
  session: ActiveDemoSession,
  draft: DemoProfileDraft,
  existingProfiles: readonly DemoProfile[],
  now = Date.now(),
): DemoProfile {
  if (!canCreateDemoProfile(session)) {
    throw new DemoProfilePolicyError(
      "OWNER_REQUIRED",
      "Only the Owner demo role can create profiles.",
    );
  }
  const normalized = validateDraft(draft);
  if (
    existingProfiles.some(
      (profile) => profile.email.toLowerCase() === normalized.email.toLowerCase(),
    )
  ) {
    throw new DemoProfilePolicyError(
      "INVALID_PROFILE",
      "A sandbox profile already uses this email address.",
    );
  }
  const timestamp = new Date(now).toISOString();
  const suffix = `${now.toString(36)}-${existingProfiles.length + 1}`;
  return {
    id: `profile-local-${suffix}`,
    ...normalized,
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function updateDemoProfile(
  session: ActiveDemoSession,
  current: DemoProfile,
  patch: Partial<DemoProfileDraft>,
  now = Date.now(),
): DemoProfile {
  const allowedFields = editableDemoProfileFields(session, current);
  const entries = Object.entries(patch) as [DemoProfileEditableField, unknown][];
  for (const [field, value] of entries) {
    if (!OWNER_EDITABLE_FIELDS.includes(field)) {
      throw new DemoProfilePolicyError(
        "FIELD_FORBIDDEN",
        `The ${field} field cannot be changed from profile settings.`,
      );
    }
    if (!sameValue(current[field], value) && !allowedFields.includes(field)) {
      throw new DemoProfilePolicyError(
        session.profileId === current.id ? "FIELD_FORBIDDEN" : "PROFILE_FORBIDDEN",
        session.profileId === current.id
          ? "Your role can edit contact and notification fields only."
          : "You can edit only your own sandbox profile.",
      );
    }
  }

  const normalized = validateDraft({
    role: patch.role ?? current.role,
    name: patch.name ?? current.name,
    company: patch.company ?? current.company,
    mobile: patch.mobile ?? current.mobile,
    email: patch.email ?? current.email,
    providerAccountReference:
      patch.providerAccountReference ?? current.providerAccountReference,
    deliveryReference: patch.deliveryReference ?? current.deliveryReference,
    notificationPreferences:
      patch.notificationPreferences ?? current.notificationPreferences,
  });

  return {
    ...current,
    ...normalized,
    updatedAt: new Date(now).toISOString(),
  };
}

export function setDemoProfileStatus(
  session: ActiveDemoSession,
  current: DemoProfile,
  status: DemoProfileStatus,
  now = Date.now(),
): DemoProfile {
  if (!canChangeDemoProfileStatus(session, current)) {
    throw new DemoProfilePolicyError(
      "OWNER_REQUIRED",
      "Only the Owner demo role can activate or deactivate profiles.",
    );
  }
  return {
    ...current,
    status,
    updatedAt: new Date(now).toISOString(),
  };
}

export function profileToDraft(profile: DemoProfile): DemoProfileDraft {
  return {
    role: profile.role,
    name: profile.name,
    company: profile.company,
    mobile: profile.mobile,
    email: profile.email,
    providerAccountReference: profile.providerAccountReference,
    deliveryReference: profile.deliveryReference,
    notificationPreferences: { ...profile.notificationPreferences },
  };
}

export function emptyDemoProfileDraft(): DemoProfileDraft {
  return {
    role: "vendor",
    name: "",
    company: "",
    mobile: "",
    email: "",
    providerAccountReference: "",
    deliveryReference: "",
    notificationPreferences: { ...DEFAULT_DEMO_NOTIFICATION_PREFERENCES },
  };
}
