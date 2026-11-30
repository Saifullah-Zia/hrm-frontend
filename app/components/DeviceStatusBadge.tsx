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
  const amount = h > 0 ? `${h} ${h === 1 ? "hour" : "hours"} ${m} ${m === 1 ? "minute" : "minutes"}` : `${m} minutes`;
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

const STYLES = {
  ONLINE: { dot: "bg-emerald-400", ring: "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-200" },
  WAITING: { dot: "bg-amber-400", ring: "border-amber-500/25 bg-amber-500/[0.07] text-amber-200" },
  OFFLINE: { dot: "bg-red-400 animate-pulse", ring: "border-red-500/40 bg-red-500/10 text-red-200" },
  NEVER: { dot: "bg-white/30", ring: "border-white/10 bg-white/[0.03] text-white/50" },
} as const;

/** Shows whether the fingerprint device is reaching HRM. Refreshes every 2 minutes. */
export default function DeviceStatusBadge() {
  const [status, setStatus] = useState<DeviceStatus | null>(null);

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
  const style = STYLES[status.state] ?? STYLES.NEVER;

  let text: string;
  if (status.state === "OFFLINE") {
    text = `Fingerprint device not sending. Last contact ${ago(status.lastContactAt)}. Check its power and internet.`;
  } else if (status.state === "WAITING") {
    text = `Fingerprint device: no scans yet today · last contact ${ago(status.lastContactAt)}`;
  } else if (status.state === "NEVER") {
    text = "Fingerprint device: no contact recorded yet";
  } else {
    text = `Fingerprint device online · last scan ${ago(status.lastScanAt ?? status.lastContactAt)}`;
  }

  const offset = status.clockOffsetMinutes;
  const clockWrong = offset !== null && offset !== undefined && Math.abs(offset) > 10;

  return (
    <div className="flex flex-col items-start gap-2">
    <div
      role="status"
      title="HR is alerted automatically if the device sends nothing during the check-in window on a working day."
      className={`mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${style.ring}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
      {text}
    </div>
    {clockWrong && (
      <div
        role="alert"
        className="inline-flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 max-w-xl"
      >
        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
        <span>
          The fingerprint device clock is {offsetText(offset)}. HRM records every scan with its own Pakistan time, so
          attendance stays correct. Please set the device clock (System, Time: UTC+05:00 with time sync on).
        </span>
      </div>
    )}
    </div>
  );
}
