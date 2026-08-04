"use client";

import { useId, useState } from "react";

import type { PortalRole } from "@/lib/auth/roles";
import type { ArihantNormalizedRate } from "@/lib/integrations/arihant";

export const ARIHANT_LIVE_RATES_URL =
  "https://www.arihantspot.com/LiveRates.html";
export const ARIHANT_LOGIN_URL = "https://arihantspot.com/www/Login.htm";
export const ARIHANT_HANDOFF_SESSION_KEY = "arihant-assisted-handoff:v1";

export type ArihantHandoffSide = "buy" | "sell";

export interface ArihantUnverifiedHandoffReference {
  provider: "arihant";
  verificationStatus: "unverified";
  externalOrderId: string;
  instrumentCode: string;
  instrumentName: string;
  side: ArihantHandoffSide;
  quantity: string;
  displayedPrice: string;
  currency: "INR" | null;
  priceBasis: ArihantNormalizedRate["priceBasis"];
  providerQuoteId: string;
  role: PortalRole;
  recordedAt: string;
}

export interface ArihantAssistedBookingProps {
  rate: ArihantNormalizedRate | null;
  role: PortalRole;
  /**
   * This permission is intentionally supplied by the authenticated parent.
   * The component does not infer authorization from a display role.
   */
  canUseAssistedBooking: boolean;
  onReferenceRecorded?: (reference: ArihantUnverifiedHandoffReference) => void;
}

function isValidQuantity(value: string): boolean {
  if (!/^(0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(value.trim())) return false;
  return !/^0(?:\.0+)?$/.test(value.trim());
}

function isValidExternalOrderId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._/#:-]{0,79}$/.test(value.trim());
}

