"use client";

import { useEffect, useState, type ChangeEvent, type ReactNode } from "react";
import { Eye, EyeOff, CheckCircle2, AlertCircle } from "lucide-react";
import {
  getPasswordStrength,
  strengthBarColor,
  strengthTextColor,
} from "@/lib/passwordStrength";
import { BRAND_LOGO_PATH } from "@/lib/branding";
import AuthProductPreview from "./AuthProductPreview";
import styles from "./AuthCard.module.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

/** Tells employees up front whether sign-in will work from where they are. Hidden if the check fails. */
function OfficeNetworkStatus() {
  const [onOffice, setOnOffice] = useState<boolean | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_URL}/api/settings/my-ip`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (typeof data?.onOfficeNetwork === "boolean") setOnOffice(data.onOfficeNetwork);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (onOffice === null) return <span />;
  return (
    <span className={styles.net}>
      <span className={`${styles.netDot} ${onOffice ? styles.netDotOn : ""}`} />
      {onOffice ? "On office network" : "Outside office network"}
    </span>
  );
}

/** Shared layout of every sign-in page: form on the left, product preview on the right. */
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <main className={styles.formSide}>
        <div className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND_LOGO_PATH} alt="" className={styles.brandMark} />
          <span className={styles.brandName}>
            JCAT Solutions
            <span className={styles.brandSub}>Human Resources</span>
          </span>
        </div>

        <div className={styles.formBody}>{children}</div>

        <footer className={styles.foot}>
          <OfficeNetworkStatus />
          <span>© {new Date().getFullYear()} JCAT Solutions</span>
        </footer>
      </main>

      <AuthProductPreview />
    </div>
  );
}

export function PasswordField({
  id,
  value,
  placeholder,
  autoComplete,
  minLength,
  onChange,
}: {
  id: string;
  value: string;
  placeholder: string;
  autoComplete: string;
  minLength?: number;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={styles.inputWrap}>
      <input
        id={id}
        className={`${styles.input} ${styles.inputWithToggle}`}
        type={visible ? "text" : "password"}
        required
        minLength={minLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
      />
      <button
        type="button"
        className={styles.toggle}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  if (password.length === 0) return null;
  const strength = getPasswordStrength(password);
  return (
    <>
      <div className={styles.strengthTrack}>
        <div
          className={`${styles.strengthBar} ${strengthBarColor(strength.label)}`}
          style={{ width: `${strength.percent}%` }}
        />
      </div>
      <p className={`${styles.strengthText} ${strengthTextColor(strength.label)}`}>
        Strength: {strength.label}
      </p>
    </>
  );
}

export function AuthMessage({ kind, children }: { kind: "error" | "success"; children: ReactNode }) {
  const isError = kind === "error";
  const Icon = isError ? AlertCircle : CheckCircle2;
  return (
    <div role={isError ? "alert" : "status"} className={`${styles.message} ${isError ? styles.error : styles.success}`}>
      <Icon size={16} className="shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

/** Shown while a page that reads the URL is loading. */
export function AuthLoading() {
  return <div className={styles.page} aria-busy="true" />;
}
