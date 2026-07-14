export type Brand<Value, Name extends string> = Value & {
  readonly __brand: Name;
};

export type Paise = Brand<number, "Paise">;
export type PaisePerGram = Brand<number, "PaisePerGram">;
export type SignedPaisePerGram = Brand<number, "SignedPaisePerGram">;
export type Milligrams = Brand<number, "Milligrams">;

export type IsoTimestamp = Brand<string, "IsoTimestamp">;
export type CurrencyCode = "INR";
export type FineGoldProduct = "XAU_999";
export type TradeSide = "buy" | "sell";
export type RuntimeMode = "live" | "sandbox";
export type ProviderName = "arihant" | "similar";

export interface ProviderRateSnapshot {
  id: string;
  provider: ProviderName;
  product: FineGoldProduct;
  ratePaisePerGram: PaisePerGram;
  observedAt: IsoTimestamp;
  validUntil: IsoTimestamp;
  mode: RuntimeMode;
  live: boolean;
  tradable: boolean;
  providerReference: string;
}

export interface VendorRateAdjustment {
  vendorId: string;
  product: FineGoldProduct;
  adjustmentPaisePerGram: SignedPaisePerGram;
  reason: string;
  effectiveFrom: IsoTimestamp;
  effectiveUntil: IsoTimestamp | null;
  approvedBy: string;
}

export interface FineGoldQuote {
  id: string;
  vendorId: string;
  product: FineGoldProduct;
  side: TradeSide;
  fineGoldMilligrams: Milligrams;
  currency: CurrencyCode;
  baseRatePaisePerGram: PaisePerGram;
  vendorAdjustmentPaisePerGram: SignedPaisePerGram;
  effectiveRatePaisePerGram: PaisePerGram;
  baseAmountPaise: Paise;
  adjustmentAmountPaise: Brand<number, "SignedPaise">;
  metalAmountPaise: Paise;
  providerFeePaise: Paise;
  taxPaise: Paise;
  subtotalPaise: Paise;
  totalAmountPaise: Paise;
  quotedAt: IsoTimestamp;
  expiresAt: IsoTimestamp;
  providerRate: ProviderRateSnapshot;
  providerQuoteId: string;
  mode: RuntimeMode;
  live: boolean;
  nonLiveReason: "sandbox_provider" | "non_tradable_rate" | null;
}

export interface VendorExposureLimit {
  vendorId: string;
  enabled: boolean;
  maxPerCutFineGoldMilligrams: Milligrams;
  maxDailyFineGoldMilligrams: Milligrams;
  maxRupeeExposurePaise: Paise;
  allowedProviders: ProviderName[];
  allowedPayeeKinds: PayeeKind[];
  effectiveFrom: IsoTimestamp;
  effectiveUntil: IsoTimestamp | null;
}

export interface VendorExposureSnapshot {
  vendorId: string;
  businessDate: string;
  bookedTodayFineGoldMilligrams: Milligrams;
  openFineGoldMilligrams: Milligrams;
  openNotionalPaise: Paise;
  measuredAt: IsoTimestamp;
}

export type ExposureBreachCode =
  | "trading_disabled"
  | "limit_not_effective"
  | "provider_not_allowed"
  | "payee_kind_not_allowed"
  | "per_cut_weight_limit"
  | "daily_weight_limit"
  | "rupee_exposure_limit";

export interface ExposureDecision {
  allowed: boolean;
  breaches: ExposureBreachCode[];
  projectedOpenFineGoldMilligrams: Milligrams;
  projectedDailyFineGoldMilligrams: Milligrams;
  projectedOpenNotionalPaise: Paise;
}

export type PayeeKind = "vendor" | "provider" | "other";
export type PayeeVerificationStatus =
  | "pending"
  | "verified"
  | "rejected"
  | "suspended";

export interface PayeeBankAccount {
  accountHolderName: string;
  bankName: string;
  maskedAccountNumber: string;
  ifsc: string;
}

export interface Payee {
  id: string;
  kind: PayeeKind;
  legalName: string;
  vendorId: string | null;
  bankAccount: PayeeBankAccount;
  verificationStatus: PayeeVerificationStatus;
  verifiedAt: IsoTimestamp | null;
  verifiedBy: string | null;
  active: boolean;
}

