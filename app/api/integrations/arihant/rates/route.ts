import {
  fetchArihantPublicRateFeed,
  type ArihantPublicFeedOptions,
  type ArihantNormalizedRateFeed,
} from "@/lib/integrations/arihant";

export const dynamic = "force-dynamic";

const PUBLIC_FEED_CACHE_MS = 2_000;
let cachedFeed:
  | { feed: ArihantNormalizedRateFeed; expiresAtEpochMs: number }
  | null = null;
let inFlightFeed: Promise<ArihantNormalizedRateFeed> | null = null;

function timeoutFromEnvironment(): number | undefined {
  const raw = process.env.ARIHANT_PUBLIC_FEED_TIMEOUT_MS?.trim();
  return raw ? Number(raw) : undefined;
}

async function getCachedPublicFeed(
  timeoutMs: number | undefined,
): Promise<ArihantNormalizedRateFeed> {
  const now = Date.now();
  if (cachedFeed && cachedFeed.expiresAtEpochMs > now) return cachedFeed.feed;
  if (inFlightFeed) return inFlightFeed;

  inFlightFeed = fetchArihantPublicRateFeed({ timeoutMs })
    .then((feed) => {
      cachedFeed = {
        feed,
        expiresAtEpochMs: Date.now() + PUBLIC_FEED_CACHE_MS,
      };
      return feed;
    })
    .finally(() => {
      inFlightFeed = null;
    });
  return inFlightFeed;
}

export async function createArihantRatesResponse(
  options: ArihantPublicFeedOptions = {},
): Promise<Response> {
  try {
    const hasInjectedOptions =
      options.fetchImpl !== undefined ||
      options.servedAt !== undefined ||
      options.timeoutMs !== undefined;
    const timeoutMs = options.timeoutMs ?? timeoutFromEnvironment();
    const feed = hasInjectedOptions
      ? await fetchArihantPublicRateFeed({ ...options, timeoutMs })
      : await getCachedPublicFeed(timeoutMs);
    return Response.json(
      {
        ok: true,
        ...feed,
        fallback: { active: false, reason: null },
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-Sunaar-Booking-Mode": "reference-only",
          "X-Arihant-Data-Source": "public-reference-feed",
          "X-Arihant-Public-Feed-Fallback": "false",
          "X-Arihant-Rate-Fix-Available": "false",
          "X-Arihant-Feed-Partial": String(feed.partial),
        },
      },
    );
  } catch {
    return Response.json(
      {
        ok: false,
        code: "ARIHANT_PUBLIC_FEED_UNAVAILABLE",
        message:
          "Arihant public reference rates are temporarily unavailable. No sandbox values were substituted.",
        source: "public_reference_feed",
        mode: "shadow",
        live: false,
        tradable: false,
        partial: false,
        warnings: [
          "Gold public reference feed is temporarily unavailable.",
          "Silver public reference feed is temporarily unavailable.",
          "Coin public reference feed is temporarily unavailable.",
        ],
        fallback: { active: false, reason: null },
      },
      {
        status: 502,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": "3",
          "X-Sunaar-Booking-Mode": "reference-only",
          "X-Arihant-Data-Source": "public-reference-unavailable",
          "X-Arihant-Public-Feed-Fallback": "false",
          "X-Arihant-Rate-Fix-Available": "false",
          "X-Arihant-Feed-Partial": "false",
        },
      },
    );
  }
}

export async function GET() {
  return createArihantRatesResponse();
}
