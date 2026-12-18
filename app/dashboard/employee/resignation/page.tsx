"use client";
import { Toast } from "@/app/components/Toast";

import React, { useEffect, useState, useMemo } from "react";
import { useAuthStore } from "@/store/authStore";
import {
  resignationApi,
  ResignationResponse,
  ResignationType,
  resignationStatusBadgeClass,
  resignationTypeLabel,
  resignationStatusLabel,
  noticeInfo,
  addMonthsIso,
  todayIso,
  plural,
  NOTICE_MONTHS,
  MAX_LETTER_LENGTH,
} from "@/services/resignationApi";
import { employeeProfileApi } from "@/services/employeeProfileApi";
import { notificationApi, EMPLOYEE_BADGES_REFRESH_EVENT } from "@/services/notificationApi";
import EmployeeOffboardingTasks from "./EmployeeOffboardingTasks";

const fmt = (d?: string) =>
  d
    ? new Date(d).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Not set";

// ─── Progress timeline ────────────────────────────────────────────────────────

function StatusTimeline({ r }: { r: ResignationResponse }) {
  const steps = ["Submitted", "HR review", "Approved", "Offboarding", "Completed"];
  const reached =
    r.status === "COMPLETED" ? 5 : r.status === "APPROVED" ? (r.totalTasks > 0 ? 4 : 3) : 2;
  return (
    <ol className="flex items-center gap-1 text-[11px]" aria-label="Resignation progress">
      {steps.map((s, i) => {
        const done = i < reached - 1 || r.status === "COMPLETED";
        const current = i === reached - 1 && r.status !== "COMPLETED";
        return (
          <li key={s} className="flex items-center gap-1 flex-1 min-w-0">
            <span
              className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[10px] font-bold ${
                done
                  ? "bg-emerald-500/25 text-emerald-300"
                  : current
                    ? "bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/50"
                    : "bg-white/5 text-white/25"
              }`}
            >
              {done ? "✓" : i + 1}
            </span>
            <span className={`truncate ${done || current ? "text-white/70" : "text-white/25"}`}>{s}</span>
            {i < steps.length - 1 && <span className="flex-1 h-px bg-white/10 min-w-2" />}
          </li>
        );
      })}
    </ol>
  );
}

function NoticeHint({ resignationDate, lastWorkingDay }: { resignationDate: string; lastWorkingDay: string }) {
  const n = noticeInfo(resignationDate, lastWorkingDay);
  if (!n) return null;
  if (!n.short) {
    return (
      <p className="text-xs text-emerald-300/80">
        You are giving {plural(n.givenDays, "day")} of notice. The policy is {NOTICE_MONTHS} month (until {fmt(n.requiredUntil)}).
      </p>
    );
  }
  return (
    <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl px-4 py-3 text-xs text-amber-200 leading-relaxed">
      ⚠️ You are giving only {plural(n.givenDays, "day")} of notice. Company policy is {NOTICE_MONTHS} month
      ({plural(n.requiredDays, "day")}), so your last working day would normally be {fmt(n.requiredUntil)}.
      You can still submit, and HR will decide.
    </div>
  );
}

const RESIGNATION_TYPES: ResignationType[] = [
  "VOLUNTARY",
  "INVOLUNTARY",
  "RETIREMENT",
  "CONTRACT_END",
  "MUTUAL_SEPARATION",
];

type ToastState = { message: string; type: "success" | "error" } | null;

// ─── Withdraw Modal ───────────────────────────────────────────────────────────

function WithdrawModal({
  onConfirm,
  onCancel,
  loading,
}: {
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const [reason, setReason] = useState("");
  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        className="bg-[#1a1d28] border border-white/[0.08] rounded-2xl p-6 max-w-sm w-full shadow-2xl"
        style={{ animation: "scaleIn 0.2s ease" }}
      >
        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 flex items-center justify-center text-2xl mb-4">
          ↩️
        </div>
        <h3 className="text-white/90 font-semibold text-lg mb-1">
          Withdraw Resignation
        </h3>
        <p className="text-white/40 text-sm mb-5">
          Please provide a reason for withdrawing your resignation.
        </p>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          placeholder="Reason for withdrawal…"
          className="w-full px-3 py-2.5 text-sm rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/90 placeholder:text-white/20 focus:outline-none focus:ring-1 focus:ring-amber-500/50 resize-none mb-5"
        />
        <div className="flex gap-3">
          <button
            onClick={() => onConfirm(reason)}
            disabled={loading || !reason.trim()}
            className="flex-1 py-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/25 text-sm font-semibold hover:bg-amber-500/30 transition-all disabled:opacity-50"
          >
            {loading ? "Withdrawing…" : "Withdraw"}
          </button>
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl bg-white/5 text-white/50 border border-white/10 text-sm font-medium hover:bg-white/10 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Status Card ──────────────────────────────────────────────────────────────

function ActiveResignationCard({
  r,
  onWithdraw,
  onTaskUpdate,
}: {
  r: ResignationResponse;
  onWithdraw: () => void;
  onTaskUpdate: () => void;
}) {
  const progress =
    r.totalTasks > 0
      ? Math.round((r.completedTasks / r.totalTasks) * 100)
      : 0;

  return (
    <div className="bg-[#13151e] border border-white/[0.06] rounded-2xl p-6 space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <p className="text-xs text-white/40 uppercase tracking-wider font-medium mb-1">
            Your Resignation
          </p>
          <h2 className="text-white/90 text-lg font-semibold">
            Submitted {fmt(r.resignationDate)}
          </h2>
        </div>
        <span
          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold ${resignationStatusBadgeClass(r.status)}`}
        >
          {resignationStatusLabel(r.status)}
        </span>
      </div>

      <StatusTimeline r={r} />

      {r.status === "APPROVED" && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          ✅ HR has approved your resignation{r.approvedByName ? ` (${r.approvedByName}, ${fmt(r.approvedAt)})` : ""}.
          Your last working day is <strong>{fmt(r.lastWorkingDay)}</strong>.
          {r.totalTasks > 0 ? " Please complete your offboarding checklist below." : ""}
        </div>
      )}
      {r.status === "PENDING" && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-sm text-amber-200/80">
          Waiting for HR to review your resignation. You will get a notification and an email when HR decides.
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {[
          { label: "Last Working Day", value: fmt(r.lastWorkingDay) },
          { label: "Notice Period End", value: fmt(r.noticePeriodEndDate) },
          { label: "Type", value: resignationTypeLabel(r.resignationType) },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-white/[0.03] border border-white/[0.05] rounded-xl p-3"
          >
            <p className="text-[10px] text-white/35 uppercase tracking-wider mb-1">
              {item.label}
            </p>
            <p className="text-white/80 text-sm font-medium">{item.value}</p>
          </div>
        ))}
      </div>

      {r.reason && (
        <div className="bg-white/[0.03] border border-white/[0.05] rounded-xl p-4">
          <p className="text-[10px] text-white/35 uppercase tracking-wider mb-1">
            Reason
          </p>
          <p className="text-white/70 text-sm leading-relaxed whitespace-pre-wrap break-words">{r.reason}</p>
        </div>
      )}

      {r.hrComments && (
        <div className="bg-indigo-500/5 border border-indigo-500/15 rounded-xl p-4">
          <p className="text-[10px] text-indigo-400/60 uppercase tracking-wider mb-1">
            HR Comments
          </p>
          <p className="text-indigo-200/70 text-sm leading-relaxed whitespace-pre-wrap break-words">
            {r.hrComments}
          </p>
          {r.approvedByName && (
            <p className="text-indigo-400/40 text-xs mt-1">
              By {r.approvedByName}, {fmt(r.approvedAt)}
            </p>
          )}
        </div>
      )}

      {/* Offboarding progress */}
      {r.totalTasks > 0 && (
        <div className="bg-white/[0.03] border border-white/[0.05] rounded-xl p-4">
          <div className="flex justify-between items-center mb-3">
            <p className="text-xs text-white/40 uppercase tracking-wider font-medium">
              Offboarding Checklist
            </p>
            <span className="text-indigo-400 text-xs font-semibold">
              {progress}%
            </span>
          </div>
          <div className="h-2 bg-white/10 rounded-full overflow-hidden mb-3">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-sky-400 rounded-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex gap-4 text-xs">
            <span className="text-emerald-400">✓ {r.completedTasks} done</span>
            <span className="text-amber-400">⏳ {r.pendingTasks} pending</span>
            <span className="text-white/30">/ {r.totalTasks} total</span>
          </div>
        </div>
      )}

      {r.status === "PENDING" && (
        <button
          onClick={onWithdraw}
          className="text-xs text-rose-400/70 hover:text-rose-400 underline-offset-2 hover:underline transition-colors mt-4 block"
        >
          Withdraw resignation
        </button>
      )}
      {r.status === "APPROVED" && (
        <p className="text-xs text-white/35 mt-4">
          HR has approved your resignation. If you want to withdraw it, please contact HR.
        </p>
      )}

      {/* Offboarding Tasks (rendered inline if APPROVED or tasks exist) */}
      {(r.status === "APPROVED" || r.totalTasks > 0) && (
        <EmployeeOffboardingTasks
          resignation={r}
        />
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function EmployeeResignationPage() {
  const { user } = useAuthStore();
  const authUserId = user?.userId; // This is the User/auth ID

  // The backend `employeeId` refers to EmployeeProfile.id — NOT the User ID.
  // We resolve it once on mount via the profile API.
  const [profileId, setProfileId] = useState<number | null>(null);
  const [employeeCode, setEmployeeCode] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [resignations, setResignations] = useState<ResignationResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [withdrawTargetId, setWithdrawTargetId] = useState<number | null>(null);

  const emptyForm = () => {
    const today = todayIso();
    return {
      resignationDate: today,
      lastWorkingDay: addMonthsIso(today, NOTICE_MONTHS),
      reason: "",
      resignationType: "VOLUNTARY" as ResignationType,
    };
  };
  const [form, setForm] = useState(emptyForm);
  // Until the employee picks a last working day, it follows the resignation date + notice period.
  const [lastDayTouched, setLastDayTouched] = useState(false);

  // Step 1 — resolve EmployeeProfile ID from auth User ID
  useEffect(() => {
    if (authUserId == null) return;
    employeeProfileApi
      .getForEmployeeAccount(authUserId, { email: user?.email })
      .then((profile) => {
        const id = profile.id ?? null;
        if (!id) {
          setProfileError("Your employee profile has no ID. Please contact HR.");
        } else {
          setProfileId(id);
          setEmployeeCode(profile.employeeCode?.trim() || null);
        }
      })
      .catch((err: Error) => {
        setProfileError(err.message || "Could not load your employee profile.");
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUserId]);

  // Step 2 — once we have the real profile ID, fetch resignations
  const load = async (empProfileId: number) => {
    setLoading(true);
    try {
      const data = await resignationApi.getByEmployee(empProfileId);
      setResignations(data.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1)));
      // The employee has now seen HR's decision: clear the sidebar badge.
      notificationApi
        .markResignationAsRead()
        .then(() => window.dispatchEvent(new Event(EMPLOYEE_BADGES_REFRESH_EVENT)))
        .catch(() => {});
    } catch {
      setToast({ message: "Failed to load resignations", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (profileId != null) load(profileId);
    else if (profileError) setLoading(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, profileError]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const activeResignation = useMemo(
    () =>
      resignations.find(
        (r) => r.status === "PENDING" || r.status === "APPROVED"
      ) ?? null,
    [resignations]
  );

  const hasActive = activeResignation !== null;

  const historyResignations = useMemo(
    () => resignations.filter((r) => r.id !== activeResignation?.id),
    [resignations, activeResignation]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileId == null) {
      setToast({ message: "Employee profile not loaded yet. Please wait.", type: "error" });
      return;
    }
    if (!form.resignationDate || !form.lastWorkingDay || !form.reason.trim()) {
      setToast({ message: "All fields are required", type: "error" });
      return;
    }
    if (form.lastWorkingDay < form.resignationDate) {
      setToast({
        message: "Last working day cannot be before resignation date",
        type: "error",
      });
      return;
    }
    setSubmitting(true);
    try {
      // Use profileId (EmployeeProfile.id), NOT authUserId (User.id)
      const created = await resignationApi.submit({
        employeeId: profileId,
        resignationDate: form.resignationDate,
        lastWorkingDay: form.lastWorkingDay,
        reason: form.reason.trim(),
        resignationType: form.resignationType,
      });
      setResignations((prev) => [created, ...prev]);
      setForm(emptyForm());
      setLastDayTouched(false);
      setToast({
        message: "Resignation submitted successfully. HR will review it shortly.",
        type: "success",
      });
    } catch (err: any) {
      setToast({ message: err.message || "Failed to submit resignation", type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (reason: string) => {
    if (withdrawTargetId == null) return;
    setWithdrawing(true);
    try {
      const updated = await resignationApi.withdraw(withdrawTargetId, reason);
      setResignations((prev) =>
        prev.map((r) => (r.id === updated.id ? updated : r))
      );
      setToast({ message: "Resignation withdrawn successfully", type: "success" });
      setShowWithdraw(false);
      setWithdrawTargetId(null);
    } catch (err: any) {
      setToast({ message: err.message || "Failed to withdraw", type: "error" });
    } finally {
      setWithdrawing(false);
    }
  };

  if (authUserId == null) {
    return (
      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-5 py-4 text-sm text-amber-200">
        Your session is missing required user information. Please log out and log in again.
      </div>
    );
  }

  if (profileError) {
    return (
      <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-5 py-4 text-sm text-rose-200 space-y-1">
        <p className="font-semibold">Could not load employee profile</p>
        <p className="text-rose-300/70">{profileError}</p>
      </div>
    );
  }

  return (
    <>
      <style>{`
        @keyframes scaleIn      { from { opacity:0; transform:scale(0.95); } to { opacity:1; transform:scale(1); } }
        @keyframes slideInRight { from { opacity:0; transform:translateX(16px); } to { opacity:1; transform:translateX(0); } }
      `}</style>

      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-2xl border shadow-2xl backdrop-blur-md text-sm font-medium ${
            toast.type === "success"
              ? "bg-emerald-500/20 border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/20 border-rose-500/30 text-rose-300"
          }`}
          style={{ animation: "slideInRight 0.3s ease" }}
        >
          <span>{toast.type === "success" ? "✅" : "❌"}</span>
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-2 opacity-60 hover:opacity-100 text-lg leading-none"
          >
            ×
          </button>
        </div>
      )}

      {/* Withdraw modal */}
      {showWithdraw && (
        <WithdrawModal
          loading={withdrawing}
          onConfirm={handleWithdraw}
          onCancel={() => {
            setShowWithdraw(false);
            setWithdrawTargetId(null);
          }}
        />
      )}

      <div className="space-y-8 max-w-3xl">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-white/90 tracking-tight">
            Resignation
          </h1>
          <p className="text-white/40 text-sm mt-1">
            Submit or manage your resignation request.
          </p>
          {profileId != null && (
            <p className="mt-2 inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-white/60">
              Employee ID:
              <span className="font-semibold text-white/85">
                {employeeCode ?? activeResignation?.employeeCode ?? "Not added yet. Please ask HR to add it."}
              </span>
            </p>
          )}
        </div>

        {/* Latest decision, when it was a rejection or a withdrawal by HR */}
        {!loading && !hasActive && resignations[0]?.status === "REJECTED" && (
          <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-5 py-4 text-sm text-rose-200 space-y-1">
            <p className="font-semibold">HR did not approve your resignation{resignations[0].approvedAt ? ` (${fmt(resignations[0].approvedAt)})` : ""}.</p>
            {resignations[0].hrComments && (
              <p className="text-rose-200/80 whitespace-pre-wrap break-words">HR comments: {resignations[0].hrComments}</p>
            )}
            <p className="text-rose-200/60 text-xs">You can still submit a new resignation below if you need to.</p>
          </div>
        )}
        {!loading && !hasActive && resignations[0]?.status === "COMPLETED" && (
          <div className="rounded-2xl border border-sky-500/25 bg-sky-500/10 px-5 py-4 text-sm text-sky-200">
            Your resignation is complete. Your last working day was {fmt(resignations[0].lastWorkingDay)}.
          </div>
        )}

        {/* Active resignation */}
        {loading ? (
          <div className="h-48 rounded-2xl bg-white/[0.04] animate-pulse" />
        ) : hasActive ? (
          <ActiveResignationCard
            r={activeResignation!}
            onWithdraw={() => {
              setWithdrawTargetId(activeResignation!.id);
              setShowWithdraw(true);
            }}
            onTaskUpdate={() => {
              if (profileId) load(profileId);
            }}
          />
        ) : (
          /* Submit form */
          <form
            onSubmit={handleSubmit}
            className="bg-[#13151e] border border-white/[0.06] rounded-2xl p-6 space-y-5"
          >
            <div>
              <h2 className="text-sm font-semibold text-white/80">
                Submit Resignation
              </h2>
              <p className="text-xs text-white/35 mt-0.5">
                Once submitted, HR will review and respond to your request.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Resignation Type */}
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-white/40 uppercase tracking-wider">
                  Resignation Type
                </label>
                <select
                  value={form.resignationType}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      resignationType: e.target.value as ResignationType,
                    }))
                  }
                  className="mt-1.5 w-full px-3 py-2.5 text-sm rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/90 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                >
                  {RESIGNATION_TYPES.map((t) => (
                    <option key={t} value={t} className="bg-[#1a1d28]">
                      {resignationTypeLabel(t)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Resignation Date */}
              <div>
                <label className="text-xs font-medium text-white/40 uppercase tracking-wider">
                  Resignation Date
                </label>
                <input
                  type="date"
                  required
                  value={form.resignationDate}
                  max={todayIso()}
                  onChange={(e) => {
                    const resignationDate = e.target.value;
                    setForm((f) => ({
                      ...f,
                      resignationDate,
                      lastWorkingDay:
                        !lastDayTouched && resignationDate
                          ? addMonthsIso(resignationDate, NOTICE_MONTHS)
                          : f.lastWorkingDay,
                    }));
                  }}
                  className="mt-1.5 w-full px-3 py-2.5 text-sm rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/90 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                />
              </div>

              {/* Last Working Day */}
              <div>
                <label className="text-xs font-medium text-white/40 uppercase tracking-wider">
                  Last Working Day
                </label>
                <input
                  type="date"
                  required
                  value={form.lastWorkingDay}
                  min={form.resignationDate || undefined}
                  onChange={(e) => {
                    setLastDayTouched(true);
                    setForm((f) => ({ ...f, lastWorkingDay: e.target.value }));
                  }}
                  className="mt-1.5 w-full px-3 py-2.5 text-sm rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/90 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                />
              </div>

              {/* Reason */}
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-white/40 uppercase tracking-wider">
                  Reason for Leaving
                </label>
                <textarea
                  required
                  rows={8}
                  maxLength={MAX_LETTER_LENGTH}
                  value={form.reason}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, reason: e.target.value }))
                  }
                  placeholder="Write your resignation letter or reason for leaving…"
                  className="mt-1.5 w-full px-3 py-2.5 text-sm rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/90 placeholder:text-white/20 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 resize-y"
                />
                <p className="mt-1 text-right text-[11px] text-white/30">
                  {form.reason.length.toLocaleString()} / {MAX_LETTER_LENGTH.toLocaleString()} characters
                </p>
              </div>
            </div>

            <NoticeHint resignationDate={form.resignationDate} lastWorkingDay={form.lastWorkingDay} />

            {/* Info banner */}
            <div className="bg-amber-500/8 border border-amber-500/15 rounded-xl px-4 py-3 text-xs text-amber-200/70 leading-relaxed">
              ⚠️ Once submitted, HR is notified by email and will review it. You
              can withdraw it yourself until HR approves it.
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                {submitting ? "Submitting…" : "Submit Resignation"}
              </button>
            </div>
          </form>
        )}

        {/* History */}
        {!loading && historyResignations.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold text-white/70 mb-3">
              Resignation History
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#13151e]">
              <table className="w-full text-sm min-w-[480px]">
                <thead>
                  <tr className="border-b border-white/[0.06] text-left text-[11px] uppercase tracking-wider text-white/30">
                    <th className="px-5 py-3 font-medium">Submitted</th>
                    <th className="px-5 py-3 font-medium">Last Day</th>
                    <th className="px-5 py-3 font-medium">Type</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {historyResignations.map((r) => (
                    <React.Fragment key={r.id}>
                      <tr className="hover:bg-white/[0.02] transition-colors">
                        <td className="px-5 py-4 text-white/70">{fmt(r.resignationDate)}</td>
                      <td className="px-5 py-4 text-white/60">{fmt(r.lastWorkingDay)}</td>
                      <td className="px-5 py-4 text-white/50 text-xs">{resignationTypeLabel(r.resignationType)}</td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex px-2.5 py-1 rounded-lg border text-xs font-medium ${resignationStatusBadgeClass(r.status)}`}>
                          {resignationStatusLabel(r.status)}
                        </span>
                        {r.hrComments && (
                          <p className="mt-1.5 max-w-xs text-[11px] text-white/40 whitespace-pre-wrap break-words">
                            {r.hrComments}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        {r.status === "PENDING" && (
                          <button
                            onClick={() => {
                              setWithdrawTargetId(r.id);
                              setShowWithdraw(true);
                            }}
                            className="text-xs text-white/30 hover:text-rose-400 underline-offset-2 hover:underline transition-colors"
                          >
                            Withdraw
                          </button>
                        )}
                      </td>
                    </tr>
                    <EmployeeOffboardingTasks resignation={r} asTableRow={true} />
                  </React.Fragment>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
