"use client";

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, CheckCircle2, AlertCircle } from "lucide-react";
import { loginUser, registerUser } from "@/services/authService";
import { useAuthStore } from "@/store/authStore";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import {
  getPasswordStrength,
  strengthBarColor,
  strengthTextColor,
} from "@/lib/passwordStrength";
import { BRAND_LOGO_PATH } from "@/lib/branding";
import AuthProductPreview from "./AuthProductPreview";
import OfficeWifiNotice, { isOfficeWifiError } from "./OfficeWifiNotice";
import styles from "./AuthCard.module.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

interface AuthSplitCardProps {
  initialMode?: "login" | "register";
}

function PasswordField({
  id,
  value,
  placeholder,
  autoComplete,
  onChange,
}: {
  id: string;
  value: string;
  placeholder: string;
  autoComplete: string;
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

export default function AuthSplitCard({ initialMode = "login" }: AuthSplitCardProps) {
  const router = useRouter();
  const { setToken, getRedirectPath } = useAuthStore();

  const [isRegisterMode, setIsRegisterMode] = useState(initialMode === "register");

  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [registerForm, setRegisterForm] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null);
  const [registerLoading, setRegisterLoading] = useState(false);

  const passwordStrength = useMemo(
    () => getPasswordStrength(registerForm.password),
    [registerForm.password]
  );

  const toggleMode = (targetRegister: boolean) => {
    setIsRegisterMode(targetRegister);
    setLoginError(null);
    setRegisterError(null);
    setRegisterSuccess(null);
    router.replace(targetRegister ? "/auth/register" : "/auth/login");
  };

  const updateLogin = (field: keyof typeof loginForm) => (e: ChangeEvent<HTMLInputElement>) => {
    setLoginForm((form) => ({ ...form, [field]: e.target.value }));
    setLoginError(null);
  };

  const updateRegister = (field: keyof typeof registerForm) => (e: ChangeEvent<HTMLInputElement>) => {
    setRegisterForm((form) => ({ ...form, [field]: e.target.value }));
    setRegisterError(null);
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);

    try {
      const session = await loginUser({
        email: loginForm.email,
        password: loginForm.password,
      });

      setToken(session.token, {
        userId: session.userId,
        email: session.email,
        name: session.name,
        role: session.role,
      });

      // Clears the login cookie older versions stored. Nothing reads it.
      document.cookie = "hrm-token=; path=/; max-age=0";
      router.push(getRedirectPath());
    } catch (err: unknown) {
      setLoginError(getApiErrorMessage(err, "Invalid email or password. Please try again."));
    } finally {
      setLoginLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setRegisterError(null);
    setRegisterSuccess(null);

    if (registerForm.password !== registerForm.confirmPassword) {
      setRegisterError("Passwords do not match.");
      return;
    }

    if (registerForm.password.length < 8) {
      setRegisterError("Password must be at least 8 characters long.");
      return;
    }

    setRegisterLoading(true);

    try {
      const message = await registerUser({
        name: registerForm.fullName,
        email: registerForm.email,
        password: registerForm.password,
      });

      setRegisterSuccess(message || "Registration successful! Please verify your email.");
      setTimeout(() => {
        router.push(`/auth/verify-email?email=${encodeURIComponent(registerForm.email)}`);
      }, 1600);
    } catch (err: unknown) {
      setRegisterError(getApiErrorMessage(err, "Registration failed. Please try again."));
    } finally {
      setRegisterLoading(false);
    }
  };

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

        <div className={styles.formBody}>
          {isRegisterMode ? (
            <>
              <h1 className={styles.title}>Create your account</h1>
              <p className={styles.lede}>Join your team on JCAT HRM.</p>

              <form onSubmit={handleRegisterSubmit}>
                <div className={styles.field}>
                  <label className={`${styles.label} ${styles.labelRow}`} htmlFor="register-name">
                    Full name
                  </label>
                  <input
                    id="register-name"
                    className={styles.input}
                    type="text"
                    required
                    placeholder="Your full name"
                    autoComplete="name"
                    value={registerForm.fullName}
                    onChange={updateRegister("fullName")}
                  />
                </div>

                <div className={styles.field}>
                  <label className={`${styles.label} ${styles.labelRow}`} htmlFor="register-email">
                    Work email
                  </label>
                  <input
                    id="register-email"
                    className={styles.input}
                    type="email"
                    required
                    placeholder="name@company.com"
                    autoComplete="email"
                    value={registerForm.email}
                    onChange={updateRegister("email")}
                  />
                </div>

                <div className={styles.field}>
                  <label className={`${styles.label} ${styles.labelRow}`} htmlFor="register-password">
                    Password
                  </label>
                  <PasswordField
                    id="register-password"
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    value={registerForm.password}
                    onChange={updateRegister("password")}
                  />
                  {registerForm.password.length > 0 && (
                    <>
                      <div className={styles.strengthTrack}>
                        <div
                          className={`${styles.strengthBar} ${strengthBarColor(passwordStrength.label)}`}
                          style={{ width: `${passwordStrength.percent}%` }}
                        />
                      </div>
                      <p className={`${styles.strengthText} ${strengthTextColor(passwordStrength.label)}`}>
                        Strength: {passwordStrength.label}
                      </p>
                    </>
                  )}
                </div>

                <div className={styles.field}>
                  <label className={`${styles.label} ${styles.labelRow}`} htmlFor="register-confirm">
                    Confirm password
                  </label>
                  <PasswordField
                    id="register-confirm"
                    placeholder="Repeat your password"
                    autoComplete="new-password"
                    value={registerForm.confirmPassword}
                    onChange={updateRegister("confirmPassword")}
                  />
                </div>

                {registerError && (
                  <div role="alert" className={`${styles.message} ${styles.error}`}>
                    <AlertCircle size={16} className="shrink-0 mt-0.5" />
                    <span>{registerError}</span>
                  </div>
                )}

                {registerSuccess && (
                  <div role="status" className={`${styles.message} ${styles.success}`}>
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                    <span>{registerSuccess}</span>
                  </div>
                )}

                <button type="submit" className={styles.submit} disabled={registerLoading}>
                  {registerLoading ? <span className={styles.spinner} aria-label="Creating account" /> : "Create account"}
                </button>
              </form>

              <p className={styles.swap}>
                Already have an account?{" "}
                <button type="button" className={styles.swapLink} onClick={() => toggleMode(false)}>
                  Sign in
                </button>
              </p>
            </>
          ) : (
            <>
              <h1 className={styles.title}>Sign in to your workspace</h1>
              <p className={styles.lede}>Use your work email and password.</p>

              <form onSubmit={handleLoginSubmit}>
                <div className={styles.field}>
                  <label className={`${styles.label} ${styles.labelRow}`} htmlFor="login-email">
                    Work email
                  </label>
                  <input
                    id="login-email"
                    className={styles.input}
                    type="email"
                    required
                    placeholder="name@company.com"
                    autoComplete="username"
                    value={loginForm.email}
                    onChange={updateLogin("email")}
                  />
                </div>

                <div className={styles.field}>
                  <div className={styles.labelRow}>
                    <label className={styles.label} htmlFor="login-password">
                      Password
                    </label>
                    <Link href="/auth/forgot-password" className={styles.textLink}>
                      Forgot password?
                    </Link>
                  </div>
                  <PasswordField
                    id="login-password"
                    placeholder="Your password"
                    autoComplete="current-password"
                    value={loginForm.password}
                    onChange={updateLogin("password")}
                  />
                </div>

                {loginError && isOfficeWifiError(loginError) && (
                  <div className={styles.noticeSlot}>
                    <OfficeWifiNotice email={loginForm.email} />
                  </div>
                )}

                {loginError && !isOfficeWifiError(loginError) && (
                  <div role="alert" className={`${styles.message} ${styles.error}`}>
                    <AlertCircle size={16} className="shrink-0 mt-0.5" />
                    <span>{loginError}</span>
                  </div>
                )}

                <button type="submit" className={styles.submit} disabled={loginLoading}>
                  {loginLoading ? <span className={styles.spinner} aria-label="Signing in" /> : "Sign in"}
                </button>
              </form>

              <p className={styles.swap}>
                New to the team?{" "}
                <button type="button" className={styles.swapLink} onClick={() => toggleMode(true)}>
                  Create your account
                </button>
              </p>
            </>
          )}
        </div>

        <footer className={styles.foot}>
          <OfficeNetworkStatus />
          <span>© {new Date().getFullYear()} JCAT Solutions</span>
        </footer>
      </main>

      <AuthProductPreview />
    </div>
  );
}
