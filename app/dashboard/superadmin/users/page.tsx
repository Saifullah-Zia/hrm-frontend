"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import apiClient from "@/lib/apiClient";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { useAuthStore } from "@/store/authStore";
import { Toast } from "@/app/components/Toast";
import { probationStatusBadgeClass, probationStatusShortLabel } from "@/services/probationApi";
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";

// ─── types ───────────────────────────────────────────────────────────────────

type Role = "SUPERADMIN" | "ADMIN" | "EMPLOYEE";
type AccountStatus = "ACTIVE" | "DEACTIVATED" | "UNVERIFIED";

interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  probationStartDate?: string | null;
  probationEndDate?: string | null;
  probationStatus?: string | null;
  accountStatus: AccountStatus;
  deactivatedAt?: string | null;
  mustChangePassword?: boolean;
  lastSeenMinutesAgo?: number | null;
  createdAt?: string | null;
  departmentName?: string | null;
  positionTitle?: string | null;
}

type Dialog =
  | { kind: "form"; user: User | null }
  | { kind: "password"; user: User }
  | { kind: "deactivate"; user: User }
  | { kind: "activate"; user: User }
  | { kind: "delete"; user: User }
  | null;

type StatusFilter = "current" | "DEACTIVATED" | "all";
type RoleFilter = "all" | Role;
type ProbationFilter = "all" | "ON_PROBATION" | "COMPLETED" | "CONFIRMED";

// ─── helpers ─────────────────────────────────────────────────────────────────

const ROLE_LABEL: Record<Role, string> = { SUPERADMIN: "Super Admin", ADMIN: "Admin", EMPLOYEE: "Employee" };
const ROLE_STYLE: Record<Role, string> = {
  SUPERADMIN: "bg-[#FC0175]/12 text-[#FF7AB8] border-[#FC0175]/30",
  ADMIN: "bg-amber-500/12 text-amber-300 border-amber-500/30",
  EMPLOYEE: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25",
};
const AVATAR_STYLE: Record<Role, string> = {
  SUPERADMIN: "bg-[#FC0175]/15 text-[#FF7AB8] border-[#FC0175]/30",
  ADMIN: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  EMPLOYEE: "bg-emerald-500/12 text-emerald-300 border-emerald-500/25",
};

const inputClass =
  "w-full px-3 py-2.5 text-sm rounded-xl bg-[#0F1120] border border-[#2A2D45] text-white/90 placeholder:text-white/25 focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/40 transition-colors disabled:opacity-50";

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "?";

const parseDay = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};
const fmtDay = (s?: string | null) =>
  s ? parseDay(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Not set";
const daysUntil = (s: string) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseDay(s).getTime() - today.getTime()) / 86_400_000);
};

function lastSeen(mins?: number | null): string {
  if (mins === null || mins === undefined) return "Never signed in";
  if (mins < 3) return "Online now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} ${d === 1 ? "day" : "days"} ago`;
  const mo = Math.floor(d / 30);
  return mo < 12 ? `${mo} mo ago` : "Over a year ago";
}

