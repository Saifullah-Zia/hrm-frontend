"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { resetPassword } from "@/services/authService";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import AuthShell, {
  AuthLoading,
  AuthMessage,
  PasswordField,
  PasswordStrengthMeter,
} from "../_components/AuthShell";
import styles from "../_components/AuthCard.module.css";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const emailInitial = searchParams.get("email")?.trim() ?? "";

  const [email, setEmail] = useState(emailInitial);
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const msg = await resetPassword(email.trim(), otp.trim(), newPassword);
      setSuccess(msg);
      setTimeout(() => router.push("/auth/login"), 2000);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "Reset failed."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <h1 className={styles.title}>Set a new password</h1>
      <p className={styles.lede}>Enter the code from your email and choose a new password.</p>

      <form onSubmit={onSubmit}>
        <div className={styles.field}>
          <label className={`${styles.label} ${styles.labelRow}`} htmlFor="reset-email">
            Work email
          </label>
          <input
            id="reset-email"
            className={styles.input}
            type="email"
            required
            placeholder="name@company.com"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className={styles.field}>
          <label className={`${styles.label} ${styles.labelRow}`} htmlFor="reset-code">
            Reset code
          </label>
          <input
            id="reset-code"
            className={`${styles.input} ${styles.codeInput}`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={8}
            required
            placeholder="000000"
            autoComplete="one-time-code"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
          />
        </div>

        <div className={styles.field}>
          <label className={`${styles.label} ${styles.labelRow}`} htmlFor="reset-password">
            New password
          </label>
          <PasswordField
            id="reset-password"
            placeholder="At least 8 characters"
            autoComplete="new-password"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <PasswordStrengthMeter password={newPassword} />
        </div>

        {error && <AuthMessage kind="error">{error}</AuthMessage>}
        {success && <AuthMessage kind="success">{success}</AuthMessage>}

        <button type="submit" className={styles.submit} disabled={loading}>
          {loading ? <span className={styles.spinner} aria-label="Updating password" /> : "Update password"}
        </button>
      </form>

      <p className={styles.swap}>
        <Link href="/auth/login" className={styles.textLink}>
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
