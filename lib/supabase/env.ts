/**
 * Server-side environment access for Supabase and sensitive portal services.
 *
 * This module deliberately exports functions instead of constants so secrets
 * are not evaluated or serialized during static builds. Never import it from a
 * Client Component.
 */

export interface SupabasePublicConfig {
  url: string;
  publishableKey: string;
}

export interface SupabaseServerConfig extends SupabasePublicConfig {
  serviceRoleKey: string;
}

export function assertServerRuntime(): void {
  if (typeof window !== "undefined") {
    throw new Error("A server-only portal module was loaded in the browser.");
  }
}

function required(name: string): string {
  assertServerRuntime();
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required server configuration: ${name}`);
  }
  return value;
}

function validateSupabaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL must be a valid URL.");
  }

  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && isLocal)) {
    throw new Error("Supabase must use HTTPS outside local development.");
  }
  return url.toString().replace(/\/$/, "");
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  const url = validateSupabaseUrl(required("NEXT_PUBLIC_SUPABASE_URL"));
  const publishableKey = required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

  return { url, publishableKey };
}

export function getSupabaseServerConfig(): SupabaseServerConfig {
  const publicConfig = getSupabasePublicConfig();
  const serviceRoleKey = required("SUPABASE_SERVICE_ROLE_KEY");

  if (serviceRoleKey === publicConfig.publishableKey || serviceRoleKey.startsWith("sb_publishable_")) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not a service-role credential.");
  }

  return { ...publicConfig, serviceRoleKey };
}

export function getPortalPinPepper(): string {
  const pepper = required("PORTAL_PIN_PEPPER");
  if (pepper.length < 32) {
    throw new Error("PORTAL_PIN_PEPPER must contain at least 32 characters.");
  }
  return pepper;
}

export function getPrivateDocumentBucket(): string {
  assertServerRuntime();
  return process.env.PORTAL_DOCUMENT_BUCKET?.trim() || "portal-private-documents";
}

/** Safe diagnostic shape. Secret values are never returned. */
export function getSupabaseConfigurationStatus(): {
  urlConfigured: boolean;
  publishableKeyConfigured: boolean;
  serviceRoleConfigured: boolean;
} {
  assertServerRuntime();
  return {
    urlConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()),
    publishableKeyConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()),
    serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
  };
}
