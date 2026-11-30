"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import apiClient from "@/lib/apiClient";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, Loader2, X } from "lucide-react";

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
  shiftStart: string | null;
  suggestedMinutes: number | null;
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
const timeOnly = (value: string | null) => fmt(value).split(", ")[1] ?? fmt(value);

/** 900 → "15 hours later", -90 → "1 hour 30 minutes earlier" */
function amountText(minutes: number): string {
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const parts = [h ? `${h} ${h === 1 ? "hour" : "hours"}` : "", m ? `${m} ${m === 1 ? "minute" : "minutes"}` : ""].filter(Boolean);
  return `${parts.join(" ") || "0 minutes"} ${minutes >= 0 ? "later" : "earlier"}`;
}

const STATUS_TONE: Record<string, string> = { PRESENT: "text-emerald-300", LATE: "text-amber-300" };

/**
 * "Fix times" for the Attendance page. HRM spots check-ins saved at the wrong time (for example
 * when the fingerprint device clock was wrong), suggests how far to move them, and fixes all the
 * ticked records with one click.
 */
export default function BulkTimeFixButton({ onDone }: { onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => iso(new Date()));
  const [minutes, setMinutes] = useState(0);
  const [suggested, setSuggested] = useState<number | null>(null);
  const [showAmount, setShowAmount] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const requestId = useRef(0);
  const lastDate = useRef<string | null>(null);
  const deviceFix = useRef<number | null>(null);

  // The device clock, if HRM has seen it is wrong, gives the exact amount.
  useEffect(() => {
    if (!open) return;
    apiClient
      .get<{ clockOffsetMinutes?: number | null }>("/api/attendance/device-status")
      .then((res) => {
        const offset = res.data.clockOffsetMinutes;
        deviceFix.current = offset !== null && offset !== undefined && Math.abs(offset) > 10 ? -offset : null;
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
      if (lastDate.current !== date) {
        // A new day: tick the wrong ones and fill in the suggested amount.
        lastDate.current = date;
        setSelected(new Set(res.data.rows.filter((r) => r.looksWrong).map((r) => r.id)));
        const anyWrong = res.data.rows.some((r) => r.looksWrong);
        const suggestion = anyWrong ? deviceFix.current ?? res.data.suggestedMinutes : null;
        setSuggested(suggestion);
        setShowAmount(!suggestion);
        if (suggestion && suggestion !== minutes) setMinutes(suggestion);
      }
    } catch (err) {
      if (id === requestId.current) setError(getApiErrorMessage(err, "Could not load the records."));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [date, minutes]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void load(), 200);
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
  const wrong = rows.filter((r) => r.looksWrong);
  const blockedTicked = rows.filter((r) => r.problem && selected.has(r.id)).length;
  const example = rows.find((r) => r.looksWrong && selected.has(r.id) && !r.problem) ?? rows.find((r) => r.looksWrong);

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
        `Done. ${res.data.applied} ${res.data.applied === 1 ? "record" : "records"} corrected` +
          (res.data.skipped ? `, ${res.data.skipped} skipped` : "") +
          "."
      );
      lastDate.current = null;
      setMinutes(0);
      setSuggested(null);
      onDone?.();
    } catch (err) {
      setError(getApiErrorMessage(err, "The times could not be saved."));
    } finally {
      setApplying(false);
    }
  };

  const direction = minutes < 0 ? -1 : 1;
  const absH = Math.floor(Math.abs(minutes) / 60);
  const absM = Math.abs(minutes) % 60;
  const setParts = (dir: number, h: number, m: number) => setMinutes(dir * (Math.max(0, Math.min(24, h)) * 60 + Math.max(0, Math.min(59, m))));
  const numberInput =
    "w-16 bg-[#0F1120] border border-[#2A2D45] rounded-lg px-2 py-1.5 text-sm text-white/90 text-center focus:outline-none focus:border-[#FC0175]";
  const step = (n: number) => (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FC0175]/15 text-xs font-semibold text-[#FF7AB8]">{n}</span>
  );

  return (
    <>
      <button
        onClick={() => {
          setResult(null);
          lastDate.current = null;
          setOpen(true);
        }}
        title="Correct wrong check-in times for a whole day at once"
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
                <p className="text-xs text-[#8B8FA8] mt-0.5">For check-ins saved at the wrong time, for example when the fingerprint device clock was wrong.</p>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/5">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="px-5 sm:px-6 py-4 space-y-4 border-b border-[#2A2D45]">
                {/* step 1 */}
                <div className="flex items-center gap-3">
                  {step(1)}
                  <label htmlFor="fix-date" className="text-sm text-white/80">
                    Day
                  </label>
                  <input
                    id="fix-date"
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
                  {loading && <Loader2 size={16} className="animate-spin text-[#FC0175]" />}
                </div>

                {/* step 2 */}
                <div className="flex gap-3">
                  {step(2)}
                  <div className="flex-1 min-w-0 space-y-2">
                    {preview && wrong.length === 0 && !result ? (
                      <p className="text-sm text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 size={15} /> No wrong check-in times on this day. Nothing to fix.
                      </p>
                    ) : (
                      <div className="rounded-xl border border-[#FC0175]/30 bg-[#FC0175]/[0.06] px-4 py-3">
                        <p className="text-sm text-white">
                          {wrong.length} {wrong.length === 1 ? "person's check-in is" : "people's check-ins are"} at the wrong time.
                          {minutes !== 0 && (
                            <>
                              {" "}
                              Move {chosen.length === 1 ? "it" : "them"} <span className="font-semibold text-[#FF7AB8]">{amountText(minutes)}</span>.
                            </>
                          )}
                        </p>
                        {example && minutes !== 0 && !example.problem && (
                          <p className="text-xs text-white/60 mt-1">
                            Example: {example.name} {timeOnly(example.checkIn)} <ArrowRight size={11} className="inline text-[#FC0175]" />{" "}
                            <span className="text-white">{timeOnly(example.newCheckIn)}</span>
                            {preview?.shiftStart && <> (shift starts {timeOnly(preview.shiftStart)})</>}
                          </p>
                        )}
                        {suggested !== null && minutes === suggested && (
                          <p className="text-[11px] text-sky-300 mt-1">HRM worked this out from the wrong times. Check the new times below.</p>
                        )}
                      </div>
                    )}

                    {blockedTicked > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
                        <AlertTriangle size={13} />
                        With this amount, {blockedTicked} ticked {blockedTicked === 1 ? "record lands" : "records land"} outside the shift and will not be changed.
                        {suggested !== null && suggested !== minutes && (
                          <button onClick={() => setMinutes(suggested)} className="rounded-lg bg-[#FC0175] px-2.5 py-1 font-semibold text-white hover:bg-[#d40068]">
                            Use the suggestion: {amountText(suggested)}
                          </button>
                        )}
                      </div>
                    )}

                    {!showAmount ? (
                      <button onClick={() => setShowAmount(true)} className="text-xs text-white/50 hover:text-white underline underline-offset-2">
                        Change the amount
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-white/50">Move check-ins</span>
                        <input aria-label="Hours" type="number" min={0} max={24} value={absH} onChange={(e) => setParts(direction, Number(e.target.value) || 0, absM)} className={numberInput} />
                        <span className="text-xs text-white/50">hours</span>
                        <input aria-label="Minutes" type="number" min={0} max={59} value={absM} onChange={(e) => setParts(direction, absH, Number(e.target.value) || 0)} className={numberInput} />
                        <span className="text-xs text-white/50">minutes</span>
                        <select
                          aria-label="Direction"
                          value={direction}
                          onChange={(e) => setParts(Number(e.target.value), absH, absM)}
                          className="bg-[#0F1120] border border-[#2A2D45] rounded-lg px-2 py-1.5 text-sm text-white/90 [color-scheme:dark] focus:outline-none focus:border-[#FC0175]"
                        >
                          <option value={1}>later</option>
                          <option value={-1}>earlier</option>
                        </select>
                        {suggested !== null && suggested !== minutes && (
                          <button onClick={() => setMinutes(suggested)} className="text-xs text-[#FF7AB8] hover:underline">
                            Back to suggestion
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* step 3 */}
                <div className="flex items-center gap-3">
                  {step(3)}
                  <p className="text-sm text-white/80">
                    Check the ticks below (the wrong ones are ticked for you), then press <span className="text-white font-medium">Apply</span>.
                  </p>
                </div>
              </div>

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
              {preview && rows.length === 0 && !loading && <p className="px-6 py-10 text-center text-sm text-white/50">No check-ins recorded for this day.</p>}

              {rows.length > 0 && (
                <table className="w-full text-sm">
                  <thead>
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
                      <th className="px-2 pr-5 sm:pr-6 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1D35]">
                    {rows.map((r) => {
                      const on = selected.has(r.id) && !r.problem;
                      const moves = on && minutes !== 0;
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
                            {r.looksWrong && !moves && <p className="text-[11px] text-amber-300">Wrong time</p>}
                            {r.problem && <p className="text-[11px] text-rose-300">This amount puts it outside the shift</p>}
                          </td>
                          <td className="px-2 py-2.5 align-top whitespace-nowrap">
                            {moves ? (
                              <span className="flex flex-wrap items-center gap-x-2">
                                <span className="text-white/35 line-through">{timeOnly(r.checkIn)}</span>
                                <ArrowRight size={12} className="text-[#FC0175]" />
                                <span className="text-white">{fmt(r.newCheckIn)}</span>
                              </span>
                            ) : (
                              <span className="text-white/75">{fmt(r.checkIn)}</span>
                            )}
                          </td>
                          <td className="px-2 pr-5 sm:pr-6 py-2.5 align-top whitespace-nowrap">
                            {moves && r.newStatus !== r.status ? (
                              <span className="flex items-center gap-2">
                                <span className="text-white/35 line-through">{r.status}</span>
                                <ArrowRight size={12} className="text-[#FC0175]" />
                                <span className={STATUS_TONE[r.newStatus] ?? "text-white"}>{r.newStatus}</span>
                              </span>
                            ) : (
                              <span className={STATUS_TONE[moves ? r.newStatus : r.status] ?? "text-white/60"}>{moves ? r.newStatus : r.status}</span>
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
                {chosen.length} of {rows.length} ticked · check-out times set by HRM are already correct and stay as they are
              </p>
              <div className="flex gap-2">
                <button onClick={() => setOpen(false)} className="px-4 py-2.5 text-sm text-white/60 border border-[#2A2D45] rounded-xl hover:bg-white/5 hover:text-white">
                  Close
                </button>
                <button
                  onClick={apply}
                  disabled={applying || loading || chosen.length === 0 || minutes === 0}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-semibold disabled:opacity-40"
                >
                  {applying && <Loader2 size={15} className="animate-spin" />}
                  {chosen.length === 0 ? "Tick at least one person" : `Apply to ${chosen.length} ${chosen.length === 1 ? "person" : "people"}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
