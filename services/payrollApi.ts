import apiClient from "@/lib/apiClient";

export interface PayrollDTO {
  id: number;
  userId: number;
  userName?: string;
  /** Company employee ID from the employee profile */
  employeeCode?: string | null;
  salary: number;
  bonuses: number;
  deductions: number;
  netSalary: number;
  month?: string;
  status?: string;
  basicSalary?: number;
  dailySalary?: number;
  workingDays?: number;
  presentDays?: number;
  lateDays?: number;
  paidLeaveDays?: number;
  unpaidLeaveDays?: number;
  absentDays?: number;
  /** Paid public holidays on weekdays (not part of working days) */
  holidayDays?: number;
  totalAllowances?: number;
  totalBonuses?: number;
  totalDeductions?: number;
  lateDeduction?: number;
  /** Late minutes after the grace period, whole month. Empty = payroll made under the old per-late rule */
  lateMinutes?: number | null;
  /** Latest check-in of the month, minutes after shift start */
  latestLateMinutes?: number | null;
  /** Daily rate divided by shift minutes */
  lateMinuteRate?: number | null;
  punctualityBonus?: number | null;
  punctualityNote?: string | null;
  fbrTaxDeduction?: number;
  taxDeduction?: number;
  unpaidLeaveDeduction?: number;
  absentDeduction?: number;
  /** What the tax rules would charge; shown next to an HR override */
  autoFbrTax?: number;
  /** HR-set FBR tax; null/undefined means automatic */
  fbrTaxOverride?: number | null;
  /** In words: the fixed basic salary the automatic tax is worked out on */
  taxBasis?: string;
  /** A draft worked out with older rules; "Recalculate drafts" fixes it */
  outdated?: boolean;
  manualDeduction?: number;
  deductionNote?: string | null;
  grossSalary?: number;
  generatedBy?: number;
  generatedAt?: string;
  approvedBy?: number;
  approvedAt?: string;
  paidAt?: string;
}

export interface CreatePayrollPayload {
  userId: number;
  salary: number;
  bonuses: number;
  deductions: number;
  month?: string;
  status?: string;
}

export interface UpdatePayrollPayload {
  totalBonuses?: number;
  totalAllowances?: number;
  manualDeduction?: number;
  /** Set an HR override for the FBR tax amount */
  fbrTaxOverride?: number;
  /** true clears the override and returns to the automatic FBR tax */
  useAutoFbrTax?: boolean;
  presentDays?: number;
  absentDays?: number;
  unpaidLeaveDays?: number;
  paidLeaveDays?: number;
  lateDays?: number;
  lateMinutes?: number;
  deductionNote?: string;
  status?: string;
}

