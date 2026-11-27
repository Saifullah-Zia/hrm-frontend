"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Toast } from "@/app/components/Toast";
import ProtectedFileLink from "@/app/components/ProtectedFileLink";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { noticeApi, NoticeDto, OPEN_NOTICE_EVENT } from "@/services/noticeApi";
import { employeeProfileApi, EmployeeProfileDto } from "@/services/employeeProfileApi";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronRight,
  Clock,
  EyeOff,
  MessageSquare,
  FileWarning,
  Loader2,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  Search,
  X,
  XCircle,
} from "lucide-react";

type NoticeType = NoticeDto["noticeType"];
type TypeFilter = "ALL" | NoticeType;
type StatusFilter = "ALL" | "UNREAD" | "AWAITING" | "REPLIED" | "OVERDUE";

/** Where the employee is with a notice, from HR's point of view. */
type ResponseState = "UNREAD" | "READ" | "AWAITING" | "REPLIED" | "OVERDUE";

const responseState = (n: NoticeDto): ResponseState => {
  if (n.responseStatus === "REPLIED") return "REPLIED";
  if (n.replyOverdue) return "OVERDUE";
  if (n.responseStatus === "ACKNOWLEDGED") return n.replyDeadline ? "AWAITING" : "READ";
  return "UNREAD";
};

const matchesStatus = (n: NoticeDto, f: StatusFilter) => {
  if (f === "ALL") return true;
  const s = responseState(n);
  if (f === "UNREAD") return s === "UNREAD";
  if (f === "AWAITING") return s === "AWAITING" || (s === "UNREAD" && !!n.replyDeadline);
  return s === f;
};

/** Reply-deadline presets, in days from today. */
const DEADLINE_PRESETS = [
  { label: "No reply needed", days: null },
  { label: "3 days", days: 3 },
  { label: "7 days", days: 7 },
] as const;

const defaultDeadlineDays = (type: NoticeType) => (type === "WARNING" ? 3 : null);

const MAX_TITLE = 150;
const MAX_DESCRIPTION = 4000;

// Common reasons, so admins don't have to type the same title every time.
const TITLE_SUGGESTIONS: Record<NoticeType, string[]> = {
  WARNING: [
    "Show Cause Notice: Inappropriate Workplace Behaviour",
    "Warning: Repeated Late Arrival",
    "Warning: Unauthorised Absence",
    "Warning: Breach of Company Policy",
  ],
  TERMINATION: [
    "Termination of Employment",
    "Termination: Gross Misconduct",
    "Termination: End of Probation",
  ],
};

// ─── helpers ────────────────────────────────────────────────────────────────

const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const todayIso = () => isoDate(new Date());

const daysFromToday = (days: number | null) => {
  if (days === null) return "";
  const d = new Date();
  d.setDate(d.getDate() + days);
  return isoDate(d);
};

