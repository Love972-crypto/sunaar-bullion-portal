import { DomainError } from "./errors";
import { checkExposure } from "./exposure";
import { isQuoteExpired } from "./quotes";
import type {
  BookingCommand,
  BookingDomainEvent,
  BookingIdempotencyRecord,
  BookingTransitionResult,
  FineGoldBooking,
  IsoTimestamp,
  ProviderBookingResult,
  ProviderCancellationResult,
} from "./types";

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, stableValue(nested)]),
    );
  }
  return value;
}

function commandFingerprint(command: BookingCommand): string {
  const payload = Object.fromEntries(
    Object.entries(command).filter(([key]) => key !== "idempotencyKey"),
  );
  return JSON.stringify(stableValue(payload));
}

function assertIdempotencyKey(value: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(value)) {
    throw new DomainError(
      "INVALID_INTEGER",
      "Idempotency key must be 8-128 safe characters.",
    );
  }
}

function event(
  type: BookingDomainEvent["type"],
  bookingId: string,
  occurredAt: IsoTimestamp,
  key: string,
  financial: boolean,
): BookingDomainEvent {
  return {
    id: `${bookingId}:${type}:${key}`,
    type,
    bookingId,
    occurredAt,
    financial,
  };
}

function withRecord(
  booking: FineGoldBooking,
  command: BookingCommand,
  fingerprint: string,
): FineGoldBooking {
  const record: BookingIdempotencyRecord = {
    key: command.idempotencyKey,
    commandKind: command.kind,
    fingerprint,
    recordedAt: command.at,
  };
  return {
    ...booking,
    updatedAt: command.at,
    idempotency: [...booking.idempotency, record],
  };
}

function assertProviderMatches(
  booking: FineGoldBooking,
  result: ProviderBookingResult | ProviderCancellationResult,
): void {
  if (
    result.bookingId !== booking.id ||
    result.provider !== booking.quote.providerRate.provider
  ) {
    throw new DomainError(
      "PROVIDER_MISMATCH",
      "Provider response does not match the booking and quoted provider.",
    );
  }
}

function createBooking(command: Extract<BookingCommand, { kind: "create" }>): {
  booking: FineGoldBooking;
  event: BookingDomainEvent;
} {
  if (!command.bookingId.trim()) {
    throw new DomainError("INVALID_INTEGER", "Booking id is required.");
  }
  if (isQuoteExpired(command.quote, command.at)) {
    throw new DomainError("QUOTE_EXPIRED", "The quote expired before booking.");
  }

  const exposure = checkExposure({
    quote: command.quote,
    limit: command.exposureLimit,
    snapshot: command.exposureSnapshot,
    selectedPayee: command.selectedPayee,
    at: command.at,
  });
  if (
    !command.selectedPayee.id.trim() ||
    !command.selectedPayee.legalName.trim() ||
    !command.selectedPayee.active ||
    (command.selectedPayee.kind === "vendor" &&
      command.selectedPayee.vendorId !== command.quote.vendorId)
  ) {
    throw new DomainError(
      "INVALID_PAYEE",
      "Booking requires an active selected payee valid for the quoted vendor.",
    );
  }
  const isLive = command.quote.mode === "live" && command.quote.live;
  if (!exposure.allowed) {
    throw new DomainError(
      "EXPOSURE_LIMIT_EXCEEDED",
      `Vendor exposure limits were exceeded: ${exposure.breaches.join(", ")}.`,
    );
  }

  const status = isLive
    ? "pending_provider_confirmation"
    : "sandbox_non_live";
  const booking: FineGoldBooking = {
    id: command.bookingId.trim(),
    quote: command.quote,
    selectedPayee: command.selectedPayee,
    status,
    financialState: isLive ? "unconfirmed" : "non_live",
    exposureState: isLive ? "reserved" : "not_reserved",
    createdAt: command.at,
    updatedAt: command.at,
    providerConfirmation: null,
    providerCancellation: null,
    providerDelivery: null,
    deliveryStatus: "not_allocated",
    settlementReference: null,
    idempotency: [],
  };
  return {
    booking,
    event: event(
      isLive
        ? "booking.pending_provider_confirmation"
        : "booking.sandbox_recorded",
      booking.id,
      command.at,
      command.idempotencyKey,
      false,
    ),
  };
}

export function isFinanciallyConfirmed(booking: FineGoldBooking): boolean {
  return (
    (booking.financialState === "confirmed" ||
      booking.financialState === "settled") &&
    booking.providerConfirmation?.mode === "live" &&
    booking.providerConfirmation.live &&
    booking.providerConfirmation.confirmed &&
    booking.providerConfirmation.outcome === "confirmed" &&
    Boolean(booking.providerConfirmation.providerBookingId)
  );
}

