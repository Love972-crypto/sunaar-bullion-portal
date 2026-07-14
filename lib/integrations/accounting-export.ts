import type { AccountingEvent } from "./contracts";

const CSV_COLUMNS = [
  "event_id",
  "idempotency_key",
  "organization_id",
  "event_type",
  "occurred_at",
  "booking_reference",
  "vendor_id",
  "payee_mode",
  "provider_id",
  "fine_gold_mg",
  "amount_paise",
  "currency",
  "payment_reference",
  "reversal_of_event_id",
] as const;

function csvCell(value: string | number | undefined): string {
  const text = value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

/** Validated, deterministic fallback export while ERP live mode is disabled. */
export function accountingEventsToCsv(events: readonly AccountingEvent[]): string {
  const seen = new Set<string>();
  const rows = events.map((event) => {
    if (seen.has(event.idempotencyKey)) {
      throw new Error(`Duplicate accounting idempotency key: ${event.idempotencyKey}`);
    }
    seen.add(event.idempotencyKey);
    if (!Number.isSafeInteger(event.fineGoldMg) || event.fineGoldMg < 0) {
      throw new Error("fineGoldMg must be a non-negative safe integer.");
    }
    if (!Number.isSafeInteger(event.amountPaise)) {
      throw new Error("amountPaise must be a safe integer.");
    }

    return [
      event.eventId,
      event.idempotencyKey,
      event.organizationId,
      event.eventType,
      event.occurredAt,
      event.bookingReference,
      event.vendorId,
      event.payeeMode,
      event.providerId,
      event.fineGoldMg,
      event.amountPaise,
      event.currency,
      event.paymentReference,
      event.reversalOfEventId,
    ]
      .map(csvCell)
      .join(",");
  });

  return [CSV_COLUMNS.map(csvCell).join(","), ...rows].join("\r\n") + "\r\n";
}

export function accountingEventsToJson(events: readonly AccountingEvent[]): string {
  // JSON is intentionally canonical enough for reconciliation and hashing:
  // caller order is preserved and no provider/ERP secret fields exist.
  return JSON.stringify({ schemaVersion: 1, events }, null, 2);
}
