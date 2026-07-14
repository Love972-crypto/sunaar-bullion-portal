import { getArihantRedactedConfigurationStatus } from "@/lib/integrations/arihant";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    {
      ok: true,
      integration: "arihant",
      status: getArihantRedactedConfigurationStatus(),
      checkedAt: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "X-Sunaar-Booking-Mode": "sandbox",
      },
    },
  );
}
