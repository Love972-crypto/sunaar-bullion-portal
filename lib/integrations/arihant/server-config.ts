import { assertServerRuntime } from "../../supabase/env";

// This gate is deliberately code-owned. Environment variables alone can never
// make an unimplemented adapter perform a network call or report live status.
export const VERIFIED_ARIHANT_ADAPTER_INSTALLED = false;

type Environment = Record<string, string | undefined>;

export interface ArihantConfigurationRequirement {
  id: string;
  label: string;
  environmentVariables: readonly string[];
  configured: boolean;
  requiredFor: "connection_test" | "webhook_verification" | "live_activation";
}

export interface ArihantRedactedConfigurationStatus {
  mode: "disabled" | "shadow" | "live" | "invalid";
  endpointConfigured: boolean;
  endpointValidHttps: boolean | null;
  accountConfigured: boolean;
  contractMetadataConfigured: boolean;
  authMethodConfigured: boolean;
  credentialsConfigured: boolean;
  credentialOptions: {
    apiKeyConfigured: boolean;
    usernamePasswordConfigured: boolean;
    oauthClientConfigured: boolean;
  };
  webhookSecretConfigured: boolean;
  verifiedAdapterInstalled: boolean;
  officialContractRequired: true;
  connectionTestAvailable: boolean;
  liveExecutionReady: boolean;
  requirements: readonly ArihantConfigurationRequirement[];
}

export interface ArihantConnectionTestResult {
  ok: false;
  connected: false;
  attempted: false;
  code: "ARIHANT_CONFIG_INCOMPLETE" | "ARIHANT_ADAPTER_NOT_VERIFIED";
  message: string;
  checkedAt: string;
  safeguards: {
    credentialsAcceptedFromRequest: false;
    secretsReturned: false;
    networkRequestAttempted: false;
  };
  configuration: {
    endpointConfigured: boolean;
    endpointValidHttps: boolean | null;
    accountConfigured: boolean;
    contractMetadataConfigured: boolean;
    authMethodConfigured: boolean;
    credentialsConfigured: boolean;
    verifiedAdapterInstalled: boolean;
  };
}

function configured(environment: Environment, name: string): boolean {
  return Boolean(environment[name]?.trim());
}

function allConfigured(environment: Environment, names: readonly string[]): boolean {
  return names.every((name) => configured(environment, name));
}

