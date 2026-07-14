"use client";

import {
  Bell,
  Building2,
  CheckCircle2,
  CircleUserRound,
  Mail,
  Pencil,
  Phone,
  Plus,
  Save,
  ShieldCheck,
  UserX,
  X,
} from "lucide-react";
import { type FormEvent, useId, useState } from "react";

import type { ActiveDemoSession } from "@/lib/auth/demo-access";
import {
  INITIAL_DEMO_PROFILES,
  canChangeDemoProfileStatus,
  canCreateDemoProfile,
  canEditDemoProfileField,
  createDemoProfile,
  emptyDemoProfileDraft,
  profileToDraft,
  setDemoProfileStatus,
  updateDemoProfile,
  type DemoNotificationPreferences,
  type DemoProfile,
  type DemoProfileDraft,
  type DemoProfileEditableField,
} from "@/lib/auth/demo-profiles";
import { PORTAL_ROLES, type PortalRole } from "@/lib/auth/roles";

export interface ProfileManagerProps {
  session: ActiveDemoSession;
  profiles?: readonly DemoProfile[];
  defaultProfiles?: readonly DemoProfile[];
  onProfilesChange?: (profiles: readonly DemoProfile[]) => void;
}

type EditorMode = "view" | "edit" | "create";

const ROLE_LABELS: Record<PortalRole, string> = {
  owner: "Owner",
  accounts: "Accounts",
  vendor: "Vendor",
};

const NOTIFICATION_OPTIONS: readonly {
  key: keyof DemoNotificationPreferences;
  label: string;
  description: string;
}[] = [
  { key: "rateAlerts", label: "Rate alerts", description: "Important bullion-rate movements" },
  {
    key: "bookingUpdates",
    label: "Booking updates",
    description: "Quote, PIN and confirmation events",
  },
  {
    key: "paymentUpdates",
    label: "Payment updates",
    description: "Allocation and settlement changes",
  },
  {
    key: "deliveryUpdates",
    label: "Delivery updates",
    description: "Dispatch, transit and handover events",
  },
  { key: "email", label: "Email channel", description: "Send enabled notices by email" },
  { key: "sms", label: "SMS channel", description: "Send enabled notices by SMS" },
];

