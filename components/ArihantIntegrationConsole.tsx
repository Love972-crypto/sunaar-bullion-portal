"use client";

import {
  Activity,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock3,
  Coins,
  KeyRound,
  ListChecks,
  LockKeyhole,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  WalletCards,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import type { PortalRole } from "@/lib/auth/roles";
import type {
  ArihantMarketTab,
  ArihantNormalizedRate,
  ArihantNormalizedRateFeed,
  ArihantRedactedConfigurationStatus,
} from "@/lib/integrations/arihant";

export interface ArihantIntegrationConsoleProps {
  section: "rates" | "api";
  role: PortalRole;
  feed: ArihantNormalizedRateFeed | null;
  loading: boolean;
  error: string;
  onRefresh: () => void | Promise<void>;
}

type OperationView = "rates" | "trades" | "pending" | "gold" | "silver";
type ConnectionResult = {
  ok: boolean;
  connected: boolean;
  attempted: boolean;
  code: string;
  message: string;
};

type ConfigurationEnvelope = {
  ok: boolean;
  integration: "arihant";
  status: ArihantRedactedConfigurationStatus;
  checkedAt: string;
};

type ConfigField = {
  id: string;
  label: string;
  environmentName: string;
  placeholder: string;
  secret?: boolean;
  inputType?: "text" | "number" | "url";
};

const CONNECTION_FIELDS: readonly ConfigField[] = [
  { id: "apiBaseUrl", label: "API base URL", environmentName: "ARIHANT_API_BASE_URL", placeholder: "Exact official HTTPS base URL", inputType: "url" },
  { id: "websocketUrl", label: "WebSocket URL", environmentName: "ARIHANT_WEBSOCKET_URL", placeholder: "Exact official WSS URL", inputType: "url" },
  { id: "authUrl", label: "Authentication URL", environmentName: "ARIHANT_AUTH_URL", placeholder: "Contract-defined auth URL", inputType: "url" },
  { id: "authMethod", label: "Authentication method", environmentName: "ARIHANT_AUTH_METHOD", placeholder: "API key, username/password, OAuth, etc." },
  { id: "environment", label: "Provider environment", environmentName: "ARIHANT_ENVIRONMENT", placeholder: "sandbox / production" },
  { id: "timezone", label: "Provider timezone", environmentName: "ARIHANT_TIMEZONE", placeholder: "e.g. Asia/Kolkata" },
  { id: "timeoutMs", label: "Request timeout (ms)", environmentName: "ARIHANT_TIMEOUT_MS", placeholder: "Contract-approved timeout", inputType: "number" },
  { id: "refreshMs", label: "Rate refresh interval (ms)", environmentName: "ARIHANT_REFRESH_INTERVAL_MS", placeholder: "Provider-approved interval", inputType: "number" },
];

const PATH_FIELDS: readonly ConfigField[] = [
  { id: "instrumentPath", label: "Instrument path", environmentName: "ARIHANT_INSTRUMENT_PATH", placeholder: "Exact contract path" },
  { id: "quotePath", label: "Quote/rates path", environmentName: "ARIHANT_QUOTE_PATH", placeholder: "Exact contract path" },
  { id: "bookingPath", label: "Booking/order path", environmentName: "ARIHANT_BOOKING_PATH", placeholder: "Exact contract path" },
  { id: "statusPath", label: "Order/status path", environmentName: "ARIHANT_STATUS_PATH", placeholder: "Exact contract path" },
  { id: "deliveryPath", label: "Delivery path", environmentName: "ARIHANT_DELIVERY_PATH", placeholder: "Exact contract path" },
];

const IDENTITY_FIELDS: readonly ConfigField[] = [
  { id: "adapterId", label: "Reviewed adapter ID", environmentName: "ARIHANT_ADAPTER_ID", placeholder: "Internal reviewed-adapter ID" },
  { id: "contractVersion", label: "Contract version", environmentName: "ARIHANT_CONTRACT_VERSION", placeholder: "Signed/versioned contract reference" },
  { id: "accountId", label: "Account ID", environmentName: "ARIHANT_ACCOUNT_ID", placeholder: "Provider-issued account ID" },
  { id: "clientId", label: "Client ID", environmentName: "ARIHANT_CLIENT_ID", placeholder: "Provider-issued client ID" },
  { id: "memberId", label: "Member ID", environmentName: "ARIHANT_MEMBER_ID", placeholder: "Provider-issued member ID" },
  { id: "terminalId", label: "Terminal ID", environmentName: "ARIHANT_TERMINAL_ID", placeholder: "Provider-issued terminal ID" },
];

const SECRET_FIELDS: readonly ConfigField[] = [
  { id: "apiKey", label: "API key", environmentName: "ARIHANT_API_KEY", placeholder: "Set in deployment secret manager", secret: true },
  { id: "apiSecret", label: "API secret", environmentName: "ARIHANT_API_SECRET", placeholder: "Set in deployment secret manager", secret: true },
  { id: "username", label: "API username", environmentName: "ARIHANT_API_USERNAME", placeholder: "Set server-side only", secret: true },
  { id: "password", label: "API password", environmentName: "ARIHANT_API_PASSWORD", placeholder: "Set server-side only", secret: true },
  { id: "clientSecret", label: "OAuth client secret", environmentName: "ARIHANT_CLIENT_SECRET", placeholder: "Set in deployment secret manager", secret: true },
  { id: "totp", label: "TOTP seed", environmentName: "ARIHANT_TOTP_SECRET", placeholder: "Set server-side only", secret: true },
  { id: "mpin", label: "MPIN", environmentName: "ARIHANT_MPIN", placeholder: "Set server-side only", secret: true },
  { id: "webhook", label: "Webhook signing secret", environmentName: "ARIHANT_WEBHOOK_SECRET", placeholder: "Set in deployment secret manager", secret: true },
];

const OPERATION_TABS: readonly {
  id: OperationView;
  label: string;
  icon: typeof Activity;
}[] = [
  { id: "rates", label: "Live Rates", icon: Activity },
  { id: "trades", label: "Trades", icon: WalletCards },
  { id: "pending", label: "Pending", icon: ListChecks },
  { id: "gold", label: "Gold Calculator", icon: Calculator },
  { id: "silver", label: "Silver Calculator", icon: Coins },
];

function groupIndianInteger(value: string): string {
  const negative = value.startsWith("-");
  const digits = negative ? value.slice(1) : value;
  if (digits.length <= 3) return `${negative ? "-" : ""}${digits}`;
  const lastThree = digits.slice(-3);
  const leading = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${leading},${lastThree}`;
}

function formatDecimal(value: string | null, currency = false): string {
  if (value === null || value === "") return "—";
  const [integer, fraction] = value.split(".");
  return `${currency ? "₹" : ""}${groupIndianInteger(integer)}${fraction ? `.${fraction}` : ""}`;
}

function formatTime(value: string | null): string {
  if (!value) return "Provider time unavailable";
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return "Provider time invalid";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function labelForSettlement(rate: ArihantNormalizedRate): string {
  if (rate.instrument.settlement === "t_plus_0") return "T+0";
  if (rate.instrument.settlement === "dated_contract") {
    return rate.instrument.contractLabel ?? "Dated contract";
  }
  return "Settlement unverified";
}

function originLabel(rate: ArihantNormalizedRate): string {
  if (rate.instrument.imported) return "Imported";
  if (rate.instrument.origin === "india") return "India";
  return "Origin unverified";
}

function RateCard({ rate, finalOnly }: { rate: ArihantNormalizedRate; finalOnly: boolean }) {
  const instrument = rate.instrument;
  return (
    <article className="arihant-rate-card" data-final-only={finalOnly}>
      <header className="arihant-rate-card__header">
        <div>
          <p>{instrument.code}</p>
          <h3>{instrument.name}</h3>
        </div>
        {!finalOnly ? (
          <span className="arihant-origin-badge" data-origin={rate.dataOrigin}>
            {rate.dataOrigin === "verified_provider"
              ? "Verified provider"
              : rate.dataOrigin === "reference_screenshot"
                ? "Screenshot reference"
                : "Synthetic sandbox"}
          </span>
        ) : null}
      </header>

      {finalOnly ? (
        <div className="arihant-final-rate">
          <span>Your displayed final rate</span>
          <strong>{formatDecimal(rate.sell ?? rate.buy, rate.currency === "INR")}</strong>
          <small>Non-live sandbox · {labelForSettlement(rate)}</small>
        </div>
      ) : (
        <div className="arihant-rate-card__prices" aria-label="Buy, sell, low and high values">
          <div><span>Buy</span><strong>{formatDecimal(rate.buy, true)}</strong></div>
          <div><span>Sell</span><strong>{formatDecimal(rate.sell, true)}</strong></div>
          <div data-tone="low"><span>Low</span><strong>{formatDecimal(rate.low, true)}</strong></div>
          <div data-tone="high"><span>High</span><strong>{formatDecimal(rate.high, true)}</strong></div>
        </div>
      )}

      <dl className="arihant-rate-card__parameters">
        <div><dt>Metal</dt><dd>{instrument.metal}</dd></div>
        <div><dt>Purity / fineness</dt><dd>{instrument.purityLabel ?? instrument.purityFineness ?? "Unverified"}</dd></div>
        <div><dt>Weight</dt><dd>{instrument.weightValue ? `${instrument.weightValue} ${instrument.weightUnit}` : "Unverified"}</dd></div>
        <div><dt>Origin</dt><dd>{originLabel(rate)}</dd></div>
        <div><dt>BIS</dt><dd>{instrument.bisCertified === null ? "Unverified" : instrument.bisCertified ? "Yes" : "No"}</dd></div>
        <div><dt>GST</dt><dd>{instrument.gstIncluded ? "Included" : "Not included"}</dd></div>
        <div><dt>Contract</dt><dd>{labelForSettlement(rate)}</dd></div>
        <div><dt>Contract date</dt><dd>{instrument.contractDate ?? "Not supplied"}</dd></div>
        {!finalOnly ? <div><dt>Price basis</dt><dd>{rate.priceBasis.replaceAll("_", " ")}</dd></div> : null}
        {!finalOnly ? <div><dt>Quote status</dt><dd>{rate.quote.status.replaceAll("_", " ")}</dd></div> : null}
      </dl>

      {!finalOnly ? (
        <footer className="arihant-rate-card__footer">
          <span>Quote ID: {rate.quote.providerQuoteId}</span>
          <span>{formatTime(rate.quote.observedAt)}</span>
        </footer>
      ) : null}
    </article>
  );
}

function parseScaled(value: string, decimalPlaces: number): bigint | null {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const [integer, fraction = ""] = trimmed.split(".");
  if (fraction.length > decimalPlaces) return null;
  return BigInt(`${integer}${fraction.padEnd(decimalPlaces, "0")}`);
}

function formatPaise(value: bigint): string {
  const rupees = value / BigInt(100);
  const paise = (value % BigInt(100)).toString().padStart(2, "0");
  return `₹${groupIndianInteger(rupees.toString())}.${paise}`;
}

function MetalCalculator({ metal, suggestedRate }: { metal: "gold" | "silver"; suggestedRate: string }) {
  const [weight, setWeight] = useState(metal === "gold" ? "100" : "1000");
  const [rate, setRate] = useState(suggestedRate);
  const [purity, setPurity] = useState("999");
  const [gst, setGst] = useState("3.00");
  const [basis, setBasis] = useState("100000");

  const estimate = useMemo(() => {
    const weightMg = parseScaled(weight, 3);
    const ratePaise = parseScaled(rate, 2);
    const fineness = parseScaled(purity, 0);
    const gstBasisPoints = parseScaled(gst, 2);
    const basisMg = BigInt(basis);
    if (weightMg === null || ratePaise === null || fineness === null || gstBasisPoints === null) return null;
    if (
      weightMg <= BigInt(0) ||
      ratePaise <= BigInt(0) ||
      fineness <= BigInt(0) ||
      fineness > BigInt(1000) ||
      gstBasisPoints > BigInt(10000)
    ) return null;
    const gross = (weightMg * ratePaise) / basisMg;
    const purityAdjusted = (gross * fineness) / BigInt(999);
    const gstAmount = (purityAdjusted * gstBasisPoints) / BigInt(10000);
    return { gross, purityAdjusted, gstAmount, total: purityAdjusted + gstAmount };
  }, [basis, gst, purity, rate, weight]);

  return (
    <section className="arihant-tool-panel" aria-labelledby={`${metal}-calculator-title`}>
      <header>
        <div><p>Integer-safe estimate</p><h2 id={`${metal}-calculator-title`}>{metal === "gold" ? "Gold" : "Silver"} calculator</h2></div>
        <span>Sandbox only</span>
      </header>
      <div className="arihant-calculator-grid">
        <label><span>Weight (grams)</span><input value={weight} onChange={(event) => setWeight(event.target.value)} inputMode="decimal" /></label>
        <label><span>Rate (₹)</span><input value={rate} onChange={(event) => setRate(event.target.value)} inputMode="decimal" /></label>
        <label><span>Rate basis</span><select value={basis} onChange={(event) => setBasis(event.target.value)}><option value="1000">Per gram</option><option value="10000">Per 10 grams</option><option value="100000">Per 100 grams</option><option value="1000000">Per kilogram</option></select></label>
        <label><span>Purity / fineness</span><input value={purity} onChange={(event) => setPurity(event.target.value)} inputMode="numeric" /></label>
        <label><span>GST (%)</span><input value={gst} onChange={(event) => setGst(event.target.value)} inputMode="decimal" /></label>
      </div>
      {estimate ? (
        <dl className="arihant-calculation-result">
          <div><dt>Gross at entered rate</dt><dd>{formatPaise(estimate.gross)}</dd></div>
          <div><dt>Purity adjusted</dt><dd>{formatPaise(estimate.purityAdjusted)}</dd></div>
          <div><dt>GST estimate</dt><dd>{formatPaise(estimate.gstAmount)}</dd></div>
          <div data-total="true"><dt>Estimated total</dt><dd>{formatPaise(estimate.total)}</dd></div>
        </dl>
      ) : <p className="arihant-calculator-error">Enter valid positive values. Purity must be 1–1000 and GST 0–100%.</p>}
      <p className="arihant-tool-disclosure">Operator-selected rate basis; provider units and rounding must be confirmed from Arihant’s official contract before production use.</p>
    </section>
  );
}

function ApiFieldGroup({ title, description, fields, draft, onChange }: {
  title: string;
  description: string;
  fields: readonly ConfigField[];
  draft: Record<string, string>;
  onChange: (id: string, value: string) => void;
}) {
  return (
    <fieldset className="arihant-api-fieldset">
      <legend>{title}</legend>
      <p>{description}</p>
      <div className="arihant-api-field-grid">
        {fields.map((field) => (
          <label key={field.id} className="arihant-api-field">
            <span>{field.label}</span>
            <input
              type={field.secret ? "password" : (field.inputType ?? "text")}
              value={field.secret ? "" : (draft[field.id] ?? "")}
              onChange={(event) => onChange(field.id, event.target.value)}
              placeholder={field.placeholder}
              disabled={field.secret}
              autoComplete="off"
            />
            <code>{field.environmentName}</code>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ArihantApiSetup() {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<ConfigurationEnvelope | null>(null);
  const [statusError, setStatusError] = useState("");
  const [statusLoading, setStatusLoading] = useState(true);
  const [connection, setConnection] = useState<ConnectionResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [saved, setSaved] = useState(false);

  async function loadStatus() {
    setStatusLoading(true);
    setStatusError("");
    try {
      const response = await fetch("/api/integrations/arihant/status", { cache: "no-store" });
      const payload = (await response.json()) as ConfigurationEnvelope;
      if (!response.ok || !payload.ok) throw new Error("Redacted configuration status is unavailable.");
      setStatus(payload);
    } catch (caught) {
      setStatusError(caught instanceof Error ? caught.message : "Configuration status is unavailable.");
    } finally {
      setStatusLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void loadStatus(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function testServerConfiguration() {
    setTesting(true);
    setConnection(null);
    try {
      const response = await fetch("/api/integrations/arihant/test", { method: "POST", headers: { Accept: "application/json" } });
      setConnection((await response.json()) as ConnectionResult);
    } catch {
      setConnection({ ok: false, connected: false, attempted: false, code: "STATUS_UNAVAILABLE", message: "The server-side connection-test route is unavailable." });
    } finally {
      setTesting(false);
      void loadStatus();
    }
  }

  const redacted = status?.status;
  return (
    <section className="arihant-api-setup" aria-labelledby="arihant-api-title">
      <header className="arihant-console__heading">
        <div><p>Owner only · server configuration</p><h2 id="arihant-api-title">Arihant API Setup</h2><span>Put real credentials in <code>.env.local</code> during local development or the deployment secret manager in hosting.</span></div>
        <div className="arihant-console__heading-actions"><span className="arihant-mode-badge" data-live={redacted?.liveExecutionReady ?? false}>{redacted?.liveExecutionReady ? "Live ready" : "Fail-closed"}</span><button type="button" onClick={() => void loadStatus()} disabled={statusLoading}><RefreshCw size={15} /> Refresh status</button></div>
      </header>

      <div className="arihant-api-safety" role="note">
        <LockKeyhole size={20} aria-hidden="true" />
        <div><strong>Secrets never enter this browser form</strong><span>Masked secret slots below show the exact environment names. This screen sends no credential values to the connection-test route.</span></div>
      </div>

      {statusError ? <div className="arihant-console__error" role="alert"><AlertTriangle size={17} />{statusError}</div> : null}
      <div className="arihant-api-status-grid" aria-label="Redacted Arihant integration status">
        {[
          ["Official endpoint", redacted?.endpointConfigured && redacted.endpointValidHttps === true],
          ["Account mapping", redacted?.accountConfigured],
          ["Contract metadata", redacted?.contractMetadataConfigured],
          ["Authentication method", redacted?.authMethodConfigured],
          ["Server credentials", redacted?.credentialsConfigured],
          ["Verified adapter", redacted?.verifiedAdapterInstalled],
        ].map(([label, ready]) => (
          <div key={String(label)} data-ready={Boolean(ready)}>{ready ? <CheckCircle2 size={17} /> : <Clock3 size={17} />}<span>{label}</span><strong>{ready ? "Configured" : statusLoading ? "Checking" : "Required"}</strong></div>
        ))}
      </div>

      <form className="arihant-api-form" onSubmit={(event) => { event.preventDefault(); setSaved(true); }}>
        <ApiFieldGroup title="Connection & runtime" description="Local draft only. Copy reviewed values into the matching server variables; browser values are not persisted." fields={CONNECTION_FIELDS} draft={draft} onChange={(id, value) => { setDraft((current) => ({ ...current, [id]: value })); setSaved(false); }} />
        <ApiFieldGroup title="Official contract paths" description="Leave blank until Arihant supplies exact versioned paths. No endpoint has been guessed." fields={PATH_FIELDS} draft={draft} onChange={(id, value) => { setDraft((current) => ({ ...current, [id]: value })); setSaved(false); }} />
        <ApiFieldGroup title="Adapter & account identifiers" description="Provider-issued identifiers and reviewed contract metadata." fields={IDENTITY_FIELDS} draft={draft} onChange={(id, value) => { setDraft((current) => ({ ...current, [id]: value })); setSaved(false); }} />
        <ApiFieldGroup title="Server-only secrets" description="These disabled masked slots document where each secret belongs. Configure only the auth option named by the official contract." fields={SECRET_FIELDS} draft={draft} onChange={() => undefined} />
        <div className="arihant-api-actions">
          <button type="submit" className="arihant-api-save"><Save size={16} /> Save local mapping draft</button>
          <button type="button" className="arihant-api-test" onClick={() => void testServerConfiguration()} disabled={testing}><KeyRound size={16} /> {testing ? "Checking safeguards…" : "Test server configuration"}</button>
          {saved ? <span role="status"><CheckCircle2 size={15} /> Draft held in browser memory only</span> : null}
        </div>
      </form>

      {connection ? <div className="arihant-connection-result" data-ok={connection.ok} role="status"><ShieldCheck size={19} /><div><strong>{connection.connected ? "Connected" : "Connection not attempted"}</strong><span>{connection.message}</span><code>{connection.code} · attempted: {String(connection.attempted)}</code></div></div> : null}

      {redacted?.requirements?.length ? <section className="arihant-requirements"><h3>Activation requirements</h3><ul>{redacted.requirements.map((requirement) => <li key={requirement.id} data-ready={requirement.configured}>{requirement.configured ? <CheckCircle2 size={16} /> : <Clock3 size={16} />}<span><strong>{requirement.label}</strong><small>{requirement.environmentVariables.join(" · ")}</small></span></li>)}</ul></section> : null}
    </section>
  );
}

export function ArihantIntegrationConsole({ section, role, feed, loading, error, onRefresh }: ArihantIntegrationConsoleProps) {
  const [marketTab, setMarketTab] = useState<ArihantMarketTab>(feed?.defaultMarketTab ?? "live_rates");
  const [operation, setOperation] = useState<OperationView>("rates");

  if (section === "api") {
    if (role !== "owner") return <div className="arihant-console__error" role="alert"><LockKeyhole size={17} />Arihant API Setup is restricted to the signed-in Owner.</div>;
    return <ArihantApiSetup />;
  }

  const activeMarketTab =
    feed && !feed.marketTabs.some((tab) => tab.id === marketTab && tab.available)
      ? feed.defaultMarketTab
      : marketTab;
  const visibleRates = feed?.rates.filter((rate) => rate.marketTab === activeMarketTab) ?? [];
  const goldSuggestion = feed?.rates.find((rate) => rate.instrument.metal === "gold")?.sell ?? "146171";
  const silverSuggestion = feed?.rates.find((rate) => rate.instrument.metal === "silver")?.sell ?? "100999";
  const finalOnly = role === "vendor";

  return (
    <section className="arihant-console" data-role={role} aria-labelledby="arihant-rates-title">
      <header className="arihant-console__heading">
        <div><p>Arihant Spot · normalized feed</p><h2 id="arihant-rates-title">{finalOnly ? "Your final bullion rates" : "Arihant market console"}</h2><span>{finalOnly ? "Vendor-safe final-only view; internal source and commercial controls stay hidden." : "All screenshot fields plus normalized contract metadata in one console."}</span></div>
        <div className="arihant-console__heading-actions"><span className="arihant-mode-badge" data-live={feed?.live ?? false}>{feed?.live ? "Live verified" : "Non-live sandbox"}</span><button type="button" onClick={() => void onRefresh()} disabled={loading}><RefreshCw size={15} className={loading ? "is-spinning" : ""} /> Refresh</button></div>
      </header>

      {feed ? <div className="arihant-feed-summary"><span><Activity size={15} /> Schema {feed.schemaVersion}</span><span>Served {formatTime(feed.servedAt)}</span><span>Tradable: {feed.tradable ? "yes" : "no"}</span></div> : null}
      {error ? <div className="arihant-console__error" role="alert"><AlertTriangle size={17} />{error}</div> : null}
      {feed?.disclosure ? <div className="arihant-console__disclosure" role="note"><ShieldCheck size={18} /><span>{feed.disclosure}</span></div> : null}

      <nav className="arihant-operation-tabs" aria-label="Arihant operations">
        {OPERATION_TABS.map((item) => { const Icon = item.icon; return <button type="button" key={item.id} data-active={operation === item.id} onClick={() => setOperation(item.id)}><Icon size={17} /><span>{item.label}</span></button>; })}
      </nav>

      {operation === "rates" ? (
        <>
          <div className="arihant-market-tabs" role="tablist" aria-label="Rate categories">
            {(feed?.marketTabs ?? [
              { id: "live_rates" as const, label: "LIVE RATES", available: true },
              { id: "silver_rates" as const, label: "SILVER RATES", available: true },
              { id: "coins" as const, label: "COINS", available: true },
            ]).map((tab) => <button type="button" role="tab" aria-selected={activeMarketTab === tab.id} key={tab.id} disabled={!tab.available} onClick={() => setMarketTab(tab.id)}>{tab.label}</button>)}
          </div>

          {!finalOnly && activeMarketTab === "live_rates" && feed?.spotCards.length ? <div className="arihant-spot-grid">{feed.spotCards.map((card) => <article key={card.id}><span>{card.name}</span><strong>{formatDecimal(card.value, card.currency === "INR")}</strong><small><em>L {formatDecimal(card.low)}</em><em>H {formatDecimal(card.high)}</em></small></article>)}</div> : null}

          {loading && !feed ? <div className="arihant-console__loading"><RefreshCw size={20} className="is-spinning" />Loading normalized rates…</div> : visibleRates.length ? <div className="arihant-rate-list">{visibleRates.map((rate) => <RateCard key={rate.quote.providerQuoteId} rate={rate} finalOnly={finalOnly} />)}</div> : <div className="arihant-console__empty"><SlidersHorizontal size={24} /><h3>No rates in this tab</h3><p>The verified adapter can populate this category through the same normalized schema.</p></div>}
        </>
      ) : operation === "gold" ? <MetalCalculator metal="gold" suggestedRate={goldSuggestion} /> : operation === "silver" ? <MetalCalculator metal="silver" suggestedRate={silverSuggestion} /> : (
        <section className="arihant-tool-panel" aria-labelledby={`arihant-${operation}-title`}>
          <header><div><p>Sandbox operations</p><h2 id={`arihant-${operation}-title`}>{operation === "trades" ? "Trades" : "Pending confirmations"}</h2></div><span>No live execution</span></header>
          <div className="arihant-sandbox-queue">
            {operation === "trades" ? <><article><strong>SBX-ARI-260714-001</strong><span>Gold 999 · 100 g · simulated</span><em>Recorded locally</em></article><article><strong>SBX-ARI-260714-002</strong><span>Silver 999 · 1 kg · simulated</span><em>Recorded locally</em></article></> : <><article><strong>Provider contract review</strong><span>Exact Arihant API paths, units and auth rules</span><em>Required</em></article><article><strong>Credential activation</strong><span>Server secret manager and sandbox verification</span><em>Blocked</em></article></>}
          </div>
        </section>
      )}
    </section>
  );
}
