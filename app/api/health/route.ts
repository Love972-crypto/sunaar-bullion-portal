export const dynamic = "force-dynamic";

// No reviewed live adapter is linked into this build. This code-owned gate must
// be changed only in the same reviewed change that installs and contract-tests
// a real adapter; deployment environment values alone can never make this
// preview report live readiness.
const VERIFIED_LIVE_ADAPTER_IMPLEMENTED = false;
const VERIFIED_ADAPTER_APPROVAL_VALUE =
  "I_CONFIRM_REVIEWED_LIVE_ADAPTER_IS_INSTALLED";

function configured(...values: Array<string | undefined>): boolean {
  return values.every((value) => Boolean(value?.trim()));
}

export async function GET() {
  const persistenceReady = configured(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
  const arihantConfigured = configured(
    process.env.ARIHANT_ADAPTER_ID,
    process.env.ARIHANT_CONTRACT_VERSION,
    process.env.ARIHANT_API_BASE_URL,
    process.env.ARIHANT_ACCOUNT_ID,
    process.env.ARIHANT_API_KEY,
    process.env.ARIHANT_WEBHOOK_SECRET,
  );
  const verifiedAdapterApproved =
    process.env.ARIHANT_VERIFIED_ADAPTER_APPROVAL ===
    VERIFIED_ADAPTER_APPROVAL_VALUE;
  const verifiedAdapterReady =
    VERIFIED_LIVE_ADAPTER_IMPLEMENTED && verifiedAdapterApproved;
  const liveBookingEnabled =
    process.env.BULLION_EXECUTION_MODE === "live" &&
    process.env.ALLOW_LIVE_BULLION_EXECUTION ===
      "I_UNDERSTAND_LIVE_FINANCIAL_IMPACT" &&
    persistenceReady &&
    arihantConfigured &&
    verifiedAdapterReady;

  return Response.json(
    {
      ok: true,
      mode: liveBookingEnabled ? "live-ready" : "sandbox",
      liveBookingEnabled,
      integrations: {
        persistence: persistenceReady ? "configured" : "pending",
        arihant: verifiedAdapterReady
          ? "verified"
          : arihantConfigured
            ? "contract-pending"
            : "pending",
        erp: process.env.ERP_CONNECTOR_MODE === "live" ? "configured" : "pending",
        notifications:
          process.env.META_WHATSAPP_NOTIFICATIONS_ENABLED === "true" ||
          process.env.RESEND_NOTIFICATIONS_ENABLED === "true"
            ? "configured"
            : "pending",
      },
      safeguards: {
        providerConfirmationRequired: true,
        verifiedLiveAdapterInstalled: verifiedAdapterReady,
        mockWritesAllowed: false,
        idempotencyRequired: true,
      },
      checkedAt: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "X-Sunaar-Booking-Mode": liveBookingEnabled ? "live-ready" : "sandbox",
      },
    },
  );
}