export interface PayrollPeriodDTO {
  id: number;
  month: string;
  year: number;
  company?: string;
  department?: string;
  locked: boolean;
  lockedBy?: number;
  lockedByName?: string;
  lockedAt?: string;
  unlockedBy?: number;
  unlockedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** Payload for creating a new period — server assigns id, lock fields, timestamps */
export type CreatePayrollPeriodPayload = Omit<
  PayrollPeriodDTO,
  "id" | "lockedBy" | "lockedByName" | "lockedAt" | "unlockedBy" | "unlockedAt" | "createdAt" | "updatedAt"
>;

export interface PayrollPolicyDTO {
  id: number;
  lateDeductionRule?: string;
  unpaidLeaveDeductionRule?: string;
  absentDeductionRule?: string;
  incomeTaxRule?: string;
  /** Monthly punctuality bonus; 0 or empty = off */
  punctualityBonusAmount?: number | null;
  /** A check-in later than this many minutes after shift start cancels the bonus */
  bonusLateLimitMinutes?: number | null;
  /** Lates after the grace period allowed per month before the bonus is lost (null = 1). */
  bonusAllowedLates?: number | null;
  isActive: boolean;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** Payload for creating a new policy — server assigns id/createdAt/updatedAt */
export type CreatePayrollPolicyPayload = Omit<
  PayrollPolicyDTO,
  "id" | "createdAt" | "updatedAt"
>;

export interface BulkPayrollResult {
  success: boolean;
  message: string;
  generatedCount: number;
  skippedCount: number;
  failedCount: number;
  details?: string;
}

/** Spring Data `Page<PayrollDTO>` JSON (camelCase) or a plain array from older APIs */
export interface PayrollPageResponse {
  content: PayrollDTO[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  first?: boolean;
  last?: boolean;
}

export function parsePayrollPageResponse(data: unknown): PayrollPageResponse {
  if (Array.isArray(data)) {
    const content = data as PayrollDTO[];
    const totalElements = content.length;
    const size = content.length || 10;
    const totalPages = Math.max(1, Math.ceil(totalElements / size));
    return {
      content,
      totalElements,
      totalPages,
      number: 0,
      size,
      first: true,
      last: true,
    };
  }

  const o = data as Record<string, unknown>;

  // Spring Boot 3.x / 4.x serializes Page metadata inside a nested `page` object:
  // { content: [...], page: { size, number, totalElements, totalPages } }
  // Spring Boot 2.x / legacy puts them at root level.
  // We check both so this works with either version.
  const pageObj =
    o.page && typeof o.page === "object"
      ? (o.page as Record<string, unknown>)
      : o;

  const content = (Array.isArray(o.content) ? o.content : []) as PayrollDTO[];
  const totalElements = Number(pageObj.totalElements ?? content.length);
  const size = Number(pageObj.size ?? (content.length || 10));
  const number = Number(pageObj.number ?? 0);
  const totalPages = Math.max(
    1,
    Number(pageObj.totalPages ?? Math.ceil(totalElements / Math.max(1, size)))
  );
  return {
    content,
    totalElements,
    totalPages,
    number,
    size,
    first: typeof pageObj.first === "boolean" ? pageObj.first : number === 0,
    last:
      typeof pageObj.last === "boolean"
        ? pageObj.last
        : number >= totalPages - 1,
  };
}


export const payrollApi = {
  /**
   * Paginated list — calls GET /api/payroll?page=N&size=N&search=...
   * Backend always returns a Spring Page<PayRollDto> JSON object.
   */
  getPage: async (params: {
    page: number;
    size: number;
    search?: string;
  }): Promise<PayrollPageResponse> => {
    const res = await apiClient.get<unknown>("/api/payroll", {
      params: {
        page: params.page,
        size: params.size,
        ...(params.search ? { search: params.search } : {}),
      },
    });
    return parsePayrollPageResponse(res.data);
  },

  /** Total payroll rows (uses page size 1 to read `totalElements` when backend is paginated). */
  getTotalCount: async (): Promise<number> => {
    try {
      const res = await apiClient.get<unknown>("/api/payroll", {
        params: { page: 0, size: 1, sort: "id,desc" },
      });
      const parsed = parsePayrollPageResponse(res.data);
      if (Array.isArray(res.data)) return parsed.content.length;
      return parsed.totalElements;
    } catch {
      return 0;
    }
  },

  /** @deprecated Prefer getPage — kept for callers that expect a full list (loads first page only if API is paginated). */
  getAll: async (): Promise<PayrollDTO[]> => {
    const res = await apiClient.get<unknown>("/api/payroll");
    return parsePayrollPageResponse(res.data).content;
  },

  /**
   * Employee payslips — optional `page` / `size` when backend paginates
   * `GET /api/payroll/user/{userId}?page=&size=&sort=`
   */
  getByUserId: async (
    userId: number,
    opts?: { page?: number; size?: number }
  ): Promise<PayrollDTO[]> => {
    const page = opts?.page ?? 0;
    const size = opts?.size ?? 200;
    const res = await apiClient.get<unknown>(`/api/payroll/user/${userId}`, {
      params: { page, size, sort: "id,desc" },
    });
    return parsePayrollPageResponse(res.data).content;
  },

  getByUserIdPage: async (
    userId: number,
    params: { page: number; size: number }
  ): Promise<PayrollPageResponse> => {
    const res = await apiClient.get<unknown>(`/api/payroll/user/${userId}`, {
      params: { page: params.page, size: params.size, sort: "id,desc" },
    });
    return parsePayrollPageResponse(res.data);
  },

  create: async (payload: CreatePayrollPayload): Promise<PayrollDTO> => {
    const res = await apiClient.post<PayrollDTO>("/api/payroll", payload);
    return res.data;
  },

  update: async (id: number, payload: UpdatePayrollPayload): Promise<PayrollDTO> => {
    const res = await apiClient.put<PayrollDTO>(`/api/payroll/${id}`, payload);
    return res.data;
  },

  deleteBulk: async (ids: number[]): Promise<void> => {
    await apiClient.delete("/api/payroll/bulk", { data: ids });
  },

  approveBulk: async (ids: number[], approvedBy: number): Promise<PayrollDTO[]> => {
    const res = await apiClient.put<PayrollDTO[]>("/api/payroll/bulk-approve", ids, {
      params: { approvedBy },
    });
    return res.data;
  },

  payBulk: async (ids: number[]): Promise<PayrollDTO[]> => {
    try {
      const res = await apiClient.put<PayrollDTO[]>("/api/payroll/bulk-pay", ids);
      return res.data;
    } catch {
      // Fallback if endpoint is unavailable: process each item individually
      const results: PayrollDTO[] = [];
      for (const id of ids) {
        try {
          const paid = await payrollApi.markAsPaid(id);
          results.push(paid);
        } catch (e) {
          console.error(`Failed to mark payroll ${id} as paid`, e);
        }
      }
      return results;
    }
  },

  delete: async (id: number): Promise<string> => {
    const res = await apiClient.delete<string>(`/api/payroll/${id}`);
    return typeof res.data === "string" ? res.data : "";
  },

  tryDownloadPdf: async (id: number): Promise<boolean> => {
    try {
      const res = await apiClient.get(`/api/payroll/${id}/pdf`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payslip-${id}.pdf`;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      return true;
    } catch {
      return false;
    }
  },

  // ─── Payroll Period Management ────────────────────────────────────────────────

  createPayrollPeriod: async (payload: CreatePayrollPeriodPayload): Promise<PayrollPeriodDTO> => {
    const res = await apiClient.post<PayrollPeriodDTO>("/api/payroll/periods", payload);
    return res.data;
  },

  getAllPayrollPeriods: async (): Promise<PayrollPeriodDTO[]> => {
    const res = await apiClient.get<PayrollPeriodDTO[]>("/api/payroll/periods");
    return res.data;
  },

  getPayrollPeriodById: async (id: number): Promise<PayrollPeriodDTO> => {
    const res = await apiClient.get<PayrollPeriodDTO>(`/api/payroll/periods/${id}`);
    return res.data;
  },

  lockPayrollPeriod: async (id: number, userId: number): Promise<PayrollPeriodDTO> => {
    const res = await apiClient.put<PayrollPeriodDTO>(`/api/payroll/periods/${id}/lock`, null, {
      params: { userId },
    });
    return res.data;
  },

  unlockPayrollPeriod: async (id: number, userId: number): Promise<PayrollPeriodDTO> => {
    const res = await apiClient.put<PayrollPeriodDTO>(`/api/payroll/periods/${id}/unlock`, null, {
      params: { userId },
    });
    return res.data;
  },

  isPeriodLocked: async (month: string, year: number, department?: string): Promise<boolean> => {
    const res = await apiClient.get<boolean>("/api/payroll/periods/check", {
      params: { month, year, department },
    });
    return res.data;
  },

  // ─── Payroll Generation ─────────────────────────────────────────────────────

  generatePayroll: async (payrollPeriodId: number, employeeId: number, generatedBy: number): Promise<PayrollDTO> => {
    const res = await apiClient.post<PayrollDTO>("/api/payroll/generate", null, {
      params: { payrollPeriodId, employeeId, generatedBy },
    });
    return res.data;
  },

  generateBulkPayroll: async (payrollPeriodId: number, generatedBy: number): Promise<BulkPayrollResult> => {
    const res = await apiClient.post<BulkPayrollResult>("/api/payroll/generate/bulk", null, {
      params: { payrollPeriodId, generatedBy },
    });
    return res.data;
  },

  approvePayroll: async (id: number, approvedBy: number): Promise<PayrollDTO> => {
    const res = await apiClient.put<PayrollDTO>(`/api/payroll/${id}/approve`, null, {
      params: { approvedBy },
    });
    return res.data;
  },

  markAsPaid: async (id: number): Promise<PayrollDTO> => {
    const res = await apiClient.put<PayrollDTO>(`/api/payroll/${id}/pay`);
    return res.data;
  },

  regeneratePayroll: async (id: number): Promise<PayrollDTO> => {
    const res = await apiClient.put<PayrollDTO>(`/api/payroll/${id}/regenerate`);
    return res.data;
  },

  recalculateDrafts: async (periodId: number): Promise<{ updated: number; unchanged: number; notDraft: number; changes: string[] }> => {
    const res = await apiClient.post(`/api/payroll/period/${periodId}/recalculate-drafts`);
    return res.data;
  },

  getPayrollsByPeriod: async (periodId: number): Promise<PayrollDTO[]> => {
    const res = await apiClient.get<PayrollDTO[]>(`/api/payroll/period/${periodId}`);
    return res.data;
  },

  // ─── Payroll Policy Management ───────────────────────────────────────────────

  createPayrollPolicy: async (payload: CreatePayrollPolicyPayload): Promise<PayrollPolicyDTO> => {
    const res = await apiClient.post<PayrollPolicyDTO>("/api/payroll/policies", payload);
    return res.data;
  },

  getAllPayrollPolicies: async (): Promise<PayrollPolicyDTO[]> => {
    const res = await apiClient.get<PayrollPolicyDTO[]>("/api/payroll/policies");
    return res.data;
  },

  getActivePayrollPolicy: async (): Promise<PayrollPolicyDTO | null> => {
    try {
      const res = await apiClient.get<PayrollPolicyDTO>("/api/payroll/policies/active");
      return res.data;
    } catch {
      return null;
    }
  },

  updatePayrollPolicy: async (id: number, payload: CreatePayrollPolicyPayload): Promise<PayrollPolicyDTO> => {
    const res = await apiClient.put<PayrollPolicyDTO>(`/api/payroll/policies/${id}`, payload);
    return res.data;
  },

  // ─── Payslip Generation ───────────────────────────────────────────────────────

  getPayslipData: async (payrollId: number): Promise<Record<string, unknown>> => {
    const res = await apiClient.get<Record<string, unknown>>(`/api/payslip/${payrollId}/data`);
    return res.data;
  },

  getPayslipHtml: async (payrollId: number): Promise<string> => {
    const res = await apiClient.get<string>(`/api/payslip/${payrollId}/html`);
    return res.data;
  },

  downloadPayslipPdf: async (payrollId: number): Promise<boolean> => {
    try {
      const res = await apiClient.get(`/api/payslip/${payrollId}/pdf`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payslip-${payrollId}.pdf`;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      return true;
    } catch {
      return false;
    }
  },
};

