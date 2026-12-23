"use client";
import DeviceStatusBadge from "@/app/components/DeviceStatusBadge";
import DailySummaryButton from "@/app/components/DailySummaryButton";
import BulkTimeFixButton from "@/app/components/BulkTimeFixButton";

import { useEffect, useState, useMemo, useCallback, type ReactNode } from "react";
import { CalendarRange, Download, Lock, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { attendanceApi, AttendanceDTO } from "@/services/attendanceApi";
import apiClient from "@/lib/apiClient";
import { useVisibleInterval } from "@/lib/useVisibleInterval";
import { exportMonthlyAttendanceCsv } from "@/lib/attendanceExport";
import { missingEmployeeIdNote } from "@/lib/employeeId";
import { primaryButton, toolbarButton } from "@/lib/buttonStyles";
import {
  getUsersWithPermissions,
  setWebCheckInAccess,
  setOutsideAccess,
  UserWithPermission,
} from "@/services/userPermissionsApi";
import { Toast } from "@/app/components/Toast";
import { hasRealCheckIn, hasRealCheckOut } from "@/lib/officeHours";

/* ─── types ─────────────────────────────────────────────────────────────────── */

type SystemUser = { id: number; name: string; email: string; role: string; positionTitle?: string | null; employeeCode?: string | null };

interface WeekBucket { label: string; dateRange: string; attended: number; absent: number; total: number; pct: number; }

/* ─── constants ─────────────────────────────────────────────────────────────── */

const STATUS_LABEL: Record<string, string> = {
  PRESENT: "Present",
  LATE: "Late",
  ABSENT: "Absent",
  ON_LEAVE: "On leave",
  UNPAID_LEAVE: "Unpaid leave",
  HOLIDAY: "Holiday",
};

const STATUS_BADGE: Record<string, string> = {
  PRESENT: "bg-emerald-500/10 text-emerald-300",
  LATE: "bg-amber-500/10 text-amber-300",
  ABSENT: "bg-rose-500/10 text-rose-300",
  ON_LEAVE: "bg-sky-500/10 text-sky-300",
  UNPAID_LEAVE: "bg-violet-500/10 text-violet-300",
  HOLIDAY: "bg-white/[0.06] text-white/60",
};

/** Status tabs above the table. "LEAVE" covers paid and unpaid leave. */
const STATUS_TABS = [
  { key: "ALL", label: "All" },
  { key: "PRESENT", label: "Present" },
  { key: "LATE", label: "Late" },
  { key: "ABSENT", label: "Absent" },
  { key: "LEAVE", label: "Leave" },
  { key: "HOLIDAY", label: "Holiday" },
] as const;

const matchesStatus = (status: string, tab: string) =>
  tab === "ALL" || (tab === "LEAVE" ? status === "ON_LEAVE" || status === "UNPAID_LEAVE" : status === tab);

const LEAVE_OPTIONS = [
  { value: "CASUAL", label: "Casual (uses 1 casual day)" },
  { value: "ANNUAL", label: "Annual (uses 1 annual day)" },
  { value: "SICK", label: "Sick (uses 1 sick day)" },
  { value: "EIDULFITAR", label: "Eid ul Fitr (uses 1 Eid ul Fitr day)" },
  { value: "EIDULAZHA", label: "Eid ul Azha (uses 1 Eid ul Azha day)" },
  { value: "UNPAID", label: "Unpaid (no balance used)" },
];

const INPUT =
  "w-full h-9 rounded-md border border-white/10 bg-white/[0.03] px-3 text-sm text-white/90 placeholder:text-white/30 focus:border-white/25 focus:outline-none";
const LABEL = "mb-1.5 block text-xs text-white/50";
const SECONDARY = "inline-flex h-9 items-center justify-center rounded-md border border-white/10 px-4 text-sm text-white/60 hover:bg-white/[0.05] hover:text-white/85 transition-colors";

/* ─── helpers ────────────────────────────────────────────────────────────────── */

/** Backend sends Pakistan wall-clock time without a zone ("2026-07-09T17:03:00"), so read the digits directly. */
const formatTime = (dt: string) => {
  const match = dt?.match(/T(\d{2}):(\d{2})/);
  if (!match) return "";
  let hours = parseInt(match[1], 10);
  const period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${hours}:${match[2]} ${period}`;
};

const formatDate = (d: string) =>
  d ? new Date(d + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";

const formatShortDate = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const monthTitle = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
};

const initialsOf = (name: string) => name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);

/** Monday of the week containing date */
const weekStart = (date: Date): Date => {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  d.setHours(0, 0, 0, 0);
  return d;
};

/* ─── small pieces ───────────────────────────────────────────────────────────── */

function Panel({ title, description, onClose, children }: { title: string; description: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <section className="mb-6 rounded-lg border border-white/[0.08] bg-[#13151c]">
      <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-5 py-4">
        <div>
          <h2 className="text-[15px] font-semibold text-white/90">{title}</h2>
          <p className="mt-1 max-w-2xl text-[13px] text-white/45">{description}</p>
        </div>
        <button onClick={onClose} title="Close" className="rounded p-1 text-white/40 hover:bg-white/[0.06] hover:text-white/80">
          <X size={16} />
        </button>
      </div>
      <div className="px-5 py-5">{children}</div>
    </section>
  );
}

function Switch({ on, onClick, disabled, title, tone }: { on: boolean; onClick: () => void; disabled?: boolean; title: string; tone: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:cursor-wait disabled:opacity-60 ${on ? tone : "bg-white/15"}`}
    >
      <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`} />
    </button>
  );
}

/* ─── component ──────────────────────────────────────────────────────────────── */

const DEFAULT_RANGE_DAYS = 90;

export default function AttendanceOverviewPage() {
  const { user } = useAuthStore();

  const [records, setRecords]           = useState<AttendanceDTO[]>([]);
  const [users, setUsers]               = useState<SystemUser[]>([]);
  const [loading, setLoading]           = useState(true);

  const [page, setPage]                 = useState(0);
  const [pageSize, setPageSize]         = useState(10);

  const [month, setMonth]               = useState(() => new Date().toISOString().slice(0, 7));
  const [search, setSearch]             = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [startDate, setStartDate]       = useState("");
  const [endDate, setEndDate]           = useState("");
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [actionLoading, setActionLoading]     = useState(false);
  const [refreshing, setRefreshing]           = useState(false);
  const [showForm, setShowForm]         = useState(false);
  const [toast, setToast]               = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [exporting, setExporting]       = useState(false);
  const [form, setForm] = useState({
    userId: "",
    date: new Date().toISOString().split("T")[0],
    status: "PRESENT",
    leaveType: "CASUAL",
    checkIn: "",
    checkOut: "",
  });

  // Mark attendance for a date range (backup for the nightly job)
  const [showManualMark, setShowManualMark] = useState(false);
  const [manualRange, setManualRange]       = useState({ startDate: "", endDate: "" });
  const [manualUserIds, setManualUserIds]   = useState<number[]>([]); // empty = all tracked employees
  const [manualLoading, setManualLoading]   = useState(false);

  // Web check-in and remote access
  const [showAccessPanel, setShowAccessPanel]       = useState(false);
  const [permissions, setPermissions]               = useState<UserWithPermission[]>([]);
  const [permLoading, setPermLoading]               = useState(false);
  const [permTogglingId, setPermTogglingId]         = useState<number | null>(null);
  const [permSearch, setPermSearch]                 = useState("");

  const isAdminOrSuperAdmin = () => {
    const role = user?.role?.toUpperCase();
    return role === "ADMIN" || role === "SUPERADMIN";
  };

  const openPanel = (which: "mark" | "form" | "access" | null) => {
    setShowManualMark(which === "mark");
    setShowForm(which === "form");
    setShowAccessPanel(which === "access");
  };

  const loadPermissions = useCallback(async () => {
    setPermLoading(true);
    try {
      const all = await getUsersWithPermissions();
      setPermissions(all.filter(u => u.role?.toUpperCase() !== "ADMIN" && u.role?.toUpperCase() !== "SUPERADMIN"));
    } catch {
      setToast({ message: "Failed to load access permissions", type: "error" });
    } finally {
      setPermLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showAccessPanel) loadPermissions();
  }, [showAccessPanel, loadPermissions]);

  const handleToggleAccess = async (userId: number, currentValue: boolean) => {
    setPermTogglingId(userId);
    try {
      await setWebCheckInAccess(userId, !currentValue);
      setPermissions(prev => prev.map(u => u.id === userId ? { ...u, webCheckInAllowed: !currentValue } : u));
      setToast({ message: `Web check-in ${!currentValue ? "turned on" : "turned off"}.`, type: "success" });
    } catch {
      setToast({ message: "Failed to update access", type: "error" });
    } finally {
      setPermTogglingId(null);
    }
  };

  const handleToggleOutsideAccess = async (userId: number, currentValue: boolean) => {
    setPermTogglingId(userId);
    try {
      await setOutsideAccess(userId, !currentValue);
      setPermissions(prev => prev.map(u => u.id === userId ? { ...u, outsideAccessAllowed: !currentValue } : u));
      setToast({ message: !currentValue ? "Can now open HRM from anywhere." : "Limited to the office Wi-Fi.", type: "success" });
    } catch {
      setToast({ message: "Failed to update remote access permission", type: "error" });
    } finally {
      setPermTogglingId(null);
    }
  };

  /* ── Load only the dates on screen: at least 90 days, wider when an older month or filter is chosen ── */
  const { rangeStart, rangeEnd } = useMemo(() => {
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const today = new Date();
    const [y, m] = month.split("-").map(Number);
    const starts = [iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - DEFAULT_RANGE_DAYS)), `${month}-01`];
    const ends = [iso(today), iso(new Date(y, m, 0))];
    if (startDate) starts.push(startDate);
    if (endDate) ends.push(endDate);
    return { rangeStart: starts.sort()[0], rangeEnd: ends.sort()[ends.length - 1] };
  }, [month, startDate, endDate]);

  const fetchAllAndUsers = useCallback(async () => {
    try {
      const [att, usr] = await Promise.all([
        attendanceApi.getRange(rangeStart, rangeEnd),
        apiClient.get<SystemUser[]>("/api/users").then(r => Array.isArray(r.data) ? r.data : []),
      ]);
      setRecords(att);
      setUsers(usr);
    } catch {
      setToast({ message: "Failed to load attendance", type: "error" });
    }
  }, [rangeStart, rangeEnd]);

  /* ── Background refresh: only the last two days change, so only those are fetched ── */
  const refreshRecentDays = useCallback(async () => {
    try {
      const now = new Date();
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const recent = await attendanceApi.getRange(iso(yesterday), iso(now));
      const recentIds = new Set(recent.map(r => r.id));
      setRecords(prev => [...prev.filter(r => !recentIds.has(r.id)), ...recent]);
    } catch {
      // The next poll tries again.
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAllAndUsers();
    setRefreshing(false);
  }, [fetchAllAndUsers]);

  useEffect(() => {
    setLoading(true);
    fetchAllAndUsers().finally(() => setLoading(false));
  }, [fetchAllAndUsers]);

  /* ── Poll every 60 s so check-outs appear without a page reload ── */
  useVisibleInterval(refreshRecentDays, 60_000);

  useEffect(() => {
    setPage(0);
  }, [search, statusFilter, startDate, endDate]);

  const userMap = useMemo(() => {
    const m = new Map<number, SystemUser>();
    users.forEach(u => m.set(u.id, u));
    return m;
  }, [users]);

  /* ── tracked (non-admin) employees ── */
  const trackedEmployees = useMemo(
    () => users.filter(u => u.role?.toUpperCase() !== "ADMIN" && u.role?.toUpperCase() !== "SUPERADMIN"),
    [users]
  );

  const monthlyRecords = useMemo(() =>
    records.filter(r => (r.date ?? "").startsWith(month)),
  [records, month]);

  const monthlyStats = useMemo(() => {
    const count = (fn: (s: string) => boolean) => monthlyRecords.filter(r => fn(r.status)).length;
    const total   = monthlyRecords.length;
    const present = count(s => s === "PRESENT");
    const late    = count(s => s === "LATE");
    const absent  = count(s => s === "ABSENT");
    const leave   = count(s => s === "ON_LEAVE" || s === "UNPAID_LEAVE");
    const rate    = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { total, present, late, absent, leave, rate };
  }, [monthlyRecords]);

  const weekStats = useMemo(() => {
    const mon = weekStart(new Date());
    const fri = new Date(mon); fri.setDate(mon.getDate() + 4); fri.setHours(23, 59, 59, 999);
    const rows = records.filter(r => {
      const d = new Date(r.date + "T00:00:00");
      return d >= mon && d <= fri;
    });
    const attended = rows.filter(r => r.status === "PRESENT" || r.status === "LATE").length;
    return { attended, total: rows.length };
  }, [records]);

  const weekBuckets = useMemo((): WeekBucket[] => {
    if (!month) return [];
    const [y, m] = month.split("-").map(Number);
    const firstDay = new Date(y, m - 1, 1);
    const lastDay  = new Date(y, m, 0);
    const buckets: WeekBucket[] = [];
    let weekNum = 1, cur = new Date(firstDay);
    while (cur <= lastDay) {
      const wMon = weekStart(cur);
      const wFri = new Date(wMon); wFri.setDate(wMon.getDate() + 4);
      const from = wMon < firstDay ? firstDay : wMon;
      const to   = wFri > lastDay  ? lastDay  : wFri;
      const dateRange = `${from.toLocaleDateString("en-US", { month: "short", day: "numeric" })} to ${to.toLocaleDateString("en-US", { day: "numeric" })}`;
      const rows = monthlyRecords.filter(r => {
        const d = new Date(r.date + "T00:00:00");
        return d >= from && d <= to;
      });
      const attended = rows.filter(r => r.status === "PRESENT" || r.status === "LATE").length;
      const absent   = rows.filter(r => r.status === "ABSENT").length;
      const total    = rows.length;
      const pct      = total ? Math.round((attended / total) * 100) : 0;
      buckets.push({ label: `Week ${weekNum}`, dateRange, attended, absent, total, pct });
      const nextMon = new Date(wMon); nextMon.setDate(wMon.getDate() + 7);
      cur = nextMon; weekNum++;
    }
    return buckets;
  }, [monthlyRecords, month]);

  /* ── table rows: search + dates first, so the status tabs can show counts ── */
  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter(r => {
      if (startDate && (r.date ?? "") < startDate) return false;
      if (endDate && (r.date ?? "") > endDate) return false;
      if (!q) return true;
      const u = userMap.get(Number(r.userId));
      return [u?.name, u?.employeeCode, u?.email].some(v => (v ?? "").toLowerCase().includes(q));
    });
  }, [records, search, startDate, endDate, userMap]);

  const tabCounts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const t of STATUS_TABS) out[t.key] = searched.filter(r => matchesStatus(r.status, t.key)).length;
    return out;
  }, [searched]);

  const filtered = useMemo(() =>
    searched
      .filter(r => matchesStatus(r.status, statusFilter))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || (a.userId ?? 0) - (b.userId ?? 0)),
  [searched, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visibleRecords = useMemo(() => filtered.slice(page * pageSize, (page + 1) * pageSize), [filtered, page, pageSize]);
  const hasFilters = !!(search || statusFilter !== "ALL" || startDate || endDate);
  const clearFilters = () => { setSearch(""); setStatusFilter("ALL"); setStartDate(""); setEndDate(""); };

  const visiblePermissions = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return q ? permissions.filter(u => `${u.name} ${u.email}`.toLowerCase().includes(q)) : permissions;
  }, [permissions, permSearch]);

  /* ── actions ── */

  // Creates a record with exact Pakistan check-in / check-out times (POST /api/attendance).
  const handleCreate = async () => {
    if (!form.userId || !form.date) {
      setToast({ message: "Employee and date are required", type: "error" }); return;
    }
    setActionLoading(true);
    try {
      const payload: Partial<AttendanceDTO> = {
        userId: Number(form.userId), date: form.date, status: form.status,
        leaveType: form.status === "ON_LEAVE" ? form.leaveType : undefined,
        checkIn:  form.checkIn  ? `${form.date}T${form.checkIn}:00`  : undefined,
        checkOut: form.checkOut ? `${form.date}T${form.checkOut}:00` : undefined,
      };
      await attendanceApi.create(payload);
      setToast({ message: "Record saved.", type: "success" });
      setShowForm(false);
      setForm({ userId: "", date: new Date().toISOString().split("T")[0], status: "PRESENT", leaveType: "CASUAL", checkIn: "", checkOut: "" });
      setPage(0);
      await fetchAllAndUsers();
    } catch (err: any) {
      setToast({ message: err.message || "Failed to save record", type: "error" });
    } finally { setActionLoading(false); }
  };

  const handleExportCsv = () => {
    if (monthlyRecords.length === 0) {
      setToast({ message: "No attendance records for the selected month.", type: "error" });
      return;
    }
    setExporting(true);
    try {
      const count = exportMonthlyAttendanceCsv({
        month,
        records: monthlyRecords,
        users: trackedEmployees.map((u) => ({ ...u, designation: u.positionTitle ?? "" })),
      });
      const noId = trackedEmployees.filter((u) => !u.employeeCode).length;
      setToast({ message: `Exported ${count} record(s) for ${monthTitle(month)}.${missingEmployeeIdNote(noId)}`, type: "success" });
    } catch {
      setToast({ message: "Could not export attendance CSV.", type: "error" });
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async (id: number) => {
    setActionLoading(true);
    try {
      await attendanceApi.delete(id);
      setToast({ message: "Record deleted.", type: "success" });
      setDeleteConfirmId(null);
      await fetchAllAndUsers();
    } catch (err: any) {
      setToast({ message: err.message || "Failed to delete", type: "error" });
    } finally { setActionLoading(false); }
  };

  const handleManualMark = async () => {
    if (!manualRange.startDate || !manualRange.endDate) {
      setToast({ message: "Start and end date are required", type: "error" });
      return;
    }
    if (manualRange.endDate < manualRange.startDate) {
      setToast({ message: "End date cannot be before start date", type: "error" });
      return;
    }
    setManualLoading(true);
    try {
      const result = await attendanceApi.markManualAttendance(
        manualRange.startDate,
        manualRange.endDate,
        manualUserIds.length ? manualUserIds : undefined
      );
      setToast({
        message: `Done. Created ${result.created}, changed to leave ${result.updatedToLeave}, already handled ${result.skippedAlreadyHandled}, weekends skipped ${result.skippedWeekend}.`,
        type: "success",
      });
      setShowManualMark(false);
      setManualRange({ startDate: "", endDate: "" });
      setManualUserIds([]);
      setPage(0);
      await fetchAllAndUsers();
    } catch (err: any) {
      setToast({ message: err.message || "Failed to run manual attendance marking", type: "error" });
    } finally {
      setManualLoading(false);
    }
  };

  const toggleManualUser = (id: number) => {
    setManualUserIds(prev => prev.includes(id) ? prev.filter(uid => uid !== id) : [...prev, id]);
  };

  const admin = isAdminOrSuperAdmin();
  const firstRow = filtered.length === 0 ? 0 : page * pageSize + 1;
  const lastRow = Math.min(filtered.length, (page + 1) * pageSize);

  /* ────────────────────────────────────────────────────────────────────────────
     RENDER
  ──────────────────────────────────────────────────────────────────────────── */
  return (
    <div className="min-h-screen bg-[#0f1117] p-4 sm:p-6">

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Delete confirm */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setDeleteConfirmId(null)}>
          <div className="w-full max-w-sm rounded-lg border border-white/10 bg-[#171a22] p-5" onClick={e => e.stopPropagation()}>
            <h3 className="text-[15px] font-semibold text-white/90">Delete this record?</h3>
            <p className="mt-1.5 text-[13px] text-white/50">The attendance entry is removed for good. Payroll uses whatever is left.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setDeleteConfirmId(null)} className={SECONDARY}>Cancel</button>
              <button
                onClick={() => handleDelete(deleteConfirmId)}
                disabled={actionLoading}
                className="inline-flex h-9 items-center rounded-md bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {actionLoading ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-6xl">

        {/* ── Header ── */}
        <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-white/90">Attendance Overview</h1>
            <p className="mt-1 text-sm text-white/40">Track and manage employee attendance</p>
          </div>
          {admin && (
            <button onClick={() => openPanel(showManualMark ? null : "mark")} className={primaryButton}>
              <CalendarRange size={15} />
              Mark attendance
            </button>
          )}
        </div>

        {admin && (
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <DailySummaryButton />
            <BulkTimeFixButton onDone={handleRefresh} />
            <button onClick={handleRefresh} disabled={refreshing || loading} title="Load the latest attendance" className={toolbarButton}>
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            <span className="mx-1 hidden h-6 w-px bg-white/10 sm:block" aria-hidden="true" />
            <button
              onClick={() => openPanel(showForm ? null : "form")}
              title="Create a record or set a check-in / check-out time for one employee"
              className={toolbarButton}
            >
              <Plus size={15} />
              Manual check-in/out
            </button>
            <button onClick={() => openPanel(showAccessPanel ? null : "access")} className={toolbarButton}>
              <Lock size={15} />
              Web check-in access
            </button>
          </div>
        )}

        {admin && <DeviceStatusBadge />}

        {/* ── Mark attendance for a date range ── */}
        {showManualMark && admin && (
          <Panel
            title="Mark attendance for a date range"
            description="A backup for the nightly job. Employees with no record get marked absent, and absent days that have approved leave are changed to leave. Real check-ins are never changed and weekends are skipped."
            onClose={() => setShowManualMark(false)}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-xl">
              <div>
                <label className={LABEL}>From</label>
                <input type="date" value={manualRange.startDate} onChange={e => setManualRange(p => ({ ...p, startDate: e.target.value }))} className={INPUT} />
              </div>
              <div>
                <label className={LABEL}>To</label>
                <input type="date" value={manualRange.endDate} onChange={e => setManualRange(p => ({ ...p, endDate: e.target.value }))} className={INPUT} />
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between lg:max-w-xl">
                <label className="text-xs text-white/50">
                  Employees: {manualUserIds.length === 0 ? "everyone" : `${manualUserIds.length} selected`}
                </label>
                {manualUserIds.length > 0 && (
                  <button type="button" onClick={() => setManualUserIds([])} className="text-xs text-white/40 underline underline-offset-2 hover:text-white/70">
                    Clear selection
                  </button>
                )}
              </div>
              <div className="max-h-52 overflow-y-auto rounded-md border border-white/10 lg:max-w-xl">
                {trackedEmployees.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-white/40">No employees found</p>
                ) : (
                  trackedEmployees.map(u => (
                    <label key={u.id} className="flex cursor-pointer items-center gap-2.5 border-b border-white/[0.05] px-3 py-2 last:border-b-0 hover:bg-white/[0.03]">
                      <input
                        type="checkbox"
                        checked={manualUserIds.includes(u.id)}
                        onChange={() => toggleManualUser(u.id)}
                        className="h-4 w-4 shrink-0 accent-[#FC0175]"
                      />
                      <span className="truncate text-sm text-white/80">{u.name}</span>
                      {u.employeeCode && <span className="ml-auto shrink-0 font-mono text-xs text-white/35">{u.employeeCode}</span>}
                    </label>
                  ))
                )}
              </div>
              <p className="mt-1.5 text-xs text-white/35">Leave everyone unticked to run it for all employees.</p>
            </div>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button onClick={handleManualMark} disabled={manualLoading} className={primaryButton}>
                {manualLoading ? "Running…" : "Run"}
              </button>
              <button onClick={() => setShowManualMark(false)} className={SECONDARY}>Cancel</button>
            </div>
          </Panel>
        )}

        {/* ── Manual check-in / check-out ── */}
        {showForm && admin && (
          <Panel
            title="Manual check-in / check-out"
            description="Create a record for one employee and day, with exact times if needed. Use it when someone forgot to scan."
            onClose={() => setShowForm(false)}
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className={LABEL}>Employee</label>
                <select value={form.userId} onChange={e => setForm(p => ({ ...p, userId: e.target.value }))} className={INPUT}>
                  <option value="" className="bg-[#171a22]">Select an employee</option>
                  {trackedEmployees.map(u => (
                    <option key={u.id} value={u.id} className="bg-[#171a22]">
                      {u.name}{u.employeeCode ? ` (${u.employeeCode})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL}>Date</label>
                <input type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} className={INPUT} />
              </div>
              <div>
                <label className={LABEL}>Status</label>
                <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))} className={INPUT}>
                  {["PRESENT", "LATE", "ABSENT", "ON_LEAVE", "UNPAID_LEAVE"].map(s => (
                    <option key={s} value={s} className="bg-[#171a22]">{STATUS_LABEL[s]}</option>
                  ))}
                </select>
              </div>
              {form.status === "ON_LEAVE" && (
                <div>
                  <label className={LABEL}>Leave type</label>
                  <select value={form.leaveType} onChange={e => setForm(p => ({ ...p, leaveType: e.target.value }))} className={INPUT}>
                    {LEAVE_OPTIONS.map(o => <option key={o.value} value={o.value} className="bg-[#171a22]">{o.label}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className={LABEL}>Check-in time (optional)</label>
                <input type="time" value={form.checkIn} onChange={e => setForm(p => ({ ...p, checkIn: e.target.value }))} className={INPUT} />
              </div>
              <div>
                <label className={LABEL}>Check-out time (optional)</label>
                <input type="time" value={form.checkOut} onChange={e => setForm(p => ({ ...p, checkOut: e.target.value }))} className={INPUT} />
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button onClick={handleCreate} disabled={actionLoading} className={primaryButton}>
                {actionLoading ? "Saving…" : "Save record"}
              </button>
              <button onClick={() => setShowForm(false)} className={SECONDARY}>Cancel</button>
            </div>
          </Panel>
        )}

        {/* ── Web check-in and remote access ── */}
        {showAccessPanel && admin && (
          <Panel
            title="Web check-in access"
            description="Remote access lets an employee open HRM outside the office Wi-Fi, for example when working from home. Web check-in lets them check in from the browser instead of the fingerprint device."
            onClose={() => setShowAccessPanel(false)}
          >
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative sm:w-72">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
                <input value={permSearch} onChange={e => setPermSearch(e.target.value)} placeholder="Search employee" className={`${INPUT} pl-8`} />
              </div>
              <p className="text-xs text-white/40">
                {permissions.filter(u => u.outsideAccessAllowed).length} with remote access, {permissions.filter(u => u.webCheckInAllowed).length} with web check-in
              </p>
            </div>

            {permLoading ? (
              <p className="py-6 text-center text-sm text-white/40">Loading employees…</p>
            ) : visiblePermissions.length === 0 ? (
              <p className="py-6 text-center text-sm text-white/40">No employees found.</p>
            ) : (
              <div className="max-h-[420px] overflow-auto rounded-md border border-white/[0.08]">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="sticky top-0 bg-[#171a22]">
                    <tr className="text-left text-xs text-white/40">
                      <th className="px-4 py-2.5 font-medium">Employee</th>
                      <th className="px-4 py-2.5 font-medium">Remote access</th>
                      <th className="px-4 py-2.5 font-medium">Web check-in</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiblePermissions.map(u => (
                      <tr key={u.id} className="border-t border-white/[0.05]">
                        <td className="px-4 py-2.5">
                          <p className="text-white/85">{u.name}</p>
                          <p className="text-xs text-white/35">{u.email}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <Switch
                              on={u.outsideAccessAllowed}
                              tone="bg-sky-500"
                              disabled={permTogglingId === u.id}
                              title={u.outsideAccessAllowed ? "Limit to office Wi-Fi" : "Allow from anywhere"}
                              onClick={() => handleToggleOutsideAccess(u.id, u.outsideAccessAllowed)}
                            />
                            <span className="text-xs text-white/55">{u.outsideAccessAllowed ? "Anywhere" : "Office Wi-Fi only"}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <Switch
                              on={u.webCheckInAllowed}
                              tone="bg-emerald-500"
                              disabled={permTogglingId === u.id}
                              title={u.webCheckInAllowed ? "Turn off web check-in" : "Turn on web check-in"}
                              onClick={() => handleToggleAccess(u.id, u.webCheckInAllowed)}
                            />
                            <span className="text-xs text-white/55">{u.webCheckInAllowed ? "Web and fingerprint" : "Fingerprint only"}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}

        {/* ── Month summary ── */}
        <section className="mb-6 rounded-lg border border-white/[0.08] bg-[#13151c]">
          <div className="flex flex-col gap-3 border-b border-white/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[15px] font-semibold text-white/90">{monthTitle(month)}</h2>
              <p className="mt-0.5 text-xs text-white/40">{monthlyStats.total} records this month</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="month"
                value={month}
                onChange={e => e.target.value && setMonth(e.target.value)}
                aria-label="Month"
                className={`${INPUT} sm:w-44 [color-scheme:dark]`}
              />
              {admin && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={loading || exporting || monthlyRecords.length === 0}
                  className={toolbarButton}
                >
                  <Download size={15} />
                  {exporting ? "Exporting…" : "Export CSV"}
                </button>
              )}
            </div>
          </div>

          {/* figures */}
          <div className="grid grid-cols-2 gap-px bg-white/[0.06] sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Attendance rate", value: `${monthlyStats.rate}%`, tone: "text-white/90" },
              { label: "Present", value: monthlyStats.present, tone: "text-emerald-300" },
              { label: "Late", value: monthlyStats.late, tone: "text-amber-300" },
              { label: "Absent", value: monthlyStats.absent, tone: "text-rose-300" },
              { label: "On leave", value: monthlyStats.leave, tone: "text-sky-300" },
              { label: "This week", value: `${weekStats.attended} of ${weekStats.total}`, tone: "text-white/90", hint: "attended" },
            ].map(s => (
              <div key={s.label} className="bg-[#13151c] px-5 py-4">
                <p className="text-xs text-white/45">{s.label}</p>
                <p className={`mt-1 text-xl font-semibold tabular-nums ${s.tone}`}>
                  {s.value}
                  {s.hint && <span className="ml-1.5 text-xs font-normal text-white/35">{s.hint}</span>}
                </p>
              </div>
            ))}
          </div>

          {/* weeks */}
          {weekBuckets.length > 0 && (
            <div className="border-t border-white/[0.06] px-5 py-4">
              <p className="mb-3 text-xs font-medium text-white/50">By week</p>
              <div className="space-y-2.5">
                {weekBuckets.map(b => (
                  <div key={b.label} className="grid grid-cols-[88px_1fr_auto] items-center gap-4 text-[13px] sm:grid-cols-[150px_1fr_220px]">
                    <div>
                      <span className="text-white/80">{b.label}</span>
                      <span className="ml-2 hidden text-xs text-white/35 sm:inline">{b.dateRange}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-sm bg-white/[0.06]">
                      <div className="h-full bg-emerald-500/70" style={{ width: `${b.pct}%` }} />
                    </div>
                    {b.total === 0 ? (
                      <span className="text-right text-xs text-white/30">No records yet</span>
                    ) : (
                      <div className="flex justify-end gap-4 tabular-nums">
                        <span className="hidden text-white/55 sm:inline">{b.attended} attended</span>
                        <span className={`hidden sm:inline ${b.absent ? "text-rose-300/80" : "text-white/35"}`}>{b.absent} absent</span>
                        <span className="w-10 text-right font-medium text-white/85">{b.pct}%</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ── Records ── */}
        <section className="rounded-lg border border-white/[0.08] bg-[#13151c]">
          <div className="border-b border-white/[0.06] px-5 pt-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h2 className="text-[15px] font-semibold text-white/90">Records</h2>
              <p className="text-xs text-white/40">
                {formatShortDate(startDate || rangeStart)} to {formatShortDate(endDate || rangeEnd)}, newest first
              </p>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search name, employee ID or email"
                  className={`${INPUT} pl-8`}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-white/45">
                From
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className={`${INPUT} sm:w-40 [color-scheme:dark]`} />
              </label>
              <label className="flex items-center gap-2 text-xs text-white/45">
                To
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className={`${INPUT} sm:w-40 [color-scheme:dark]`} />
              </label>
            </div>

            <div className="mt-3 flex items-end justify-between gap-4">
              <div className="-mb-px flex gap-5 overflow-x-auto">
                {STATUS_TABS.map(t => {
                  const active = statusFilter === t.key;
                  return (
                    <button
                      key={t.key}
                      onClick={() => setStatusFilter(t.key)}
                      className={`whitespace-nowrap border-b-2 pb-2.5 text-[13px] transition-colors ${
                        active ? "border-[#FC0175] text-white" : "border-transparent text-white/45 hover:text-white/75"
                      }`}
                    >
                      {t.label}
                      <span className={`ml-1.5 tabular-nums ${active ? "text-white/60" : "text-white/30"}`}>{tabCounts[t.key] ?? 0}</span>
                    </button>
                  );
                })}
              </div>
              {hasFilters && (
                <button onClick={clearFilters} className="mb-2.5 shrink-0 text-xs text-white/40 underline underline-offset-2 hover:text-white/70">
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <p className="py-16 text-center text-sm text-white/40">Loading records…</p>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm text-white/55">No records match these filters.</p>
              {hasFilters && (
                <button onClick={clearFilters} className="mt-2 text-xs text-white/40 underline underline-offset-2 hover:text-white/70">
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-left text-xs text-white/40">
                      <th className="px-5 py-2.5 font-medium">Employee</th>
                      <th className="px-5 py-2.5 font-medium">Employee ID</th>
                      <th className="px-5 py-2.5 font-medium">Date</th>
                      <th className="px-5 py-2.5 font-medium">Status</th>
                      <th className="px-5 py-2.5 font-medium">Check in</th>
                      <th className="px-5 py-2.5 font-medium">Check out</th>
                      {admin && <th className="w-12 px-5 py-2.5"><span className="sr-only">Actions</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRecords.map(record => {
                      const emp = userMap.get(Number(record.userId));
                      const checkIn = hasRealCheckIn(record.checkIn) ? formatTime(record.checkIn) : "";
                      const checkOut = hasRealCheckOut(record.checkIn, record.checkOut) ? formatTime(record.checkOut) : "";
                      return (
                        <tr key={record.id} className="group border-b border-white/[0.04] last:border-b-0 hover:bg-white/[0.02]">
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-3">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-[11px] font-semibold text-white/65">
                                {emp?.name ? initialsOf(emp.name) : "?"}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-white/85">{emp?.name ?? "Unknown employee"}</p>
                                <p className="truncate text-xs text-white/35">{emp?.email ?? ""}</p>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-5 py-3">
                            {emp?.employeeCode
                              ? <span className="font-mono text-[13px] text-white/60">{emp.employeeCode}</span>
                              : <span className="text-xs text-white/30">Not added</span>}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-white/70">{formatDate(record.date)}</td>
                          <td className="px-5 py-3">
                            <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[record.status] ?? "bg-white/[0.06] text-white/60"}`}>
                              {STATUS_LABEL[record.status] ?? record.status}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 tabular-nums">
                            {checkIn ? <span className="text-white/75">{checkIn}</span> : <span className="text-xs text-white/25">Not recorded</span>}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 tabular-nums">
                            {checkOut ? <span className="text-white/75">{checkOut}</span> : <span className="text-xs text-white/25">Not recorded</span>}
                          </td>
                          {admin && (
                            <td className="px-5 py-3 text-right">
                              <button
                                onClick={() => setDeleteConfirmId(record.id)}
                                title="Delete record"
                                className="rounded p-1.5 text-white/25 transition-colors hover:bg-rose-500/10 hover:text-rose-300 group-hover:text-white/50"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-3 border-t border-white/[0.06] px-5 py-3 text-xs text-white/45 sm:flex-row sm:items-center sm:justify-between">
                <span className="tabular-nums">
                  Showing {firstRow} to {lastRow} of {filtered.length}
                </span>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2">
                    Rows per page
                    <select
                      value={pageSize}
                      onChange={e => { setPageSize(Number(e.target.value)); setPage(0); }}
                      className="h-7 rounded border border-white/10 bg-[#171a22] px-1.5 text-xs text-white/85 focus:outline-none"
                    >
                      {[10, 20, 50].map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <span className="tabular-nums">Page {page + 1} of {totalPages}</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 0}
                      onClick={() => setPage(p => Math.max(0, p - 1))}
                      className="h-7 rounded border border-white/10 px-2.5 text-white/70 hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages - 1}
                      onClick={() => setPage(p => p + 1)}
                      className="h-7 rounded border border-white/10 px-2.5 text-white/70 hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>

      </div>
    </div>
  );
}