export interface ProviderQuoteRequest {
  requestId: string;
  vendorId: string;
  product: FineGoldProduct;
  side: TradeSide;
  fineGoldMilligrams: Milligrams;
  requestedAt: IsoTimestamp;
}

export interface ProviderQuoteSnapshot {
  providerQuoteId: string;
  provider: ProviderName;
  requestId: string;
  vendorId: string;
  product: FineGoldProduct;
  side: TradeSide;
  fineGoldMilligrams: Milligrams;
  rate: ProviderRateSnapshot;
  providerFeePaise: Paise;
  taxPaise: Paise;
  providerTotalPaise: Paise;
  quotedAt: IsoTimestamp;
  expiresAt: IsoTimestamp;
  mode: RuntimeMode;
  live: boolean;
  tradable: boolean;
}

export interface ProviderExecutionRequest {
  bookingId: string;
  quote: FineGoldQuote;
  selectedPayee: Payee;
  requestedAt: IsoTimestamp;
}

export type ProviderBookingOutcome =
  | "confirmed"
  | "rejected"
  | "reconciliation_required"
  | "sandbox_recorded";

export interface ProviderBookingResult {
  bookingId: string;
  provider: ProviderName;
  providerBookingId: string | null;
  providerReference: string;
  outcome: ProviderBookingOutcome;
  mode: RuntimeMode;
  live: boolean;
  confirmed: boolean;
  respondedAt: IsoTimestamp;
  message: string;
}

export interface ProviderCancellationResult {
  bookingId: string;
  provider: ProviderName;
  providerBookingId: string;
  providerReference: string;
  mode: RuntimeMode;
  live: boolean;
  cancelled: boolean;
  reconciliationRequired: boolean;
  respondedAt: IsoTimestamp;
  message: string;
}

export type ProviderBookingStatus =
  | "pending"
  | "confirmed"
  | "rejected"
  | "cancelled"
  | "settled"
  | "reconciliation_required"
  | "sandbox_non_live";

export interface ProviderBookingStatusResult {
  provider: ProviderName;
  providerBookingId: string;
  status: ProviderBookingStatus;
  mode: RuntimeMode;
  live: boolean;
  checkedAt: IsoTimestamp;
  providerReference: string;
}

export type DeliveryStatus =
  | "not_allocated"
  | "allocated"
  | "dispatched"
  | "received"
  | "exception";

export interface ProviderDeliveryResult {
  provider: ProviderName;
  providerBookingId: string;
  status: DeliveryStatus;
  mode: RuntimeMode;
  live: boolean;
  checkedAt: IsoTimestamp;
  allocationReference: string | null;
  trackingReference: string | null;
  dispatchedAt: IsoTimestamp | null;
  receivedAt: IsoTimestamp | null;
  exceptionReason: string | null;
}

export interface FineGoldProviderAdapter {
  readonly name: ProviderName;
  readonly mode: RuntimeMode;
  readonly live: boolean;
  quote(request: ProviderQuoteRequest): Promise<ProviderQuoteSnapshot>;
  execute(request: ProviderExecutionRequest): Promise<ProviderBookingResult>;
  getBooking(providerBookingId: string, at: IsoTimestamp): Promise<ProviderBookingStatusResult>;
  getDelivery(providerBookingId: string, at: IsoTimestamp): Promise<ProviderDeliveryResult>;
}

export type BookingStatus =
  | "pending_provider_confirmation"
  | "confirmed"
  | "provider_rejected"
  | "cancellation_pending"
  | "cancelled"
  | "settled"
  | "reconciliation_required"
  | "sandbox_non_live";

export type FinancialBookingState =
  | "unconfirmed"
  | "confirmed"
  | "settled"
  | "cancelled"
  | "non_live";

export type ExposureReservationState =
  | "not_reserved"
  | "reserved"
  | "consumed"
  | "released";

export interface BookingIdempotencyRecord {
  key: string;
  commandKind: BookingCommand["kind"];
  fingerprint: string;
  recordedAt: IsoTimestamp;
}

export interface FineGoldBooking {
  id: string;
  quote: FineGoldQuote;
  selectedPayee: Payee;
  status: BookingStatus;
  financialState: FinancialBookingState;
  exposureState: ExposureReservationState;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  providerConfirmation: ProviderBookingResult | null;
  providerCancellation: ProviderCancellationResult | null;
  providerDelivery: ProviderDeliveryResult | null;
  deliveryStatus: DeliveryStatus;
  settlementReference: string | null;
  idempotency: BookingIdempotencyRecord[];
}

