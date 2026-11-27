"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { loginUser, registerUser } from "@/services/authService";
import { useAuthStore } from "@/store/authStore";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import AuthShell, { AuthMessage, PasswordField, PasswordStrengthMeter } from "./AuthShell";
import OfficeWifiNotice, { isOfficeWifiError } from "./OfficeWifiNotice";
import styles from "./AuthCard.module.css";

interface AuthSplitCardProps {
  initialMode?: "login" | "register";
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
  const registerInFlight = useRef(false);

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
      router.push(session.mustChangePassword ? "/dashboard/settings" : getRedirectPath());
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

    // A second click before React re-renders the disabled button must not send a second sign-up.
    if (registerInFlight.current) return;
    registerInFlight.current = true;
    setRegisterLoading(true);

    try {
      const message = await registerUser({
        name: registerForm.fullName,
        email: registerForm.email,
        password: registerForm.password,
      });

      // The button stays disabled until the verify page opens: clicking again would send a new code.
      setRegisterSuccess(message || "Registration successful! Please verify your email.");
      setTimeout(() => {
        router.push(`/auth/verify-email?email=${encodeURIComponent(registerForm.email.trim().toLowerCase())}`);
      }, 1600);
    } catch (err: unknown) {
      setRegisterError(getApiErrorMessage(err, "Registration failed. Please try again."));
      registerInFlight.current = false;
      setRegisterLoading(false);
    }
  };

  return (
    <AuthShell>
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
              <PasswordStrengthMeter password={registerForm.password} />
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

            {registerError && <AuthMessage kind="error">{registerError}</AuthMessage>}

            {registerSuccess && <AuthMessage kind="success">{registerSuccess}</AuthMessage>}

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

            {loginError && !isOfficeWifiError(loginError) && <AuthMessage kind="error">{loginError}</AuthMessage>}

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
    </AuthShell>
  );
}
