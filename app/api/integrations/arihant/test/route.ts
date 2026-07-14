import { createFailClosedArihantConnectionTestResult } from "@/lib/integrations/arihant";

export const dynamic = "force-dynamic";

/**
 * Credentials are read only from server environment configuration. Request
 * bodies are deliberately ignored, and no network request is possible until a
 * reviewed adapter replaces the code-owned gate.
 */
export async function POST() {
  return Response.json(createFailClosedArihantConnectionTestResult(), {
    status: 503,
    headers: {
      "Cache-Control": "no-store",
      "X-Sunaar-Booking-Mode": "sandbox",
      "X-Arihant-Connection-Attempted": "false",
    },
  });
}