export type BookingCommand =
  | {
      kind: "create";
      idempotencyKey: string;
      bookingId: string;
      quote: FineGoldQuote;
      selectedPayee: Payee;
      exposureLimit: VendorExposureLimit;
      exposureSnapshot: VendorExposureSnapshot;
      at: IsoTimestamp;
    }
  | {
      kind: "record_provider_result";
      idempotencyKey: string;
      result: ProviderBookingResult;
      at: IsoTimestamp;
    }
  | {
      kind: "record_delivery";
      idempotencyKey: string;
      result: ProviderDeliveryResult;
      at: IsoTimestamp;
    }
  | {
      kind: "request_cancellation";
      idempotencyKey: string;
      reason: string;
      at: IsoTimestamp;
    }
  | {
      kind: "record_provider_cancellation";
      idempotencyKey: string;
      result: ProviderCancellationResult;
      at: IsoTimestamp;
    }
  | {
      kind: "settle";
      idempotencyKey: string;
      settlementReference: string;
      at: IsoTimestamp;
    };

export type BookingDomainEventType =
  | "booking.pending_provider_confirmation"
  | "booking.sandbox_recorded"
  | "booking.confirmed"
  | "booking.provider_rejected"
  | "booking.reconciliation_required"
  | "booking.cancellation_requested"
  | "booking.cancelled"
  | "booking.settled"
  | "delivery.allocated"
  | "delivery.dispatched"
  | "delivery.received";

export interface BookingDomainEvent {
  id: string;
  type: BookingDomainEventType;
  bookingId: string;
  occurredAt: IsoTimestamp;
  financial: boolean;
}

export interface BookingTransitionResult {
  booking: FineGoldBooking;
  events: BookingDomainEvent[];
  idempotentReplay: boolean;
}

export type LedgerEntryDirection = "debit" | "credit";

export interface LedgerEntry {
  id: string;
  accountCode: string;
  direction: LedgerEntryDirection;
  amountPaise: Paise;
  vendorId: string | null;
  payeeId: string | null;
  bookingId: string | null;
  memo: string;
}

export type LedgerTransactionStatus = "pending" | "posted" | "reversed";

export interface LedgerTransaction {
  id: string;
  currency: CurrencyCode;
  bookingId: string | null;
  status: LedgerTransactionStatus;
  entries: LedgerEntry[];
  occurredAt: IsoTimestamp;
  correlationId: string;
}

export type ERPAccountingEvent =
  | {
      id: string;
      version: 1;
      type: "bullion.booking.confirmed";
      occurredAt: IsoTimestamp;
      correlationId: string;
      payload: {
        bookingId: string;
        vendorId: string;
        provider: ProviderName;
        providerBookingId: string;
        fineGoldMilligrams: Milligrams;
        amountPaise: Paise;
        providerFeePaise: Paise;
        taxPaise: Paise;
        payeeId: string;
      };
    }
  | {
      id: string;
      version: 1;
      type: "bullion.booking.cancelled";
      occurredAt: IsoTimestamp;
      correlationId: string;
      payload: { bookingId: string; vendorId: string };
    }
  | {
      id: string;
      version: 1;
      type: "bullion.booking.settled";
      occurredAt: IsoTimestamp;
      correlationId: string;
      payload: {
        bookingId: string;
        vendorId: string;
        settlementReference: string;
      };
    }
  | {
      id: string;
      version: 1;
      type: "bullion.ledger.posted";
      occurredAt: IsoTimestamp;
      correlationId: string;
      payload: { transactionId: string; bookingId: string | null };
    };

export type ERPOutboxStatus =
  | "pending"
  | "processing"
  | "delivered"
  | "retry_scheduled"
  | "dead_letter";

export interface ERPOutboxRecord {
  id: string;
  destination: "erp";
  event: ERPAccountingEvent;
  status: ERPOutboxStatus;
  attempts: number;
  createdAt: IsoTimestamp;
  nextAttemptAt: IsoTimestamp;
  deliveredAt: IsoTimestamp | null;
  lastError: string | null;
  idempotencyKey: string;
}
