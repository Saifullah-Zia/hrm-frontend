import axios from "axios";
import { parseUserId } from "@/lib/parseUserId";
import { setMustChangePassword } from "@/lib/mustChangePassword";

const baseURL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

const api = axios.create({
  baseURL,
  timeout: 45000,
  headers: { "Content-Type": "application/json" },
});

interface LoginResponse {
  accessToken: string;
  role?: string;
  name?: string;
  userId?: number;
  email?: string;
  mustChangePassword?: boolean;
}

function persistSession(
  accessToken: string,
  extras: Partial<Pick<LoginResponse, "role" | "name" | "userId" | "email">> & {
    emailFallback?: string;
  }
) {
  localStorage.setItem("token", accessToken);
  localStorage.removeItem("refreshToken");

  const authStoreData = {
    state: {
      token: accessToken,
      user: {
        username: extras.name || extras.emailFallback || "",
        role: extras.role || "EMPLOYEE",
        userId: parseUserId(extras.userId),
        email: extras.email || extras.emailFallback,
        token: accessToken,
      },
      isAuthenticated: true,
    },
    version: 0,
  };
  localStorage.setItem("hrm-auth", JSON.stringify(authStoreData));
}

export type LoginSession = {
  token: string;
  userId?: number;
  role?: string;
  name?: string;
  email?: string;
  /** HR chose this password: the person must pick their own before using the app. */
  mustChangePassword: boolean;
};

export async function loginUser(credentials: {
  email: string;
  password: string;
}): Promise<LoginSession> {
  const cleanEmail = credentials.email.trim().toLowerCase();
  const response = await api.post<LoginResponse>("/api/auth/login", {
    email: cleanEmail,
    password: credentials.password,
  });
  const token = response.data.accessToken;
  const userId = parseUserId(response.data.userId);

  persistSession(token, {
    role: response.data.role,
    name: response.data.name,
    userId,
    email: response.data.email,
    emailFallback: cleanEmail,
  });
  const mustChange = response.data.mustChangePassword === true;
  setMustChangePassword(mustChange);

  return {
    mustChangePassword: mustChange,
    token,
    userId,
    role: response.data.role,
    name: response.data.name,
    email: response.data.email ?? cleanEmail,
  };
}

/** Backend returns a plain text message (no JWT until email is verified). */
export async function registerUser(data: {
  email: string;
  password: string;
  name?: string;
  role?: string;
}): Promise<string> {
  const cleanData = { ...data, email: data.email.trim().toLowerCase() };
  const response = await api.post<string>("/api/auth/register", cleanData, {
    // Spring may respond with text/plain; axios still puts body in data
    transformResponse: [(raw) => {
      if (typeof raw !== "string") return raw;
      const t = raw.trim();
      if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
        try {
          return JSON.parse(t);
        } catch {
          return raw;
        }
      }
      return raw;
    }],
  });

  const body = response.data;
  if (typeof body === "string") return body;
  if (body && typeof body === "object" && "message" in body) {
    return String((body as { message: unknown }).message ?? "");
  }
  return String(body ?? "");
}

export async function verifyEmail(email: string, otp: string): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  const { data } = await api.post<string>("/api/auth/verify-email", new URLSearchParams({ email: cleanEmail, otp }), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    transformResponse: [(raw) => {
      if (typeof raw !== "string") return raw;
      const t = raw.trim();
      if (t.startsWith("{") && t.endsWith("}")) {
        try {
          return JSON.parse(t);
        } catch {
          return raw;
        }
      }
      return raw;
    }],
  });
  return typeof data === "string" ? data : String((data as { message?: string })?.message ?? data);
}

export async function resendVerificationOtp(email: string): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  const { data } = await api.post<string>("/api/auth/resend-otp", null, {
    params: { email: cleanEmail },
    transformResponse: [(raw) => {
      if (typeof raw !== "string") return raw;
      const t = raw.trim();
      if (t.startsWith("{") && t.endsWith("}")) {
        try {
          return JSON.parse(t);
        } catch {
          return raw;
        }
      }
      return raw;
    }],
  });
  return typeof data === "string" ? data : String((data as { message?: string })?.message ?? data);
}

export async function forgotPassword(email: string): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  const { data } = await api.post<string>("/api/auth/forgot-password", null, {
    params: { email: cleanEmail },
    transformResponse: [(raw) => {
      if (typeof raw !== "string") return raw;
      const t = raw.trim();
      if (t.startsWith("{") && t.endsWith("}")) {
        try {
          return JSON.parse(t);
        } catch {
          return raw;
        }
      }
      return raw;
    }],
  });
  return typeof data === "string" ? data : String((data as { message?: string })?.message ?? data);
}

export async function resetPassword(
  email: string,
  otp: string,
  newPassword: string
): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  const { data } = await api.post<string>("/api/auth/reset-password", new URLSearchParams({ email: cleanEmail, otp, newPassword }), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    transformResponse: [(raw) => {
      if (typeof raw !== "string") return raw;
      const t = raw.trim();
      if (t.startsWith("{") && t.endsWith("}")) {
        try {
          return JSON.parse(t);
        } catch {
          return raw;
        }
      }
      return raw;
    }],
  });
  return typeof data === "string" ? data : String((data as { message?: string })?.message ?? data);
}

export async function logoutUser(): Promise<void> {
  localStorage.removeItem("token");
  localStorage.removeItem("refreshToken");
}
