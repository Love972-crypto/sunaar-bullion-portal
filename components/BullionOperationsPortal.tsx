"use client";

import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Copy,
  CreditCard,
  Download,
  FileText,
  Gauge,
  Gem,
  HandCoins,
  HeartPulse,
  Landmark,
  LayoutDashboard,
  LineChart,
  LockKeyhole,
  Menu,
  Minus,
  MoreHorizontal,
  PackageCheck,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  Truck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ArihantIntegrationConsole } from "@/components/ArihantIntegrationConsole";
import { ProfileManager } from "@/components/ProfileManager";
import type { ActiveDemoSession } from "@/lib/auth/demo-access";
import {
  INITIAL_DEMO_PROFILES,
  type DemoProfile,
} from "@/lib/auth/demo-profiles";
import type { ArihantNormalizedRateFeed } from "@/lib/integrations/arihant";

export type Role = ActiveDemoSession["role"];
type Tone = "positive" | "warning" | "neutral" | "danger" | "gold";

type NavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
};

type Provider = {
  id: string;
  name: string;
  short: string;
  buyPer10g: number;
  sellPer10g: number;
  change: number;
  spread: number;
  latency: number;
  freshness: string;
  status: "Healthy" | "Watch";
  settlement: string;
};

const NAVIGATION: Record<Role, NavItem[]> = {
  owner: [
    { id: "dashboard", label: "Overview", icon: LayoutDashboard },
    { id: "arihant-live", label: "Arihant live rates", icon: Activity },
    { id: "arihant-api", label: "Arihant API setup", icon: ShieldCheck },
    { id: "profiles", label: "Profiles", icon: Menu },
    { id: "rates", label: "Rate desk", icon: LineChart },
    { id: "bookings", label: "Bookings", icon: BookOpen },
    { id: "providers", label: "Providers", icon: HeartPulse },
    { id: "limits", label: "Limits & exposure", icon: Gauge },
    { id: "audit", label: "Audit trail", icon: ScrollText },
  ],
  accounts: [
    { id: "dashboard", label: "Overview", icon: LayoutDashboard },
    { id: "arihant-live", label: "Arihant live rates", icon: Activity },
    { id: "profiles", label: "My profile", icon: Menu },
    { id: "rates", label: "Rate booking", icon: LineChart },
    { id: "bookings", label: "Booking console", icon: BookOpen },
    { id: "payments", label: "Payments", icon: CreditCard },
    { id: "reconciliation", label: "ERP reconciliation", icon: RefreshCw },
    { id: "statements", label: "Statements", icon: FileText },
  ],
  vendor: [
    { id: "dashboard", label: "Overview", icon: LayoutDashboard },
    { id: "arihant-live", label: "Live final rates", icon: Activity },
    { id: "profiles", label: "My profile", icon: Menu },
    { id: "book", label: "Book 999 gold", icon: Gem },
    { id: "deliveries", label: "Deliveries", icon: Truck },
    { id: "statements", label: "Statements", icon: FileText },
  ],
};

const ROLE_COPY: Record<
  Role,
  { label: string; eyebrow: string; description: string; person: string; company: string }
> = {
  owner: {
    label: "Owner",
    eyebrow: "Control tower",
    description: "Rates, counterparty exposure and execution oversight",
    person: "Arjun Mehta",
    company: "Sunaar Group",
  },
  accounts: {
    label: "Accounts",
    eyebrow: "Finance desk",
    description: "Collections, settlement and ERP controls",
    person: "Mira Shah",
    company: "Sunaar Finance",
  },
  vendor: {
    label: "Vendor",
    eyebrow: "Partner desk",
    description: "Final prices, bookings and insured delivery",
    person: "Rohan Kapoor",
    company: "Kapoor Jewels",
  },
};

const VENDOR_COMPANY = ROLE_COPY.vendor.company;

export function isPortalViewAllowed(role: Role, viewId: string) {
  return NAVIGATION[role].some((item) => item.id === viewId);
}

const PROVIDERS: Provider[] = [
  {
    id: "arihant",
    name: "Arihant Bullion",
    short: "AB",
    buyPer10g: 104920,
    sellPer10g: 103740,
    change: 0.34,
    spread: 1180,
    latency: 184,
    freshness: "8 sec",
    status: "Healthy",
    settlement: "T+0",
  },
  {
    id: "mmtc",
    name: "MMTC-PAMP",
    short: "MP",
    buyPer10g: 105060,
    sellPer10g: 103680,
    change: 0.27,
    spread: 1380,
    latency: 228,
    freshness: "11 sec",
    status: "Healthy",
    settlement: "T+0",
  },
  {
    id: "augmont",
    name: "Augmont Gold",
    short: "AG",
    buyPer10g: 105140,
    sellPer10g: 103600,
    change: -0.08,
    spread: 1540,
    latency: 612,
    freshness: "29 sec",
    status: "Watch",
    settlement: "T+1",
  },
];

const BOOKINGS = [
  {
    id: "SBX-260714-082",
    vendor: "Kapoor Jewels",
    quantity: "500 g",
    rate: "₹10,492 / g",
    value: "₹54.04L",
    status: "Payment allocated",
    tone: "positive" as Tone,
    time: "11:42",
  },
  {
    id: "SBX-260714-081",
    vendor: "Mahira Ornaments",
    quantity: "250 g",
    rate: "₹10,506 / g",
    value: "₹27.06L",
    status: "Awaiting payment",
    tone: "warning" as Tone,
    time: "10:58",
  },
  {
    id: "SBX-260714-079",
    vendor: "Navkar Jewels",
    quantity: "1,000 g",
    rate: "₹10,514 / g",
    value: "₹1.08Cr",
    status: "ERP matched",
    tone: "positive" as Tone,
    time: "09:26",
  },
  {
    id: "SBX-260714-077",
    vendor: "Aadya Gold Works",
    quantity: "100 g",
    rate: "₹10,501 / g",
    value: "₹10.82L",
    status: "PIN expired",
    tone: "danger" as Tone,
    time: "08:48",
  },
];

const PAYMENTS = [
  {
    reference: "UTR-HDFC-714820",
    counterparty: "Kapoor Jewels",
    amount: "₹54.04L",
    state: "Allocated",
    tone: "positive" as Tone,
    time: "11:48",
  },
  {
    reference: "UTR-ICICI-714691",
    counterparty: "Mahira Ornaments",
    amount: "₹27.06L",
    state: "Needs mapping",
    tone: "warning" as Tone,
    time: "11:16",
  },
  {
    reference: "UTR-AXIS-714414",
    counterparty: "Navkar Jewels",
    amount: "₹1.08Cr",
    state: "Settled",
    tone: "positive" as Tone,
    time: "10:02",
  },
  {
    reference: "UTR-HDFC-714218",
    counterparty: "Aadya Gold Works",
    amount: "₹10.82L",
    state: "Refund review",
    tone: "danger" as Tone,
    time: "09:41",
  },
];

const DELIVERIES = [
  {
    vendor: "Kapoor Jewels",
    reference: "DLV-SBX-0418",
    booking: "SBX-260714-082",
    quantity: "500 g",
    destination: "Karol Bagh, New Delhi",
    state: "Vault packed",
    eta: "Today · 16:30",
    progress: 68,
  },
  {
    vendor: "Kapoor Jewels",
    reference: "DLV-SBX-0414",
    booking: "SBX-260713-064",
    quantity: "250 g",
    destination: "C-Scheme, Jaipur",
    state: "In insured transit",
    eta: "Today · 18:10",
    progress: 82,
  },
  {
    vendor: "Kapoor Jewels",
    reference: "DLV-SBX-0409",
    booking: "SBX-260712-052",
    quantity: "100 g",
    destination: "Showroom pickup",
    state: "Ready for OTP pickup",
    eta: "Ready now",
    progress: 94,
  },
];