function groupIndianInteger(value: string): string {
  const negative = value.startsWith("-");
  const digits = negative ? value.slice(1) : value;
  if (digits.length <= 3) return `${negative ? "-" : ""}${digits}`;
  const lastThree = digits.slice(-3);
  const leading = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${leading},${lastThree}`;
}

function formatDecimal(value: string, currency: "INR" | null): string {
  const [integer, fraction] = value.split(".");
  const amount = `${groupIndianInteger(integer)}${fraction ? `.${fraction}` : ""}`;
  return currency === "INR" ? `₹${amount}` : amount;
}

function labelPriceBasis(priceBasis: ArihantNormalizedRate["priceBasis"]): string {
  return priceBasis.replaceAll("_", " ");
}

function availableInitialSide(rate: ArihantNormalizedRate | null): ArihantHandoffSide | null {
  if (rate?.buy !== null && rate?.buy !== undefined) return "buy";
  if (rate?.sell !== null && rate?.sell !== undefined) return "sell";
  return null;
}

function selectedPrice(
  rate: ArihantNormalizedRate | null,
  side: ArihantHandoffSide | null,
): string | null {
  if (!rate || !side) return null;
  return side === "buy" ? rate.buy : rate.sell;
}

export function buildArihantHandoffSummary(args: {
  rate: ArihantNormalizedRate;
  side: ArihantHandoffSide;
  quantity: string;
}): string {
  const { rate, side, quantity } = args;
  const price = side === "buy" ? rate.buy : rate.sell;
  if (price === null) throw new Error(`A ${side} price is not available for this rate.`);

  return [
    "ARIHANT ASSISTED HANDOFF — NOT AN ORDER",
    `Instrument: ${rate.instrument.name} (${rate.instrument.code})`,
    `Selected provider-display side: ${side.toUpperCase()}`,
    `Quantity: ${quantity} quoted unit(s)`,
    `Displayed rate: ${formatDecimal(price, rate.currency)}`,
    `Price basis: ${labelPriceBasis(rate.priceBasis)}`,
    `Feed reference: ${rate.quote.providerQuoteId}`,
    "No total is calculated because this feed's unit and price-basis contract is unverified.",
    "Final price, direction and order must be reviewed and confirmed on Arihant.",
    "This handoff is not proof of booking, execution or confirmation.",
  ].join("\n");
}

export function ArihantAssistedBooking(props: ArihantAssistedBookingProps) {
  const { rate, role, canUseAssistedBooking } = props;
  const handoffIdentity = `${role}:${canUseAssistedBooking ? "allowed" : "denied"}:${
    rate
      ? [
          rate.instrument.code,
          rate.quote.providerQuoteId,
          rate.buy ?? "-",
          rate.sell ?? "-",
          rate.low ?? "-",
          rate.high ?? "-",
        ].join(":")
      : "no-rate"
  }`;
  return <ArihantAssistedBookingStateful key={handoffIdentity} {...props} />;
}

function ArihantAssistedBookingStateful({
  rate,
  role,
  canUseAssistedBooking,
  onReferenceRecorded,
}: ArihantAssistedBookingProps) {
  const id = useId();
  const [side, setSide] = useState<ArihantHandoffSide | null>(() =>
    availableInitialSide(rate),
  );
  const [quantity, setQuantity] = useState("1");
  const [reviewed, setReviewed] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [externalOrderId, setExternalOrderId] = useState("");
  const [savedReference, setSavedReference] =
    useState<ArihantUnverifiedHandoffReference | null>(null);
  const [referenceStatus, setReferenceStatus] = useState("");

  const price = selectedPrice(rate, side);
  const quantityValid = isValidQuantity(quantity);
  const canReview = Boolean(
    canUseAssistedBooking && rate && side && price && quantityValid,
  );

  function changeSide(nextSide: ArihantHandoffSide) {
    setSide(nextSide);
    setReviewed(false);
    setCopyStatus("");
    setSavedReference(null);
    setReferenceStatus("");
  }

  function changeQuantity(value: string) {
    setQuantity(value);
    setReviewed(false);
    setCopyStatus("");
    setSavedReference(null);
    setReferenceStatus("");
  }

  async function copySummary() {
    if (!rate || !side || !price || !reviewed) return;
    const summary = buildArihantHandoffSummary({ rate, side, quantity });
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(summary);
      setCopyStatus("Booking details copied. They are still not an order.");
    } catch {
      setCopyStatus("Clipboard unavailable. Review the details on screen instead.");
    }
  }

  function recordReference() {
    if (!rate || !side || !price || !reviewed) return;
    const normalizedId = externalOrderId.trim();
    if (!isValidExternalOrderId(normalizedId)) {
      setReferenceStatus(
        "Enter the Arihant reference exactly as displayed, using up to 80 letters, numbers, dots, slashes, colons, underscores or hyphens.",
      );
      return;
    }

    const reference: ArihantUnverifiedHandoffReference = {
      provider: "arihant",
      verificationStatus: "unverified",
      externalOrderId: normalizedId,
      instrumentCode: rate.instrument.code,
      instrumentName: rate.instrument.name,
      side,
      quantity,
      displayedPrice: price,
      currency: rate.currency,
      priceBasis: rate.priceBasis,
      providerQuoteId: rate.quote.providerQuoteId,
      role,
      recordedAt: new Date().toISOString(),
    };

    let persistedInSession = false;
    try {
      window.sessionStorage.setItem(ARIHANT_HANDOFF_SESSION_KEY, JSON.stringify(reference));
      persistedInSession = true;
    } catch {
      // The reference remains local React state if session storage is unavailable.
    }

    setSavedReference(reference);
    setReferenceStatus(
      persistedInSession
        ? "UNVERIFIED reference saved for this browser tab only."
        : "UNVERIFIED reference held on this screen only; session storage is unavailable.",
    );
    onReferenceRecorded?.(reference);
  }

  if (!rate) {
    return (
      <section
        className="arihant-assisted-booking arihant-assisted-booking--empty"
        aria-labelledby={`${id}-title`}
        data-role={role}
      >
        <h2 id={`${id}-title`}>Arihant assisted booking</h2>
        <p>Select an Arihant rate before preparing a handoff.</p>
      </section>
    );
  }

  if (!canUseAssistedBooking) {
    return (
      <section
        className="arihant-assisted-booking arihant-assisted-booking--denied"
        aria-labelledby={`${id}-title`}
        data-role={role}
      >
        <h2 id={`${id}-title`}>Arihant assisted booking</h2>
        <p>Your signed-in role does not have permission to prepare an assisted handoff.</p>
        <p>Nothing has been sent to Arihant.</p>
      </section>
    );
  }

  const summary = reviewed && side
    ? buildArihantHandoffSummary({ rate, side, quantity })
    : null;

  return (
    <section
      className="arihant-assisted-booking"
      aria-labelledby={`${id}-title`}
      data-role={role}
    >
      <header className="arihant-assisted-booking__header">
        <p>Safe website handoff</p>
        <h2 id={`${id}-title`}>Arihant assisted booking</h2>
        <p>
          Prepare and copy details here, then verify and complete the final transaction on
          Arihant. This screen never captures an OTP or password and never sends an order.
        </p>
      </header>

      <dl
        className="arihant-assisted-booking__selected-rate"
        aria-label="Selected Arihant rate"
      >
        <div>
          <dt>Instrument</dt>
          <dd>{rate.instrument.name}</dd>
        </div>
        <div>
          <dt>Code</dt>
          <dd>{rate.instrument.code}</dd>
        </div>
        <div>
          <dt>Price basis</dt>
          <dd>{labelPriceBasis(rate.priceBasis)}</dd>
        </div>
        <div>
          <dt>Quote status</dt>
          <dd>{rate.quote.status.replaceAll("_", " ")}</dd>
        </div>
      </dl>

      <fieldset className="arihant-assisted-booking__side-fieldset">
        <legend>Choose provider-display rate side</legend>
        <label className="arihant-assisted-booking__side-option" htmlFor={`${id}-buy`}>
          <input
            id={`${id}-buy`}
            type="radio"
            name={`${id}-side`}
            value="buy"
            checked={side === "buy"}
            disabled={rate.buy === null}
            onChange={() => changeSide("buy")}
          />
          Provider-display BUY side {rate.buy === null ? "— unavailable" : `— ${formatDecimal(rate.buy, rate.currency)}`}
        </label>
        <label className="arihant-assisted-booking__side-option" htmlFor={`${id}-sell`}>
          <input
            id={`${id}-sell`}
            type="radio"
            name={`${id}-side`}
            value="sell"
            checked={side === "sell"}
            disabled={rate.sell === null}
            onChange={() => changeSide("sell")}
          />
          Provider-display SELL side {rate.sell === null ? "— unavailable" : `— ${formatDecimal(rate.sell, rate.currency)}`}
        </label>
        <p className="arihant-assisted-booking__direction-note">
          These are feed display sides, not an executable customer quote. Confirm the correct
          direction and price again on Arihant before proceeding.
        </p>
      </fieldset>

      <div className="arihant-assisted-booking__quantity-field">
        <label htmlFor={`${id}-quantity`}>Quantity in quoted price-basis units</label>
        <input
          id={`${id}-quantity`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={quantity}
          aria-describedby={`${id}-quantity-help`}
          aria-invalid={!quantityValid}
          onChange={(event) => changeQuantity(event.target.value)}
        />
        <p id={`${id}-quantity-help`}>
          Enter up to 3 decimal places. One unit means one displayed price-basis unit, not
          necessarily one gram.
        </p>
      </div>

      <p className="arihant-assisted-booking__unit-disclosure">
        No total is calculated because the public feed&apos;s unit and price-basis contract is
        unverified.
      </p>
      <button
        className="arihant-assisted-booking__review-button"
        type="button"
        disabled={!canReview}
        onClick={() => {
          setReviewed(true);
          setCopyStatus("");
          setSavedReference(null);
          setReferenceStatus("");
        }}
      >
        Review assisted handoff
      </button>

      {summary ? (
        <section
          className="arihant-assisted-booking__review"
          aria-labelledby={`${id}-review-title`}
        >
          <h3 id={`${id}-review-title`}>Review before leaving this app</h3>
          <pre className="arihant-assisted-booking__summary">{summary}</pre>
          <p className="arihant-assisted-booking__final-warning">
            Final price and availability may change. You must log in and confirm on Arihant;
            this app does not book, execute or confirm the transaction.
          </p>
          <button
            className="arihant-assisted-booking__copy-button"
            type="button"
            onClick={() => void copySummary()}
          >
            Copy booking details
          </button>
          <p
            className="arihant-assisted-booking__copy-status"
            role="status"
            aria-live="polite"
          >
            {copyStatus}
          </p>
          <p className="arihant-assisted-booking__external-actions">
            <a
              href={ARIHANT_LIVE_RATES_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Continue on Arihant Live Rates
            </a>{" "}
            <a href={ARIHANT_LOGIN_URL} target="_blank" rel="noopener noreferrer">
              Open Arihant login
            </a>
          </p>

          <fieldset className="arihant-assisted-booking__reference-fieldset">
            <legend>Optional manual handoff reference</legend>
            <label htmlFor={`${id}-external-reference`}>
              Arihant external order/reference ID (UNVERIFIED)
            </label>
            <input
              className="arihant-assisted-booking__reference-input"
              id={`${id}-external-reference`}
              type="text"
              inputMode="text"
              autoComplete="off"
              maxLength={80}
              value={externalOrderId}
              aria-describedby={`${id}-reference-help`}
              onChange={(event) => {
                setExternalOrderId(event.target.value);
                setSavedReference(null);
                setReferenceStatus("");
              }}
            />
            <p id={`${id}-reference-help`}>
              Enter this only after Arihant displays it. Saving it here does not verify the
              reference or change any transaction status.
            </p>
            <button
              className="arihant-assisted-booking__reference-button"
              type="button"
              onClick={recordReference}
            >
              Save UNVERIFIED handoff reference
            </button>
            <p
              className="arihant-assisted-booking__reference-status"
              role="status"
              aria-live="polite"
            >
              {referenceStatus}
            </p>
            {savedReference ? (
              <p className="arihant-assisted-booking__saved-reference">
                Local reference: <strong>{savedReference.externalOrderId}</strong> — UNVERIFIED,
                not proof of an Arihant booking or confirmation.
              </p>
            ) : null}
          </fieldset>
        </section>
      ) : null}
    </section>
  );
}
