import { createArihantSandboxRateFeed } from "@/lib/integrations/arihant";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    {
      ok: true,
      ...createArihantSandboxRateFeed(),
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "X-Sunaar-Booking-Mode": "sandbox",
        "X-Arihant-Data-Source": "sandbox-fixture",
      },
    },
  );
}
