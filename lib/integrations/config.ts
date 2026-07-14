import { assertServerRuntime } from "../supabase/env";
import type { BullionProviderAdapter, ErpConnector } from "./contracts";

export type BullionExecutionMode = "disabled" | "shadow" | "live";
export type ErpConnectorMode = "disabled" | "export" | "live";

export class IntegrationActivationError extends Error {
  readonly code = "INTEGRATION_NOT_ACTIVATED";

  constructor(message: string) {
    super(message);
    this.name = "IntegrationActivationError";
  }
}

function env(name: string): string | undefined {
  assertServerRuntime();
  return process.env[name]?.trim() || undefined;
}

function required(name: string): string {
  const value = env(name);
  if (!value) throw new IntegrationActivationError(`Missing integration setting: ${name}`);
  return value;
}

function strictMode<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const value = env(name) ?? fallback;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new IntegrationActivationError(`${name} contains an unsupported mode.`);
  }
  return value as T;
}

function requireHttps(name: string): string {
  const raw = required(name);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new IntegrationActivationError(`${name} must be a valid HTTPS URL.`);
  }
  if (url.protocol !== "https:") {
    throw new IntegrationActivationError(`${name} must use HTTPS.`);
  }
  return url.toString().replace(/\/$/, "");
}

export interface BullionIntegrationConfig {
  mode: BullionExecutionMode;
  adapterId?: string;
  contractVersion?: string;
  apiBaseUrl?: string;
  accountId?: string;
  apiKey?: string;
  webhookSecret?: string;
}

export function getBullionIntegrationConfig(): BullionIntegrationConfig {
  const mode = strictMode(
    "BULLION_EXECUTION_MODE",
    ["disabled", "shadow", "live"] as const,
    "disabled",
  );
  if (mode === "disabled") return { mode };

  const common = {
    mode,
    adapterId: required("ARIHANT_ADAPTER_ID"),
    contractVersion: required("ARIHANT_CONTRACT_VERSION"),
    apiBaseUrl: requireHttps("ARIHANT_API_BASE_URL"),
    accountId: required("ARIHANT_ACCOUNT_ID"),
    apiKey: required("ARIHANT_API_KEY"),
    webhookSecret: required("ARIHANT_WEBHOOK_SECRET"),
  };

  if (
    mode === "live" &&
    env("ALLOW_LIVE_BULLION_EXECUTION") !== "I_UNDERSTAND_LIVE_FINANCIAL_IMPACT"
  ) {
    throw new IntegrationActivationError(
      "Live bullion execution requires an explicit production approval flag.",
    );
  }
  return common;
}

/**
 * This is the final live gate. Configuration alone cannot activate execution:
 * a reviewed adapter with an exact contract-version match must also be present.
 */
export function assertProviderExecutionAllowed(adapter: BullionProviderAdapter): void {
  const config = getBullionIntegrationConfig();
  if (config.mode !== "live") {
    throw new IntegrationActivationError("Live bullion execution is disabled.");
  }
  if (adapter.executionCapability !== "live") {
    throw new IntegrationActivationError("The installed provider adapter is not live-capable.");
  }
  if (adapter.adapterId !== config.adapterId || adapter.contractVersion !== config.contractVersion) {
    throw new IntegrationActivationError("Provider adapter identity or contract version does not match.");
  }
}

export interface ErpIntegrationConfig {
  mode: ErpConnectorMode;
  connectorId?: string;
  contractVersion?: string;
  apiBaseUrl?: string;
  tenantId?: string;
  apiKey?: string;
  webhookSecret?: string;
}

export function getErpIntegrationConfig(): ErpIntegrationConfig {
  const mode = strictMode("ERP_CONNECTOR_MODE", ["disabled", "export", "live"] as const, "disabled");
  if (mode === "disabled" || mode === "export") return { mode };
  return {
    mode,
    connectorId: required("ERP_CONNECTOR_ID"),
    contractVersion: required("ERP_CONTRACT_VERSION"),
    apiBaseUrl: requireHttps("ERP_API_BASE_URL"),
    tenantId: required("ERP_TENANT_ID"),
    apiKey: required("ERP_API_KEY"),
    webhookSecret: required("ERP_WEBHOOK_SECRET"),
  };
}

export function assertErpPostingAllowed(connector: ErpConnector): void {
  const config = getErpIntegrationConfig();
  if (config.mode !== "live") {
    throw new IntegrationActivationError("Live ERP posting is disabled.");
  }
  if (connector.connectorId !== config.connectorId || connector.contractVersion !== config.contractVersion) {
    throw new IntegrationActivationError("ERP connector identity or contract version does not match.");
  }
}