/** 12 easy-to-read characters (no 0/O, 1/l/I) from the browser's secure random source. */
function generatePassword(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function probationHint(u: User): string | null {
  if (u.probationStatus !== "ON_PROBATION" || !u.probationEndDate) return null;
  const d = daysUntil(u.probationEndDate);
  if (d < 0) return `ended ${-d} ${d === -1 ? "day" : "days"} ago`;
  if (d === 0) return "ends today";
  if (d <= 7) return `ends in ${d} ${d === 1 ? "day" : "days"}`;
  return `ends ${fmtDay(u.probationEndDate)}`;
}

// ─── small building blocks ───────────────────────────────────────────────────

function Modal({ labelId, onClose, children }: { labelId: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[92vh] flex flex-col bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl shadow-2xl"
      >
        {children}
      </div>
    </div>
  );
}

function ModalHeader({ id, title, subtitle, onClose }: { id: string; title: string; subtitle?: string; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-[#2A2D45]">
      <div className="min-w-0">
        <h2 id={id} className="text-base font-semibold text-white truncate">
          {title}
        </h2>
        {subtitle && <p className="text-xs text-[#8B8FA8] mt-0.5 truncate">{subtitle}</p>}
      </div>
      <button onClick={onClose} aria-label="Close" className="p-1.5 -mr-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5">
        <X size={18} />
      </button>
    </div>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-white/60 mb-1.5">
        {label}
        {hint && <span className="text-white/30 font-normal"> {hint}</span>}
      </label>
      {children}
    </div>
  );
}

function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
      {message}
    </p>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-6 py-4 border-t border-[#2A2D45]">{children}</div>;
}

const btnGhost =
  "px-4 py-2.5 text-sm text-white/60 border border-[#2A2D45] rounded-xl hover:bg-white/5 hover:text-white transition-colors";
const btnPrimary =
  "inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#FC0175] hover:bg-[#d40068] text-white rounded-xl disabled:opacity-50 transition-colors";
const btnDanger =
  "inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-xl disabled:opacity-50 transition-colors";

function PasswordWithTools({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the password is visible to copy by hand */
    }
  };
  return (
    <div className="flex gap-2">
      <input
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        className={`${inputClass} font-mono`}
        value={value}
        minLength={8}
        onChange={(e) => onChange(e.target.value)}
        placeholder="At least 8 characters"
      />
      <button type="button" onClick={() => onChange(generatePassword())} title="Generate a password" aria-label="Generate a password" className="shrink-0 px-3 rounded-xl border border-[#2A2D45] text-white/60 hover:text-white hover:bg-white/5">
        <RefreshCw size={15} />
      </button>
      <button type="button" onClick={copy} disabled={!value} title="Copy" aria-label="Copy password" className="shrink-0 px-3 rounded-xl border border-[#2A2D45] text-white/60 hover:text-white hover:bg-white/5 disabled:opacity-40">
        {copied ? <Check size={15} className="text-emerald-300" /> : <Copy size={15} />}
      </button>
    </div>
  );
}

// ─── add / edit ──────────────────────────────────────────────────────────────

function UserForm({
  user,
  isSelf,
  canGrantSuperAdmin,
  onClose,
  onSaved,
}: {
  user: User | null;
  isSelf: boolean;
  canGrantSuperAdmin: boolean;
  onClose: () => void;
  onSaved: (u: User, created: boolean) => void;
}) {
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState(() => (user ? "" : generatePassword()));
  const [role, setRole] = useState<Role>(user?.role ?? "EMPLOYEE");
  const [probationStatus, setProbationStatus] = useState(user?.probationStatus ?? "");
  const [probationStart, setProbationStart] = useState((user?.probationStartDate ?? "").slice(0, 10));
  const [probationEnd, setProbationEnd] = useState((user?.probationEndDate ?? "").slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return setError("Enter a name and an email.");
    if (!user && password.length < 8) return setError("The password must be at least 8 characters.");
    if (probationStart && probationEnd && probationEnd < probationStart) return setError("Probation end date must be after the start date.");
    setSaving(true);
    setError(null);
    const body: Record<string, unknown> = { name: name.trim(), email: email.trim().toLowerCase(), role };
    if (!user) body.password = password;
    if (role === "EMPLOYEE" && (probationStatus || probationStart || probationEnd)) {
      body.probationStatus = probationStatus || null;
      body.probationStartDate = probationStart || null;
      body.probationEndDate = probationEnd || null;
    }
    try {
      const res = user ? await apiClient.put<User>(`/api/users/${user.id}`, body) : await apiClient.post<User>("/api/users", body);
      onSaved(res.data, !user);
    } catch (err) {
      setError(getApiErrorMessage(err, "The user could not be saved."));
      setSaving(false);
    }
  };

  return (
    <Modal labelId="user-form-title" onClose={onClose}>
      <ModalHeader
        id="user-form-title"
        title={user ? user.name : "Add user"}
        subtitle={
          user
            ? [user.departmentName, user.positionTitle].filter(Boolean).join(" · ") || "No department or position yet"
            : "They will choose their own password at first sign-in"
        }
        onClose={onClose}
      />
      <form onSubmit={submit} className="flex flex-col min-h-0">
        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          {user && (
            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#2A2D45] bg-white/[0.02] px-4 py-3 text-xs">
              <div>
                <dt className="text-white/40">Account</dt>
                <dd className="text-white/80 mt-0.5">
                  {user.accountStatus === "ACTIVE" ? "Active" : user.accountStatus === "DEACTIVATED" ? `Deactivated ${fmtDay(user.deactivatedAt)}` : "Email not verified"}
                </dd>
              </div>
              <div>
                <dt className="text-white/40">Last active</dt>
                <dd className="text-white/80 mt-0.5">{lastSeen(user.lastSeenMinutesAgo)}</dd>
              </div>
              <div>
                <dt className="text-white/40">Added</dt>
                <dd className="text-white/80 mt-0.5">{fmtDay(user.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-white/40">Password</dt>
                <dd className="text-white/80 mt-0.5">{user.mustChangePassword ? "Temporary, not changed yet" : "Set by them"}</dd>
              </div>
            </dl>
          )}

          <Field id="user-name" label="Full name">
            <input id="user-name" autoFocus className={inputClass} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sara Khan" />
          </Field>
          <Field id="user-email" label="Email">
            <input id="user-email" type="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
          </Field>
          {!user && (
            <Field id="user-password" label="Temporary password" hint="(share it with them privately)">
              <PasswordWithTools id="user-password" value={password} onChange={setPassword} />
            </Field>
          )}
          <Field id="user-role" label="Role" hint={isSelf ? "(you cannot change your own role)" : undefined}>
            <select id="user-role" className={`${inputClass} [color-scheme:dark]`} value={role} disabled={isSelf} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="EMPLOYEE">Employee</option>
              <option value="ADMIN">Admin (HR)</option>
              {canGrantSuperAdmin && <option value="SUPERADMIN">Super Admin</option>}
            </select>
          </Field>

          {role === "EMPLOYEE" && (
            <fieldset className="rounded-xl border border-[#2A2D45] p-4 space-y-3">
              <legend className="px-1 text-xs font-medium text-white/60">Probation (optional)</legend>
              <Field id="user-probation-status" label="Status">
                <select id="user-probation-status" className={`${inputClass} [color-scheme:dark]`} value={probationStatus} onChange={(e) => setProbationStatus(e.target.value)}>
                  <option value="">Not set</option>
                  <option value="ON_PROBATION">On probation</option>
                  <option value="COMPLETED">Ended, awaiting HR confirmation</option>
                  <option value="CONFIRMED">Permanent</option>
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field id="user-probation-start" label="Start">
                  <input id="user-probation-start" type="date" className={`${inputClass} [color-scheme:dark]`} value={probationStart} onChange={(e) => setProbationStart(e.target.value)} />
                </Field>
                <Field id="user-probation-end" label="End">
                  <input id="user-probation-end" type="date" className={`${inputClass} [color-scheme:dark]`} value={probationEnd} onChange={(e) => setProbationEnd(e.target.value)} />
                </Field>
              </div>
            </fieldset>
          )}
          <ErrorNote message={error} />
        </div>
        <Footer>
          <button type="button" onClick={onClose} className={btnGhost}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={btnPrimary}>
            {saving && <Loader2 size={15} className="animate-spin" />}
            {user ? "Save changes" : "Add user"}
          </button>
        </Footer>
      </form>
    </Modal>
  );
}

// ─── password reset ──────────────────────────────────────────────────────────

function PasswordDialog({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: (message: string) => void }) {
  const [mode, setMode] = useState<"email" | "set">("email");
  const [password, setPassword] = useState(generatePassword);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setDone, setSetDone] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === "email") {
        const res = await apiClient.post<{ sentTo: string }>(`/api/users/${user.id}/send-password-reset`);
        onDone(`Reset email sent to ${res.data.sentTo}`);
      } else {
        if (password.length < 8) throw new Error("The password must be at least 8 characters.");
        await apiClient.post(`/api/users/${user.id}/set-password`, { newPassword: password });
        setSetDone(true);
        setBusy(false);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "That did not work. Please try again."));
      setBusy(false);
    }
  };

  if (setDone) {
    return (
      <Modal labelId="pw-title" onClose={() => onDone(`Temporary password set for ${user.name}`)}>
        <ModalHeader id="pw-title" title="Temporary password set" subtitle={user.name} onClose={() => onDone(`Temporary password set for ${user.name}`)} />
        <div className="px-6 py-5 space-y-3 text-sm text-white/65">
          <p>Give this password to {user.name} privately (in person or by phone). They were signed out everywhere and will choose their own password when they sign in.</p>
          <PasswordWithTools id="pw-done" value={password} onChange={() => {}} />
        </div>
        <Footer>
          <button onClick={() => onDone(`Temporary password set for ${user.name}`)} className={btnPrimary}>
            Done
          </button>
        </Footer>
      </Modal>
    );
  }

  const option = (value: "email" | "set", title: string, text: string, icon: React.ReactNode) => (
    <label
      className={`flex gap-3 rounded-xl border px-4 py-3 cursor-pointer transition-colors ${
        mode === value ? "border-[#FC0175]/50 bg-[#FC0175]/[0.06]" : "border-[#2A2D45] hover:border-white/20"
      }`}
    >
      <input type="radio" name="pw-mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="sr-only" />
      <span className={`mt-0.5 ${mode === value ? "text-[#FF7AB8]" : "text-white/40"}`}>{icon}</span>
      <span>
        <span className="block text-sm font-medium text-white/90">{title}</span>
        <span className="block text-xs text-white/50 mt-0.5">{text}</span>
      </span>
    </label>
  );

  return (
    <Modal labelId="pw-title" onClose={onClose}>
      <ModalHeader id="pw-title" title="Reset password" subtitle={`${user.name} · ${user.email}`} onClose={onClose} />
      <div className="px-6 py-5 space-y-3 overflow-y-auto">
        {option("email", "Email them a reset link", "Recommended. They choose the new password themselves. The code works for 24 hours.", <Mail size={18} />)}
        {option("set", "Set a temporary password", "If they cannot get email. You tell them the password; they must change it when they sign in.", <KeyRound size={18} />)}
        {mode === "set" && (
          <Field id="pw-new" label="Temporary password">
            <PasswordWithTools id="pw-new" value={password} onChange={setPassword} />
          </Field>
        )}
        <ErrorNote message={error} />
      </div>
      <Footer>
        <button onClick={onClose} className={btnGhost}>
          Cancel
        </button>
        <button onClick={submit} disabled={busy} className={btnPrimary}>
          {busy && <Loader2 size={15} className="animate-spin" />}
          {mode === "email" ? "Send reset email" : "Set password"}
        </button>
      </Footer>
    </Modal>
  );
}