function validHttpsEndpoint(environment: Environment): boolean | null {
  const raw = environment.ARIHANT_API_BASE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

function safeMode(environment: Environment): ArihantRedactedConfigurationStatus["mode"] {
  const mode = environment.BULLION_EXECUTION_MODE?.trim() || "disabled";
  return mode === "disabled" || mode === "shadow" || mode === "live"
    ? mode
    : "invalid";
}

export function getArihantRedactedConfigurationStatus(
  environment: Environment = process.env,
): ArihantRedactedConfigurationStatus {
  assertServerRuntime();
  const endpointConfigured = configured(environment, "ARIHANT_API_BASE_URL");
  const endpointValidHttps = validHttpsEndpoint(environment);
  const accountConfigured = configured(environment, "ARIHANT_ACCOUNT_ID");
  const contractMetadataConfigured = allConfigured(environment, [
    "ARIHANT_ADAPTER_ID",
    "ARIHANT_CONTRACT_VERSION",
  ]);
  const authMethodConfigured = configured(environment, "ARIHANT_AUTH_METHOD");
  const apiKeyConfigured = configured(environment, "ARIHANT_API_KEY");
  const usernamePasswordConfigured = allConfigured(environment, [
    "ARIHANT_API_USERNAME",
    "ARIHANT_API_PASSWORD",
  ]);
  const oauthClientConfigured = allConfigured(environment, [
    "ARIHANT_CLIENT_ID",
    "ARIHANT_CLIENT_SECRET",
  ]);
  const credentialsConfigured =
    apiKeyConfigured || usernamePasswordConfigured || oauthClientConfigured;
  const webhookSecretConfigured = configured(environment, "ARIHANT_WEBHOOK_SECRET");
  const connectionPrerequisitesConfigured =
    endpointConfigured &&
    endpointValidHttps === true &&
    accountConfigured &&
    contractMetadataConfigured &&
    authMethodConfigured &&
    credentialsConfigured;

  const requirements: ArihantConfigurationRequirement[] = [
    {
      id: "official_contract",
      label: "Reviewed official API contract and adapter identity",
      environmentVariables: ["ARIHANT_ADAPTER_ID", "ARIHANT_CONTRACT_VERSION"],
      configured: contractMetadataConfigured,
      requiredFor: "connection_test",
    },
    {
      id: "base_url",
      label: "Official HTTPS API base URL",
      environmentVariables: ["ARIHANT_API_BASE_URL"],
      configured: endpointConfigured && endpointValidHttps === true,
      requiredFor: "connection_test",
    },
    {
      id: "account",
      label: "Provider account identifier",
      environmentVariables: ["ARIHANT_ACCOUNT_ID"],
      configured: accountConfigured,
      requiredFor: "connection_test",
    },
    {
      id: "authentication",
      label: "Contract-defined authentication method and server-only credentials",
      environmentVariables: [
        "ARIHANT_AUTH_METHOD",
        "ARIHANT_API_KEY",
        "ARIHANT_API_USERNAME",
        "ARIHANT_API_PASSWORD",
        "ARIHANT_CLIENT_ID",
        "ARIHANT_CLIENT_SECRET",
      ],
      configured: authMethodConfigured && credentialsConfigured,
      requiredFor: "connection_test",
    },
    {
      id: "webhook",
      label: "Webhook signature secret and reviewed verification rules",
      environmentVariables: ["ARIHANT_WEBHOOK_SECRET"],
      configured: webhookSecretConfigured,
      requiredFor: "webhook_verification",
    },
    {
      id: "live_approval",
      label: "Explicit reviewed-adapter and financial-impact approvals",
      environmentVariables: [
        "ARIHANT_VERIFIED_ADAPTER_APPROVAL",
        "ALLOW_LIVE_BULLION_EXECUTION",
      ],
      configured:
        environment.ARIHANT_VERIFIED_ADAPTER_APPROVAL ===
          "I_CONFIRM_REVIEWED_LIVE_ADAPTER_IS_INSTALLED" &&
        environment.ALLOW_LIVE_BULLION_EXECUTION ===
          "I_UNDERSTAND_LIVE_FINANCIAL_IMPACT",
      requiredFor: "live_activation",
    },
  ];

  return {
    mode: safeMode(environment),
    endpointConfigured,
    endpointValidHttps,
    accountConfigured,
    contractMetadataConfigured,
    authMethodConfigured,
    credentialsConfigured,
    credentialOptions: {
      apiKeyConfigured,
      usernamePasswordConfigured,
      oauthClientConfigured,
    },
    webhookSecretConfigured,
    verifiedAdapterInstalled: VERIFIED_ARIHANT_ADAPTER_INSTALLED,
    officialContractRequired: true,
    connectionTestAvailable:
      connectionPrerequisitesConfigured && VERIFIED_ARIHANT_ADAPTER_INSTALLED,
    liveExecutionReady: false,
    requirements,
  };
}

/**
 * Fail-closed placeholder. It intentionally performs no fetch: an exact health
 * endpoint, auth headers and success schema cannot be guessed without Arihant's
 * reviewed official contract.
 */
export function createFailClosedArihantConnectionTestResult(
  environment: Environment = process.env,
  checkedAt: string | Date = new Date(),
): ArihantConnectionTestResult {
  const status = getArihantRedactedConfigurationStatus(environment);
  const timestamp = checkedAt instanceof Date ? checkedAt : new Date(checkedAt);
  if (!Number.isFinite(timestamp.getTime())) {
    throw new TypeError("checkedAt must be a valid timestamp.");
  }
  const configurationComplete =
    status.endpointConfigured &&
    status.endpointValidHttps === true &&
    status.accountConfigured &&
    status.contractMetadataConfigured &&
    status.authMethodConfigured &&
    status.credentialsConfigured;
  const code = configurationComplete
    ? "ARIHANT_ADAPTER_NOT_VERIFIED"
    : "ARIHANT_CONFIG_INCOMPLETE";

  return {
    ok: false,
    connected: false,
    attempted: false,
    code,
    message:
      code === "ARIHANT_CONFIG_INCOMPLETE"
        ? "Server configuration is incomplete. Add only contract-approved values through the deployment secret manager."
        : "Configuration is present, but no reviewed Arihant adapter is installed. Connection testing remains disabled.",
    checkedAt: timestamp.toISOString(),
    safeguards: {
      credentialsAcceptedFromRequest: false,
      secretsReturned: false,
      networkRequestAttempted: false,
    },
    configuration: {
      endpointConfigured: status.endpointConfigured,
      endpointValidHttps: status.endpointValidHttps,
      accountConfigured: status.accountConfigured,
      contractMetadataConfigured: status.contractMetadataConfigured,
      authMethodConfigured: status.authMethodConfigured,
      credentialsConfigured: status.credentialsConfigured,
      verifiedAdapterInstalled: status.verifiedAdapterInstalled,
    },
  };
}
