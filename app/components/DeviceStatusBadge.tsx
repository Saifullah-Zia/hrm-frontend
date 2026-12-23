"use client";

import { useCallback, useEffect, useState } from "react";
import apiClient from "@/lib/apiClient";
import { useVisibleInterval } from "@/lib/useVisibleInterval";

interface DeviceStatus {
  state: "ONLINE" | "OFFLINE" | "WAITING" | "NEVER";
  lastContactAt: string | null;
  lastScanAt: string | null;
  alertSince: string | null;
  workingDay: boolean;
  shiftStart: string | null;
  /** Device clock minus HRM clock, from the latest scan (null if unknown). */
  clockOffsetMinutes?: number | null;
}

function offsetText(minutes: number): string {
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const amount = h > 0 ? `${h} h ${m} min` : `${m} min`;
  return `${amount} ${minutes < 0 ? "behind" : "ahead"}`;
}

function ago(iso: string | null): string {
  if (!iso) return "never";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const STATE = {
  ONLINE: { dot: "bg-emerald-400", label: "Fingerprint device online", text: "text-white/80" },
  WAITING: { dot: "bg-amber-400", label: "Device connected, no scans yet today", text: "text-white/80" },
  OFFLINE: { dot: "bg-red-400", label: "Fingerprint device not sending", text: "text-red-300" },
  NEVER: { dot: "bg-white/30", label: "Fingerprint device not connected yet", text: "text-white/50" },
} as const;

/** One-line status bar for the fingerprint device. Refreshes every 2 minutes. */
export default function DeviceStatusBadge() {
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [showSteps, setShowSteps] = useState(false);

  const load = useCallback(() => {
    apiClient
      .get<DeviceStatus>("/api/attendance/device-status")
      .then((res) => setStatus(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useVisibleInterval(load, 120_000);

  if (!status) return null;
  const s = STATE[status.state] ?? STATE.NEVER;

  const offset = status.clockOffsetMinutes;
  const clockWrong = offset !== null && offset !== undefined && Math.abs(offset) > 10;

  const lastText =
    status.state === "ONLINE"
      ? `Last scan ${ago(status.lastScanAt ?? status.lastContactAt)}`
      : `Last contact ${ago(status.lastContactAt)}`;

  return (
    <div className="mb-6">
      <div
        role="status"
        title="HR is alerted automatically if the device sends nothing during the check-in window on a working day."
        className="flex flex-col overflow-hidden rounded-md border border-white/[0.08] text-[13px] sm:flex-row"
      >
        <div className={`flex items-center gap-2 px-3.5 py-2 ${s.text}`}>
          <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${s.dot}`} aria-hidden="true" />
          {s.label}
        </div>
        <div className="flex items-center border-t border-white/[0.08] px-3.5 py-2 text-white/45 sm:border-l sm:border-t-0">
          {lastText}
        </div>
        {status.state === "OFFLINE" && (
          <div className="flex flex-1 items-center border-t border-l-[3px] border-t-white/[0.08] border-l-red-400 bg-red-500/[0.06] px-3.5 py-2 text-red-200 sm:border-t-0">
            Check the device power and internet connection.
          </div>
        )}
        {clockWrong && status.state !== "OFFLINE" && (
          <div className="flex flex-1 flex-wrap items-center gap-x-2 gap-y-1 border-t border-l-[3px] border-t-white/[0.08] border-l-amber-400 bg-amber-500/[0.05] px-3.5 py-2 text-amber-100/90 sm:border-t-0">
            <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
            <span>
              Device clock is {offsetText(offset)}. Attendance is still correct (HRM uses its own time).
            </span>
            <button
              type="button"
              onClick={() => setShowSteps((v) => !v)}
              className="text-[#ff7ab8] underline decoration-[#ff7ab8]/40 underline-offset-2 hover:decoration-[#ff7ab8]"
            >
              {showSteps ? "Hide steps" : "How to fix"}
            </button>
          </div>
        )}
      </div>

      {clockWrong && showSteps && (
        <div className="mt-2 rounded-md border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-[13px] text-white/70">
          <p>
            HRM saves every scan with its own Pakistan time, so nothing needs to be corrected in HRM. To set the
            device clock itself:
          </p>
          <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-white/55">
            <li>On the fingerprint device, open System, then Time.</li>
            <li>Set the time zone to UTC+05:00.</li>
            <li>Turn on time sync and save.</li>
          </ol>
        </div>
      )}
    </div>
  );
}
