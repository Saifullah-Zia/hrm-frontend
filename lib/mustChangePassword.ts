/**
 * Set at sign-in when HR chose the password (new account or a reset by a Super Admin).
 * While set, the dashboard keeps the person on Settings until they pick their own password.
 */
const KEY = "hrm-must-change-password";

export const MUST_CHANGE_PASSWORD_PATH = "/dashboard/settings";

export function mustChangePassword(): boolean {
  try {
    return typeof window !== "undefined" && localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setMustChangePassword(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: nothing to remember */
  }
}