function cloneProfiles(profiles: readonly DemoProfile[]): DemoProfile[] {
  return profiles.map((profile) => ({
    ...profile,
    notificationPreferences: { ...profile.notificationPreferences },
  }));
}

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function ProfileManager({
  session,
  profiles: controlledProfiles,
  defaultProfiles = INITIAL_DEMO_PROFILES,
  onProfilesChange,
}: ProfileManagerProps) {
  const formId = useId();
  const [localProfiles, setLocalProfiles] = useState<DemoProfile[]>(() =>
    cloneProfiles(defaultProfiles),
  );
  const profiles = controlledProfiles ?? localProfiles;
  const initiallySelectedId =
    profiles.find((profile) => profile.id === session.profileId)?.id ?? profiles[0]?.id ?? "";
  const [selectedProfileId, setSelectedProfileId] = useState(initiallySelectedId);
  const [mode, setMode] = useState<EditorMode>("view");
  const [draft, setDraft] = useState<DemoProfileDraft>(() => emptyDemoProfileDraft());
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const permittedProfiles =
    session.role === "owner"
      ? profiles
      : profiles.filter((profile) => profile.id === session.profileId);
  const selectedProfile =
    permittedProfiles.find((profile) => profile.id === selectedProfileId) ??
    permittedProfiles[0] ??
    null;

  function commitProfiles(nextProfiles: readonly DemoProfile[]) {
    const next = cloneProfiles(nextProfiles);
    if (controlledProfiles === undefined) setLocalProfiles(next);
    onProfilesChange?.(next);
  }

  function selectProfile(profileId: string) {
    setSelectedProfileId(profileId);
    setMode("view");
    setFeedback("");
    setError("");
  }

  function startCreate() {
    if (!canCreateDemoProfile(session)) {
      setError("Only the Owner demo role can create profiles.");
      return;
    }
    setDraft(emptyDemoProfileDraft());
    setMode("create");
    setFeedback("");
    setError("");
  }

  function startEdit() {
    if (!selectedProfile) return;
    setDraft(profileToDraft(selectedProfile));
    setMode("edit");
    setFeedback("");
    setError("");
  }

  function cancelEdit() {
    setMode("view");
    setError("");
  }

  function setDraftField<Field extends keyof DemoProfileDraft>(
    field: Field,
    value: DemoProfileDraft[Field],
  ) {
    setDraft((current) => ({ ...current, [field]: value }));
    setError("");
  }

  function fieldIsEditable(field: DemoProfileEditableField): boolean {
    if (mode === "create") return session.role === "owner";
    return Boolean(
      selectedProfile && canEditDemoProfileField(session, selectedProfile, field),
    );
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (mode === "create") {
        const created = createDemoProfile(session, draft, profiles);
        commitProfiles([...profiles, created]);
        setSelectedProfileId(created.id);
        setMode("view");
        setFeedback(`${created.name}'s local sandbox profile was created.`);
        setError("");
        return;
      }

      if (mode === "edit" && selectedProfile) {
        const updated = updateDemoProfile(session, selectedProfile, draft);
        commitProfiles(
          profiles.map((profile) => (profile.id === updated.id ? updated : profile)),
        );
        setMode("view");
        setFeedback("Sandbox profile changes saved locally.");
        setError("");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save this profile.");
      setFeedback("");
    }
  }

  function changeStatus() {
    if (!selectedProfile) return;
    try {
      const nextStatus = selectedProfile.status === "active" ? "inactive" : "active";
      const updated = setDemoProfileStatus(session, selectedProfile, nextStatus);
      commitProfiles(
        profiles.map((profile) => (profile.id === updated.id ? updated : profile)),
      );
      setFeedback(
        `${selectedProfile.name}'s sandbox profile is now ${nextStatus}.`,
      );
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to change profile status.");
      setFeedback("");
    }
  }

  const canEditSelected = Boolean(
    selectedProfile &&
      (session.role === "owner" ||
        canEditDemoProfileField(session, selectedProfile, "name")),
  );

  return (
    <section
      className="profile-manager"
      data-session-role={session.role}
      aria-labelledby={`${formId}-heading`}
    >
      <header className="profile-manager__header">
        <div>
          <p className="profile-manager__eyebrow">Identity & preferences</p>
          <h2 id={`${formId}-heading`}>Profile manager</h2>
          <p>
            Manage contact, provider and delivery details for the active sandbox.
          </p>
        </div>
        {canCreateDemoProfile(session) ? (
          <button className="profile-manager__create" type="button" onClick={startCreate}>
            <Plus size={17} aria-hidden="true" />
            Create profile
          </button>
        ) : null}
      </header>

      <div className="profile-manager__sandbox-notice" role="note">
        <ShieldCheck size={19} aria-hidden="true" />
        <div>
          <strong>Local sandbox data</strong>
          <span>
            Changes stay in this browser session. Supabase profile sync will replace
            this store when production authentication is activated.
          </span>
        </div>
      </div>

      <div className="profile-manager__permission-summary">
        <span>Signed in as {ROLE_LABELS[session.role]}</span>
        <p>
          {session.role === "owner"
            ? "Owner may create, edit, activate and deactivate sandbox profiles."
            : "You may edit only your own name, mobile, email and notification preferences."}
        </p>
      </div>

      <div className="profile-manager__workspace">
        <aside className="profile-manager__directory" aria-label="Sandbox profiles">
          <div className="profile-manager__directory-heading">
            <span>Profiles</span>
            <strong>{permittedProfiles.length}</strong>
          </div>
          {permittedProfiles.length > 0 ? (
            <ul>
              {permittedProfiles.map((profile) => (
                <li key={profile.id}>
                  <button
                    type="button"
                    className="profile-manager__profile-option"
                    data-selected={selectedProfile?.id === profile.id}
                    onClick={() => selectProfile(profile.id)}
                    aria-current={selectedProfile?.id === profile.id ? "true" : undefined}
                  >
                    <span className="profile-manager__avatar" aria-hidden="true">
                      {profile.name
                        .split(" ")
                        .slice(0, 2)
                        .map((part) => part[0])
                        .join("")}
                    </span>
                    <span className="profile-manager__profile-copy">
                      <strong>{profile.name}</strong>
                      <span>
                        {ROLE_LABELS[profile.role]} · {profile.company}
                      </span>
                    </span>
                    <span
                      className="profile-manager__status-dot"
                      data-status={profile.status}
                      aria-label={profile.status}
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="profile-manager__empty-directory">
              No profile is linked to this local session.
            </p>
          )}
        </aside>

        <div className="profile-manager__detail">
          {error ? (
            <div className="profile-manager__message" data-tone="danger" role="alert">
              {error}
            </div>
          ) : null}
          {feedback ? (
            <div className="profile-manager__message" data-tone="success" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              {feedback}
            </div>
          ) : null}

          {mode === "create" || (mode === "edit" && selectedProfile) ? (
            <form className="profile-manager__form" onSubmit={handleSave} noValidate>
              <div className="profile-manager__form-heading">
                <div>
                  <p>{mode === "create" ? "New sandbox identity" : "Edit identity"}</p>
                  <h3>{mode === "create" ? "Create a profile" : selectedProfile?.name}</h3>
                </div>
                <span>{mode === "create" ? "Owner action" : "Local changes"}</span>
              </div>

              <fieldset className="profile-manager__fieldset">
                <legend>Identity and contact</legend>
                <div className="profile-manager__field-grid">
                  <label className="profile-manager__field">
                    <span>Role</span>
                    <select
                      value={draft.role}
                      onChange={(event) =>
                        setDraftField("role", event.target.value as PortalRole)
                      }
                      disabled={!fieldIsEditable("role")}
                    >
                      {PORTAL_ROLES.map((role) => (
                        <option value={role} key={role}>
                          {ROLE_LABELS[role]}
                        </option>
                      ))}
                    </select>
                    {!fieldIsEditable("role") ? <small>Owner-managed field</small> : null}
                  </label>

                  <label className="profile-manager__field">
                    <span>Full name</span>
                    <input
                      value={draft.name}
                      onChange={(event) => setDraftField("name", event.target.value)}
                      disabled={!fieldIsEditable("name")}
                      maxLength={80}
                      required
                    />
                  </label>

                  <label className="profile-manager__field">
                    <span>Company</span>
                    <input
                      value={draft.company}
                      onChange={(event) => setDraftField("company", event.target.value)}
                      disabled={!fieldIsEditable("company")}
                      maxLength={100}
                      required
                    />
                    {!fieldIsEditable("company") ? <small>Owner-managed field</small> : null}
                  </label>

                  <label className="profile-manager__field">
                    <span>Mobile</span>
                    <input
                      type="tel"
                      value={draft.mobile}
                      onChange={(event) => setDraftField("mobile", event.target.value)}
                      disabled={!fieldIsEditable("mobile")}
                      autoComplete="tel"
                      placeholder="+91 98765 43210"
                      required
                    />
                  </label>

                  <label className="profile-manager__field profile-manager__field--wide">
                    <span>Email</span>
                    <input
                      type="email"
                      value={draft.email}
                      onChange={(event) => setDraftField("email", event.target.value)}
                      disabled={!fieldIsEditable("email")}
                      autoComplete="email"
                      maxLength={160}
                      required
                    />
                  </label>
                </div>
              </fieldset>

              <fieldset className="profile-manager__fieldset">
                <legend>Operational references</legend>
                <p className="profile-manager__fieldset-copy">
                  Mapping placeholders for the future Arihant and delivery integrations.
                </p>
                <div className="profile-manager__field-grid">
                  <label className="profile-manager__field">
                    <span>Provider account reference</span>
                    <input
                      value={draft.providerAccountReference}
                      onChange={(event) =>
                        setDraftField("providerAccountReference", event.target.value)
                      }
                      disabled={!fieldIsEditable("providerAccountReference")}
                      maxLength={80}
                      placeholder="Provider-issued account code"
                    />
                    {!fieldIsEditable("providerAccountReference") ? (
                      <small>Owner-managed field</small>
                    ) : null}
                  </label>

                  <label className="profile-manager__field">
                    <span>Delivery reference</span>
                    <input
                      value={draft.deliveryReference}
                      onChange={(event) =>
                        setDraftField("deliveryReference", event.target.value)
                      }
                      disabled={!fieldIsEditable("deliveryReference")}
                      maxLength={80}
                      placeholder="Branch or delivery mapping"
                    />
                    {!fieldIsEditable("deliveryReference") ? (
                      <small>Owner-managed field</small>
                    ) : null}
                  </label>
                </div>
              </fieldset>

              <fieldset className="profile-manager__fieldset">
                <legend>Notification preferences</legend>
                <div className="profile-manager__notification-grid">
                  {NOTIFICATION_OPTIONS.map((option) => (
                    <label className="profile-manager__notification" key={option.key}>
                      <input
                        type="checkbox"
                        checked={draft.notificationPreferences[option.key]}
                        onChange={(event) =>
                          setDraftField("notificationPreferences", {
                            ...draft.notificationPreferences,
                            [option.key]: event.target.checked,
                          })
                        }
                        disabled={!fieldIsEditable("notificationPreferences")}
                      />
                      <span>
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="profile-manager__form-actions">
                <button type="button" className="profile-manager__cancel" onClick={cancelEdit}>
                  <X size={16} aria-hidden="true" />
                  Cancel
                </button>
                <button type="submit" className="profile-manager__save">
                  <Save size={16} aria-hidden="true" />
                  {mode === "create" ? "Create local profile" : "Save local changes"}
                </button>
              </div>
            </form>
          ) : selectedProfile ? (
            <article className="profile-manager__profile-card">
              <header className="profile-manager__profile-header">
                <div className="profile-manager__profile-heading">
                  <span className="profile-manager__large-avatar" aria-hidden="true">
                    <CircleUserRound size={30} />
                  </span>
                  <div>
                    <p>{ROLE_LABELS[selectedProfile.role]} profile</p>
                    <h3>{selectedProfile.name}</h3>
                    <span>{selectedProfile.company}</span>
                  </div>
                </div>
                <span
                  className="profile-manager__status"
                  data-status={selectedProfile.status}
                >
                  {selectedProfile.status}
                </span>
              </header>

              <div className="profile-manager__contact-grid">
                <div>
                  <Phone size={17} aria-hidden="true" />
                  <span>Mobile</span>
                  <strong>{selectedProfile.mobile}</strong>
                </div>
                <div>
                  <Mail size={17} aria-hidden="true" />
                  <span>Email</span>
                  <strong>{selectedProfile.email}</strong>
                </div>
                <div>
                  <Building2 size={17} aria-hidden="true" />
                  <span>Provider account reference</span>
                  <strong>{selectedProfile.providerAccountReference || "Not mapped"}</strong>
                </div>
                <div>
                  <Bell size={17} aria-hidden="true" />
                  <span>Delivery reference</span>
                  <strong>{selectedProfile.deliveryReference || "Not mapped"}</strong>
                </div>
              </div>

              <section className="profile-manager__preference-summary">
                <div>
                  <h4>Notification preferences</h4>
                  <span>Local choices for the future notification service</span>
                </div>
                <ul>
                  {NOTIFICATION_OPTIONS.map((option) => (
                    <li key={option.key} data-enabled={selectedProfile.notificationPreferences[option.key]}>
                      <span>{option.label}</span>
                      <strong>
                        {selectedProfile.notificationPreferences[option.key] ? "On" : "Off"}
                      </strong>
                    </li>
                  ))}
                </ul>
              </section>

              <footer className="profile-manager__profile-footer">
                <span>Last local update {formatTimestamp(selectedProfile.updatedAt)}</span>
                <div>
                  {canEditSelected ? (
                    <button type="button" className="profile-manager__edit" onClick={startEdit}>
                      <Pencil size={16} aria-hidden="true" />
                      Edit profile
                    </button>
                  ) : null}
                  {canChangeDemoProfileStatus(session, selectedProfile) ? (
                    <button
                      type="button"
                      className="profile-manager__status-action"
                      data-action={
                        selectedProfile.status === "active" ? "deactivate" : "activate"
                      }
                      onClick={changeStatus}
                    >
                      {selectedProfile.status === "active" ? (
                        <UserX size={16} aria-hidden="true" />
                      ) : (
                        <CheckCircle2 size={16} aria-hidden="true" />
                      )}
                      {selectedProfile.status === "active"
                        ? "Deactivate profile"
                        : "Activate profile"}
                    </button>
                  ) : null}
                </div>
              </footer>
            </article>
          ) : (
            <div className="profile-manager__empty-state">
              <CircleUserRound size={32} aria-hidden="true" />
              <h3>No linked profile</h3>
              <p>
                This sandbox session does not have a matching local profile. An Owner
                can create one, or Supabase can supply it after integration.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
