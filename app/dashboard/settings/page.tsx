"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Camera, Check, Eye, EyeOff, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import apiClient from "@/lib/apiClient";
import { Toast } from "@/app/components/Toast";
import { employeeProfileApi } from "@/services/employeeProfileApi";
import { loginUser } from "@/services/authService";
import { mustChangePassword } from "@/lib/mustChangePassword";
import { getAvatarUrl, getUserInitials } from "@/lib/avatarUrl";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { getPasswordStrength, strengthBarColor, strengthTextColor } from "@/lib/passwordStrength";

type ToastState = { message: string; type: "success" | "error" | "info" } | null;

const MIN_PASSWORD_LENGTH = 8;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ROLE_LABELS: Record<string, string> = {
  SUPERADMIN: "Super Admin",
  ADMIN: "Admin",
  EMPLOYEE: "Employee",
};

const INPUT_CLASS =
  "w-full h-11 px-3.5 text-sm rounded-xl bg-white/[0.04] border border-white/[0.1] text-white/90 placeholder:text-white/30 outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition-colors";
const PRIMARY_BUTTON_CLASS =
  "h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors";

function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4 lg:gap-8">
      <div className="flex gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-300">
          {icon}
        </span>
        <div>
          <h2 className="text-[15px] font-semibold text-white/90">{title}</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-white/50">{description}</p>
        </div>
      </div>
      <div className="min-w-0 bg-[#13151e] border border-white/[0.06] rounded-2xl">{children}</div>
    </section>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-white/70">
        {label}
      </label>
      {children}
      {hint}
    </div>
  );
}