const LIMITS = [
  { vendor: "Kapoor Jewels", used: 21.75, limit: 70, risk: "Low", due: "₹12.40L" },
  { vendor: "Mahira Ornaments", used: 64.2, limit: 80, risk: "Watch", due: "₹27.06L" },
  { vendor: "Navkar Jewels", used: 108.2, limit: 150, risk: "Low", due: "₹0" },
  { vendor: "Aadya Gold Works", used: 42.8, limit: 50, risk: "High", due: "₹10.82L" },
];

const AUDIT_EVENTS = [
  { at: "11:51:12", actor: "ERP bridge", action: "Sales order SO-18472 matched", source: "System" },
  { at: "11:48:40", actor: "Mira Shah", action: "Allocated UTR-HDFC-714820", source: "Accounts" },
  { at: "11:42:21", actor: "Rohan Kapoor", action: "Confirmed sandbox booking with PIN", source: "Vendor" },
  { at: "11:42:08", actor: "Rate engine", action: "Locked final quote for 45 seconds", source: "System" },
  { at: "11:36:54", actor: "Arjun Mehta", action: "Raised Mahira limit to ₹80L", source: "Owner" },
];

const ACCOUNT_STATEMENTS = [
  { period: "July 2026 · MTD", type: "Vendor ledger", records: 28, value: "₹3.82Cr", state: "Current" },
  { period: "June 2026", type: "Bullion purchases", records: 142, value: "₹18.44Cr", state: "Final" },
  { period: "June 2026", type: "Payment allocation", records: 136, value: "₹17.96Cr", state: "Final" },
  { period: "Q1 FY 2026–27", type: "Tax & settlement", records: 412, value: "₹52.18Cr", state: "Final" },
];

const VENDOR_STATEMENTS = [
  { period: "July 2026 · MTD", type: "Kapoor Jewels ledger", records: 6, value: "₹75.79L", state: "Current" },
  { period: "June 2026", type: "Kapoor Jewels purchases", records: 18, value: "₹2.46Cr", state: "Final" },
  { period: "June 2026", type: "Kapoor Jewels deliveries", records: 18, value: "₹2.46Cr", state: "Final" },
];

const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function StatusPill({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return <span className={`ops-status ops-status-${tone}`}>{children}</span>;
}

function PanelHeader({
  id,
  eyebrow,
  title,
  description,
  action,
}: {
  id: string;
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel-heading">
      <div>
        <span className="panel-eyebrow">{eyebrow}</span>
        <h2 id={id}>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      {action ? <div className="panel-action">{action}</div> : null}
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  detail,
  direction = "up",
  delay = 0,
  reduceMotion,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  direction?: "up" | "down" | "flat";
  delay?: number;
  reduceMotion: boolean;
}) {
  const DirectionIcon = direction === "down" ? ArrowDownRight : direction === "up" ? ArrowUpRight : Clock3;

  return (
    <motion.article
      className="metric-card"
      initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.48, delay, ease: [0.16, 1, 0.3, 1] }}
      whileHover={reduceMotion ? undefined : { y: -3 }}
    >
      <div className="metric-card-top">
        <span className="metric-icon"><Icon size={17} aria-hidden="true" /></span>
        <DirectionIcon
          className={`metric-direction metric-direction-${direction}`}
          size={16}
          aria-hidden="true"
        />
      </div>
      <p>{label}</p>
      <strong>{value}</strong>
      <small>{detail}</small>
    </motion.article>
  );
}

function RoleMetrics({ role, reduceMotion }: { role: Role; reduceMotion: boolean }) {
  const metrics =
    role === "owner"
      ? [
          { icon: Gem, label: "Gold booked today", value: "4.72 kg", detail: "+620 g since 10:00", direction: "up" as const },
          { icon: Gauge, label: "Open exposure", value: "₹3.84Cr", detail: "61% of approved limits", direction: "flat" as const },
          { icon: HandCoins, label: "Pending payments", value: "₹36.8L", detail: "2 allocations need attention", direction: "down" as const },
          { icon: HeartPulse, label: "Provider uptime", value: "99.97%", detail: "30-day sandbox measure", direction: "up" as const },
        ]
      : role === "accounts"
        ? [
            { icon: Wallet, label: "Settlement due", value: "₹1.18Cr", detail: "Before 15:30 IST", direction: "flat" as const },
            { icon: CreditCard, label: "Awaiting allocation", value: "₹42.6L", detail: "2 incoming payments", direction: "down" as const },
            { icon: RefreshCw, label: "ERP matched", value: "98.4%", detail: "3 records need review", direction: "up" as const },
            { icon: Landmark, label: "Cleared balance", value: "₹2.74Cr", detail: "Across 3 sandbox banks", direction: "up" as const },
          ]
        : [
            { icon: Gauge, label: "Available limit", value: "₹48.25L", detail: "Of ₹70L approved", direction: "up" as const },
            { icon: HandCoins, label: "Open exposure", value: "₹21.75L", detail: "31% limit utilised", direction: "flat" as const },
            { icon: Gem, label: "Booked today", value: "620 g", detail: "Across 2 sandbox bookings", direction: "up" as const },
            { icon: Clock3, label: "Payment due", value: "₹12.40L", detail: "Due today by 15:30", direction: "down" as const },
          ];

  return (
    <div className="metrics-grid" aria-label={`${ROLE_COPY[role].label} key metrics`}>
      {metrics.map((metric, index) => (
        <MetricCard
          key={metric.label}
          {...metric}
          delay={index * 0.06}
          reduceMotion={reduceMotion}
        />
      ))}
    </div>
  );
}

function RateComparison({
  selectedProvider,
  onSelect,
  adjustmentPerGram,
  reduceMotion,
}: {
  selectedProvider: string;
  onSelect: (id: string) => void;
  adjustmentPerGram: number;
  reduceMotion: boolean;
}) {
  return (
    <section className="ops-panel rate-panel" aria-labelledby="rate-comparison-title">
      <PanelHeader
        id="rate-comparison-title"
        eyebrow="Streaming sandbox feed"
        title="999 fine-gold comparison"
        description="Private provider rates plus the active Sunaar ₹/g rule. Select a final quote for simulation."
        action={<StatusPill tone="positive"><span className="pulse-dot" /> Feeds healthy</StatusPill>}
      />

      <div className="rate-tile-grid" role="radiogroup" aria-label="Select sandbox rate provider">
        {PROVIDERS.map((provider, index) => {
          const selected = provider.id === selectedProvider;
          return (
            <motion.button
              className={`rate-tile${selected ? " rate-tile-selected" : ""}`}
              key={provider.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(provider.id)}
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.52, delay: index * 0.07 }}
              whileHover={reduceMotion ? undefined : { y: -5, rotateX: 1.5 }}
              whileTap={reduceMotion ? undefined : { scale: 0.985 }}
            >
              <span className="rate-tile-head">
                <span className="provider-mark">{provider.short}</span>
                <span>
                  <strong>{provider.name}</strong>
                  <small>{provider.settlement} settlement · {provider.freshness} old</small>
                </span>
                <span className={`radio-check${selected ? " radio-check-selected" : ""}`}>
                  {selected ? <Check size={13} aria-hidden="true" /> : null}
                </span>
              </span>
              <span className="rate-tile-price">
                <small>Final vendor rate / 10 g</small>
                <strong>{INR.format(provider.buyPer10g + adjustmentPerGram * 10)}</strong>
                <span className={provider.change >= 0 ? "rate-up" : "rate-down"}>
                  {provider.change >= 0 ? "+" : ""}{provider.change.toFixed(2)}%
                </span>
              </span>
              <span className="rate-tile-foot">
                <span>Base {INR.format(provider.buyPer10g / 10)} / g</span>
                <span>Rule {adjustmentPerGram >= 0 ? "+" : "−"}{INR.format(Math.abs(adjustmentPerGram))} / g</span>
              </span>
            </motion.button>
          );
        })}
      </div>

      <div className="rate-disclaimer">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>Sandbox comparison only. These are not executable market quotes.</span>
      </div>
    </section>
  );
}

