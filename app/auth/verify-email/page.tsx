"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { resendVerificationOtp, verifyEmail } from "@/services/authService";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import AuthShell, { AuthLoading, AuthMessage } from "../_components/AuthShell";
import styles from "../_components/AuthCard.module.css";

function VerifyEmailForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const emailParam = searchParams.get("email")?.trim() ?? "";

  const [email, setEmail] = useState(emailParam);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);

  const onVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError("Email is required.");
      return;
    }
    if (!otp.trim()) {
      setError("Enter the verification code from your email.");
      return;
    }

    setLoading(true);
    try {
      const msg = await verifyEmail(email.trim(), otp.trim());
      setInfo(msg);
      setTimeout(() => router.push("/auth/login"), 2000);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "Verification failed."));
    } finally {
      setLoading(false);
    }
  };

  const onResend = async () => {
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError("Enter your email to resend the code.");
      return;
    }
    setResendLoading(true);
    try {
      const msg = await resendVerificationOtp(email.trim());
      setInfo(msg);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "Could not resend code."));
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <AuthShell>
      <h1 className={styles.title}>Verify your email</h1>
      <p className={styles.lede}>Enter the 6-digit code we sent to your inbox. You need to do this before you can sign in.</p>

      <form onSubmit={onVerify}>
        <div className={styles.field}>
          <label className={`${styles.label} ${styles.labelRow}`} htmlFor="verify-email">
            Work email
          </label>
          <input
            id="verify-email"
            className={styles.input}
            type="email"
            required
            placeholder="name@company.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label className={styles.label} htmlFor="verify-code">
              Verification code
            </label>
            <button type="button" className={styles.textLink} onClick={onResend} disabled={resendLoading}>
              {resendLoading ? "Sending…" : "Resend code"}
            </button>
          </div>
          <input
            id="verify-code"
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

        {error && <AuthMessage kind="error">{error}</AuthMessage>}
        {info && <AuthMessage kind="success">{info}</AuthMessage>}

        <button type="submit" className={styles.submit} disabled={loading}>
          {loading ? <span className={styles.spinner} aria-label="Verifying" /> : "Verify and continue"}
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

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <VerifyEmailForm />
    </Suspense>
  );
}