function PasswordInput({
  id,
  value,
  autoComplete,
  onChange,
}: {
  id: string;
  value: string;
  autoComplete: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? "text" : "password"}
        required
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${INPUT_CLASS} pr-11`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-lg text-white/40 hover:text-white/80 transition-colors"
      >
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

export default function SettingsPage() {
  const { user, setToken, updateProfileState, updateAvatarState } = useAuthStore();
  const userId = user?.userId;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [profileLoading, setProfileLoading] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  // Read once on load; cleared by loginUser after the new password works.
  const [mustChange, setMustChange] = useState(false);
  useEffect(() => {
    // Reads localStorage, which is only available after mounting.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMustChange(mustChangePassword());
  }, []);

  const [toast, setToast] = useState<ToastState>(null);

  useEffect(() => {
    if (user) {
      setName(user.username || "");
      setEmail(user.email || "");
    }
  }, [user]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // The login response has no photo, so it is read from the profile.
  useEffect(() => {
    if (!userId) return;
    employeeProfileApi
      .getMe()
      .then((me) => {
        if (me?.profilePicture) updateAvatarState(me.profilePicture);
      })
      .catch(() => {});
  }, [userId, updateAvatarState]);

  const avatarUrl = getAvatarUrl(user?.profilePicture);

  const profileChanged =
    name.trim() !== (user?.username ?? "") || email.trim().toLowerCase() !== (user?.email ?? "").toLowerCase();

  const strength = getPasswordStrength(newPassword);
  const passwordTooShort = newPassword.length > 0 && newPassword.length < MIN_PASSWORD_LENGTH;
  const passwordsDiffer = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const passwordReady =
    oldPassword.length > 0 && newPassword.length >= MIN_PASSWORD_LENGTH && newPassword === confirmPassword;

  const handleUpdateProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setToast({ message: "Name and email are required.", type: "error" });
      return;
    }

    setProfileLoading(true);
    try {
      const res = await apiClient.put(`/api/users/${userId}/update-profile`, {
        name: name.trim(),
        email: email.trim(),
      });
      updateProfileState(res.data.name, res.data.email);
      setToast({ message: "Your details have been saved.", type: "success" });
    } catch (err: unknown) {
      setToast({ message: getApiErrorMessage(err, "Could not save your details."), type: "error" });
    } finally {
      setProfileLoading(false);
    }
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type)) {
      setToast({ message: "Please choose a JPG, PNG or WEBP image.", type: "error" });
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setToast({ message: "The image must be 5MB or smaller.", type: "error" });
      return;
    }

    setAvatarUploading(true);
    try {
      const updated = await employeeProfileApi.uploadAvatar(file);
      if (updated.profilePicture) {
        updateAvatarState(updated.profilePicture);
        setToast({ message: "Your photo has been updated.", type: "success" });
      }
    } catch (err: unknown) {
      setToast({ message: getApiErrorMessage(err, "Could not upload your photo."), type: "error" });
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordReady) return;

    setPasswordLoading(true);
    try {
      await apiClient.put(`/api/users/${userId}/change-password`, { oldPassword, newPassword });

      // Changing a password cancels every existing login, so this device signs in again straight away.
      const session = await loginUser({ email: user?.email ?? "", password: newPassword });
      setToken(session.token, {
        userId: session.userId,
        email: session.email,
        name: session.name,
        role: session.role,
        profilePicture: user?.profilePicture,
      });

      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (mustChange) {
        setMustChange(false);
        setToast({ message: "Your new password is set. You can now use JCAT HRM.", type: "success" });
        return;
      }
      setToast({ message: "Password changed. Other devices have been signed out.", type: "success" });
    } catch (err: unknown) {
      setToast({ message: getApiErrorMessage(err, "Could not change your password."), type: "error" });
    } finally {
      setPasswordLoading(false);
    }
  };

  if (!userId) {
    return (
      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-5 py-4 text-sm text-amber-200">
        Session info missing. Please try logging in again.
      </div>
    );
  }

  const roleLabel = ROLE_LABELS[user?.role ?? ""] ?? "User";

  return (
    <div className="max-w-5xl space-y-8">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {mustChange && (
        <div role="alert" className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 text-sm text-amber-100">
          <p className="font-semibold">Choose your own password to continue</p>
          <p className="mt-1 text-amber-100/75">
            HR set a temporary password for your account. Enter it as your current password below, then choose a new one
            that only you know.
          </p>
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white/90">Settings</h1>
        <p className="mt-1 text-sm text-white/50">Manage your personal details and how you sign in.</p>
      </div>

      {/* Account summary */}
      <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.06] bg-[#13151e] p-5 sm:flex-row sm:items-center sm:gap-5">
        <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-full border border-white/10 bg-indigo-500/15">
          {avatarUrl && avatarUrl !== failedAvatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt={`${user?.username ?? "Your"} profile photo`}
              className="h-full w-full object-cover"
              onError={() => setFailedAvatarUrl(avatarUrl)}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-xl font-semibold text-indigo-300">
              {getUserInitials(user?.username)}
            </span>
          )}
          {avatarUploading && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/70">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/25 border-t-white" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-base font-semibold text-white/90">{user?.username}</p>
            <span className="rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300">
              {roleLabel}
            </span>
          </div>
          <p className="mt-0.5 truncate text-sm text-white/50">{user?.email}</p>
        </div>

        <div className="sm:text-right">
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            aria-label="Choose a profile photo"
            onChange={handleAvatarUpload}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={avatarUploading}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.03] px-4 text-sm font-medium text-white/80 transition-colors hover:bg-white/[0.07] disabled:opacity-50"
          >
            <Camera size={16} />
            {avatarUploading ? "Uploading..." : "Change photo"}
          </button>
          <p className="mt-1.5 text-xs text-white/40">JPG, PNG or WEBP, up to 5MB</p>
        </div>
      </div>

      <Section
        icon={<UserRound size={18} />}
        title="Personal information"
        description="Your name appears across the HRM, including on your payslips. Sign-in codes are sent to this email."
      >
        <form onSubmit={handleUpdateProfile}>
          <div className="grid grid-cols-1 gap-5 p-5 sm:p-6 md:grid-cols-2">
            <Field id="settings-name" label="Full name">
              <input
                id="settings-name"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field id="settings-email" label="Email address">
              <input
                id="settings-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-white/[0.06] px-5 py-4 sm:px-6">
            {profileChanged && (
              <button
                type="button"
                onClick={() => {
                  setName(user?.username ?? "");
                  setEmail(user?.email ?? "");
                }}
                className="h-10 px-3 text-sm font-medium text-white/50 transition-colors hover:text-white/80"
              >
                Cancel
              </button>
            )}
            <button type="submit" disabled={profileLoading || !profileChanged} className={PRIMARY_BUTTON_CLASS}>
              {profileLoading ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      </Section>

      <Section
        icon={<KeyRound size={18} />}
        title="Password"
        description="Use at least 8 characters that you don't use anywhere else."
      >
        <form onSubmit={handleChangePassword}>
          <div className="space-y-5 p-5 sm:p-6">
            <div className="md:w-1/2 md:pr-2.5">
              <Field id="settings-current-password" label="Current password">
                <PasswordInput
                  id="settings-current-password"
                  autoComplete="current-password"
                  value={oldPassword}
                  onChange={setOldPassword}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Field
                id="settings-new-password"
                label="New password"
                hint={
                  newPassword.length > 0 && (
                    <div className="mt-2">
                      <div className="h-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${strengthBarColor(strength.label)}`}
                          style={{ width: `${strength.percent}%` }}
                        />
                      </div>
                      <p className={`mt-1.5 text-xs font-medium ${passwordTooShort ? "text-rose-400" : strengthTextColor(strength.label)}`}>
                        {passwordTooShort ? `At least ${MIN_PASSWORD_LENGTH} characters needed` : `Strength: ${strength.label}`}
                      </p>
                    </div>
                  )
                }
              >
                <PasswordInput
                  id="settings-new-password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={setNewPassword}
                />
              </Field>

              <Field
                id="settings-confirm-password"
                label="Confirm new password"
                hint={
                  confirmPassword.length > 0 && (
                    <p className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${passwordsDiffer ? "text-rose-400" : "text-emerald-400"}`}>
                      {!passwordsDiffer && <Check size={14} />}
                      {passwordsDiffer ? "Passwords don't match" : "Passwords match"}
                    </p>
                  )
                }
              >
                <PasswordInput
                  id="settings-confirm-password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                />
              </Field>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-white/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="flex items-center gap-2 text-xs text-white/45">
              <ShieldCheck size={15} className="shrink-0" />
              You stay signed in here. Other devices are signed out.
            </p>
            <button type="submit" disabled={passwordLoading || !passwordReady} className={`${PRIMARY_BUTTON_CLASS} shrink-0`}>
              {passwordLoading ? "Updating..." : "Update password"}
            </button>
          </div>
        </form>
      </Section>
    </div>
  );
}