// ─── deactivate / activate / delete ──────────────────────────────────────────

function ConfirmDialog({
  id,
  icon,
  title,
  children,
  confirm,
  danger = false,
  onConfirm,
  onClose,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  confirm: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(getApiErrorMessage(err, "That did not work. Please try again."));
      setBusy(false);
    }
  };
  return (
    <Modal labelId={id} onClose={onClose}>
      <div className="px-6 pt-6 pb-2">
        <div className="flex items-center gap-3 mb-3">
          {icon}
          <h2 id={id} className="text-base font-semibold text-white">
            {title}
          </h2>
        </div>
        <div className="text-sm text-white/60 leading-relaxed space-y-2">{children}</div>
        <div className="mt-4">
          <ErrorNote message={error} />
        </div>
      </div>
      <Footer>
        <button onClick={onClose} className={btnGhost}>
          Cancel
        </button>
        <button onClick={run} disabled={busy} className={danger ? btnDanger : btnPrimary}>
          {busy && <Loader2 size={15} className="animate-spin" />}
          {confirm}
        </button>
      </Footer>
    </Modal>
  );
}

const iconBox = (tone: string, icon: React.ReactNode) => (
  <div className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${tone}`}>{icon}</div>
);

function DeleteDialog({
  user,
  onClose,
  onDeleted,
  onDeactivateInstead,
}: {
  user: User;
  onClose: () => void;
  onDeleted: () => void;
  onDeactivateInstead: () => void;
}) {
  const [check, setCheck] = useState<{ canDelete: boolean; history: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    apiClient
      .get<{ canDelete: boolean; history: string[] }>(`/api/users/${user.id}/delete-check`)
      .then((r) => live && setCheck(r.data))
      .catch((err) => live && setError(getApiErrorMessage(err, "Could not check this account.")));
    return () => {
      live = false;
    };
  }, [user.id]);

  if (!check) {
    return (
      <Modal labelId="del-title" onClose={onClose}>
        <ModalHeader id="del-title" title={`Delete ${user.name}?`} onClose={onClose} />
        <div className="px-6 py-8 flex justify-center">{error ? <ErrorNote message={error} /> : <Loader2 size={20} className="animate-spin text-[#FC0175]" />}</div>
      </Modal>
    );
  }

  if (check.history.length > 0) {
    return (
      <Modal labelId="del-title" onClose={onClose}>
        <div className="px-6 pt-6 pb-2">
          <div className="flex items-center gap-3 mb-3">
            {iconBox("bg-amber-500/15 text-amber-300", <AlertTriangle size={18} />)}
            <h2 id="del-title" className="text-base font-semibold text-white">
              {user.name} has records
            </h2>
          </div>
          <p className="text-sm text-white/60">Deleting this account would permanently erase:</p>
          <ul className="mt-2 mb-3 space-y-1 text-sm text-white/80 list-disc pl-5">
            {check.history.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
          <p className="text-sm text-white/60">
            If {user.name} has left, <span className="text-white/85">deactivate</span> the account instead: they can no longer sign in, and
            their records stay for payroll and reports.
          </p>
        </div>
        <Footer>
          <button onClick={onClose} className={btnGhost}>
            Cancel
          </button>
          {user.accountStatus !== "DEACTIVATED" && (
            <button onClick={onDeactivateInstead} className={btnPrimary}>
              <Power size={15} />
              Deactivate instead
            </button>
          )}
        </Footer>
      </Modal>
    );
  }

  return (
    <ConfirmDialog
      id="del-title"
      icon={iconBox("bg-rose-500/15 text-rose-300", <Trash2 size={18} />)}
      title={`Delete ${user.name}?`}
      confirm="Delete permanently"
      danger
      onClose={onClose}
      onConfirm={async () => {
        await apiClient.delete(`/api/users/${user.id}`);
        onDeleted();
      }}
    >
      <p>This account has no attendance, leave or payroll records, so nothing else is lost. This cannot be undone.</p>
    </ConfirmDialog>
  );
}

// ─── page ────────────────────────────────────────────────────────────────────

export default function UserManagementPage() {
  const me = useAuthStore((s) => s.user?.userId);
  const iAmSuperAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === "SUPERADMIN");
  // Admins manage everyone except Super Admins (the server enforces this too).
  const locked = (u: User) => u.role === "SUPERADMIN" && !iAmSuperAdmin;
  const openForm = (u: User) => !locked(u) && setDialog({ kind: "form", user: u });
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("current");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [probationFilter, setProbationFilter] = useState<ProbationFilter>("all");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const closeToast = useCallback(() => setToast(null), []);
  // Shown after a deactivation: a way back, and where to find the person.
  const [undo, setUndo] = useState<User | null>(null);
  const [undoing, setUndoing] = useState(false);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(t);
  }, [undo]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiClient.get<User[]>("/api/users");
      setUsers(res.data);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, "Could not load users."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Data fetching: state is only set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const done = (message: string, replace?: User, removeId?: number) => {
    if (replace) setUsers((prev) => (prev.some((u) => u.id === replace.id) ? prev.map((u) => (u.id === replace.id ? replace : u)) : [...prev, replace]));
    if (removeId !== undefined) setUsers((prev) => prev.filter((u) => u.id !== removeId));
    setDialog(null);
    setToast({ message, type: "success" });
  };

  const current = users.filter((u) => u.accountStatus !== "DEACTIVATED");
  const stats = {
    total: current.length,
    admins: current.filter((u) => u.role !== "EMPLOYEE").length,
    employees: current.filter((u) => u.role === "EMPLOYEE").length,
    probation: current.filter((u) => u.role === "EMPLOYEE" && u.probationStatus === "ON_PROBATION").length,
    deactivated: users.length - current.length,
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => (statusFilter === "all" ? true : statusFilter === "current" ? u.accountStatus !== "DEACTIVATED" : u.accountStatus === "DEACTIVATED"))
      .filter((u) => (roleFilter === "all" ? true : roleFilter === "ADMIN" ? u.role !== "EMPLOYEE" : u.role === roleFilter))
      .filter((u) => (probationFilter === "all" ? true : u.role === "EMPLOYEE" && u.probationStatus === probationFilter))
      .filter((u) => !q || [u.name, u.email, u.departmentName, u.positionTitle].some((v) => v?.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users, search, statusFilter, roleFilter, probationFilter]);

  const filtersOn = search || statusFilter !== "current" || roleFilter !== "all" || probationFilter !== "all";
  const resetFilters = () => {
    setSearch("");
    setStatusFilter("current");
    setRoleFilter("all");
    setProbationFilter("all");
  };

  const statCard = (label: string, value: number, tone: string, active: boolean, onClick: () => void) => (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`text-left rounded-2xl border px-4 py-3.5 transition-colors ${
        active ? "border-[#FC0175]/45 bg-[#FC0175]/[0.06]" : "border-[#2A2D45] bg-[#0D0F1E] hover:border-white/20"
      }`}
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-white/40">{label}</p>
      <p className={`text-2xl font-semibold mt-1 ${tone}`}>{value}</p>
    </button>
  );

  const statusBadge = (u: User) => {
    if (u.accountStatus === "DEACTIVATED")
      return <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/5 text-white/50 border border-white/10">Deactivated</span>;
    if (u.accountStatus === "UNVERIFIED")
      return (
        <span title="Signed up but never confirmed their email, so they cannot sign in" className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-300 border border-sky-500/25">
          Not verified
        </span>
      );
    return null;
  };

  const probationCell = (u: User) => {
    if (u.role !== "EMPLOYEE" || !u.probationStatus) return <span className="text-xs text-white/30">{u.role === "EMPLOYEE" ? "Not set" : ""}</span>;
    const hint = probationHint(u);
    const soon = u.probationStatus === "ON_PROBATION" && u.probationEndDate && daysUntil(u.probationEndDate) <= 7;
    return (
      <div className="min-w-0">
        <span className={`inline-block whitespace-nowrap text-[11px] font-semibold px-2 py-0.5 rounded-full ${probationStatusBadgeClass(u.probationStatus)}`}>
          {probationStatusShortLabel(u.probationStatus)}
        </span>
        {hint && <p className={`text-[11px] mt-1 whitespace-nowrap ${soon ? "text-amber-300" : "text-white/40"}`}>{hint}</p>}
      </div>
    );
  };

  const actions = (u: User) => {
    if (locked(u)) return <p className="text-right text-[11px] text-white/30">Super Admin only</p>;
    const self = u.id === me;
    const btn = "p-2 rounded-lg text-white/40 transition-colors disabled:opacity-25 disabled:pointer-events-none";
    return (
      <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => setDialog({ kind: "form", user: u })} title="Edit" aria-label={`Edit ${u.name}`} className={`${btn} hover:text-white hover:bg-white/5`}>
          <Pencil size={15} />
        </button>
        <button
          onClick={() => setDialog({ kind: "password", user: u })}
          disabled={self || u.accountStatus === "DEACTIVATED"}
          title={self ? "Change your own password in Settings" : "Reset password"}
          aria-label={`Reset password for ${u.name}`}
          className={`${btn} hover:text-amber-300 hover:bg-amber-500/10`}
        >
          <KeyRound size={15} />
        </button>
        {u.accountStatus === "ACTIVE" ? (
          <button
            onClick={() => setDialog({ kind: "deactivate", user: u })}
            disabled={self}
            title={self ? "You cannot deactivate yourself" : "Deactivate (they can no longer sign in)"}
            aria-label={`Deactivate ${u.name}`}
            className={`${btn} hover:text-orange-300 hover:bg-orange-500/10`}
          >
            <Power size={15} />
          </button>
        ) : (
          <button
            onClick={() => setDialog({ kind: "activate", user: u })}
            title={u.accountStatus === "DEACTIVATED" ? "Reactivate" : "Activate account"}
            aria-label={`Activate ${u.name}`}
            className={`${btn} hover:text-emerald-300 hover:bg-emerald-500/10`}
          >
            <UserCheck size={15} />
          </button>
        )}
        <button
          onClick={() => setDialog({ kind: "delete", user: u })}
          disabled={self}
          title={self ? "You cannot delete yourself" : "Delete"}
          aria-label={`Delete ${u.name}`}
          className={`${btn} hover:text-rose-300 hover:bg-rose-500/10`}
        >
          <Trash2 size={15} />
        </button>
      </div>
    );
  };

  const person = (u: User) => (
    <div className="flex items-center gap-3 min-w-0">
      <div className={`w-9 h-9 shrink-0 rounded-full border flex items-center justify-center text-xs font-semibold ${AVATAR_STYLE[u.role]} ${u.accountStatus === "DEACTIVATED" ? "opacity-50" : ""}`}>
        {initials(u.name)}
      </div>
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-white/90 font-medium">
          <span className="truncate">{u.name}</span>
          {u.id === me && <span className="shrink-0 text-[10px] font-semibold text-white/40">(you)</span>}
        </p>
        <p className="text-xs text-white/40 truncate">{u.email}</p>
      </div>
    </div>
  );

  const team = (u: User) =>
    u.departmentName || u.positionTitle ? (
      <div className="min-w-0 text-xs">
        <p className="text-white/75 truncate">{u.positionTitle ?? "No position"}</p>
        <p className="text-white/40 truncate">{u.departmentName ?? "No department"}</p>
      </div>
    ) : (
      <span className="text-xs text-white/25">{u.role === "EMPLOYEE" ? "No profile yet" : ""}</span>
    );

  const select = "bg-[#0F1120] border border-[#2A2D45] rounded-xl px-3 py-2.5 text-sm text-white/80 [color-scheme:dark] focus:outline-none focus:border-[#FC0175]";

  return (
    <div className="min-h-screen bg-[#070918] text-[#E2E4F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* header */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white">User Management</h1>
            <p className="text-sm text-[#8B8FA8] mt-1">Accounts, roles and sign-in access</p>
          </div>
          <button
            onClick={() => setDialog({ kind: "form", user: null })}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-medium shadow-lg shadow-[#FC0175]/20 transition-colors w-full sm:w-auto"
          >
            <Plus size={16} />
            Add user
          </button>
        </div>

        {/* stats double as quick filters */}
        <div className={`grid grid-cols-2 ${stats.deactivated ? "lg:grid-cols-5" : "lg:grid-cols-4"} gap-3 mb-5`}>
          {statCard("Active users", stats.total, "text-white", statusFilter === "current" && roleFilter === "all" && probationFilter === "all", () => {
            setStatusFilter("current");
            setRoleFilter("all");
            setProbationFilter("all");
          })}
          {statCard("Admins", stats.admins, "text-amber-300", roleFilter === "ADMIN", () => {
            setStatusFilter("current");
            setRoleFilter("ADMIN");
            setProbationFilter("all");
          })}
          {statCard("Employees", stats.employees, "text-emerald-300", roleFilter === "EMPLOYEE" && probationFilter === "all", () => {
            setStatusFilter("current");
            setRoleFilter("EMPLOYEE");
            setProbationFilter("all");
          })}
          {statCard("On probation", stats.probation, "text-amber-200", probationFilter === "ON_PROBATION", () => {
            setStatusFilter("current");
            setRoleFilter("all");
            setProbationFilter("ON_PROBATION");
          })}
          {stats.deactivated > 0 &&
            statCard("Deactivated", stats.deactivated, "text-white/50", statusFilter === "DEACTIVATED", () => {
              setStatusFilter("DEACTIVATED");
              setRoleFilter("all");
              setProbationFilter("all");
            })}
        </div>

        {/* filters */}
        <div className="flex flex-col lg:flex-row gap-3 mb-4">
          <div className="relative flex-1 lg:max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
            <input
              type="search"
              aria-label="Search users"
              placeholder="Search name, email, department or position"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${inputClass} pl-9`}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 lg:flex">
            <select aria-label="Role" className={select} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}>
              <option value="all">All roles</option>
              <option value="ADMIN">Admins</option>
              <option value="EMPLOYEE">Employees</option>
            </select>
            <select aria-label="Probation" className={select} value={probationFilter} onChange={(e) => setProbationFilter(e.target.value as ProbationFilter)}>
              <option value="all">Any probation</option>
              <option value="ON_PROBATION">On probation</option>
              <option value="COMPLETED">Awaiting confirmation</option>
              <option value="CONFIRMED">Permanent</option>
            </select>
            <select aria-label="Account status" className={select} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
              <option value="current">Active accounts</option>
              <option value="DEACTIVATED">Deactivated</option>
              <option value="all">All accounts</option>
            </select>
          </div>
          {filtersOn && (
            <button onClick={resetFilters} className="text-sm text-[#FC0175] hover:underline lg:ml-auto self-start lg:self-center">
              Clear filters
            </button>
          )}
        </div>

        {/* content */}
        {loadError ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] px-6 py-12 text-center">
            <p className="text-sm text-rose-300 mb-4">{loadError}</p>
            <button onClick={() => void load()} className="px-4 py-2 rounded-xl text-sm bg-white/10 hover:bg-white/15 text-white">
              Try again
            </button>
          </div>
        ) : loading ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] divide-y divide-[#2A2D45]" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                <div className="w-9 h-9 rounded-full bg-white/[0.06]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-40 rounded bg-white/[0.08]" />
                  <div className="h-2.5 w-56 rounded bg-white/[0.05]" />
                </div>
                <div className="hidden md:block h-3 w-24 rounded bg-white/[0.05]" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] px-6 py-14 text-center">
            <p className="text-white/80 font-medium">No users match</p>
            {filtersOn && (
              <button onClick={resetFilters} className="text-sm text-[#FC0175] hover:underline mt-1">
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* desktop table */}
            <div className="hidden lg:block rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] overflow-hidden">
              <table className="w-full text-sm table-fixed">
                <thead>
                  <tr className="border-b border-[#2A2D45] text-left text-[11px] font-semibold uppercase tracking-wider text-white/35">
                    <th className="px-5 py-3.5 w-[30%]">Person</th>
                    <th className="px-4 py-3.5 w-[12%]">Role</th>
                    <th className="px-4 py-3.5 w-[18%]">Position</th>
                    <th className="px-4 py-3.5 w-[16%]">Probation</th>
                    <th className="px-4 py-3.5 w-[11%]">Last active</th>
                    <th className="px-4 py-3.5 w-[13%]">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2A2D45]">
                  {filtered.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => openForm(u)}
                      className={`${locked(u) ? "" : "cursor-pointer"} hover:bg-white/[0.025] transition-colors ${u.accountStatus === "DEACTIVATED" ? "opacity-60" : ""}`}
                    >
                      <td className="px-5 py-3">{person(u)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${ROLE_STYLE[u.role]}`}>{ROLE_LABEL[u.role]}</span>
                          {statusBadge(u)}
                        </div>
                      </td>
                      <td className="px-4 py-3">{team(u)}</td>
                      <td className="px-4 py-3">{probationCell(u)}</td>
                      <td className={`px-4 py-3 text-xs ${u.lastSeenMinutesAgo !== null && u.lastSeenMinutesAgo !== undefined && u.lastSeenMinutesAgo < 3 ? "text-emerald-300" : "text-white/45"}`}>
                        {lastSeen(u.lastSeenMinutesAgo)}
                      </td>
                      <td className="px-4 py-3">{actions(u)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* phone and tablet cards */}
            <ul className="lg:hidden space-y-3" aria-label="Users">
              {filtered.map((u) => (
                <li
                  key={u.id}
                  onClick={() => openForm(u)}
                  className={`rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] p-4 ${locked(u) ? "" : "cursor-pointer"} ${u.accountStatus === "DEACTIVATED" ? "opacity-60" : ""}`}
                >
                  {person(u)}
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${ROLE_STYLE[u.role]}`}>{ROLE_LABEL[u.role]}</span>
                    {statusBadge(u)}
                    {u.role === "EMPLOYEE" && u.probationStatus && (
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${probationStatusBadgeClass(u.probationStatus)}`}>
                        {probationStatusShortLabel(u.probationStatus)}
                        {probationHint(u) ? ` · ${probationHint(u)}` : ""}
                      </span>
                    )}
                  </div>
                  <div className="flex items-end justify-between gap-3 mt-3">
                    <div className="min-w-0 text-xs text-white/45">
                      <p className="truncate">{[u.positionTitle, u.departmentName].filter(Boolean).join(" · ") || "No position yet"}</p>
                      <p>{lastSeen(u.lastSeenMinutesAgo)}</p>
                    </div>
                    {actions(u)}
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-xs text-white/30 mt-3 px-1">
              Showing {filtered.length} of {users.length} accounts · click a person to see details and edit
            </p>
          </>
        )}
      </div>

      {dialog?.kind === "form" && (
        <UserForm
          user={dialog.user}
          isSelf={dialog.user?.id === me}
          canGrantSuperAdmin={iAmSuperAdmin}
          onClose={close}
          onSaved={(u, created) => done(created ? `${u.name} added. Share the temporary password with them.` : `${u.name} saved`, u)}
        />
      )}
      {dialog?.kind === "password" && <PasswordDialog user={dialog.user} onClose={close} onDone={(m) => done(m)} />}
      {dialog?.kind === "deactivate" && (
        <ConfirmDialog
          id="deactivate-title"
          icon={iconBox("bg-orange-500/15 text-orange-300", <Power size={18} />)}
          title={`Deactivate ${dialog.user.name}?`}
          confirm="Deactivate"
          danger
          onClose={close}
          onConfirm={async () => {
            const res = await apiClient.post<User>(`/api/users/${dialog.user.id}/deactivate`);
            setUsers((prev) => prev.map((u) => (u.id === res.data.id ? res.data : u)));
            setDialog(null);
            setToast(null);
            setUndo(res.data);
          }}
        >
          <p>They are signed out right away and can no longer sign in. They stop appearing in attendance, absences and new payroll runs.</p>
          <p>Their attendance, leave and payroll history is kept. You can reactivate the account at any time.</p>
        </ConfirmDialog>
      )}
      {dialog?.kind === "activate" && (
        <ConfirmDialog
          id="activate-title"
          icon={iconBox("bg-emerald-500/15 text-emerald-300", <UserCheck size={18} />)}
          title={dialog.user.accountStatus === "DEACTIVATED" ? `Reactivate ${dialog.user.name}?` : `Activate ${dialog.user.name}?`}
          confirm={dialog.user.accountStatus === "DEACTIVATED" ? "Reactivate" : "Activate"}
          onClose={close}
          onConfirm={async () => {
            const res = await apiClient.post<User>(`/api/users/${dialog.user.id}/activate`);
            done(`${dialog.user.name} can sign in now`, res.data);
          }}
        >
          {dialog.user.accountStatus === "DEACTIVATED" ? (
            <p>They will be able to sign in again with their existing password.</p>
          ) : (
            <p>This account never confirmed its email. Activate it only if you know {dialog.user.email} belongs to this person.</p>
          )}
        </ConfirmDialog>
      )}
      {dialog?.kind === "delete" && (
        <DeleteDialog
          user={dialog.user}
          onClose={close}
          onDeleted={() => done(`${dialog.user.name} deleted`, undefined, dialog.user.id)}
          onDeactivateInstead={() => setDialog({ kind: "deactivate", user: dialog.user })}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={closeToast} />}

      {undo && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-[#2A2D45] bg-[#13152A] shadow-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3"
        >
          <p className="flex-1 text-sm text-white/85">
            <span className="font-medium">{undo.name}</span> is deactivated. They are now listed under <span className="text-white">Deactivated</span>.
          </p>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => {
                setStatusFilter("DEACTIVATED");
                setRoleFilter("all");
                setProbationFilter("all");
                setSearch("");
                setUndo(null);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-white/70 border border-[#2A2D45] hover:text-white hover:bg-white/5"
            >
              Show
            </button>
            <button
              disabled={undoing}
              onClick={async () => {
                setUndoing(true);
                try {
                  const res = await apiClient.post<User>(`/api/users/${undo.id}/activate`);
                  setUsers((prev) => prev.map((u) => (u.id === res.data.id ? res.data : u)));
                  setUndo(null);
                  setToast({ message: `${res.data.name} is active again`, type: "success" });
                } catch (err) {
                  setToast({ message: getApiErrorMessage(err, "Could not undo. Find them under Deactivated."), type: "error" });
                } finally {
                  setUndoing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#FC0175] hover:bg-[#d40068] text-white disabled:opacity-50"
            >
              {undoing && <Loader2 size={12} className="animate-spin" />}
              Undo
            </button>
            <button onClick={() => setUndo(null)} aria-label="Dismiss" className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5">
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