/** "2026-11-30" as a local date (new Date("yyyy-MM-dd") would be UTC midnight). */
const formatDay = (value?: string | null) => {
  if (!value) return "Not set";
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const formatDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "Not set";

const formatDateTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Not set";

const initials = (name?: string) =>
  name
    ?.split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "NA";

const employeeName = (emp: EmployeeProfileDto) =>
  `${emp.firstName ?? ""} ${emp.lastName ?? ""}`.trim() || `User ${emp.userId}`;

const sentTime = (n: NoticeDto) => (n.createdAt ? new Date(n.createdAt).getTime() : 0);

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Opens a clean, printable copy of the notice (the browser can also save it as PDF). */
function printNotice(notice: NoticeDto) {
  const win = window.open("", "_blank", "width=820,height=900");
  if (!win) return false;
  const label = notice.noticeType === "TERMINATION" ? "Termination Notice" : "Warning Notice";
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(notice.title)}</title>
<style>
  body{font-family:Georgia,"Times New Roman",serif;color:#111;max-width:680px;margin:48px auto;padding:0 24px;line-height:1.6}
  .kind{font:600 12px/1 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:${notice.noticeType === "TERMINATION" ? "#b91c1c" : "#b45309"}}
  h1{font-size:22px;margin:10px 0 24px}
  table{border-collapse:collapse;margin-bottom:28px;font:14px/1.5 system-ui,sans-serif}
  td{padding:3px 24px 3px 0;vertical-align:top} td:first-child{color:#555}
  .body{white-space:pre-wrap;font-size:15px}
  h2{font-size:16px;margin:36px 0 8px} .when{font:400 13px system-ui,sans-serif;color:#555}
  .reply{border-left:3px solid #ccc;padding-left:14px}
  .sign{margin-top:72px;display:flex;justify-content:space-between;font:13px system-ui,sans-serif;color:#333}
  .sign div{border-top:1px solid #999;padding-top:6px;width:220px}
  @media print{body{margin:0 auto}}
</style></head><body>
<div class="kind">${label}</div>
<h1>${escapeHtml(notice.title)}</h1>
<table>
  <tr><td>Employee</td><td>${escapeHtml(notice.employeeName || "Unknown employee")} (ID: ${notice.userId})</td></tr>
  <tr><td>Effective date</td><td>${escapeHtml(formatDay(notice.effectiveDate))}</td></tr>
  <tr><td>Issued by</td><td>${escapeHtml(notice.createdByName || "Unknown")}</td></tr>
  <tr><td>Issued on</td><td>${escapeHtml(formatDateTime(notice.createdAt))}</td></tr>
  ${notice.replyDeadline ? `<tr><td>Reply by</td><td>${escapeHtml(formatDay(notice.replyDeadline))}</td></tr>` : ""}
  <tr><td>Acknowledged</td><td>${notice.acknowledgedAt ? escapeHtml(formatDateTime(notice.acknowledgedAt)) + " (in HRM)" : "Not yet"}</td></tr>
</table>
<div class="body">${escapeHtml(notice.description || "")}</div>
${
  notice.reply
    ? `<h2>Employee's reply <span class="when">· ${escapeHtml(formatDateTime(notice.repliedAt))}</span></h2><div class="body reply">${escapeHtml(notice.reply)}</div>`
    : ""
}
<div class="sign"><div>Issued by</div><div>Employee acknowledgement</div></div>
</body></html>`);
  win.document.close();
  win.focus();
  win.print();
  return true;
}

// ─── sub-components ──────────────────────────────────────────────────────────

const NoticeTypeBadge = ({ type }: { type: NoticeType }) => {
  const isTermination = type === "TERMINATION";
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${
        isTermination
          ? "bg-red-500/15 text-red-400 border-red-500/30"
          : "bg-amber-500/15 text-amber-400 border-amber-500/30"
      }`}
    >
      {isTermination ? <XCircle size={12} /> : <AlertTriangle size={12} />}
      {isTermination ? "Termination" : "Warning"}
    </span>
  );
};

const RESPONSE_BADGES: Record<ResponseState, { label: string; className: string; icon: React.ReactNode }> = {
  UNREAD: { label: "Not read yet", className: "bg-white/5 text-white/50 border-white/10", icon: <EyeOff size={12} /> },
  READ: { label: "Read", className: "bg-sky-500/10 text-sky-300 border-sky-500/25", icon: <CheckCheck size={12} /> },
  AWAITING: { label: "Awaiting reply", className: "bg-sky-500/10 text-sky-300 border-sky-500/25", icon: <Clock size={12} /> },
  REPLIED: { label: "Replied", className: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25", icon: <MessageSquare size={12} /> },
  OVERDUE: { label: "Reply overdue", className: "bg-red-500/10 text-red-300 border-red-500/30", icon: <AlertTriangle size={12} /> },
};

const ResponseBadge = ({ notice }: { notice: NoticeDto }) => {
  const b = RESPONSE_BADGES[responseState(notice)];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${b.className}`}>
      {b.icon}
      {b.label}
    </span>
  );
};

const StatCard = ({
  label,
  value,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: number;
  tone: string;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`text-left bg-[#0D0F1E] border rounded-2xl px-5 py-4 transition-colors ${
      active ? "border-[#FC0175]/70" : "border-[#2A2D45] hover:border-white/20"
    }`}
  >
    <p className="text-xs text-[#8B8FA8] uppercase tracking-wider">{label}</p>
    <p className={`mt-1 text-2xl font-semibold ${tone}`}>{value}</p>
  </button>
);

const inputClass =
  "w-full bg-[#0F1120] border border-[#2A2D45] rounded-xl px-4 py-2.5 text-white/90 text-sm placeholder:text-white/25 focus:outline-none focus:border-[#FC0175] transition-colors";

const emptyForm = () => ({
  userId: "",
  noticeType: "WARNING" as NoticeType,
  title: "",
  description: "",
  effectiveDate: todayIso(),
  replyDeadline: daysFromToday(defaultDeadlineDays("WARNING")),
});

// ─── page ────────────────────────────────────────────────────────────────────

export default function NoticesPage() {
  const [notices, setNotices] = useState<NoticeDto[]>([]);
  const [employees, setEmployees] = useState<EmployeeProfileDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [selected, setSelected] = useState<NoticeDto | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);

  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const fetchNotices = useCallback(async () => {
    try {
      const data = await noticeApi.getAllNotices();
      setNotices(data);
      setLoadError(null);
      // Opened from a "replied to the notice" notification: show that notice straight away.
      const openId = Number(new URLSearchParams(window.location.search).get("open"));
      if (openId) {
        const target = data.find((n) => n.id === openId);
        if (target) setSelected(target);
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch (err) {
      setLoadError(getApiErrorMessage(err, "Failed to load notices"));
    } finally {
      setLoading(false);
    }
  }, []);

  const reload = () => {
    setLoading(true);
    void fetchNotices();
  };

  useEffect(() => {
    // Data fetching: state is only set after the requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchNotices();
    employeeProfileApi
      .getAll()
      .then(setEmployees)
      .catch(() => setEmployees([]));
  }, [fetchNotices]);

  // A reply notification clicked while this page is already open: reload and show that notice.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const id = Number((e as CustomEvent).detail);
      noticeApi
        .getAllNotices()
        .then((data) => {
          setNotices(data);
          const target = data.find((n) => n.id === id);
          if (target) {
            setShowForm(false);
            setSelected(target);
          }
        })
        .catch(() => {});
    };
    window.addEventListener(OPEN_NOTICE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_NOTICE_EVENT, onOpen);
  }, []);

  // Close whichever dialog is open with Esc.
  useEffect(() => {
    if (!selected && !showForm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (selected) setSelected(null);
      else if (!sending) setShowForm(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, showForm, sending]);

  const sortedNotices = useMemo(() => [...notices].sort((a, b) => sentTime(b) - sentTime(a)), [notices]);

  /** For each notice id: which number notice it is for that employee (1st, 2nd, ...). */
  const noticeNumber = useMemo(() => {
    const result = new Map<number | undefined, number>();
    const perUser = new Map<number, number>();
    [...sortedNotices].reverse().forEach((n) => {
      const count = (perUser.get(n.userId) ?? 0) + 1;
      perUser.set(n.userId, count);
      result.set(n.id, count);
    });
    return result;
  }, [sortedNotices]);

  const stats = useMemo(
    () => ({
      total: notices.length,
      unread: notices.filter((n) => matchesStatus(n, "UNREAD")).length,
      replied: notices.filter((n) => matchesStatus(n, "REPLIED")).length,
      overdue: notices.filter((n) => matchesStatus(n, "OVERDUE")).length,
    }),
    [notices]
  );

  const visibleNotices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedNotices.filter((n) => {
      if (typeFilter !== "ALL" && n.noticeType !== typeFilter) return false;
      if (!matchesStatus(n, statusFilter)) return false;
      if (!q) return true;
      return [n.employeeName, n.title, n.createdByName, String(n.userId)]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [sortedNotices, search, typeFilter, statusFilter]);

  const employeeOptions = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    return employees
      .filter((e) => e.employmentStatus !== "TERMINATED")
      .filter((e) => !q || employeeName(e).toLowerCase().includes(q) || String(e.userId).includes(q))
      .sort((a, b) => employeeName(a).localeCompare(employeeName(b)));
  }, [employees, employeeSearch]);

  const chosenEmployee = employees.find((e) => String(e.userId) === form.userId);
  const previousNotices = form.userId ? sortedNotices.filter((n) => String(n.userId) === form.userId) : [];
  const selectedHistory = selected ? sortedNotices.filter((n) => n.userId === selected.userId && n.id !== selected.id) : [];

  const openForm = () => {
    setForm(emptyForm());
    setEmployeeSearch("");
    setFormError(null);
    setConfirming(false);
    setShowForm(true);
  };

  const validate = () => {
    if (!form.userId) return "Choose the employee who should receive this notice.";
    if (!form.title.trim()) return "Add a title.";
    if (!form.description.trim()) return "Write the notice text.";
    if (form.replyDeadline && form.replyDeadline < todayIso()) return "The reply deadline cannot be in the past.";
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = validate();
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError(null);
    // A termination is serious: ask once more before sending.
    if (form.noticeType === "TERMINATION" && !confirming) {
      setConfirming(true);
      return;
    }

    setSending(true);
    try {
      await noticeApi.sendNotice({
        userId: Number(form.userId),
        noticeType: form.noticeType,
        title: form.title.trim(),
        description: form.description.trim(),
        effectiveDate: form.effectiveDate || undefined,
        replyDeadline: form.replyDeadline || undefined,
      });
      setToast({ message: `Notice sent to ${chosenEmployee ? employeeName(chosenEmployee) : "the employee"}`, type: "success" });
      setShowForm(false);
      void fetchNotices();
    } catch (err) {
      setConfirming(false);
      setFormError(getApiErrorMessage(err, "The notice could not be sent. Please try again."));
    } finally {
      setSending(false);
    }
  };

  const handlePrint = (notice: NoticeDto) => {
    if (!printNotice(notice)) {
      setToast({ message: "Allow pop-ups for this site to print the notice", type: "error" });
    }
  };

  const filterButton = (value: TypeFilter, label: string) => (
    <button
      key={value}
      type="button"
      onClick={() => setTypeFilter(value)}
      aria-pressed={typeFilter === value}
      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
        typeFilter === value ? "bg-[#FC0175] text-white" : "text-[#8B8FA8] hover:text-white hover:bg-white/5"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-[#070918] text-[#E2E4F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white">Employee Notices</h1>
            <p className="text-sm text-[#8B8FA8] mt-1">Send warning and termination notices, and review every notice sent</p>
          </div>
          <button
            onClick={openForm}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-medium rounded-xl transition-all shadow-lg shadow-[#FC0175]/20"
          >
            <Plus size={16} />
            Send Notice
          </button>
        </div>

        {toast && <Toast message={toast.message} type={toast.type} onClose={closeToast} />}

        {/* Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          {(
            [
              ["ALL", "Total sent", stats.total, "text-white"],
              ["UNREAD", "Not read yet", stats.unread, "text-white/70"],
              ["REPLIED", "Replies", stats.replied, "text-emerald-400"],
              ["OVERDUE", "Reply overdue", stats.overdue, stats.overdue ? "text-red-400" : "text-white/70"],
            ] as const
          ).map(([key, label, value, tone]) => (
            <StatCard
              key={key}
              label={label}
              value={value}
              tone={tone}
              active={statusFilter === key}
              onClick={() => setStatusFilter(statusFilter === key ? "ALL" : key)}
            />
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center gap-3 mb-4">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by employee, title or sender…"
              aria-label="Search notices"
              className={`${inputClass} pl-10`}
            />
          </div>
          <div className="flex items-center gap-1 bg-[#0D0F1E] border border-[#2A2D45] rounded-xl p-1 self-start md:self-auto">
            {filterButton("ALL", "All")}
            {filterButton("WARNING", "Warnings")}
            {filterButton("TERMINATION", "Terminations")}
          </div>
          <button
            type="button"
            onClick={reload}
            aria-label="Refresh"
            title="Refresh"
            className="hidden md:inline-flex p-2.5 rounded-xl border border-[#2A2D45] text-white/40 hover:text-white hover:bg-white/5 transition-colors"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {/* Notices List */}
        <div className="bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl overflow-hidden">
          {loading && notices.length === 0 ? (
            <div className="flex items-center justify-center py-20 gap-2 text-[#8B8FA8]">
              <Loader2 size={20} className="animate-spin text-[#FC0175]" />
              <span className="text-sm">Loading notices...</span>
            </div>
          ) : loadError && notices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-2">
              <AlertTriangle size={24} className="text-red-400" />
              <p className="text-sm text-red-400">{loadError}</p>
              <button onClick={reload} className="mt-2 text-xs text-[#FC0175] hover:underline">
                Try again
              </button>
            </div>
          ) : notices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Bell size={32} className="text-[#2A2D45]" />
              <p className="text-sm text-[#8B8FA8]">No notices sent yet</p>
              <button onClick={openForm} className="text-xs text-[#FC0175] hover:underline">
                Send the first notice
              </button>
            </div>
          ) : visibleNotices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-2">
              <Search size={24} className="text-[#2A2D45]" />
              <p className="text-sm text-[#8B8FA8]">No notices match your search</p>
              <button
                onClick={() => {
                  setSearch("");
                  setTypeFilter("ALL");
                  setStatusFilter("ALL");
                }}
                className="text-xs text-[#FC0175] hover:underline"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <div className="px-5 py-3 border-b border-[#2A2D45] text-xs text-[#8B8FA8]">
                Showing {visibleNotices.length} of {notices.length} · click a notice to read it
              </div>
              <ul className="divide-y divide-white/[0.04]">
                {visibleNotices.map((notice) => {
                  const nth = noticeNumber.get(notice.id) ?? 1;
                  return (
                    <li key={notice.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(notice)}
                        className="group w-full text-left px-5 py-4 grid grid-cols-[auto_1fr_auto] md:grid-cols-[minmax(0,220px)_minmax(0,1fr)_190px_auto] items-center gap-x-4 gap-y-1 hover:bg-white/[0.03] focus:outline-none focus-visible:bg-white/[0.05] transition-colors"
                      >
                        {/* Employee */}
                        <div className="flex items-center gap-3 min-w-0 row-span-2 md:row-span-1">
                          <div className="w-9 h-9 shrink-0 rounded-lg bg-gradient-to-br from-indigo-500/30 to-violet-500/20 text-indigo-300 flex items-center justify-center text-xs font-bold">
                            {initials(notice.employeeName)}
                          </div>
                          <div className="min-w-0 hidden md:block">
                            <p className="text-white/85 text-sm font-medium truncate">{notice.employeeName || "Unknown employee"}</p>
                            <p className="text-white/30 text-xs">
                              ID: {notice.userId}
                              {nth > 1 && <span className="text-amber-400/80"> · {ordinal(nth)} notice</span>}
                            </p>
                          </div>
                        </div>

                        {/* Title + preview */}
                        <div className="min-w-0">
                          <p className="md:hidden text-white/85 text-sm font-medium truncate">
                            {notice.employeeName || "Unknown employee"}
                            {nth > 1 && <span className="text-amber-400/80 text-xs font-normal"> · {ordinal(nth)} notice</span>}
                          </p>
                          <div className="flex items-center gap-2 min-w-0">
                            <NoticeTypeBadge type={notice.noticeType} />
                            <p className="text-white/80 text-sm truncate">{notice.title}</p>
                          </div>
                          {notice.description && (
                            <p className="mt-1 text-white/35 text-xs truncate">{notice.description}</p>
                          )}
                        </div>

                        {/* Dates */}
                        <div className="hidden md:block text-xs space-y-1">
                          <ResponseBadge notice={notice} />
                          <p className="text-white/50">
                            Sent {formatDate(notice.createdAt)}
                            <span className="text-white/30"> · {notice.createdByName || "Unknown"}</span>
                          </p>
                        </div>

                        <ChevronRight
                          size={18}
                          className="row-span-2 md:row-span-1 text-white/20 group-hover:text-[#FC0175] transition-colors"
                        />
                        <div className="md:hidden col-start-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-white/30 text-xs">
                          <ResponseBadge notice={notice} />
                          <span>
                            Sent {formatDate(notice.createdAt)} by {notice.createdByName || "Unknown"}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>

      {/* Notice details */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setSelected(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="notice-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 p-6 border-b border-[#2A2D45]">
              <div className="min-w-0">
                <NoticeTypeBadge type={selected.noticeType} />
                <h2 id="notice-title" className="mt-3 text-lg font-semibold text-white break-words">
                  {selected.title}
                </h2>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => handlePrint(selected)}
                  title="Print or save as PDF"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-white/60 hover:text-white hover:bg-white/5 transition-colors"
                >
                  <Printer size={15} />
                  Print
                </button>
                <button
                  onClick={() => setSelected(null)}
                  aria-label="Close"
                  className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-6 space-y-6">
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-[#8B8FA8] uppercase tracking-wider">Employee</dt>
                  <dd className="mt-1 text-white/85">
                    {selected.employeeName || "Unknown employee"} <span className="text-white/35">(ID: {selected.userId})</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#8B8FA8] uppercase tracking-wider">Effective date</dt>
                  <dd className="mt-1 text-white/85">{formatDay(selected.effectiveDate)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#8B8FA8] uppercase tracking-wider">Sent by</dt>
                  <dd className="mt-1 text-white/85">{selected.createdByName || "Unknown"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#8B8FA8] uppercase tracking-wider">Sent at</dt>
                  <dd className="mt-1 text-white/85">{formatDateTime(selected.createdAt)}</dd>
                </div>
              </dl>

              <div>
                <h3 className="text-xs text-[#8B8FA8] uppercase tracking-wider mb-2">Notice</h3>
                <div className="rounded-xl bg-[#0F1120] border border-[#2A2D45] p-4 text-sm leading-relaxed text-white/80 whitespace-pre-wrap break-words">
                  {selected.description || "No description."}
                </div>
              </div>

              {selected.attachmentUrl && (
                <ProtectedFileLink
                  url={selected.attachmentUrl}
                  className="inline-flex items-center gap-2 text-sm text-[#FC0175] hover:underline"
                >
                  <Paperclip size={14} />
                  View attachment
                </ProtectedFileLink>
              )}

              {/* Employee response */}
              <div>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <h3 className="text-xs text-[#8B8FA8] uppercase tracking-wider">Employee response</h3>
                  <ResponseBadge notice={selected} />
                </div>
                <div className="rounded-xl border border-[#2A2D45] divide-y divide-[#2A2D45] text-sm">
                  <div className="flex items-start gap-3 px-4 py-3">
                    <CheckCheck size={16} className={selected.acknowledgedAt ? "text-sky-300 mt-0.5" : "text-white/25 mt-0.5"} />
                    <p className="text-white/75">
                      {selected.acknowledgedAt ? (
                        <>Read and acknowledged on {formatDateTime(selected.acknowledgedAt)}</>
                      ) : (
                        <span className="text-white/45">Not acknowledged yet. The employee hasn&apos;t confirmed reading it.</span>
                      )}
                    </p>
                  </div>
                  {selected.replyDeadline && (
                    <div className="flex items-start gap-3 px-4 py-3">
                      <Clock size={16} className={selected.replyOverdue ? "text-red-400 mt-0.5" : "text-white/40 mt-0.5"} />
                      <p className={selected.replyOverdue ? "text-red-300" : "text-white/75"}>
                        Reply requested by {formatDay(selected.replyDeadline)}
                        {selected.replyOverdue && " · deadline passed without a reply"}
                      </p>
                    </div>
                  )}
                  <div className="px-4 py-3">
                    {selected.reply ? (
                      <>
                        <p className="flex items-center gap-2 text-xs text-emerald-300/90 mb-2">
                          <MessageSquare size={14} />
                          Replied on {formatDateTime(selected.repliedAt)}
                        </p>
                        <div className="rounded-lg bg-[#0F1120] border-l-2 border-emerald-500/50 px-4 py-3 text-white/80 leading-relaxed whitespace-pre-wrap break-words">
                          {selected.reply}
                        </div>
                      </>
                    ) : (
                      <p className="flex items-center gap-2 text-white/40">
                        <MessageSquare size={14} />
                        {selected.replyDeadline ? "No reply yet." : "No reply was requested."}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs text-[#8B8FA8] uppercase tracking-wider mb-2">
                  Other notices to this employee ({selectedHistory.length})
                </h3>
                {selectedHistory.length === 0 ? (
                  <p className="text-sm text-white/35">This is the only notice this employee has received.</p>
                ) : (
                  <ul className="space-y-1">
                    {selectedHistory.map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => setSelected(n)}
                          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left hover:bg-white/5 transition-colors"
                        >
                          <NoticeTypeBadge type={n.noticeType} />
                          <span className="flex-1 min-w-0 truncate text-sm text-white/70">{n.title}</span>
                          <span className="shrink-0 text-xs text-white/35">{formatDate(n.createdAt)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Send notice */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => !sending && setShowForm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="send-notice-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-[#2A2D45]">
              <div>
                <h2 id="send-notice-title" className="text-lg font-semibold text-white">
                  Send Notice
                </h2>
                <p className="text-xs text-[#8B8FA8] mt-0.5">The employee gets it by email and in their HRM notifications</p>
              </div>
              <button
                onClick={() => setShowForm(false)}
                disabled={sending}
                aria-label="Close"
                className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-40"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col min-h-0">
              <div className="overflow-y-auto px-6 py-5 space-y-5">
                {/* Type */}
                <div>
                  <span className="text-white/50 text-xs mb-1.5 block">Notice type</span>
                  <div className="grid grid-cols-2 gap-3">
                    {(["WARNING", "TERMINATION"] as NoticeType[]).map((t) => {
                      const active = form.noticeType === t;
                      const isTermination = t === "TERMINATION";
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, noticeType: t, replyDeadline: daysFromToday(defaultDeadlineDays(t)) });
                            setConfirming(false);
                          }}
                          aria-pressed={active}
                          className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-colors ${
                            active
                              ? isTermination
                                ? "border-red-500/60 bg-red-500/10"
                                : "border-amber-500/60 bg-amber-500/10"
                              : "border-[#2A2D45] hover:bg-white/[0.03]"
                          }`}
                        >
                          {isTermination ? (
                            <XCircle size={18} className="text-red-400 mt-0.5 shrink-0" />
                          ) : (
                            <AlertTriangle size={18} className="text-amber-400 mt-0.5 shrink-0" />
                          )}
                          <span>
                            <span className="block text-sm font-medium text-white">{isTermination ? "Termination" : "Warning"}</span>
                            <span className="block text-xs text-white/40">
                              {isTermination ? "Ends the employment" : "Show cause or formal warning"}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Employee */}
                <div>
                  <label htmlFor="notice-employee" className="text-white/50 text-xs mb-1.5 block">
                    Employee *
                  </label>
                  <input
                    type="search"
                    value={employeeSearch}
                    onChange={(e) => setEmployeeSearch(e.target.value)}
                    placeholder="Type to filter employees…"
                    aria-label="Filter employees"
                    className={`${inputClass} mb-2`}
                  />
                  <select
                    id="notice-employee"
                    value={form.userId}
                    onChange={(e) => {
                      setForm({ ...form, userId: e.target.value });
                      setConfirming(false);
                    }}
                    className={inputClass}
                  >
                    <option value="">
                      {employeeOptions.length ? `Select employee (${employeeOptions.length})…` : "No employees match"}
                    </option>
                    {chosenEmployee && !employeeOptions.includes(chosenEmployee) && (
                      <option value={chosenEmployee.userId}>
                        {employeeName(chosenEmployee)} (ID: {chosenEmployee.userId})
                      </option>
                    )}
                    {employeeOptions.map((emp) => (
                      <option key={emp.userId} value={emp.userId}>
                        {employeeName(emp)} (ID: {emp.userId})
                      </option>
                    ))}
                  </select>
                  {form.userId && previousNotices.length > 0 && (
                    <div className="mt-2 flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs text-amber-300">
                      <FileWarning size={14} className="mt-0.5 shrink-0" />
                      <span>
                        Already received {previousNotices.length} notice{previousNotices.length > 1 ? "s" : ""}. Latest:{" "}
                        &ldquo;{previousNotices[0].title}&rdquo; on {formatDate(previousNotices[0].createdAt)}. This will be their{" "}
                        {ordinal(previousNotices.length + 1)}.
                      </span>
                    </div>
                  )}
                </div>

                {/* Title */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="notice-title-input" className="text-white/50 text-xs">
                      Title *
                    </label>
                    <span className="text-white/25 text-xs">
                      {form.title.length}/{MAX_TITLE}
                    </span>
                  </div>
                  <input
                    id="notice-title-input"
                    type="text"
                    value={form.title}
                    maxLength={MAX_TITLE}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Show Cause Notice: Repeated Late Arrival"
                    className={inputClass}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {TITLE_SUGGESTIONS[form.noticeType].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setForm({ ...form, title: s })}
                        className="px-2.5 py-1 rounded-full border border-[#2A2D45] text-xs text-white/50 hover:text-white hover:border-[#FC0175]/50 transition-colors"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Effective date */}
                  <div>
                    <label htmlFor="notice-date" className="text-white/50 text-xs mb-1.5 block">
                      Effective date
                    </label>
                    <input
                      id="notice-date"
                      type="date"
                      value={form.effectiveDate}
                      onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })}
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>

                  {/* Reply deadline */}
                  <div>
                    <label htmlFor="notice-deadline" className="text-white/50 text-xs mb-1.5 block">
                      Written reply needed by
                    </label>
                    <input
                      id="notice-deadline"
                      type="date"
                      min={todayIso()}
                      value={form.replyDeadline}
                      onChange={(e) => setForm({ ...form, replyDeadline: e.target.value })}
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {DEADLINE_PRESETS.map((p) => {
                        const value = daysFromToday(p.days);
                        const active = form.replyDeadline === value;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => setForm({ ...form, replyDeadline: value })}
                            aria-pressed={active}
                            className={`px-2.5 py-1 rounded-full border text-xs transition-colors ${
                              active
                                ? "border-[#FC0175]/60 text-white bg-[#FC0175]/10"
                                : "border-[#2A2D45] text-white/50 hover:text-white"
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Description */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="notice-description" className="text-white/50 text-xs">
                      Notice text *
                    </label>
                    <span className="text-white/25 text-xs">
                      {form.description.length}/{MAX_DESCRIPTION}
                    </span>
                  </div>
                  <textarea
                    id="notice-description"
                    value={form.description}
                    maxLength={MAX_DESCRIPTION}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    rows={7}
                    placeholder={
                      "Describe what happened (date, time, details), what is expected from the employee, " +
                      "and any deadline for a written reply."
                    }
                    className={`${inputClass} resize-y min-h-[140px]`}
                  />
                </div>

                {formError && (
                  <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-500/10 border border-red-500/25 px-3 py-2 text-sm text-red-300">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    {formError}
                  </div>
                )}

                {confirming && (
                  <div role="alert" className="rounded-xl bg-red-500/10 border border-red-500/40 px-4 py-3 text-sm text-red-200">
                    <p className="font-medium text-red-300">Send a termination notice?</p>
                    <p className="mt-1 text-red-200/80">
                      {chosenEmployee ? employeeName(chosenEmployee) : "The employee"} will be notified immediately. Notices
                      cannot be edited or withdrawn after sending.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 px-6 py-4 border-t border-[#2A2D45]">
                <button
                  type="button"
                  onClick={() => (confirming ? setConfirming(false) : setShowForm(false))}
                  disabled={sending}
                  className="px-5 py-2.5 rounded-xl bg-white/5 text-white/60 border border-white/10 text-sm font-medium hover:bg-white/10 transition-colors disabled:opacity-40"
                >
                  {confirming ? "Go back" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className={`px-5 py-2.5 rounded-xl text-white text-sm font-medium transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2 ${
                    form.noticeType === "TERMINATION" ? "bg-red-600 hover:bg-red-700" : "bg-[#FC0175] hover:bg-[#d40068]"
                  }`}
                >
                  {sending && <Loader2 size={14} className="animate-spin" />}
                  {form.noticeType === "TERMINATION"
                    ? confirming
                      ? "Yes, send termination notice"
                      : "Send termination notice"
                    : "Send warning notice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
