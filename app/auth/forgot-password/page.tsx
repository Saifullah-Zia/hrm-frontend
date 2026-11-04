"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { forgotPassword } from "@/services/authService";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import AuthShell, { AuthMessage } from "../_components/AuthShell";
import styles from "../_components/AuthCard.module.css";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const msg = await forgotPassword(email.trim());
      setSuccess(msg);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "Request failed. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <h1 className={styles.title}>Forgot your password?</h1>
      <p className={styles.lede}>We&apos;ll email you a one-time code to reset it.</p>

      <form onSubmit={onSubmit}>
        <div className={styles.field}>
          <label className={`${styles.label} ${styles.labelRow}`} htmlFor="forgot-email">
            Work email
          </label>
          <input
            id="forgot-email"
            className={styles.input}
            type="email"
            required
            placeholder="name@company.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        {error && <AuthMessage kind="error">{error}</AuthMessage>}
        {success && <AuthMessage kind="success">{success}</AuthMessage>}

        <button type="submit" className={styles.submit} disabled={loading}>
          {loading ? <span className={styles.spinner} aria-label="Sending code" /> : success ? "Send a new code" : "Send reset code"}
        </button>
      </form>

      {success && (
        <button
          type="button"
          className={styles.secondary}
          onClick={() => router.push(`/auth/reset-password?email=${encodeURIComponent(email.trim())}`)}
        >
          I have my code
        </button>
      )}

      <p className={styles.swap}>
        <Link href="/auth/login" className={styles.textLink}>
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}
