import type {
  BullionProviderAdapter,
  ErpConnector,
  ErpPostingResult,
  ErpPostingStatus,
  ProviderBookingLookup,
  ProviderBookingResult,
  ProviderDeliveryStatus,
  ProviderQuote,
} from "./contracts";
import { IntegrationActivationError } from "./config";

/** Explicitly non-functional boundary used while the provider contract is absent. */
export class UnconfiguredBullionProviderAdapter implements BullionProviderAdapter {
  readonly adapterId = "unconfigured";
  readonly contractVersion = "none";
  readonly executionCapability = "shadow" as const;

  private unavailable(): never {
    throw new IntegrationActivationError(
      "No reviewed bullion provider contract is installed; provider access is disabled.",
    );
  }

  getQuotes(): Promise<readonly ProviderQuote[]> {
    return this.unavailable();
  }

  executeBooking(): Promise<ProviderBookingResult> {
    return this.unavailable();
  }

  getBooking(): Promise<ProviderBookingLookup> {
    return this.unavailable();
  }

  getDeliveryStatus(): Promise<ProviderDeliveryStatus> {
    return this.unavailable();
  }
}

/** Explicitly non-functional boundary used until a cloud ERP is selected. */
export class UnconfiguredErpConnector implements ErpConnector {
  readonly connectorId = "unconfigured";
  readonly contractVersion = "none";

  private unavailable(): never {
    throw new IntegrationActivationError(
      "No reviewed ERP connector is installed; accounting events remain in the outbox.",
    );
  }

  mapParty(): Promise<{ externalPartyId: string }> {
    return this.unavailable();
  }

  postAccountingEvent(): Promise<ErpPostingResult> {
    return this.unavailable();
  }

  getPostingStatus(): Promise<ErpPostingStatus> {
    return this.unavailable();
  }
}
