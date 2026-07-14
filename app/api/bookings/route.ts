const MAX_BODY_BYTES = 8_192;

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function validIdempotencyKey(value: string | null): boolean {
  return Boolean(value && /^[A-Za-z0-9][A-Za-z0-9:_-]{15,127}$/.test(value));
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json(
      { ok: false, code: "ORIGIN_REJECTED" },
      { status: 403 },
    );
  }

  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json(
      { ok: false, code: "JSON_REQUIRED" },
      { status: 415 },
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return Response.json(
      { ok: false, code: "BODY_TOO_LARGE" },
      { status: 413 },
    );
  }

  if (!validIdempotencyKey(request.headers.get("idempotency-key"))) {
    return Response.json(
      { ok: false, code: "IDEMPOTENCY_KEY_REQUIRED" },
      { status: 400 },
    );
  }

  const liveEnabled =
    process.env.BULLION_EXECUTION_MODE === "live" &&
    process.env.ALLOW_LIVE_BULLION_EXECUTION ===
      "I_UNDERSTAND_LIVE_FINANCIAL_IMPACT" &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) &&
    Boolean(process.env.ARIHANT_ADAPTER_ID?.trim()) &&
    Boolean(process.env.ARIHANT_CONTRACT_VERSION?.trim()) &&
    Boolean(process.env.ARIHANT_API_BASE_URL?.trim()) &&
    Boolean(process.env.ARIHANT_ACCOUNT_ID?.trim()) &&
    Boolean(process.env.ARIHANT_API_KEY?.trim()) &&
    Boolean(process.env.ARIHANT_WEBHOOK_SECRET?.trim());

  if (!liveEnabled) {
    return Response.json(
      {
        ok: false,
        code: "LIVE_BOOKING_DISABLED",
        message:
          "This private preview is sandbox-only. No bullion provider booking was attempted.",
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "X-Sunaar-Booking-Mode": "sandbox",
        },
      },
    );
  }

  return Response.json(
    {
      ok: false,
      code: "ARIHANT_CONTRACT_PENDING",
      message:
        "Live booking remains fail-closed until the official Arihant contract is mapped and verified.",
    },
    {
      status: 501,
      headers: {
        "Cache-Control": "no-store",
        "X-Sunaar-Booking-Mode": "live-blocked",
      },
    },
  );
}
