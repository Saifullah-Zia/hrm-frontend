"use client";

import { useState, type ReactNode } from "react";
import apiClient from "@/lib/apiClient";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";

/**
 * Opens a file that requires a login. A plain link cannot send the auth token, so the file is
 * fetched first. PDFs and images open in a new tab; every other type is downloaded.
 */
export default function ProtectedFileLink({
  url,
  className,
  children,
}: {
  url: string;
  className?: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);

  const open = async () => {
    // Must happen inside the click, otherwise the browser blocks the new tab as a pop-up.
    const tab = window.open("", "_blank");
    setBusy(true);
    try {
      const { data } = await apiClient.get<Blob>(url, { responseType: "blob" });
      const objectUrl = URL.createObjectURL(data);
      if (tab && (data.type === "application/pdf" || data.type.startsWith("image/"))) {
        tab.location.href = objectUrl;
      } else {
        tab?.close();
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = url.split("/").pop() ?? "attachment";
        link.click();
      }
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (err) {
      tab?.close();
      alert(getApiErrorMessage(err, "Could not open this file."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={open} disabled={busy} className={`${className ?? ""} disabled:opacity-50`}>
      {children}
    </button>
  );
}
