import {
  calculateFineGoldAmount,
  isoTimestamp,
  paise,
  paisePerGram,
  safeAddNonNegative,
  timestampMs,
} from "./money";
import type {
  FineGoldProviderAdapter,
  IsoTimestamp,
  ProviderBookingResult,
  ProviderBookingStatusResult,
  ProviderDeliveryResult,
  ProviderExecutionRequest,
  ProviderName,
  ProviderQuoteRequest,
  ProviderQuoteSnapshot,
  ProviderRateSnapshot,
} from "./types";

export interface SandboxProviderOptions {
  ratePaisePerGram?: number;
  providerFeePaise?: number;
  taxPaise?: number;
  quoteValiditySeconds?: number;
}

abstract class SandboxFineGoldProvider implements FineGoldProviderAdapter {
  readonly mode = "sandbox" as const;
  readonly live = false;

  abstract readonly name: ProviderName;

  private readonly configuredRate: number;
  private readonly configuredProviderFee: number;
  private readonly configuredTax: number;
  private readonly validitySeconds: number;

  constructor(options: SandboxProviderOptions = {}) {
    this.configuredRate = paisePerGram(
      options.ratePaisePerGram ?? 865_000,
    );
    this.configuredProviderFee = paise(options.providerFeePaise ?? 0);
    this.configuredTax = paise(options.taxPaise ?? 0);
    const validity = options.quoteValiditySeconds ?? 60;
    this.validitySeconds =
      Number.isSafeInteger(validity) && validity > 0 ? validity : 60;
  }

  private rate(at: IsoTimestamp): ProviderRateSnapshot {
    const observedMs = timestampMs(at);
    return {
      id: `${this.name}-sandbox-rate-${observedMs}`,
      provider: this.name,
      product: "XAU_999",
      ratePaisePerGram: paisePerGram(this.configuredRate),
      observedAt: at,
      validUntil: isoTimestamp(
        new Date(observedMs + this.validitySeconds * 1_000),
      ),
      mode: "sandbox",
      live: false,
      tradable: false,
      providerReference: `${this.name}:sandbox:indicative`,
    };
  }

  async quote(request: ProviderQuoteRequest): Promise<ProviderQuoteSnapshot> {
    const rate = this.rate(request.requestedAt);
    const metalAmount = calculateFineGoldAmount(
      rate.ratePaisePerGram,
      request.fineGoldMilligrams,
    );
    const providerTotal = paise(
      safeAddNonNegative(
        safeAddNonNegative(metalAmount, this.configuredProviderFee),
        this.configuredTax,
      ),
    );
    return {
      providerQuoteId: `${this.name}-sandbox-quote-${request.requestId}`,
      provider: this.name,
      requestId: request.requestId,
      vendorId: request.vendorId,
      product: "XAU_999",
      side: request.side,
      fineGoldMilligrams: request.fineGoldMilligrams,
      rate,
      providerFeePaise: paise(this.configuredProviderFee),
      taxPaise: paise(this.configuredTax),
      providerTotalPaise: providerTotal,
      quotedAt: request.requestedAt,
      expiresAt: rate.validUntil,
      mode: "sandbox",
      live: false,
      tradable: false,
    };
  }

  async execute(
    request: ProviderExecutionRequest,
  ): Promise<ProviderBookingResult> {
    return {
      bookingId: request.bookingId,
      provider: this.name,
      providerBookingId: null,
      providerReference: `${this.name}:sandbox:booking:${request.bookingId}`,
      outcome: "sandbox_recorded",
      mode: "sandbox",
      live: false,
      confirmed: false,
      respondedAt: request.requestedAt,
      message:
        "Sandbox execution recorded for testing only; no provider or financial booking was created.",
    };
  }

  async getBooking(
    providerBookingId: string,
    at: IsoTimestamp,
  ): Promise<ProviderBookingStatusResult> {
    return {
      provider: this.name,
      providerBookingId,
      status: "sandbox_non_live",
      mode: "sandbox",
      live: false,
      checkedAt: at,
      providerReference: `${this.name}:sandbox:status:${providerBookingId}`,
    };
  }

  async getDelivery(
    providerBookingId: string,
    at: IsoTimestamp,
  ): Promise<ProviderDeliveryResult> {
    return {
      provider: this.name,
      providerBookingId,
      status: "not_allocated",
      mode: "sandbox",
      live: false,
      checkedAt: at,
      allocationReference: null,
      trackingReference: null,
      dispatchedAt: null,
      receivedAt: null,
      exceptionReason:
        "Sandbox provider does not allocate or dispatch physical fine gold.",
    };
  }
}

export class MockArihantProviderAdapter extends SandboxFineGoldProvider {
  readonly name = "arihant" as const;
}

export class MockSimilarProviderAdapter extends SandboxFineGoldProvider {
  readonly name = "similar" as const;
}
