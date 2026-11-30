"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import apiClient from "@/lib/apiClient";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { AlertTriangle, ArrowRight, Clock3, Loader2, X } from "lucide-react";

interface Row {
  id: number;
  userId: number;
  name: string;
  checkIn: string;
  checkOut: string | null;
  autoCheckOut: boolean;
  status: string;
  newCheckIn: string;
  newCheckOut: string | null;
  newStatus: string;
  looksWrong: boolean;
  problem: string | null;
}

interface Preview {
  rows: Row[];
  applied: number;
  skipped: number;
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-30T18:03:00" → "Nov 30, 6:03 PM" (shown exactly as stored, Pakistan time). */
function fmt(value: string | null): string {
  if (!value) return "Not recorded";
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return value;
  let h = Number(m[4]);
  const period = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${h}:${m[5]} ${period}`;
}

const STATUS_TONE: Record<string, string> = {
  PRESENT: "text-emerald-300",
  LATE: "text-amber-300",
};

/**
 * "Fix times" for the Attendance page: move the check-in times of many records on one day by
 * the same amount (for example when the fingerprint device clock was wrong), with a preview.
 */
export default function BulkTimeFixButton({ onDone }: { onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => iso(new Date()));
  const [direction, setDirection] = useState<1 | -1>(1);
  const [hours, setHours] = useState(0);
  const [mins, setMins] = useState(0);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const requestId = useRef(0);
  const lastDate = useRef<string | null>(null);

  const minutes = direction * (hours * 60 + mins);

  // Suggest the amount from the device clock, if HRM has seen it is wrong.
  useEffect(() => {
    if (!open) return;
    apiClient
      .get<{ clockOffsetMinutes?: number | null }>("/api/attendance/device-status")
      .then((res) => {
        const offset = res.data.clockOffsetMinutes;
        if (offset === null || offset === undefined || Math.abs(offset) <= 10) return;
        const fix = -offset;
        const abs = Math.abs(fix);
        setDirection(fix >= 0 ? 1 : -1);
        setHours(Math.floor(abs / 60));
        setMins(abs % 60);
        setSuggestion(
          `Filled in from the fingerprint device clock, which is ${Math.floor(abs / 60)} h ${abs % 60} min ${offset < 0 ? "behind" : "ahead"}.`
        );
      })
      .catch(() => {});
  }, [open]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.post<Preview>("/api/attendance/bulk-adjust", { date, minutes, dryRun: true });
      if (id !== requestId.current) return;
      setPreview(res.data);
      // New date: tick the records that look wrong. Same date: keep the person's choices.
      if (lastDate.current !== date) {
        lastDate.current = date;
        setSelected(new Set(res.data.rows.filter((r) => r.looksWrong).map((r) => r.id)));
      }
    } catch (err) {
      if (id === requestId.current) setError(getApiErrorMessage(err, "Could not load the records."));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [date, minutes]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // A problem (new time outside the shift) only matters once an amount is chosen.
  const rows = useMemo(
    () => (preview?.rows ?? []).map((r) => ({ ...r, problem: minutes !== 0 ? r.problem : null })),
    [preview, minutes]
  );
  const selectable = rows.filter((r) => !r.problem);
  const chosen = selectable.filter((r) => selected.has(r.id));
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;
  const wrongCount = rows.filter((r) => r.looksWrong).length;

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const apply = async () => {
    if (chosen.length === 0 || minutes === 0) return;
    setApplying(true);
    setError(null);
    try {
      const res = await apiClient.post<Preview>("/api/attendance/bulk-adjust", {
        date,
        minutes,
        ids: chosen.map((r) => r.id),
        dryRun: false,
      });
      setResult(
        `${res.data.applied} ${res.data.applied === 1 ? "record" : "records"} corrected` +
          (res.data.skipped ? `, ${res.data.skipped} skipped` : "") +
          "."
      );
      lastDate.current = null;
      setSelected(new Set());
      setDirection(1);
      setHours(0);
      setMins(0);
      setSuggestion(null);
      onDone?.();
    } catch (err) {
      setError(getApiErrorMessage(err, "The times could not be saved."));
    } finally {
      setApplying(false);
    }
  };

  const numberInput =
    "w-16 bg-[#0F1120] border border-[#2A2D45] rounded-lg px-2 py-1.5 text-sm text-white/90 text-center focus:outline-none focus:border-[#FC0175]";

  return (
    <>
      <button
        onClick={() => {
          setResult(null);
          setOpen(true);
        }}
        title="Correct the check-in times of many records at once"
        className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white/[0.06] text-white/70 border border-white/[0.08] text-sm font-medium hover:bg-white/[0.10] hover:text-white transition-colors w-full sm:w-auto"
      >
        <Clock3 size={16} />
        Fix times
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="time-fix-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl shadow-2xl text-left"
          >
            <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[#2A2D45]">
              <div>
                <h2 id="time-fix-title" className="text-lg font-semibold text-white">
                  Fix attendance times
                </h2>
                <p className="text-xs text-[#8B8FA8] mt-0.5">Move the check-in times of the people you tick by the same amount. Check the new times, then apply.</p>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/5">
                <X size={18} />
              </button>
            </div>

            {/* controls */}
            <div className="px-5 sm:px-6 py-4 border-b border-[#2A2D45] space-y-3">
              <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-white/50">Shift date</span>
                  <input
                    type="date"
                    value={date}
                    max={iso(new Date())}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setResult(null);
                      setDate(e.target.value);
                    }}
                    className="bg-[#0F1120] border border-[#2A2D45] rounded-lg px-3 py-1.5 text-sm text-white/85 [color-scheme:dark] focus:outline-none focus:border-[#FC0175]"
                  />
                </label>
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-white/50">Move times</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Direction"
                      value={direction}
                      onChange={(e) => setDirection(Number(e.target.value) as 1 | -1)}
                      className="bg-[#0F1120] border border-[#2A2D45] rounded-lg px-2 py-1.5 text-sm text-white/90 [color-scheme:dark] focus:outline-none focus:border-[#FC0175]"
                    >
                      <option value={1}>later by</option>
                      <option value={-1}>earlier by</option>
                    </select>
                    <input
                      aria-label="Hours"
                      type="number"
                      min={0}
                      max={24}
                      value={hours}
                      onChange={(e) => setHours(Math.max(0, Math.min(24, Number(e.target.value) || 0)))}
                      className={numberInput}
                    />
                    <span className="text-sm text-white/50">hours</span>
                    <input
                      aria-label="Minutes"
                      type="number"
                      min={0}
                      max={59}
                      value={mins}
                      onChange={(e) => setMins(Math.max(0, Math.min(59, Number(e.target.value) || 0)))}
                      className={numberInput}
                    />
                    <span className="text-sm text-white/50">minutes</span>
                  </div>
                </div>
                {loading && <Loader2 size={16} className="animate-spin text-[#FC0175] mb-2" />}
              </div>
              {suggestion && <p className="text-xs text-sky-300">{suggestion}</p>}
              {wrongCount > 0 && (
                <p className="flex items-center gap-1.5 text-xs text-amber-200">
                  <AlertTriangle size={13} />
                  {wrongCount} {wrongCount === 1 ? "record has a check-in time" : "records have check-in times"} outside this shift. They are ticked for you.
                </p>
              )}
            </div>

            {/* records */}
            <div className="flex-1 overflow-y-auto">
              {error && (
                <p role="alert" className="m-5 text-sm text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
              {result && (
                <p role="status" className="m-5 text-sm text-emerald-200 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
                  {result}
                </p>
              )}
              {preview && rows.length === 0 && !loading && (
                <p className="px-6 py-10 text-center text-sm text-white/50">No check-ins recorded for this date.</p>
              )}
              {rows.length > 0 && (
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-[#0D0F1E] z-10">
                    <tr className="border-b border-[#2A2D45] text-left text-[11px] font-semibold uppercase tracking-wider text-white/35">
                      <th className="pl-5 sm:pl-6 pr-2 py-3 w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all"
                          checked={allChosen}
                          onChange={() => setSelected(allChosen ? new Set() : new Set(selectable.map((r) => r.id)))}
                          className="h-4 w-4 accent-[#FC0175]"
                        />
                      </th>
                      <th className="px-2 py-3">Employee</th>
                      <th className="px-2 py-3">Check-in</th>
                      <th className="px-2 py-3 hidden md:table-cell">Check-out</th>
                      <th className="px-2 pr-5 sm:pr-6 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1D35]">
                    {rows.map((r) => {
                      const on = selected.has(r.id) && !r.problem;
                      const changes = minutes !== 0;
                      return (
                        <tr
                          key={r.id}
                          onClick={() => !r.problem && toggle(r.id)}
                          className={`${r.problem ? "opacity-50" : "cursor-pointer hover:bg-white/[0.02]"} ${on ? "bg-[#FC0175]/[0.04]" : ""}`}
                        >
                          <td className="pl-5 sm:pl-6 pr-2 py-2.5 align-top">
                            <input
                              type="checkbox"
                              aria-label={`Select ${r.name}`}
                              checked={on}
                              disabled={!!r.problem}
                              onChange={() => toggle(r.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="h-4 w-4 mt-0.5 accent-[#FC0175]"
                            />
                          </td>
                          <td className="px-2 py-2.5 align-top">
                            <p className="text-white/85">{r.name}</p>
                            {r.looksWrong && <p className="text-[11px] text-amber-300">Check-in outside this shift</p>}
                            {r.problem && changes && <p className="text-[11px] text-rose-300">{r.problem}</p>}
                          </td>
                          <td className="px-2 py-2.5 align-top whitespace-nowrap">
                            <span className={on && changes ? "text-white/35 line-through" : "text-white/75"}>{fmt(r.checkIn)}</span>
                            {on && changes && (
                              <span className="flex items-center gap-1 text-white">
                                <ArrowRight size={12} className="text-[#FC0175]" />
                                {fmt(r.newCheckIn)}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top whitespace-nowrap hidden md:table-cell">
                            {r.checkOut && on && changes && !r.autoCheckOut ? (
                              <>
                                <span className="text-white/35 line-through">{fmt(r.checkOut)}</span>
                                <span className="flex items-center gap-1 text-white">
                                  <ArrowRight size={12} className="text-[#FC0175]" />
                                  {fmt(r.newCheckOut)}
                                </span>
                              </>
                            ) : (
                              <span className="text-white/60">
                                {fmt(r.checkOut)}
                                {r.autoCheckOut && r.checkOut && <span className="block text-[11px] text-white/35">automatic, kept</span>}
                              </span>
                            )}
                          </td>
                          <td className="px-2 pr-5 sm:pr-6 py-2.5 align-top whitespace-nowrap">
                            <span className={on && changes && r.newStatus !== r.status ? "text-white/35 line-through" : STATUS_TONE[r.status] ?? "text-white/60"}>
                              {r.status}
                            </span>
                            {on && changes && r.newStatus !== r.status && (
                              <span className={`flex items-center gap-1 ${STATUS_TONE[r.newStatus] ?? "text-white"}`}>
                                <ArrowRight size={12} className="text-[#FC0175]" />
                                {r.newStatus}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#2A2D45]">
              <p className="text-xs text-white/40">
                {chosen.length} of {rows.length} selected · automatic check-outs are already correct and are not moved
              </p>
              <div className="flex gap-2">
                <button onClick={() => setOpen(false)} className="px-4 py-2.5 text-sm text-white/60 border border-[#2A2D45] rounded-xl hover:bg-white/5 hover:text-white">
                  Close
                </button>
                <button
                  onClick={apply}
                  disabled={applying || loading || chosen.length === 0 || minutes === 0}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-medium disabled:opacity-40"
                >
                  {applying && <Loader2 size={15} className="animate-spin" />}
                  {minutes === 0 ? "Choose how much to move" : `Apply to ${chosen.length} ${chosen.length === 1 ? "record" : "records"}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