export function transitionBooking(
  current: FineGoldBooking | null,
  command: BookingCommand,
): BookingTransitionResult {
  assertIdempotencyKey(command.idempotencyKey);
  const fingerprint = commandFingerprint(command);

  if (current) {
    const prior = current.idempotency.find(
      (record) => record.key === command.idempotencyKey,
    );
    if (prior) {
      if (prior.fingerprint !== fingerprint) {
        throw new DomainError(
          "IDEMPOTENCY_CONFLICT",
          "The idempotency key was already used for a different command.",
        );
      }
      return { booking: current, events: [], idempotentReplay: true };
    }
  }

  if (command.kind === "create") {
    if (current) {
      throw new DomainError(
        "BOOKING_ALREADY_EXISTS",
        "A booking already exists for this aggregate.",
      );
    }
    const created = createBooking(command);
    return {
      booking: withRecord(created.booking, command, fingerprint),
      events: [created.event],
      idempotentReplay: false,
    };
  }

  if (!current) {
    throw new DomainError("BOOKING_NOT_FOUND", "The booking does not exist.");
  }

  if (current.status === "sandbox_non_live") {
    throw new DomainError(
      "INVALID_BOOKING_TRANSITION",
      "Sandbox records are explicitly non-live and cannot become financial bookings.",
    );
  }

  if (command.kind === "record_provider_result") {
    if (
      current.status !== "pending_provider_confirmation" &&
      !(current.status === "cancellation_pending" &&
        current.financialState === "unconfirmed" &&
        command.result.outcome === "rejected")
    ) {
      throw new DomainError(
        "INVALID_BOOKING_TRANSITION",
        "Provider results can only resolve a pending booking.",
      );
    }
    assertProviderMatches(current, command.result);

    if (command.result.outcome === "confirmed") {
      if (
        command.result.mode !== "live" ||
        !command.result.live ||
        !command.result.confirmed ||
        !command.result.providerBookingId
      ) {
        throw new DomainError(
          "PROVIDER_CONFIRMATION_REQUIRED",
          "A live provider confirmation and provider booking id are required.",
        );
      }
      const booking = withRecord(
        {
          ...current,
          status: "confirmed",
          financialState: "confirmed",
          exposureState: "consumed",
          providerConfirmation: command.result,
        },
        command,
        fingerprint,
      );
      return {
        booking,
        events: [
          event(
            "booking.confirmed",
            current.id,
            command.at,
            command.idempotencyKey,
            true,
          ),
        ],
        idempotentReplay: false,
      };
    }

    if (command.result.outcome === "reconciliation_required") {
      if (
        command.result.mode !== "live" ||
        !command.result.live ||
        command.result.confirmed
      ) {
        throw new DomainError(
          "PROVIDER_CONFIRMATION_REQUIRED",
          "Only a live ambiguous result can enter reconciliation.",
        );
      }
      const booking = withRecord(
        {
          ...current,
          status: "reconciliation_required",
          financialState: "unconfirmed",
          exposureState: "reserved",
          providerConfirmation: command.result,
        },
        command,
        fingerprint,
      );
      return {
        booking,
        events: [
          event(
            "booking.reconciliation_required",
            current.id,
            command.at,
            command.idempotencyKey,
            false,
          ),
        ],
        idempotentReplay: false,
      };
    }

    if (
      command.result.outcome !== "rejected" ||
      command.result.mode !== "live" ||
      !command.result.live ||
      command.result.confirmed
    ) {
      throw new DomainError(
        "PROVIDER_CONFIRMATION_REQUIRED",
        "A sandbox or ambiguous provider result cannot resolve a live booking.",
      );
    }
    const booking = withRecord(
      {
        ...current,
        status: "provider_rejected",
        financialState: "unconfirmed",
        exposureState: "released",
        providerConfirmation: command.result,
      },
      command,
      fingerprint,
    );
    return {
      booking,
      events: [
        event(
          "booking.provider_rejected",
          current.id,
          command.at,
          command.idempotencyKey,
          false,
        ),
      ],
      idempotentReplay: false,
    };
  }

  if (command.kind === "record_delivery") {
    if (!isFinanciallyConfirmed(current) || !current.providerConfirmation?.providerBookingId) {
      throw new DomainError(
        "PROVIDER_CONFIRMATION_REQUIRED",
        "Delivery updates require a live provider-confirmed booking.",
      );
    }
    if (
      command.result.provider !== current.quote.providerRate.provider ||
      command.result.providerBookingId !==
        current.providerConfirmation.providerBookingId
    ) {
      throw new DomainError(
        "PROVIDER_MISMATCH",
        "Delivery response does not match the confirmed provider booking.",
      );
    }
    if (command.result.mode !== "live" || !command.result.live) {
      throw new DomainError(
        "PROVIDER_CONFIRMATION_REQUIRED",
        "Sandbox delivery updates cannot change live booking state.",
      );
    }
    if (command.result.status === "exception") {
      if (!command.result.exceptionReason?.trim()) {
        throw new DomainError(
          "INVALID_BOOKING_TRANSITION",
          "Delivery exceptions require a reconciliation reason.",
        );
      }
      const booking = withRecord(
        {
          ...current,
          status: "reconciliation_required",
          providerDelivery: command.result,
          deliveryStatus: "exception",
        },
        command,
        fingerprint,
      );
      return {
        booking,
        events: [
          event(
            "booking.reconciliation_required",
            current.id,
            command.at,
            command.idempotencyKey,
            true,
          ),
        ],
        idempotentReplay: false,
      };
    }

    const nextByCurrent = {
      not_allocated: "allocated",
      allocated: "dispatched",
      dispatched: "received",
      received: null,
      exception: null,
    } as const;
    const expected = nextByCurrent[current.deliveryStatus];
    if (command.result.status !== expected) {
      throw new DomainError(
        "INVALID_BOOKING_TRANSITION",
        `Delivery must advance one step from ${current.deliveryStatus}.`,
      );
    }
    if (
      command.result.status === "allocated" &&
      !command.result.allocationReference?.trim()
    ) {
      throw new DomainError(
        "INVALID_BOOKING_TRANSITION",
        "Allocated delivery requires an allocation reference.",
      );
    }
    if (
      command.result.status === "dispatched" &&
      (!command.result.trackingReference?.trim() || !command.result.dispatchedAt)
    ) {
      throw new DomainError(
        "INVALID_BOOKING_TRANSITION",
        "Dispatched delivery requires tracking and dispatch time.",
      );
    }
    if (command.result.status === "received" && !command.result.receivedAt) {
      throw new DomainError(
        "INVALID_BOOKING_TRANSITION",
        "Received delivery requires receipt time.",
      );
    }
    const booking = withRecord(
      {
        ...current,
        providerDelivery: command.result,
        deliveryStatus: command.result.status,
      },
      command,
      fingerprint,
    );
    return {
      booking,
      events: [
        event(
          `delivery.${command.result.status}` as
            | "delivery.allocated"
            | "delivery.dispatched"
            | "delivery.received",
          current.id,
          command.at,
          command.idempotencyKey,
          true,
        ),
      ],
      idempotentReplay: false,
    };
  }

  if (command.kind === "request_cancellation") {
    if (
      current.status !== "pending_provider_confirmation" &&
      current.status !== "confirmed"
    ) {
      throw new DomainError(
        "INVALID_BOOKING_TRANSITION",
        "Only pending or confirmed bookings can request cancellation.",
      );
    }
    if (!command.reason.trim()) {
      throw new DomainError(
        "INVALID_BOOKING_TRANSITION",
        "Cancellation reason is required.",
      );
    }
    const booking = withRecord(
      { ...current, status: "cancellation_pending" },
      command,
      fingerprint,
    );
    return {
      booking,
      events: [
        event(
          "booking.cancellation_requested",
          current.id,
          command.at,
          command.idempotencyKey,
          current.financialState === "confirmed",
        ),
      ],
      idempotentReplay: false,
    };
  }

  if (command.kind === "record_provider_cancellation") {
    if (current.status !== "cancellation_pending") {
      throw new DomainError(
        "INVALID_BOOKING_TRANSITION",
        "Provider cancellation can only resolve a cancellation request.",
      );
    }
    assertProviderMatches(current, command.result);
    if (
      command.result.reconciliationRequired &&
      command.result.mode === "live" &&
      command.result.live &&
      !command.result.cancelled
    ) {
      const booking = withRecord(
        {
          ...current,
          status: "reconciliation_required",
          providerCancellation: command.result,
        },
        command,
        fingerprint,
      );
      return {
        booking,
        events: [
          event(
            "booking.reconciliation_required",
            current.id,
            command.at,
            command.idempotencyKey,
            current.financialState === "confirmed",
          ),
        ],
        idempotentReplay: false,
      };
    }
    if (
      command.result.mode !== "live" ||
      !command.result.live ||
      !command.result.cancelled ||
      command.result.reconciliationRequired ||
      !command.result.providerBookingId
    ) {
      throw new DomainError(
        "PROVIDER_CONFIRMATION_REQUIRED",
        "A live provider cancellation confirmation is required.",
      );
    }
    const booking = withRecord(
      {
        ...current,
        status: "cancelled",
        financialState: "cancelled",
        exposureState: "released",
        providerCancellation: command.result,
      },
      command,
      fingerprint,
    );
    return {
      booking,
      events: [
        event(
          "booking.cancelled",
          current.id,
          command.at,
          command.idempotencyKey,
          current.financialState === "confirmed",
        ),
      ],
      idempotentReplay: false,
    };
  }

  if (current.status !== "confirmed" || !isFinanciallyConfirmed(current)) {
    throw new DomainError(
      "PROVIDER_CONFIRMATION_REQUIRED",
      "Only a provider-confirmed financial booking can settle.",
    );
  }
  if (!command.settlementReference.trim()) {
    throw new DomainError(
      "INVALID_BOOKING_TRANSITION",
      "Settlement reference is required.",
    );
  }
  const booking = withRecord(
    {
      ...current,
      status: "settled",
      financialState: "settled",
      exposureState: "released",
      settlementReference: command.settlementReference.trim(),
    },
    command,
    fingerprint,
  );
  return {
    booking,
    events: [
      event(
        "booking.settled",
        current.id,
        command.at,
        command.idempotencyKey,
        true,
      ),
    ],
    idempotentReplay: false,
  };
}