function RateCutControl({
  selectedProvider,
  onSelectProvider,
  adjustmentPerGram,
  onAdjustmentChange,
  onAnnounce,
}: {
  selectedProvider: string;
  onSelectProvider: (id: string) => void;
  adjustmentPerGram: number;
  onAdjustmentChange: (value: number) => void;
  onAnnounce: (message: string) => void;
}) {
  const provider = PROVIDERS.find((item) => item.id === selectedProvider) ?? PROVIDERS[0];
  const basePerGram = provider.buyPer10g / 10;
  const finalPerGram = basePerGram + adjustmentPerGram;
  const clampAdjustment = (value: number) => Math.min(500, Math.max(-500, Math.round(value)));

  return (
    <section className="ops-panel rate-rule-panel" aria-labelledby="rate-rule-title">
      <PanelHeader
        id="rate-rule-title"
        eyebrow="Commercial rule · private"
        title="Vendor rate-cut control"
        description="Set the fixed Sunaar adjustment in ₹ per gram. Vendor sees only the final executable rate."
        action={<StatusPill tone="gold"><LockKeyhole size={13} /> Owner only</StatusPill>}
      />

      <div className="rate-rule-fields">
        <label className="ops-field">
          <span>Vendor</span>
          <span className="select-wrap">
            <select defaultValue="Kapoor Jewels">
              <option>Kapoor Jewels</option>
              <option>Mahira Ornaments</option>
              <option>Navkar Jewels</option>
              <option>Aadya Gold Works</option>
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </label>
        <label className="ops-field">
          <span>Provider mapping</span>
          <span className="select-wrap">
            <select value={selectedProvider} onChange={(event) => onSelectProvider(event.target.value)}>
              {PROVIDERS.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </label>
      </div>

      <div className="rate-rule-pipeline" aria-label="Final vendor rate calculation">
        <div><span>Provider base</span><strong>{INR.format(basePerGram)}<small>/g</small></strong><em>Private</em></div>
        <ArrowRight size={18} aria-hidden="true" />
        <div className="rate-rule-adjustment"><span>Sunaar adjustment</span><strong>{adjustmentPerGram >= 0 ? "+" : "−"}{INR.format(Math.abs(adjustmentPerGram))}<small>/g</small></strong><em>Version 04</em></div>
        <ArrowRight size={18} aria-hidden="true" />
        <div className="rate-rule-final"><span>Vendor final</span><strong>{INR.format(finalPerGram)}<small>/g</small></strong><em>Visible to vendor</em></div>
      </div>

      <div className="adjustment-control">
        <div className="adjustment-input-row">
          <label htmlFor="vendor-rate-adjustment">Adjustment per gram</label>
          <div>
            <button type="button" aria-label="Reduce adjustment by one rupee" onClick={() => onAdjustmentChange(clampAdjustment(adjustmentPerGram - 1))}><Minus size={15} /></button>
            <span>₹</span>
            <input
              id="vendor-rate-adjustment"
              type="number"
              min="-500"
              max="500"
              step="1"
              value={adjustmentPerGram}
              onChange={(event) => onAdjustmentChange(clampAdjustment(Number(event.target.value) || 0))}
            />
            <small>/ g</small>
            <button type="button" aria-label="Increase adjustment by one rupee" onClick={() => onAdjustmentChange(clampAdjustment(adjustmentPerGram + 1))}><Plus size={15} /></button>
          </div>
        </div>
        <input
          className="adjustment-range"
          aria-label="Sunaar adjustment per gram"
          type="range"
          min="-250"
          max="250"
          step="1"
          value={adjustmentPerGram}
          onChange={(event) => onAdjustmentChange(Number(event.target.value))}
        />
        <div className="adjustment-scale"><span>−₹250/g</span><span>₹0</span><span>+₹250/g</span></div>
      </div>

      <div className="rate-rule-footer">
        <div><ShieldCheck size={16} /><span><strong>Effective 14 Jul 2026 · 11:36 IST</strong><small>Any new value creates a versioned sandbox rule; confirmed bookings remain unchanged.</small></span></div>
        <button className="primary-button" type="button" onClick={() => onAnnounce(`Sandbox rate rule version prepared at ${adjustmentPerGram >= 0 ? "+" : ""}₹${adjustmentPerGram} per gram. No live rule changed.`)}>Apply sandbox rule</button>
      </div>
    </section>
  );
}

function VendorFinalRate({
  selectedProvider,
  onSelect,
  adjustmentPerGram,
  reduceMotion,
}: {
  selectedProvider: string;
  onSelect: (id: string) => void;
  adjustmentPerGram: number;
  reduceMotion: boolean;
}) {
  const provider = PROVIDERS.find((item) => item.id === selectedProvider) ?? PROVIDERS[0];
  const finalPerGram = provider.buyPer10g / 10 + adjustmentPerGram;
  return (
    <motion.section
      className="ops-panel vendor-rate-panel"
      aria-labelledby="vendor-rate-title"
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.55 }}
    >
      <div className="vendor-rate-glow" aria-hidden="true" />
      <PanelHeader
        id="vendor-rate-title"
        eyebrow="Final sandbox price"
        title="Your 999 fine-gold rate"
        description="Compare allowed providers using only the final executable sandbox price."
        action={<StatusPill tone="gold"><LockKeyhole size={13} /> 45 sec quote</StatusPill>}
      />
      <div className="vendor-rate-hero">
        <div>
          <span>Buy price · per 10 g</span>
          <strong>{INR.format(finalPerGram * 10)}</strong>
          <small>{INR.format(finalPerGram)} per gram · {provider.name} · GST calculated at confirmation</small>
        </div>
        <div className="vendor-rate-change">
          <ArrowUpRight size={17} aria-hidden="true" />
          <strong>+0.31%</strong>
          <span>vs sandbox open</span>
        </div>
      </div>
      <div className="vendor-provider-choice" role="radiogroup" aria-label="Choose final sandbox quote">
        {PROVIDERS.map((item) => {
          const selected = item.id === selectedProvider;
          const rate = item.buyPer10g / 10 + adjustmentPerGram;
          return (
            <button
              className={selected ? "vendor-provider-selected" : ""}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(item.id)}
              key={item.id}
            >
              <span><span className="provider-mark">{item.short}</span><strong>{item.name}</strong></span>
              <span><strong>{INR.format(rate)} / g</strong><small>{item.settlement} · {item.freshness} old</small></span>
              <span className="radio-check">{selected ? <Check size={13} aria-hidden="true" /> : null}</span>
            </button>
          );
        })}
      </div>
      <div className="vendor-rate-strip">
        <span><ShieldCheck size={15} /> 999 / 24K assured</span>
        <span><Clock3 size={15} /> Updated 8 seconds ago</span>
        <span><Truck size={15} /> Insured fulfilment</span>
      </div>
      <p className="rate-disclaimer vendor-only-disclaimer">
        <AlertTriangle size={15} aria-hidden="true" />
        Sandbox preview — no bullion can be purchased from this screen.
      </p>
    </motion.section>
  );
}

