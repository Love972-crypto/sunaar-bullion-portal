import {
  MockArihantProviderAdapter,
  MockSimilarProviderAdapter,
  createFineGoldQuote,
  isoTimestamp,
  milligrams,
  signedPaisePerGram,
} from "@/lib/domain";

export const dynamic = "force-dynamic";

function parseFineGoldMilligrams(value: string | null) {
  if (!value || !/^\d{1,4}(?:\.\d{1,3})?$/.test(value)) return null;
  const [grams, fraction = ""] = value.split(".");
  const result = Number(grams) * 1_000 + Number(fraction.padEnd(3, "0"));
  if (!Number.isSafeInteger(result) || result < 1 || result > 5_000_000) {
    return null;
  }
  return milligrams(result);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const fineGoldMilligrams = parseFineGoldMilligrams(
    url.searchParams.get("grams") ?? "250",
  );

  if (!fineGoldMilligrams) {
    return Response.json(
      {
        ok: false,
        code: "INVALID_FINE_GOLD_WEIGHT",
        message: "Enter 0.001 to 5,000.000 grams of 999 fine gold.",
      },
      { status: 400 },
    );
  }

  const quotedAt = isoTimestamp(new Date());
  const vendorId = "sandbox-vendor-meher";
  const providers = [
    new MockArihantProviderAdapter({
      ratePaisePerGram: 987_500,
      providerFeePaise: 25_000,
      taxPaise: 4_500,
      quoteValiditySeconds: 60,
    }),
    new MockSimilarProviderAdapter({
      ratePaisePerGram: 984_800,
      providerFeePaise: 42_000,
      taxPaise: 7_560,
      quoteValiditySeconds: 45,
    }),
  ];

  const quotes = await Promise.all(
    providers.map(async (provider) => {
      const requestId = crypto.randomUUID();
      const providerQuote = await provider.quote({
        requestId,
        vendorId,
        product: "XAU_999",
        side: "buy",
        fineGoldMilligrams,
        requestedAt: quotedAt,
      });
      const quote = createFineGoldQuote({
        id: crypto.randomUUID(),
        vendorId,
        side: "buy",
        fineGoldMilligrams,
        providerQuote,
        vendorAdjustment: {
          vendorId,
          product: "XAU_999",
          adjustmentPaisePerGram: signedPaisePerGram(8_500),
          reason: "Sandbox vendor commercial rule",
          effectiveFrom: isoTimestamp(new Date(Date.now() - 86_400_000)),
          effectiveUntil: null,
          approvedBy: "sandbox-owner",
        },
        quotedAt,
      });

      return {
        id: quote.id,
        provider: quote.providerRate.provider,
        fineGoldMilligrams: quote.fineGoldMilligrams,
        currency: quote.currency,
        finalRatePaisePerGram: quote.effectiveRatePaisePerGram,
        providerFeePaise: quote.providerFeePaise,
        taxPaise: quote.taxPaise,
        totalAmountPaise: quote.totalAmountPaise,
        expiresAt: quote.expiresAt,
        live: false,
      };
    }),
  );

  return Response.json(
    {
      ok: true,
      mode: "sandbox",
      financialBookingAllowed: false,
      disclosure:
        "Indicative sandbox quotes only. No bullion provider trade can be executed from this preview.",
      quotes,
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "X-Sunaar-Booking-Mode": "sandbox",
      },
    },
  );
}
