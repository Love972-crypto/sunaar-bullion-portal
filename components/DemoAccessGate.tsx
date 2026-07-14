"use client";

import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";

import {
  DEMO_ACCOUNTS,
  INITIAL_DEMO_ACCESS_STATE,
  authenticateDemoAccount,
  formatDemoCredential,
  type ActiveDemoSession,
  type DemoAccessAttemptState,
  type DemoAccount,
} from "@/lib/auth/demo-access";

export interface DemoAccessActions {
  logout: () => void;
}

export interface DemoAccessGateProps {
  children?:
    | ReactNode
    | ((session: ActiveDemoSession, actions: DemoAccessActions) => ReactNode);
  initialSession?: ActiveDemoSession | null;
  onSessionChange?: (session: ActiveDemoSession | null) => void;
  heading?: string;
}

type FieldErrors = {
  loginId?: string;
  password?: string;
};

export function DemoAccessGate({
  children,
  initialSession = null,
  onSessionChange,
  heading = "Sign in to the bullion operations sandbox",
}: DemoAccessGateProps) {
  const loginIdInputId = useId();
  const passwordInputId = useId();
  const [session, setSession] = useState<ActiveDemoSession | null>(initialSession);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [attemptState, setAttemptState] = useState<DemoAccessAttemptState>(
    INITIAL_DEMO_ACCESS_STATE,
  );
  const [feedback, setFeedback] = useState("");
  const [copiedAccountId, setCopiedAccountId] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    if (attemptState.lockedUntil === null) return;
    const interval = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [attemptState.lockedUntil]);

  const lockoutSeconds =
    attemptState.lockedUntil === null
      ? 0
      : Math.max(0, Math.ceil((attemptState.lockedUntil - clock) / 1_000));
  const isLocked = lockoutSeconds > 0;

  function selectDemoAccount(account: DemoAccount) {
    setLoginId(account.loginId);
    setPassword(account.password);
    setFieldErrors({});
    setFeedback(`${account.roleLabel} demo credentials are ready.`);
  }

  async function copyCredentials(account: DemoAccount) {
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(formatDemoCredential(account));
      setCopiedAccountId(account.accountId);
      setFeedback(`${account.roleLabel} demo credentials copied.`);
      window.setTimeout(() => setCopiedAccountId(null), 2_000);
    } catch {
      setCopiedAccountId(null);
      setFeedback("Copy is unavailable in this browser. Use the displayed demo values.");
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: FieldErrors = {};
    if (!loginId.trim()) errors.loginId = "Demo login ID is required.";
    if (!password) errors.password = "Demo password is required.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFeedback("Complete both demo access fields.");
      return;
    }

    const now = Date.now();
    setClock(now);
    const result = authenticateDemoAccount(loginId, password, attemptState, now);
    setAttemptState(result.state);
    if (!result.ok) {
      setFeedback(result.message);
      return;
    }

    setSession(result.session);
    setPassword("");
    setFeedback("");
    setFieldErrors({});
    onSessionChange?.(result.session);
  }

  function logout() {
    setSession(null);
    setLoginId("");
    setPassword("");
    setAttemptState(INITIAL_DEMO_ACCESS_STATE);
    setFieldErrors({});
    setFeedback("Sandbox session ended safely.");
    onSessionChange?.(null);
  }

  if (session) {
    const content =
      typeof children === "function"
        ? children(session, { logout })
        : children;

    return (
      <section
        className="demo-access-gate demo-access-gate--authenticated"
        data-session-role={session.role}
        data-session-mode={session.mode}
      >
        <header className="demo-access-gate__session-bar">
          <div className="demo-access-gate__session-identity">
            <span className="demo-access-gate__session-icon" aria-hidden="true">
              <UserRound size={18} />
            </span>
            <div>
              <span className="demo-access-gate__mode-label">Local sandbox session</span>
              <strong>{session.name}</strong>
              <span>
                {session.company} · {session.role}
              </span>
            </div>
          </div>
          <div className="demo-access-gate__session-actions">
            <span className="demo-access-gate__session-safety">
              <ShieldCheck size={16} aria-hidden="true" />
              No production authority
            </span>
            <button className="demo-access-gate__logout" type="button" onClick={logout}>
              <LogOut size={16} aria-hidden="true" />
              Log out
            </button>
          </div>
        </header>
        <div className="demo-access-gate__authenticated-content">{content}</div>
      </section>
    );
  }

  return (
    <main className="demo-access-gate demo-access-gate--signed-out">
      <section className="demo-access-gate__intro" aria-labelledby="demo-access-heading">
        <div className="demo-access-gate__brand-mark" aria-hidden="true">
          <LockKeyhole size={24} />
        </div>
        <p className="demo-access-gate__eyebrow">Sunaar bullion operations</p>
        <div className="demo-access-gate__sandbox-badge">
          <span aria-hidden="true" />
          Local sandbox · demo access
        </div>
        <h1 id="demo-access-heading">{heading}</h1>
        <p className="demo-access-gate__lede">
          Explore role-specific workflows with public demo accounts. Nothing entered
          here authenticates against Arihant, Supabase or a production system.
        </p>

        <div className="demo-access-gate__safety-note" role="note">
          <ShieldCheck size={18} aria-hidden="true" />
          <div>
            <strong>Safe demo credentials</strong>
            <span>
              The IDs and passwords below are intentionally visible and contain no
              real customer secret.
            </span>
          </div>
        </div>
      </section>

      <section className="demo-access-gate__panel" aria-label="Demo sign in">
        <div className="demo-access-gate__panel-heading">
          <div>
            <p className="demo-access-gate__kicker">Role-based preview</p>
            <h2>Choose an account or enter its details</h2>
          </div>
          <span className="demo-access-gate__local-pill">Browser memory only</span>
        </div>

        <form className="demo-access-gate__form" onSubmit={handleSubmit} noValidate>
          <div className="demo-access-gate__field">
            <label htmlFor={loginIdInputId}>Demo login ID</label>
            <input
              id={loginIdInputId}
              name="demo-login-id"
              value={loginId}
              onChange={(event) => {
                setLoginId(event.target.value);
                setFieldErrors((current) => ({ ...current, loginId: undefined }));
              }}
              aria-invalid={Boolean(fieldErrors.loginId)}
              aria-describedby={fieldErrors.loginId ? `${loginIdInputId}-error` : undefined}
              autoComplete="username"
              autoCapitalize="characters"
              placeholder="e.g. SUN-OWNER-01"
            />
            {fieldErrors.loginId ? (
              <span id={`${loginIdInputId}-error`} className="demo-access-gate__field-error">
                {fieldErrors.loginId}
              </span>
            ) : null}
          </div>

          <div className="demo-access-gate__field">
            <label htmlFor={passwordInputId}>Demo password</label>
            <div className="demo-access-gate__password-control">
              <input
                id={passwordInputId}
                name="demo-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setFieldErrors((current) => ({ ...current, password: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password ? `${passwordInputId}-error` : undefined
                }
                autoComplete="current-password"
                placeholder="Use the displayed demo password"
              />
              <button
                type="button"
                className="demo-access-gate__password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide demo password" : "Show demo password"}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {fieldErrors.password ? (
              <span id={`${passwordInputId}-error`} className="demo-access-gate__field-error">
                {fieldErrors.password}
              </span>
            ) : null}
          </div>

          {feedback ? (
            <div
              className="demo-access-gate__feedback"
              data-tone={isLocked ? "danger" : "neutral"}
              role={isLocked ? "alert" : "status"}
              aria-live="polite"
            >
              {isLocked ? <LockKeyhole size={16} aria-hidden="true" /> : null}
              <span>{feedback}</span>
            </div>
          ) : null}

          {isLocked ? (
            <p className="demo-access-gate__lockout" role="alert">
              Demo sign-in unlocks in <strong>{lockoutSeconds}s</strong>. You can still
              review or copy the public credentials below.
            </p>
          ) : null}

          <button
            className="demo-access-gate__submit"
            type="submit"
            disabled={isLocked}
          >
            {isLocked ? "Demo access temporarily locked" : "Enter sandbox"}
          </button>
        </form>

        <div className="demo-access-gate__credentials">
          <div className="demo-access-gate__credentials-heading">
            <h3>Public demo accounts</h3>
            <span>Click “Use account” to fill the form</span>
          </div>
          <div className="demo-access-gate__credential-grid">
            {DEMO_ACCOUNTS.map((account) => (
              <article
                className="demo-access-gate__credential-card"
                data-role={account.role}
                key={account.accountId}
              >
                <div className="demo-access-gate__credential-title">
                  <span className="demo-access-gate__role-avatar" aria-hidden="true">
                    {account.roleLabel.slice(0, 1)}
                  </span>
                  <div>
                    <strong>{account.roleLabel}</strong>
                    <span>{account.company}</span>
                  </div>
                </div>
                <p>{account.description}</p>
                <dl className="demo-access-gate__credential-values">
                  <div>
                    <dt>Demo ID</dt>
                    <dd>
                      <code>{account.loginId}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Demo password</dt>
                    <dd>
                      <code>{account.password}</code>
                    </dd>
                  </div>
                </dl>
                <div className="demo-access-gate__credential-actions">
                  <button type="button" onClick={() => selectDemoAccount(account)}>
                    Use account
                  </button>
                  <button
                    type="button"
                    className="demo-access-gate__copy"
                    onClick={() => void copyCredentials(account)}
                    aria-label={`Copy ${account.roleLabel} demo credentials`}
                  >
                    {copiedAccountId === account.accountId ? (
                      <CheckCircle2 size={16} aria-hidden="true" />
                    ) : (
                      <Copy size={16} aria-hidden="true" />
                    )}
                    {copiedAccountId === account.accountId ? "Copied" : "Copy"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>

        <p className="demo-access-gate__production-note">
          Production access will use verified Supabase authentication, invitations and
          role memberships. These demo passwords will not be migrated.
        </p>
      </section>
    </main>
  );
}
