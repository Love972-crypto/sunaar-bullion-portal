export type FineGoldMg = number;
export type Paise = number;
export type PaisePerGram = number;

export type ProviderBookingResult =
  | {
      outcome: "confirmed";
      providerReference: string;
      confirmedAt: string;
      fineGoldMg: FineGoldMg;
      baseRatePaisePerGram: PaisePerGram;
      feesPaise: Paise;
      taxPaise: Paise;
    }
  | {
      outcome: "failed";
      providerCode: string;
      safeMessage: string;
      retryable: false;
    }
  | {
      outcome: "unknown";
      safeMessage: string;
      retryable: false;
    };

export interface ProviderQuoteRequest {
  vendorId: string;
  providerAccountReference: string;
  fineGoldMg: FineGoldMg;
  metal: "XAU";
  purity: "999";
  currency: "INR";
}

export interface ProviderQuote {
  providerId: string;
  providerQuoteId: string;
  fineGoldMg: FineGoldMg;
  baseRatePaisePerGram: PaisePerGram;
  feesPaise: Paise;
  taxPaise: Paise;
  quotedAt: string;
  expiresAt: string;
  contractVersion: string;
}

export interface ProviderBookingLookup {
  clientReference: string;
  outcome: "not_found" | "pending" | "confirmed" | "failed";
  providerReference?: string;
  confirmedAt?: string;
}

export interface ProviderDeliveryStatus {
  providerReference: string;
  status: "unavailable" | "allocated" | "dispatched" | "received";
  occurredAt?: string;
  providerEventId?: string;
}

/**
 * Server-only provider boundary. Implementations must map a reviewed, versioned
 * provider contract; scraping and browser automation are explicitly forbidden.
 */
export interface BullionProviderAdapter {
  readonly adapterId: string;
  readonly contractVersion: string;
  readonly executionCapability: "shadow" | "live";

  getQuotes(request: ProviderQuoteRequest): Promise<readonly ProviderQuote[]>;
  executeBooking(providerQuoteId: string, clientReference: string): Promise<ProviderBookingResult>;
  getBooking(clientReference: string): Promise<ProviderBookingLookup>;
  getDeliveryStatus(providerReference: string): Promise<ProviderDeliveryStatus>;
}

export type AccountingEventType =
  | "booking.confirmed"
  | "booking.reversed"
  | "payment.posted"
  | "payment.reversed"
  | "delivery.received";

export interface AccountingEvent {
  eventId: string;
  idempotencyKey: string;
  organizationId: string;
  eventType: AccountingEventType;
  occurredAt: string;
  bookingReference: string;
  vendorId: string;
  payeeMode: "vendor" | "provider";
  providerId: string;
  fineGoldMg: FineGoldMg;
  amountPaise: Paise;
  currency: "INR";
  paymentReference?: string;
  reversalOfEventId?: string;
}

export type ErpPostingResult =
  | { outcome: "posted"; postingId: string; postedAt: string }
  | { outcome: "already_posted"; postingId: string; postedAt: string }
  | { outcome: "rejected"; safeMessage: string; retryable: false }
  | { outcome: "unavailable"; safeMessage: string; retryable: true };

export interface ErpPostingStatus {
  idempotencyKey: string;
  status: "not_found" | "pending" | "posted" | "rejected";
  postingId?: string;
}

export interface ErpConnector {
  readonly connectorId: string;
  readonly contractVersion: string;

  mapParty(vendorId: string): Promise<{ externalPartyId: string }>;
  postAccountingEvent(event: AccountingEvent): Promise<ErpPostingResult>;
  getPostingStatus(idempotencyKey: string): Promise<ErpPostingStatus>;
}