function BookingComposer({
  role,
  selectedProvider,
  adjustmentPerGram,
  reduceMotion,
  onAnnounce,
}: {
  role: Role;
  selectedProvider: string;
  adjustmentPerGram: number;
  reduceMotion: boolean;
  onAnnounce: (message: string) => void;
}) {
  const [quantity, setQuantity] = useState(100);
  const [payee, setPayee] = useState("Kapoor Jewels · Vendor payable");
  const [delivery, setDelivery] = useState("Insured delivery");
  const [dialogStage, setDialogStage] = useState<"closed" | "review" | "pin" | "success">("closed");
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [quoteSeconds, setQuoteSeconds] = useState(45);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  const provider = PROVIDERS.find((item) => item.id === selectedProvider) ?? PROVIDERS[0];
  const ratePerGram = provider.buyPer10g / 10 + adjustmentPerGram;
  const payeeOptions = useMemo(
    () => role === "vendor"
      ? ["Kapoor Jewels · Vendor payable", `${provider.name} · Bullion provider payable`]
      : [`${provider.name} · Bullion provider payable`, "Kapoor Jewels · Vendor payable"],
    [provider.name, role],
  );
  const selectedPayee = payeeOptions.includes(payee) ? payee : payeeOptions[0];
  const metalValue = Math.round(ratePerGram * quantity);
  const handling = delivery === "Insured delivery" ? 750 : 0;
  const tax = Math.round(metalValue * 0.03);
  const total = metalValue + handling + tax;

  useEffect(() => {
    if (dialogStage === "closed" || dialogStage === "success") return;
    const timer = window.setInterval(() => {
      setQuoteSeconds((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [dialogStage]);

  useEffect(() => {
    if (dialogStage === "closed") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDialogStage("closed");
        setPin("");
        triggerRef.current?.focus();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    window.requestAnimationFrame(() => {
      if (dialogStage === "pin") pinRef.current?.focus();
      else dialogRef.current?.focus();
    });
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [dialogStage]);

  const closeDialog = () => {
    setDialogStage("closed");
    setPin("");
    setPinError("");
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const confirmPin = (event: FormEvent) => {
    event.preventDefault();
    if (quoteSeconds === 0) {
      setPinError("Quote expired. Refresh it and review the new rate before confirming.");
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setPinError("Enter any four digits for this sandbox simulation.");
      return;
    }
    setPin("");
    setPinError("");
    setDialogStage("success");
    onAnnounce("Sandbox booking SBX-260714-083 was simulated. No order or payment was created.");
  };

  const clampQuantity = (value: number) =>
    Math.min(5000, Math.max(0.001, Math.round(value * 1000) / 1000));
  const formattedQuantity = quantity.toLocaleString("en-IN", { maximumFractionDigits: 3 });

  return (
    <section className="ops-panel booking-composer" aria-labelledby="booking-composer-title">
      <PanelHeader
        id="booking-composer-title"
        eyebrow="Provider rate-cut simulator"
        title="Cut rate & book 999 fine gold"
        description="Choose the provider and payee, reserve exposure, then simulate transaction-PIN confirmation."
        action={<StatusPill tone="neutral">No live execution</StatusPill>}
      />

      <div className="booking-form-grid">
        <div className="quantity-control">
          <label htmlFor="gold-quantity">Quantity in grams</label>
          <div className="quantity-input-wrap">
            <button
              type="button"
              aria-label="Decrease quantity by 10 grams"
              onClick={() => setQuantity((value) => clampQuantity(value - 10))}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <input
              id="gold-quantity"
              min="0.001"
              max="5000"
              step="0.001"
              type="number"
              inputMode="decimal"
              value={quantity}
              onChange={(event) => setQuantity(clampQuantity(Number(event.target.value) || 0.001))}
            />
            <span>g</span>
            <button
              type="button"
              aria-label="Increase quantity by 10 grams"
              onClick={() => setQuantity((value) => clampQuantity(value + 10))}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="quantity-presets" aria-label="Quantity presets">
            {[50, 100, 250, 500, 1000].map((amount) => (
              <button
                className={quantity === amount ? "preset-active" : ""}
                key={amount}
                type="button"
                onClick={() => setQuantity(amount)}
              >
                {amount >= 1000 ? `${amount / 1000} kg` : `${amount} g`}
              </button>
            ))}
          </div>
        </div>

        <label className="ops-field">
          <span>Payee</span>
          <span className="select-wrap">
            <select value={selectedPayee} onChange={(event) => setPayee(event.target.value)}>
              {payeeOptions.map((option) => <option key={option}>{option}</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </label>

        <label className="ops-field">
          <span>Fulfilment</span>
          <span className="select-wrap">
            <select value={delivery} onChange={(event) => setDelivery(event.target.value)}>
              <option>Insured delivery</option>
              <option>Showroom pickup</option>
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </label>
      </div>

      <div className="quote-summary">
        <div>
          <span>Indicative metal value</span>
          <strong>{INR.format(metalValue)}</strong>
          <small>{formattedQuantity} g × {INR.format(ratePerGram)} / g</small>
        </div>
        <div>
          <span>GST (3%)</span>
          <strong>{INR.format(tax)}</strong>
          <small>Handling {handling ? INR.format(handling) : "Waived"}</small>
        </div>
        <div className="quote-total">
          <span>Estimated total</span>
          <strong>{INR.format(total)}</strong>
          <small>Final after quote lock</small>
        </div>
      </div>

      <div className="booking-cta-row">
        <div className="booking-assurance">
          <ShieldCheck size={17} aria-hidden="true" />
          <span><strong>999 fine gold</strong><small>Sandbox purity specification</small></span>
        </div>
        <button
          className="primary-button"
          type="button"
          ref={triggerRef}
          onClick={() => {
            setQuoteSeconds(45);
            setDialogStage("review");
          }}
        >
          Review sandbox rate cut <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>

      <AnimatePresence>
        {dialogStage !== "closed" ? (
          <motion.div
            className="dialog-backdrop"
            role="presentation"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeDialog();
            }}
          >
            <motion.div
              className="confirm-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-dialog-title"
              aria-describedby="confirm-dialog-description"
              tabIndex={-1}
              ref={dialogRef}
              initial={reduceMotion ? false : { opacity: 0, y: 20, scale: 0.975 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.985 }}
              transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="dialog-topline">
                    <span className="sandbox-chip"><span /> Sandbox rate-cut confirmation</span>
                <button className="icon-button" type="button" aria-label="Close confirmation" onClick={closeDialog}>
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              {dialogStage === "success" ? (
                <div className="dialog-success">
                  <motion.span
                    className="success-seal"
                    initial={reduceMotion ? false : { scale: 0.7, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                  >
                    <CheckCircle2 size={30} aria-hidden="true" />
                  </motion.span>
                  <p className="panel-eyebrow">Simulation complete</p>
                  <h2 id="confirm-dialog-title">No live booking was created.</h2>
                  <p id="confirm-dialog-description">
                    Reference <strong>SBX-260714-083</strong> has been added to this local preview timeline only.
                  </p>
                  <div className="simulation-receipt">
                    <span>{formattedQuantity} g · 999 fine gold</span>
                    <strong>{INR.format(total)}</strong>
                  </div>
                  <button className="primary-button" type="button" onClick={closeDialog}>Return to dashboard</button>
                </div>
              ) : (
                <form onSubmit={dialogStage === "pin" ? confirmPin : (event) => { event.preventDefault(); setDialogStage("pin"); }}>
                  <div className="dialog-title-row">
                    <span className="dialog-step">{dialogStage === "review" ? "01" : "02"} / 02</span>
                    <div>
                      <p className="panel-eyebrow">{dialogStage === "review" ? "Review details" : "Calm confirmation"}</p>
                      <h2 id="confirm-dialog-title">
                        {dialogStage === "review" ? "Confirm the sandbox quote" : "Enter transaction PIN"}
                      </h2>
                    </div>
                  </div>
                  <p id="confirm-dialog-description" className="dialog-description">
                    {dialogStage === "review"
                      ? "Check provider, quantity, payee and total before continuing. This preview cannot place an order."
                      : "Use any four digits. The value is held only in memory and cleared immediately."}
                  </p>

                  <div className={`quote-countdown${quoteSeconds === 0 ? " quote-countdown-expired" : ""}`} aria-label={`${quoteSeconds} seconds remaining on sandbox quote`}>
                    <div><Clock3 size={15} aria-hidden="true" /><span>{quoteSeconds === 0 ? "Sandbox quote expired" : "Sandbox quote expires in"}</span><strong>00:{String(quoteSeconds).padStart(2, "0")}</strong></div>
                    <span className="countdown-track"><motion.span animate={{ width: `${(quoteSeconds / 45) * 100}%` }} transition={{ duration: reduceMotion ? 0 : 0.3 }} /></span>
                  </div>

                  {dialogStage === "review" ? (
                    <dl className="review-list">
                      <div><dt>Specification</dt><dd>999 / 24K fine gold</dd></div>
                      <div><dt>Rate provider</dt><dd>{provider.name}</dd></div>
                      <div><dt>Quantity</dt><dd>{formattedQuantity} g</dd></div>
                      <div><dt>Payee</dt><dd>{selectedPayee}</dd></div>
                      <div><dt>Fulfilment</dt><dd>{delivery}</dd></div>
                      <div className="review-total"><dt>Estimated total</dt><dd>{INR.format(total)}</dd></div>
                    </dl>
                  ) : (
                    <div className="pin-field">
                      <label htmlFor="transaction-pin">4-digit sandbox PIN</label>
                      <div className="pin-input-wrap">
                        <LockKeyhole size={18} aria-hidden="true" />
                        <input
                          ref={pinRef}
                          id="transaction-pin"
                          type="password"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={4}
                          pattern="[0-9]*"
                          value={pin}
                          disabled={quoteSeconds === 0}
                          aria-describedby={pinError || quoteSeconds === 0 ? "pin-error" : "pin-note"}
                          onChange={(event) => {
                            setPin(event.target.value.replace(/\D/g, "").slice(0, 4));
                            setPinError("");
                          }}
                        />
                        <span>{pin.length}/4</span>
                      </div>
                      {pinError || quoteSeconds === 0 ? <p className="field-error" id="pin-error" role="alert">{pinError || "Quote expired. Refresh it and review the new rate before confirming."}</p> : <p id="pin-note">Never use a real banking or card PIN in this sandbox.</p>}
                    </div>
                  )}

                  <div className="dialog-actions">
                    {dialogStage === "pin" ? (
                      <button className="secondary-button" type="button" onClick={() => setDialogStage("review")}>Back</button>
                    ) : (
                      <button className="secondary-button" type="button" onClick={closeDialog}>Cancel</button>
                    )}
                    {quoteSeconds === 0 ? (
                      <button className="primary-button" type="button" onClick={() => { setQuoteSeconds(45); setDialogStage("review"); setPin(""); setPinError(""); }}>
                        Refresh & review quote <RefreshCw size={16} aria-hidden="true" />
                      </button>
                    ) : (
                      <button className="primary-button" type="submit">
                        {dialogStage === "review" ? "Continue to PIN" : "Simulate confirmation"}
                        <ArrowRight size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function BookingTimeline() {
  const steps = [
    { title: "Quote locked", detail: "999 gold · 500 g", time: "11:42:08", complete: true },
    { title: "PIN confirmed", detail: "Vendor confirmation", time: "11:42:21", complete: true },
    { title: "Payment allocated", detail: "UTR-HDFC-714820", time: "11:48:40", complete: true },
    { title: "ERP order matched", detail: "SO-18472", time: "11:51:12", complete: true },
    { title: "Vault dispatch", detail: "Secure slot reserved", time: "16:30", complete: false },
    { title: "OTP handover", detail: "Recipient verification", time: "Pending", complete: false },
  ];

  return (
    <section className="ops-panel timeline-panel" aria-labelledby="timeline-title">
      <PanelHeader
        id="timeline-title"
        eyebrow="Booking SBX-260714-082"
        title="Execution timeline"
        description="A traceable sandbox view from quote to handover."
        action={<StatusPill tone="positive">On track</StatusPill>}
      />
      <ol className="booking-timeline">
        {steps.map((step, index) => (
          <li className={step.complete ? "timeline-complete" : ""} key={step.title}>
            <span className="timeline-marker">{step.complete ? <Check size={13} aria-hidden="true" /> : index + 1}</span>
            <span className="timeline-copy"><strong>{step.title}</strong><small>{step.detail}</small></span>
            <time>{step.time}</time>
          </li>
        ))}
      </ol>
    </section>
  );
}

function BookingsTable() {
  return (
    <section className="ops-panel table-panel" aria-labelledby="bookings-title">
      <PanelHeader
        id="bookings-title"
        eyebrow="Today"
        title="Recent sandbox bookings"
        description="Final values include indicative GST and handling."
        action={<button className="text-button" type="button">View all <ArrowUpRight size={14} /></button>}
      />
      <div className="responsive-table">
        <table>
          <caption className="sr-only">Recent sandbox bullion bookings</caption>
          <thead><tr><th>Reference</th><th>Vendor</th><th>Quantity</th><th>Rate</th><th>Value</th><th>Status</th><th>Time</th></tr></thead>
          <tbody>
            {BOOKINGS.map((booking) => (
              <tr key={booking.id}>
                <td><button className="reference-button" type="button">{booking.id}</button></td>
                <td>{booking.vendor}</td>
                <td>{booking.quantity}</td>
                <td>{booking.rate}</td>
                <td><strong>{booking.value}</strong></td>
                <td><StatusPill tone={booking.tone}>{booking.status}</StatusPill></td>
                <td>{booking.time}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ProviderHealth() {
  return (
    <section className="ops-panel providers-panel" aria-labelledby="providers-title">
      <PanelHeader
        id="providers-title"
        eyebrow="Connectivity"
        title="Provider health"
        description="Sandbox heartbeat, latency and quote freshness."
        action={<button className="secondary-button compact-button" type="button"><RefreshCw size={14} /> Refresh checks</button>}
      />
      <div className="provider-health-grid">
        {PROVIDERS.map((provider) => (
          <article className="provider-health-card" key={provider.id}>
            <div className="provider-health-head">
              <span className="provider-mark">{provider.short}</span>
              <StatusPill tone={provider.status === "Healthy" ? "positive" : "warning"}>{provider.status}</StatusPill>
            </div>
            <h3>{provider.name}</h3>
            <div className="latency-visual" aria-label={`${provider.latency} milliseconds latency`}>
              {[0, 1, 2, 3, 4].map((bar) => <span className={bar < (provider.status === "Healthy" ? 5 : 3) ? "latency-active" : ""} key={bar} />)}
            </div>
            <dl>
              <div><dt>Latency</dt><dd>{provider.latency} ms</dd></div>
              <div><dt>Quote age</dt><dd>{provider.freshness}</dd></div>
              <div><dt>Settlement</dt><dd>{provider.settlement}</dd></div>
            </dl>
          </article>
        ))}
      </div>
      <div className="system-event">
        <AlertTriangle size={16} aria-hidden="true" />
        <div><strong>Augmont latency watch</strong><span>Threshold exceeded twice in the last 30 minutes. Automatic selection remains paused.</span></div>
        <time>11:34</time>
      </div>
    </section>
  );
}

function LimitsExposure({ vendorOnly = false }: { vendorOnly?: boolean }) {
  const rows = vendorOnly
    ? LIMITS.filter((item) => item.vendor === VENDOR_COMPANY)
    : LIMITS;
  return (
    <section className="ops-panel limits-panel" aria-labelledby="limits-title">
      <PanelHeader
        id="limits-title"
        eyebrow="Risk guardrails"
        title={vendorOnly ? "Your limit & exposure" : "Vendor limits & exposure"}
        description={vendorOnly ? "Current sandbox utilisation against the approved limit." : "Current utilisation, dues and automated risk flags."}
        action={vendorOnly ? <StatusPill tone="positive">Within limit</StatusPill> : <button className="text-button" type="button">Limit policy <ArrowUpRight size={14} /></button>}
      />
      <div className="limits-list">
        {rows.map((item) => {
          const percent = Math.round((item.used / item.limit) * 100);
          const tone: Tone = item.risk === "High" ? "danger" : item.risk === "Watch" ? "warning" : "positive";
          return (
            <article className="limit-row" key={item.vendor}>
              <div className="limit-identity"><span>{item.vendor.slice(0, 2).toUpperCase()}</span><div><strong>{item.vendor}</strong><small>Due {item.due}</small></div></div>
              <div className="limit-progress-wrap">
                <div><span>₹{item.used.toFixed(2)}L used</span><span>₹{item.limit}L limit</span></div>
                <span className="limit-track"><span style={{ width: `${percent}%` }} /></span>
              </div>
              <strong className="limit-percent">{percent}%</strong>
              <StatusPill tone={tone}>{item.risk}</StatusPill>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function PaymentsPanel() {
  return (
    <section className="ops-panel table-panel" aria-labelledby="payments-title">
      <PanelHeader
        id="payments-title"
        eyebrow="Bank collection"
        title="Payment allocation"
        description="Incoming sandbox UTRs matched against booking references."
        action={<button className="secondary-button compact-button" type="button"><Plus size={14} /> Record receipt</button>}
      />
      <div className="payment-summary-strip">
        <div><span>Received today</span><strong>₹2.84Cr</strong></div>
        <div><span>Auto-matched</span><strong>84%</strong></div>
        <div><span>Needs action</span><strong>₹27.06L</strong></div>
      </div>
      <div className="responsive-table">
        <table>
          <caption className="sr-only">Sandbox payment allocations</caption>
          <thead><tr><th>UTR reference</th><th>Counterparty</th><th>Amount</th><th>Status</th><th>Received</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {PAYMENTS.map((payment) => (
              <tr key={payment.reference}>
                <td><button className="reference-button" type="button">{payment.reference}</button></td>
                <td>{payment.counterparty}</td>
                <td><strong>{payment.amount}</strong></td>
                <td><StatusPill tone={payment.tone}>{payment.state}</StatusPill></td>
                <td>{payment.time}</td>
                <td><button className="icon-button" type="button" aria-label={`More actions for ${payment.reference}`}><MoreHorizontal size={17} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ReconciliationPanel() {
  const records = [
    { source: "SBX-260714-081", target: "No ERP order", difference: "₹27.06L", reason: "Payment pending", tone: "warning" as Tone },
    { source: "SBX-260714-077", target: "SO-18469", difference: "₹10.82L", reason: "Refund status mismatch", tone: "danger" as Tone },
    { source: "UTR-ICICI-714691", target: "Unallocated", difference: "₹27.06L", reason: "Missing booking ID", tone: "warning" as Tone },
  ];
  return (
    <section className="ops-panel reconciliation-panel" aria-labelledby="reconciliation-title">
      <PanelHeader
        id="reconciliation-title"
        eyebrow="ERP bridge"
        title="Reconciliation control"
        description="Bookings, payments and sales orders compared in the sandbox ledger."
        action={<StatusPill tone="positive"><span className="pulse-dot" /> Last sync 34 sec</StatusPill>}
      />
      <div className="reconciliation-hero">
        <div className="match-ring" style={{ "--match": "98.4%" } as React.CSSProperties}><div><strong>98.4%</strong><span>Matched</span></div></div>
        <div className="reconciliation-stats">
          <div><span>Booking records</span><strong>184</strong></div>
          <div><span>ERP orders</span><strong>181</strong></div>
          <div><span>Exceptions</span><strong>3</strong></div>
          <div><span>Value checked</span><strong>₹8.42Cr</strong></div>
        </div>
      </div>
      <div className="exception-list">
        {records.map((record) => (
          <article key={record.source}>
            <span className="exception-icon"><AlertTriangle size={16} /></span>
            <div><strong>{record.source}</strong><small>{record.target}</small></div>
            <div><strong>{record.difference}</strong><small>{record.reason}</small></div>
            <StatusPill tone={record.tone}>Review</StatusPill>
            <button className="text-button" type="button">Resolve <ArrowRight size={14} /></button>
          </article>
        ))}
      </div>
    </section>
  );
}

function DeliveriesPanel() {
  const deliveries = DELIVERIES.filter((delivery) => delivery.vendor === VENDOR_COMPANY);

  return (
    <section className="ops-panel deliveries-panel" aria-labelledby="deliveries-title">
      <PanelHeader
        id="deliveries-title"
        eyebrow="Insured fulfilment"
        title="Delivery control"
        description="Vault release, insured movement and OTP handover status."
        action={<StatusPill tone="positive">All routes secure</StatusPill>}
      />
      <div className="delivery-list">
        {deliveries.map((delivery) => (
          <article key={delivery.reference}>
            <span className="delivery-icon"><PackageCheck size={19} /></span>
            <div className="delivery-main"><span>{delivery.reference}</span><strong>{delivery.state}</strong><small>{delivery.booking} · {delivery.quantity} · {delivery.destination}</small></div>
            <div className="delivery-progress"><span><span style={{ width: `${delivery.progress}%` }} /></span><small>{delivery.progress}% complete</small></div>
            <div className="delivery-eta"><span>Expected</span><strong>{delivery.eta}</strong></div>
            <button className="icon-button" type="button" aria-label={`View ${delivery.reference}`}><ArrowUpRight size={17} /></button>
          </article>
        ))}
      </div>
    </section>
  );
}

function AuditPanel() {
  return (
    <section className="ops-panel audit-panel" aria-labelledby="audit-title">
      <PanelHeader
        id="audit-title"
        eyebrow="Immutable event view"
        title="Audit trail"
        description="Actor, action and source for material sandbox events."
        action={<button className="secondary-button compact-button" type="button"><Download size={14} /> Export log</button>}
      />
      <ol className="audit-list">
        {AUDIT_EVENTS.map((event) => (
          <li key={`${event.at}-${event.action}`}>
            <time>{event.at}</time>
            <span className="audit-dot" />
            <div><strong>{event.action}</strong><small>{event.actor}</small></div>
            <StatusPill tone={event.source === "System" ? "neutral" : "gold"}>{event.source}</StatusPill>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StatementsPanel({ role, onAnnounce }: { role: "accounts" | "vendor"; onAnnounce: (message: string) => void }) {
  const vendorOnly = role === "vendor";
  const statements = vendorOnly ? VENDOR_STATEMENTS : ACCOUNT_STATEMENTS;

  return (
    <section className="ops-panel statements-panel" aria-labelledby="statements-title">
      <PanelHeader
        id="statements-title"
        eyebrow="Reports"
        title="Statements & exports"
        description={vendorOnly ? "Your Kapoor Jewels sandbox ledger, purchase and delivery records." : "Sandbox ledgers prepared for finance review."}
        action={<button className="secondary-button compact-button" type="button"><Download size={14} /> {vendorOnly ? "Export mine" : "Export all"}</button>}
      />
      <div className="statement-list">
        {statements.map((statement) => (
          <article key={`${statement.period}-${statement.type}`}>
            <span className="statement-icon"><FileText size={19} /></span>
            <div><strong>{statement.period}</strong><small>{statement.type}</small></div>
            <div><span>Records</span><strong>{statement.records}</strong></div>
            <div><span>Gross value</span><strong>{statement.value}</strong></div>
            <StatusPill tone={statement.state === "Current" ? "gold" : "positive"}>{statement.state}</StatusPill>
            <button
              className="icon-button"
              type="button"
              aria-label={`Prepare ${statement.period} ${statement.type} sandbox statement`}
              onClick={() => onAnnounce(`${statement.period} ${statement.type} export prepared in sandbox. No file was transmitted.`)}
            >
              <Download size={17} aria-hidden="true" />
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

function DashboardView({
  role,
  selectedProvider,
  setSelectedProvider,
  adjustmentPerGram,
  setAdjustmentPerGram,
  reduceMotion,
  onAnnounce,
}: {
  role: Role;
  selectedProvider: string;
  setSelectedProvider: (id: string) => void;
  adjustmentPerGram: number;
  setAdjustmentPerGram: (value: number) => void;
  reduceMotion: boolean;
  onAnnounce: (message: string) => void;
}) {
  return (
    <>
      <RoleMetrics role={role} reduceMotion={reduceMotion} />
      {role === "vendor" ? (
        <div className="dashboard-grid">
          <div className="grid-span-8"><VendorFinalRate selectedProvider={selectedProvider} onSelect={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} /></div>
          <div className="grid-span-4"><LimitsExposure vendorOnly /></div>
          <div className="grid-span-7"><BookingComposer role={role} selectedProvider={selectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} onAnnounce={onAnnounce} /></div>
          <div className="grid-span-5"><BookingTimeline /></div>
          <div className="grid-span-12"><DeliveriesPanel /></div>
        </div>
      ) : role === "accounts" ? (
        <div className="dashboard-grid">
          <div className="grid-span-12"><RateComparison selectedProvider={selectedProvider} onSelect={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} /></div>
          <div className="grid-span-7"><BookingComposer role={role} selectedProvider={selectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} onAnnounce={onAnnounce} /></div>
          <div className="grid-span-5"><BookingTimeline /></div>
          <div className="grid-span-12"><PaymentsPanel /></div>
          <div className="grid-span-7"><ReconciliationPanel /></div>
          <div className="grid-span-5"><ProviderHealth /></div>
          <div className="grid-span-12"><StatementsPanel role="accounts" onAnnounce={onAnnounce} /></div>
        </div>
      ) : (
        <div className="dashboard-grid">
          <div className="grid-span-8"><RateComparison selectedProvider={selectedProvider} onSelect={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} /></div>
          <div className="grid-span-4"><ProviderHealth /></div>
          <div className="grid-span-12"><RateCutControl selectedProvider={selectedProvider} onSelectProvider={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} onAdjustmentChange={setAdjustmentPerGram} onAnnounce={onAnnounce} /></div>
          <div className="grid-span-7"><BookingComposer role={role} selectedProvider={selectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} onAnnounce={onAnnounce} /></div>
          <div className="grid-span-5"><BookingTimeline /></div>
          <div className="grid-span-12"><LimitsExposure /></div>
          <div className="grid-span-12"><BookingsTable /></div>
        </div>
      )}
    </>
  );
}

export function ActiveView({
  role,
  active,
  selectedProvider,
  setSelectedProvider,
  adjustmentPerGram,
  setAdjustmentPerGram,
  reduceMotion,
  onAnnounce,
}: {
  role: Role;
  active: string;
  selectedProvider: string;
  setSelectedProvider: (id: string) => void;
  adjustmentPerGram: number;
  setAdjustmentPerGram: (value: number) => void;
  reduceMotion: boolean;
  onAnnounce: (message: string) => void;
}) {
  if (!isPortalViewAllowed(role, active)) return null;

  if (active === "dashboard") {
    return <DashboardView role={role} selectedProvider={selectedProvider} setSelectedProvider={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} setAdjustmentPerGram={setAdjustmentPerGram} reduceMotion={reduceMotion} onAnnounce={onAnnounce} />;
  }
  if (active === "rates") return <><RoleMetrics role={role} reduceMotion={reduceMotion} /><div className="dashboard-grid"><div className="grid-span-12"><RateComparison selectedProvider={selectedProvider} onSelect={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} /></div>{role === "owner" ? <div className="grid-span-12"><RateCutControl selectedProvider={selectedProvider} onSelectProvider={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} onAdjustmentChange={setAdjustmentPerGram} onAnnounce={onAnnounce} /></div> : null}</div></>;
  if (active === "bookings") return <div className="dashboard-grid"><div className="grid-span-12"><RateComparison selectedProvider={selectedProvider} onSelect={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} /></div><div className="grid-span-7"><BookingComposer role={role} selectedProvider={selectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} onAnnounce={onAnnounce} /></div><div className="grid-span-5"><BookingTimeline /></div><div className="grid-span-12"><BookingsTable /></div></div>;
  if (active === "providers") return <ProviderHealth />;
  if (active === "limits") return <LimitsExposure />;
  if (active === "audit") return <AuditPanel />;
  if (active === "payments") return <PaymentsPanel />;
  if (active === "reconciliation") return <ReconciliationPanel />;
  if (active === "statements" && role !== "owner") return <StatementsPanel role={role} onAnnounce={onAnnounce} />;
  if (active === "book") return <div className="dashboard-grid"><div className="grid-span-12"><VendorFinalRate selectedProvider={selectedProvider} onSelect={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} /></div><div className="grid-span-7"><BookingComposer role={role} selectedProvider={selectedProvider} adjustmentPerGram={adjustmentPerGram} reduceMotion={reduceMotion} onAnnounce={onAnnounce} /></div><div className="grid-span-5"><BookingTimeline /></div></div>;
  if (active === "deliveries") return <DeliveriesPanel />;
  return null;
}

export interface BullionOperationsPortalProps {
  session?: ActiveDemoSession;
}

const FALLBACK_OWNER_SESSION: ActiveDemoSession = {
  mode: "local-sandbox",
  sessionId: "demo:sandbox-owner:component-preview",
  accountId: "sandbox-owner",
  profileId: "profile-owner-demo",
  role: "owner",
  name: "Arjun Mehta",
  company: "Sunaar Group",
  signedInAt: "2026-07-14T06:22:00.000Z",
};

export function BullionOperationsPortal({
  session = FALLBACK_OWNER_SESSION,
}: BullionOperationsPortalProps = {}) {
  const reduceMotion = Boolean(useReducedMotion());
  const [role, setRole] = useState<Role>(session.role);
  const [active, setActive] = useState("dashboard");
  const [selectedProvider, setSelectedProvider] = useState("arihant");
  const [adjustmentPerGram, setAdjustmentPerGram] = useState(94);
  const [profiles, setProfiles] = useState<DemoProfile[]>(() =>
    INITIAL_DEMO_PROFILES.map((profile) => ({
      ...profile,
      notificationPreferences: { ...profile.notificationPreferences },
    })),
  );
  const [arihantFeed, setArihantFeed] =
    useState<ArihantNormalizedRateFeed | null>(null);
  const [arihantFeedLoading, setArihantFeedLoading] = useState(true);
  const [arihantFeedError, setArihantFeedError] = useState("");
  const arihantFeedRequest = useRef<AbortController | null>(null);
  const arihantFeedRequestSequence = useRef(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [sandboxNow, setSandboxNow] = useState(() => new Date("2026-07-14T06:22:00.000Z"));
  const [wallClockNow, setWallClockNow] = useState(() => Date.now());
  const mainRef = useRef<HTMLElement>(null);

  const refreshArihantFeed = useCallback(async () => {
    const sequence = arihantFeedRequestSequence.current + 1;
    arihantFeedRequestSequence.current = sequence;
    arihantFeedRequest.current?.abort();
    const controller = new AbortController();
    arihantFeedRequest.current = controller;
    setArihantFeedLoading(true);
    try {
      const response = await fetch("/api/integrations/arihant/rates", {
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      const payload = (await response.json()) as ArihantNormalizedRateFeed & {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!response.ok || payload.schemaVersion !== "arihant-normalized-rates/v1") {
        throw new Error(
          typeof payload.message === "string"
            ? payload.message
            : typeof payload.error === "string"
              ? payload.error
            : "The normalized Arihant rate feed is unavailable.",
        );
      }
      if (sequence !== arihantFeedRequestSequence.current) return;
      setArihantFeed(payload);
      setArihantFeedError("");
    } catch (caught) {
      if (controller.signal.aborted || sequence !== arihantFeedRequestSequence.current) return;
      setArihantFeedError(
        caught instanceof Error
          ? caught.message
          : "The normalized Arihant rate feed is unavailable.",
      );
    } finally {
      if (sequence === arihantFeedRequestSequence.current) {
        setArihantFeedLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSandboxNow((current) => new Date(current.getTime() + 1000));
      setWallClockNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refreshArihantFeed(), 0);
    const timer = window.setInterval(() => void refreshArihantFeed(), 15_000);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
      arihantFeedRequest.current?.abort();
    };
  }, [refreshArihantFeed]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshArihantFeed();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => document.removeEventListener("visibilitychange", refreshWhenVisible);
  }, [refreshArihantFeed]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  const activeItem = NAVIGATION[role].find((item) => item.id === active) ?? NAVIGATION[role][0];
  const sandboxTime = useMemo(
    () => new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(sandboxNow),
    [sandboxNow],
  );
  const arihantFetchTime = useMemo(() => {
    if (!arihantFeed?.servedAt) return "--:--:--";
    const parsed = new Date(arihantFeed.servedAt);
    if (!Number.isFinite(parsed.getTime())) return "--:--:--";
    return new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(parsed);
  }, [arihantFeed]);

  const changeRole = (nextRole: Role) => {
    if (session.role !== "owner") return;
    setRole(nextRole);
    setActive("dashboard");
    setMobileNavOpen(false);
    setAnnouncement(`Switched to ${ROLE_COPY[nextRole].label} sandbox view.`);
    window.requestAnimationFrame(() => mainRef.current?.focus());
  };

  const visibleIdentity =
    role === session.role
      ? { person: session.name, company: session.company }
      : { person: ROLE_COPY[role].person, company: `${ROLE_COPY[role].company} · preview` };

  const chooseView = (id: string) => {
    setActive(id);
    setMobileNavOpen(false);
    window.requestAnimationFrame(() => mainRef.current?.focus());
  };

  const publicArihantReferenceVisible = active === "arihant-live";
  const canUseArihantAssistedBooking =
    (session.role === "owner" || session.role === "accounts") &&
    (role === "owner" || role === "accounts");

  return (
    <div className="ops-app">
      <div className="ops-ambient ops-ambient-one" aria-hidden="true" />
      <div className="ops-ambient ops-ambient-two" aria-hidden="true" />

      <AnimatePresence>
        {mobileNavOpen ? (
          <motion.button
            className="mobile-nav-backdrop"
            aria-label="Close navigation"
            type="button"
            onClick={() => setMobileNavOpen(false)}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
        ) : null}
      </AnimatePresence>

      <motion.aside
        className={`ops-sidebar${mobileNavOpen ? " ops-sidebar-open" : ""}`}
        aria-label="Operations navigation"
        initial={false}
      >
        <div className="ops-brand">
          <span className="ops-brand-mark"><Gem size={21} strokeWidth={1.7} aria-hidden="true" /></span>
          <span><strong>Sunaar</strong><small>Bullion control</small></span>
          <StatusPill tone="gold">Sandbox</StatusPill>
        </div>

        <div className="sidebar-role-card">
          <span className="sidebar-avatar">{visibleIdentity.person.split(" ").map((part) => part[0]).join("")}</span>
          <div><strong>{visibleIdentity.person}</strong><small>{visibleIdentity.company}</small></div>
          <ChevronDown size={15} aria-hidden="true" />
        </div>

        <nav className="sidebar-nav" aria-label={`${ROLE_COPY[role].label} sections`}>
          <span className="sidebar-label">Workspace</span>
          {NAVIGATION[role].map((item) => {
            const Icon = item.icon;
            return (
              <button
                className={active === item.id ? "sidebar-nav-active" : ""}
                type="button"
                key={item.id}
                aria-current={active === item.id ? "page" : undefined}
                onClick={() => chooseView(item.id)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === "reconciliation" ? <span className="nav-count">3</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-environment">
          <div><Activity size={16} aria-hidden="true" /><span><strong>Sandbox environment</strong><small>Simulation data · isolated</small></span></div>
          <span className="environment-track"><motion.span animate={reduceMotion ? undefined : { x: [0, 58, 0] }} transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }} /></span>
          <p>No order, payment or metal movement can execute here.</p>
        </div>

        <p className="sidebar-version">OPS PREVIEW · 2026.07</p>
      </motion.aside>

      <div className="ops-workspace">
        <header className="ops-topbar">
          <div className="topbar-mobile-brand">
            <button className="icon-button" type="button" aria-label="Open navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)}><Menu size={20} /></button>
            <span className="ops-brand-mark"><Gem size={18} aria-hidden="true" /></span>
            <strong>Sunaar Ops</strong>
          </div>
          <label className="ops-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Search sandbox references</span>
            <input type="search" placeholder="Search booking, UTR or vendor" />
            <kbd>⌘ K</kbd>
          </label>
          <div className="topbar-actions">
            <div className="sandbox-clock"><span className="pulse-dot" /><span>{publicArihantReferenceVisible ? "Fetched at" : "Sandbox clock"}</span><strong>{publicArihantReferenceVisible ? arihantFetchTime : sandboxTime} IST</strong></div>
            <button className="icon-button notification-button" type="button" aria-label="Notifications, two unread"><Bell size={18} /><span>2</span></button>
            {session.role === "owner" ? (
              <label className="role-switcher">
                <span>Owner preview</span>
                <select value={role} onChange={(event) => changeRole(event.target.value as Role)}>
                  <option value="owner">Owner</option>
                  <option value="accounts">Accounts</option>
                  <option value="vendor">Vendor</option>
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </label>
            ) : (
              <div className="role-switcher role-switcher-readonly" aria-label={`Signed-in role: ${ROLE_COPY[session.role].label}`}>
                <span>Signed-in role</span>
                <strong>{ROLE_COPY[session.role].label}</strong>
              </div>
            )}
          </div>
        </header>

        <main className="ops-main" tabIndex={-1} ref={mainRef}>
          <div className="workspace-heading">
            <div>
              <span className="workspace-eyebrow">{ROLE_COPY[role].eyebrow} · {activeItem.label}</span>
              <h1>{role === session.role ? `Good morning, ${session.name.split(" ")[0]}.` : `${ROLE_COPY[role].label} preview.`}</h1>
              <p>{ROLE_COPY[role].description}</p>
            </div>
            <div className="workspace-heading-actions">
              <StatusPill tone={publicArihantReferenceVisible && arihantFeedError ? "danger" : "warning"}><AlertTriangle size={13} /> {publicArihantReferenceVisible ? arihantFeedLoading && !arihantFeed ? "Loading public reference" : arihantFeedError ? arihantFeed ? "Last known reference" : "Reference feed unavailable" : "Public reference rates" : "Sandbox data"}</StatusPill>
              {publicArihantReferenceVisible ? (
                <button className="secondary-button" type="button" disabled={arihantFeedLoading} onClick={() => void refreshArihantFeed()}><RefreshCw size={15} className={arihantFeedLoading ? "is-spinning" : ""} /> Refresh rates</button>
              ) : (
                <button className="secondary-button" type="button" onClick={() => setAnnouncement("Sandbox snapshot copied locally. Nothing was shared externally.")}><Copy size={15} /> Copy snapshot</button>
              )}
            </div>
          </div>

          <div className="sandbox-notice" role="note">
            <LockKeyhole size={16} aria-hidden="true" />
            {publicArihantReferenceVisible ? (
              <span><strong>{arihantFeedLoading && !arihantFeed ? "Loading Arihant public reference values." : arihantFeedError ? arihantFeed ? "Last known public reference values." : "Arihant public reference feed unavailable." : "Arihant public reference feed."}</strong> Gold, Silver and Coin display values come from Arihant when available, but they are not locked or executable here. Final OTP/login, price review and Buy happen only on Arihant’s official website.</span>
            ) : (
              <span><strong>Simulation workspace.</strong> Rates, balances, bookings, payments and logistics below are realistic test data—not live instructions or confirmations.</span>
            )}
          </div>

          <motion.div
            className="active-view"
            key={`${role}-${active}`}
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.32, ease: [0.16, 1, 0.3, 1] }}
          >
            {active === "arihant-live" ? (
              <ArihantIntegrationConsole
                section="rates"
                role={role}
                feed={arihantFeed}
                loading={arihantFeedLoading}
                error={arihantFeedError}
                onRefresh={refreshArihantFeed}
                canUseAssistedBooking={canUseArihantAssistedBooking}
                referenceNowEpochMs={wallClockNow}
              />
            ) : active === "arihant-api" && session.role === "owner" ? (
              <ArihantIntegrationConsole
                section="api"
                role="owner"
                feed={arihantFeed}
                loading={arihantFeedLoading}
                error={arihantFeedError}
                onRefresh={refreshArihantFeed}
                canUseAssistedBooking={false}
                referenceNowEpochMs={wallClockNow}
              />
            ) : active === "profiles" ? (
              <ProfileManager
                session={session}
                profiles={profiles}
                onProfilesChange={(nextProfiles) => setProfiles([...nextProfiles])}
              />
            ) : (
              <ActiveView role={role} active={active} selectedProvider={selectedProvider} setSelectedProvider={setSelectedProvider} adjustmentPerGram={adjustmentPerGram} setAdjustmentPerGram={setAdjustmentPerGram} reduceMotion={reduceMotion} onAnnounce={setAnnouncement} />
            )}
          </motion.div>
        </main>
      </div>

      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
    </div>
  );
}
