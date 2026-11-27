"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import apiClient from "@/lib/apiClient";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { useAuthStore } from "@/store/authStore";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, Users, X } from "lucide-react";

// ─── types ───────────────────────────────────────────────────────────────────

interface CalendarLeave {
  id: number;
  userId: number;
  employeeName: string;
  departmentId: number | null;
  departmentName: string | null;
  type: string;
  status: "APPROVED" | "PENDING";
  startDate: string;
  endDate: string;
  durationDays: number | null;
}

interface CalendarResponse {
  leaves: CalendarLeave[];
  holidays: { date: string; name: string }[];
}

type View = "week" | "month";

// ─── date helpers (local dates as "yyyy-mm-dd", no time zones involved) ──────

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
const addDays = (d: Date, n: number) => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};
const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const today = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
};

function rangeFor(view: View, anchor: Date): { from: Date; to: Date } {
  if (view === "week") {
    const from = mondayOf(anchor);
    return { from, to: addDays(from, 6) };
  }
  // Exactly the month's days, so the whole month fits on one screen.
  return {
    from: new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12),
    to: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 12),
  };
}

const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-US", opts);
const fmtDay = (s: string) => fmt(parse(s), { weekday: "short", month: "short", day: "numeric" });

// ─── leave type colours ──────────────────────────────────────────────────────

const PALETTE = [
  { bar: "bg-sky-500/80", soft: "border-sky-400/70 text-sky-200", chip: "bg-sky-500" },
  { bar: "bg-violet-500/80", soft: "border-violet-400/70 text-violet-200", chip: "bg-violet-500" },
  { bar: "bg-rose-500/80", soft: "border-rose-400/70 text-rose-200", chip: "bg-rose-500" },
  { bar: "bg-teal-500/80", soft: "border-teal-400/70 text-teal-200", chip: "bg-teal-500" },
  { bar: "bg-amber-500/80", soft: "border-amber-400/70 text-amber-200", chip: "bg-amber-500" },
  { bar: "bg-fuchsia-500/80", soft: "border-fuchsia-400/70 text-fuchsia-200", chip: "bg-fuchsia-500" },
];
const KNOWN: Record<string, number> = { ANNUAL: 0, CASUAL: 1, SICK: 2, MATERNITY: 3, PATERNITY: 3, UNPAID: 4 };
const colourFor = (type: string) => {
  const key = (type || "").toUpperCase();
  if (key in KNOWN) return PALETTE[KNOWN[key]];
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};
const typeLabel = (type: string) =>
  (type || "Leave").toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// ─── page ────────────────────────────────────────────────────────────────────

