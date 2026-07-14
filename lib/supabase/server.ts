import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  assertServerRuntime,
  getSupabasePublicConfig,
  getSupabaseServerConfig,
} from "./env";

const SERVER_AUTH_OPTIONS = {
  autoRefreshToken: false,
  detectSessionInUrl: false,
  persistSession: false,
} as const;

/**
 * Creates an RLS-scoped client for one verified bearer token.
 * The caller must obtain the token from a trusted HTTP-only session boundary;
 * never accept an arbitrary vendor id from the browser as authorization.
 */
export function createUserScopedSupabaseClient(accessToken: string): SupabaseClient {
  assertServerRuntime();
  if (!accessToken.trim()) {
    throw new Error("An authenticated Supabase access token is required.");
  }

  const { url, publishableKey } = getSupabasePublicConfig();
  return createClient(url, publishableKey, {
    auth: SERVER_AUTH_OPTIONS,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/**
 * Creates a privileged client for narrowly scoped server orchestration only.
 * This bypasses RLS and must never be returned from a route or Client Component.
 */
export function createServiceRoleSupabaseClient(): SupabaseClient {
  assertServerRuntime();
  const { url, serviceRoleKey } = getSupabaseServerConfig();
  return createClient(url, serviceRoleKey, { auth: SERVER_AUTH_OPTIONS });
}
