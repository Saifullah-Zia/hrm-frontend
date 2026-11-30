"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import apiClient from "@/lib/apiClient";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { BarChart3, Loader2, Mail, X } from "lucide-react";

interface Person {
  userId: number;
  name: string;
  team: string | null;
  checkIn?: string | null;
  minutesLate?: number;
  unpaid?: boolean;
}

interface Summary {
  date: string;
  shiftStart: string;
  graceMinutes: number;
  workingDay: boolean;
  dayNote: string | null;
  employees: number;
  present: number;
  late: Person[];
  absent: Person[];
  forgotCheckOut: Person[];
  onLeave: Person[];
  noRecord: Person[];
  /** Check-in saved at a time that does not belong to this shift; HR should correct it. */
  oddCheckIn?: Person[];
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return iso(d);
};
const longDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
};
const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
};

function Section({
  title,
  tone,
  people,
  detail,
}: {
  title: string;
  tone: string;
  people: Person[];
  detail: (p: Person) => string;
}) {
  if (people.length === 0) return null;
  return (
    <section>
      <h3 className={`text-xs font-semibold uppercase tracking-wider mb-2 ${tone}`}>
        {title} ({people.length})
      </h3>
      <ul className="rounded-xl border border-[#2A2D45] divide-y divide-[#2A2D45]">
        {people.map((p) => (
          <li key={`${title}-${p.userId}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0 truncate text-white/85">
              {p.name}
              {p.team && <span className="text-white/35"> · {p.team}</span>}
            </span>
            <span className="shrink-0 text-xs text-white/45">{detail(p)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "Daily summary" button for the Attendance pages. Shows the same report HR gets by email every
 * morning, for any date, and can email it to the signed-in admin.
 */
export default function DailySummaryButton() {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(yesterday);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const requestId = useRef(0);

  // Opened from the morning notification (…/attendance?summary=1).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("summary") === "1") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(true);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const load = useCallback(async (day: string) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    setSent(null);
    try {
      const res = await apiClient.get<Summary>("/api/attendance/daily-summary", { params: { date: day } });
      if (id === requestId.current) setSummary(res.data);
    } catch (err) {
      if (id === requestId.current) setError(getApiErrorMessage(err, "Could not load the summary"));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Data fetching: state is only set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) void load(date);
  }, [open, date, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const emailMe = async () => {
    setSending(true);
    setError(null);
    try {
      const res = await apiClient.post<{ sentTo: string }>("/api/attendance/daily-summary/email-me", null, { params: { date } });
      setSent(res.data.sentTo);
    } catch (err) {
      setError(getApiErrorMessage(err, "The email could not be sent"));
    } finally {
      setSending(false);
    }
  };

  const s = summary;
  const stats = s
    ? [
        { label: "Present", value: s.present, tone: "text-emerald-300" },
        { label: "Late", value: s.late.length, tone: "text-amber-300" },
        { label: "Absent", value: s.absent.length, tone: "text-red-300" },
        { label: "Forgot check-out", value: s.forgotCheckOut.length, tone: "text-violet-300" },
      ]
    : [];

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Yesterday's attendance: absent, late, forgot to check out"
        className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white/[0.06] text-white/70 border border-white/[0.08] text-sm font-medium hover:bg-white/[0.10] hover:text-white transition-colors w-full sm:w-auto"
      >
        <BarChart3 size={16} />
        Daily summary
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="daily-summary-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl shadow-2xl text-left"
          >
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#2A2D45]">
              <div>
                <h2 id="daily-summary-title" className="text-lg font-semibold text-white">
                  Daily attendance summary
                </h2>
                <p className="text-xs text-[#8B8FA8] mt-0.5">Emailed to Admins and Super Admins every morning at 9:00 AM</p>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/5">
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 px-6 py-3 border-b border-[#2A2D45]">
              <label htmlFor="summary-date" className="text-xs text-white/50">
                Shift date
              </label>
              <input
                id="summary-date"
                type="date"
                value={date}
                max={iso(new Date())}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="bg-[#0F1120] border border-[#2A2D45] rounded-lg px-3 py-1.5 text-sm text-white/85 [color-scheme:dark] focus:outline-none focus:border-[#FC0175]"
              />
              {loading && <Loader2 size={16} className="animate-spin text-[#FC0175]" />}
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-5">
              {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
              {s && (
                <>
                  <div>
                    <p className="text-white font-medium">{longDay(s.date)}</p>
                    <p className="text-xs text-white/40">
                      Shift start {time12(s.shiftStart)} · {s.graceMinutes} min grace · {s.employees} employees tracked
                    </p>
                  </div>

                  {!s.workingDay ? (
                    <p className="rounded-xl border border-[#2A2D45] px-4 py-6 text-center text-sm text-white/55">
                      {s.dayNote}: no shift was expected. No email is sent for this day.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {stats.map((x) => (
                          <div key={x.label} className="rounded-xl border border-[#2A2D45] bg-white/[0.02] px-3 py-3 text-center">
                            <p className={`text-2xl font-semibold ${x.tone}`}>{x.value}</p>
                            <p className="text-[11px] uppercase tracking-wider text-white/40">{x.label}</p>
                          </div>
                        ))}
                      </div>
                      <Section title="Absent" tone="text-red-300" people={s.absent} detail={() => ""} />
                      <Section
                        title="Late"
                        tone="text-amber-300"
                        people={s.late}
                        detail={(p) => `${p.checkIn ? `in ${p.checkIn}` : "check-in time missing"}${p.minutesLate ? ` · ${p.minutesLate} min after start` : ""}`}
                      />
                      <Section
                        title="Forgot to check out"
                        tone="text-violet-300"
                        people={s.forgotCheckOut}
                        detail={(p) => `${p.checkIn ? `in ${p.checkIn}` : "check-in time missing"} · closed automatically`}
                      />
                      <Section title="On leave" tone="text-sky-300" people={s.onLeave} detail={(p) => (p.unpaid ? "unpaid" : "")} />
                      <Section title="No attendance record" tone="text-white/60" people={s.noRecord} detail={() => "check this record"} />
                      <Section
                        title="Check-in time looks wrong"
                        tone="text-rose-300"
                        people={s.oddCheckIn ?? []}
                        detail={(p) => `saved as ${p.checkIn ?? "unknown time"}, outside this shift`}
                      />
                      {s.absent.length + s.late.length + s.forgotCheckOut.length === 0 && (
                        <p className="text-sm text-emerald-300">Everyone was on time and checked out. ✓</p>
                      )}
                    </>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 px-6 py-4 border-t border-[#2A2D45]">
              <p className="text-xs text-white/40">{sent ? <span className="text-emerald-300">Sent to {sent}</span> : "Wrong record? Correct it in the attendance list."}</p>
              <button
                onClick={emailMe}
                disabled={sending || loading || !s}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-medium transition-colors disabled:opacity-40"
              >
                {sending ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />}
                Email it to me
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