export default function LeaveCalendarPage() {
  const role = useAuthStore((s) => s.user?.role);
  const approvalsHref = role === "SUPERADMIN" ? "/dashboard/superadmin/leaves" : "/dashboard/admin/leaves";

  const [view, setView] = useState<View>("week");
  const [anchor, setAnchor] = useState<Date>(today);
  const [team, setTeam] = useState<string>("ALL");
  const [showPending, setShowPending] = useState(true);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CalendarLeave | null>(null);
  const requestId = useRef(0);

  const { from, to } = useMemo(() => rangeFor(view, anchor), [view, anchor]);
  const days = useMemo(() => {
    const list: Date[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) list.push(d);
    return list;
  }, [from, to]);
  const todayIso = iso(today());

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const res = await apiClient.get<CalendarResponse>("/api/leave/calendar", {
        params: { from: iso(from), to: iso(to), includePending: true },
      });
      if (id !== requestId.current) return; // a newer range was requested meanwhile
      setData(res.data);
      setError(null);
    } catch (err) {
      if (id === requestId.current) setError(getApiErrorMessage(err, "Could not load the leave calendar"));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    // Data fetching: state is only set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const holidays = useMemo(() => new Map((data?.holidays ?? []).map((h) => [h.date, h.name])), [data]);

  const teams = useMemo(() => {
    const names = new Set<string>();
    (data?.leaves ?? []).forEach((l) => names.add(l.departmentName ?? ""));
    return [...names].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
  }, [data]);

  const leaves = useMemo(
    () =>
      (data?.leaves ?? []).filter(
        (l) => (showPending || l.status === "APPROVED") && (team === "ALL" || (l.departmentName ?? "") === team)
      ),
    [data, showPending, team]
  );

  /** Team → employees → their leaves. */
  const groups = useMemo(() => {
    const byTeam = new Map<string, Map<number, { name: string; leaves: CalendarLeave[] }>>();
    for (const l of leaves) {
      const t = l.departmentName ?? "";
      if (!byTeam.has(t)) byTeam.set(t, new Map());
      const people = byTeam.get(t)!;
      if (!people.has(l.userId)) people.set(l.userId, { name: l.employeeName, leaves: [] });
      people.get(l.userId)!.leaves.push(l);
    }
    return [...byTeam.entries()]
      .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
      .map(([name, people]) => ({
        name: name || "No team",
        people: [...people.entries()]
          .map(([userId, p]) => ({ userId, ...p }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }));
  }, [leaves]);

  const onLeaveToday = useMemo(
    () => leaves.filter((l) => l.status === "APPROVED" && l.startDate <= todayIso && l.endDate >= todayIso),
    [leaves, todayIso]
  );
  const peopleInView = useMemo(() => new Set(leaves.map((l) => l.userId)).size, [leaves]);
  const pendingInView = (data?.leaves ?? []).filter(
    (l) => l.status === "PENDING" && (team === "ALL" || (l.departmentName ?? "") === team)
  ).length;
  const typesInView = useMemo(() => [...new Set(leaves.map((l) => l.type))].sort(), [leaves]);

  const step = (dir: -1 | 1) =>
    setAnchor((a) => (view === "week" ? addDays(a, 7 * dir) : new Date(a.getFullYear(), a.getMonth() + dir, 1, 12)));

  const title =
    view === "week"
      ? `${fmt(from, { month: "short", day: "numeric" })} to ${fmt(to, { month: "short", day: "numeric", year: "numeric" })}`
      : fmt(anchor, { month: "long", year: "numeric" });

  const cellWidth = view === "week" ? "minmax(64px, 1fr)" : "minmax(26px, 1fr)";
  const gridTemplate = `minmax(140px, 200px) repeat(${days.length}, ${cellWidth})`;
  const inMonth = (d: Date) => view === "week" || d.getMonth() === anchor.getMonth();

  return (
    <div className="min-h-screen bg-[#070918] text-[#E2E4F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white">Leave Calendar</h1>
            <p className="text-sm text-[#8B8FA8] mt-1">Who is on leave, team by team</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-[#0D0F1E] border border-[#2A2D45] rounded-xl p-1">
              {(["week", "month"] as View[]).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                    view === v ? "bg-[#FC0175] text-white" : "text-[#8B8FA8] hover:text-white"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
            <select
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              aria-label="Team"
              className="bg-[#0D0F1E] border border-[#2A2D45] rounded-xl px-3 py-2 text-sm text-white/80 focus:outline-none focus:border-[#FC0175]"
            >
              <option value="ALL">All teams</option>
              {teams.map((t) => (
                <option key={t || "none"} value={t}>
                  {t || "No team"}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#2A2D45] bg-[#0D0F1E] text-sm text-white/70 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showPending}
                onChange={(e) => setShowPending(e.target.checked)}
                className="accent-[#FC0175]"
              />
              Show pending
            </label>
          </div>
        </div>

        {/* Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
          <div className="bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl px-5 py-4">
            <p className="text-xs text-[#8B8FA8] uppercase tracking-wider">On leave today</p>
            <p className="mt-1 text-2xl font-semibold text-white">{onLeaveToday.length}</p>
            {onLeaveToday.length > 0 && (
              <p className="mt-1 text-xs text-white/45 truncate" title={onLeaveToday.map((l) => l.employeeName).join(", ")}>
                {onLeaveToday.map((l) => l.employeeName).join(", ")}
              </p>
            )}
          </div>
          <div className="bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl px-5 py-4">
            <p className="text-xs text-[#8B8FA8] uppercase tracking-wider">People on leave this {view}</p>
            <p className="mt-1 text-2xl font-semibold text-sky-300">{peopleInView}</p>
          </div>
          <Link
            href={approvalsHref}
            className="bg-[#0D0F1E] border border-[#2A2D45] hover:border-white/20 rounded-2xl px-5 py-4 transition-colors"
          >
            <p className="text-xs text-[#8B8FA8] uppercase tracking-wider">Pending requests in view</p>
            <p className={`mt-1 text-2xl font-semibold ${pendingInView ? "text-amber-300" : "text-white/60"}`}>{pendingInView}</p>
            {pendingInView > 0 && <p className="mt-1 text-xs text-[#FC0175]">Review in Leave Approvals →</p>}
          </Link>
        </div>

        {/* Calendar */}
        <div className="bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#2A2D45]">
            <div className="flex items-center gap-1">
              <button
                onClick={() => step(-1)}
                aria-label={`Previous ${view}`}
                className="p-2 rounded-lg text-white/50 hover:text-white hover:bg-white/5"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                onClick={() => setAnchor(today())}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[#2A2D45] text-white/70 hover:text-white hover:bg-white/5"
              >
                Today
              </button>
              <button
                onClick={() => step(1)}
                aria-label={`Next ${view}`}
                className="p-2 rounded-lg text-white/50 hover:text-white hover:bg-white/5"
              >
                <ChevronRight size={18} />
              </button>
              <h2 className="ml-2 text-sm sm:text-base font-semibold text-white">{title}</h2>
              {loading && <Loader2 size={16} className="ml-2 animate-spin text-[#FC0175]" />}
            </div>
            {typesInView.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/55">
                {typesInView.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-sm ${colourFor(t).chip}`} />
                    {typeLabel(t)}
                  </span>
                ))}
                {showPending && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-white/60" />
                    Pending
                  </span>
                )}
              </div>
            )}
          </div>

          {error ? (
            <div className="py-16 text-center text-sm text-red-300">
              {error}{" "}
              <button onClick={() => void load()} className="ml-2 text-[#FC0175] hover:underline">
                Try again
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-max" style={{ minWidth: "100%" }}>
                {/* Day header */}
                <div className="grid border-b border-[#2A2D45] bg-white/[0.02]" style={{ gridTemplateColumns: gridTemplate }}>
                  <div className="sticky left-0 z-10 bg-[#0F1122] px-4 py-2 text-xs text-[#8B8FA8] uppercase tracking-wider">
                    Employee
                  </div>
                  {days.map((d) => {
                    const key = iso(d);
                    const weekend = d.getDay() === 0 || d.getDay() === 6;
                    const holiday = holidays.get(key);
                    const isToday = key === todayIso;
                    return (
                      <div
                        key={key}
                        title={holiday ?? undefined}
                        className={`px-1 py-2 text-center border-l border-white/[0.04] ${weekend || holiday ? "bg-white/[0.03]" : ""} ${
                          inMonth(d) ? "" : "opacity-40"
                        }`}
                      >
                        <div className={`text-[10px] uppercase ${isToday ? "text-[#FC0175]" : "text-white/35"}`}>
                          {view === "week" ? fmt(d, { weekday: "short" }) : fmt(d, { weekday: "narrow" })}
                        </div>
                        <div
                          className={`mx-auto mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                            isToday ? "bg-[#FC0175] text-white font-semibold" : "text-white/75"
                          }`}
                        >
                          {d.getDate()}
                        </div>
                        {holiday && view === "week" && (
                          <div className="mt-0.5 truncate text-[10px] text-emerald-300/80">{holiday}</div>
                        )}
                        {holiday && view === "month" && <div className="mx-auto mt-0.5 h-1 w-1 rounded-full bg-emerald-400" />}
                      </div>
                    );
                  })}
                </div>

                {/* Rows */}
                {!loading && groups.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                    <CalendarDays size={28} className="text-[#2A2D45]" />
                    <p className="text-sm text-[#8B8FA8]">Nobody is on leave in this {view}.</p>
                  </div>
                ) : (
                  groups.map((g) => (
                    <div key={g.name}>
                      <div className="sticky left-0 flex items-center gap-2 px-4 py-2 bg-white/[0.025] border-b border-[#2A2D45] text-xs font-semibold text-white/60">
                        <Users size={13} />
                        {g.name}
                        <span className="font-normal text-white/35">· {g.people.length}</span>
                      </div>
                      {g.people.map((p) => (
                        <div
                          key={p.userId}
                          className="relative grid border-b border-white/[0.04] min-h-[44px]"
                          style={{ gridTemplateColumns: gridTemplate }}
                        >
                          <div className="sticky left-0 z-10 bg-[#0D0F1E] px-4 py-2.5 text-sm text-white/85 truncate" style={{ gridRow: 1 }}>
                            {p.name}
                          </div>
                          {days.map((d, i) => {
                            const key = iso(d);
                            const off = d.getDay() === 0 || d.getDay() === 6 || holidays.has(key);
                            return (
                              <div
                                key={key}
                                className={`border-l border-white/[0.04] ${off ? "bg-white/[0.03]" : ""} ${
                                  key === todayIso ? "bg-[#FC0175]/[0.06]" : ""
                                }`}
                                style={{ gridRow: 1, gridColumn: i + 2 }}
                              />
                            );
                          })}
                          {p.leaves.map((l) => {
                            const start = Math.max(0, days.findIndex((d) => iso(d) >= l.startDate));
                            let end = days.length - 1;
                            for (let i = days.length - 1; i >= 0; i--) {
                              if (iso(days[i]) <= l.endDate) {
                                end = i;
                                break;
                              }
                            }
                            if (end < start) return null;
                            const c = colourFor(l.type);
                            const pending = l.status === "PENDING";
                            return (
                              <button
                                key={l.id}
                                onClick={() => setSelected(l)}
                                title={`${p.name} · ${typeLabel(l.type)}${pending ? " (pending)" : ""} · ${fmtDay(l.startDate)} to ${fmtDay(l.endDate)}`}
                                className={`z-[5] my-2 mx-0.5 rounded-md px-2 text-left text-[11px] font-medium truncate transition-transform hover:scale-y-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                                  pending ? `border border-dashed bg-transparent ${c.soft}` : `${c.bar} text-white`
                                }`}
                                style={{ gridRow: 1, gridColumn: `${start + 2} / ${end + 3}` }}
                              >
                                {view === "week" || end - start >= 2 ? typeLabel(l.type) : ""}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Leave details */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setSelected(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="leave-title" className="text-lg font-semibold text-white">
                  {selected.employeeName}
                </h2>
                <p className="text-xs text-white/40 mt-0.5">{selected.departmentName ?? "No team"}</p>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Close" className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5">
                <X size={18} />
              </button>
            </div>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-white/45">Type</dt>
                <dd className="text-white/85 inline-flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-sm ${colourFor(selected.type).chip}`} />
                  {typeLabel(selected.type)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-white/45">Status</dt>
                <dd className={selected.status === "PENDING" ? "text-amber-300" : "text-emerald-300"}>
                  {selected.status === "PENDING" ? "Pending approval" : "Approved"}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-white/45">From</dt>
                <dd className="text-white/85">{fmtDay(selected.startDate)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-white/45">To</dt>
                <dd className="text-white/85">{fmtDay(selected.endDate)}</dd>
              </div>
              {selected.durationDays != null && (
                <div className="flex justify-between gap-4">
                  <dt className="text-white/45">Working days</dt>
                  <dd className="text-white/85">{selected.durationDays}</dd>
                </div>
              )}
            </dl>
            {selected.status === "PENDING" && (
              <Link
                href={approvalsHref}
                className="mt-6 flex w-full items-center justify-center rounded-xl bg-[#FC0175] hover:bg-[#d40068] px-4 py-2.5 text-sm font-medium text-white transition-colors"
              >
                Review in Leave Approvals
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
