"use client";

import { useCallback, useEffect, useState } from "react";
import { notificationApi, EMPLOYEE_BADGES_REFRESH_EVENT } from "@/services/notificationApi";
import { noticeApi, NoticeDto, MAX_NOTICE_REPLY } from "@/services/noticeApi";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { useAuthStore } from "@/store/authStore";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Clock,
  Loader2,
  MessageSquare,
  Send,
  XCircle,
} from "lucide-react";

// ─── helpers ────────────────────────────────────────────────────────────────

/** The signed-in user's id: from the auth store, or the token as a fallback. */
function tokenUserId(): number | null {
  try {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token") || "";
    if (!token) return null;
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const id = Number(payload.userId ?? payload.id ?? payload.uid);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Not set";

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

/** "2026-11-30" as a local date (new Date("yyyy-MM-dd") would be UTC midnight). */
const formatDay = (value?: string | null) => {
  if (!value) return "Not set";
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
};

const needsAction = (n: NoticeDto) => !n.acknowledgedAt || (!!n.replyDeadline && !n.reply);

// ─── sub-components ──────────────────────────────────────────────────────────

const NoticeTypeBadge = ({ type }: { type: NoticeDto["noticeType"] }) => {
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

function NoticeCard({ notice, onChange }: { notice: NoticeDto; onChange: (n: NoticeDto) => void }) {
  const [busy, setBusy] = useState<"ack" | "reply" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replyOpen, setReplyOpen] = useState(!!notice.replyDeadline);
  const [reply, setReply] = useState("");
  const [confirming, setConfirming] = useState(false);

  const acknowledge = async () => {
    setBusy("ack");
    setError(null);
    try {
      onChange(await noticeApi.acknowledge(notice.id!));
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  const sendReply = async () => {
    if (!reply.trim()) {
      setError("Write your reply first.");
      return;
    }
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy("reply");
    setError(null);
    try {
      onChange(await noticeApi.reply(notice.id!, reply.trim()));
    } catch (err) {
      setConfirming(false);
      setError(getApiErrorMessage(err, "Your reply could not be sent. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  const acknowledged = !!notice.acknowledgedAt;
  const replied = !!notice.reply;

  return (
    <article
      className={`bg-[#0D0F1E] border rounded-2xl overflow-hidden ${
        needsAction(notice) ? "border-[#FC0175]/40" : "border-[#2A2D45]"
      }`}
    >
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <NoticeTypeBadge type={notice.noticeType} />
          {!acknowledged && (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#FC0175]/15 text-[#ff5fa8] border border-[#FC0175]/30">
              New
            </span>
          )}
        </div>
        <h2 className="text-white text-base sm:text-lg font-semibold break-words">{notice.title}</h2>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-white/40">
          <span>Sent {formatDateTime(notice.createdAt)}</span>
          {notice.createdByName && <span>From {notice.createdByName}</span>}
          {notice.effectiveDate && <span>Effective {formatDate(notice.effectiveDate)}</span>}
        </div>

        <div className="mt-4 rounded-xl bg-[#0F1120] border border-[#2A2D45] p-4 text-sm leading-relaxed text-white/80 whitespace-pre-wrap break-words">
          {notice.description}
        </div>

        {notice.replyDeadline && !replied && (
          <p
            className={`mt-4 flex items-start gap-2 text-sm ${notice.replyOverdue ? "text-red-300" : "text-amber-200/90"}`}
          >
            <Clock size={16} className="mt-0.5 shrink-0" />
            {notice.replyOverdue
              ? `The reply deadline (${formatDay(notice.replyDeadline)}) has passed. You can still reply, but HR will see it was late.`
              : `HR has asked for your written reply by ${formatDay(notice.replyDeadline)}.`}
          </p>
        )}
      </div>

      {/* Response */}
      <div className="border-t border-[#2A2D45] bg-white/[0.015] px-5 sm:px-6 py-4 space-y-4">
        {!acknowledged ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-white/70">Please confirm that you have read this notice.</p>
            <button
              onClick={acknowledge}
              disabled={busy !== null}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-medium transition-colors disabled:opacity-50 shrink-0"
            >
              {busy === "ack" ? <Loader2 size={15} className="animate-spin" /> : <CheckCheck size={15} />}
              I have read this notice
            </button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-sky-300/90">
            <CheckCheck size={16} />
            You acknowledged this notice on {formatDateTime(notice.acknowledgedAt)}
          </p>
        )}

        {replied ? (
          <div>
            <p className="flex items-center gap-2 text-xs text-emerald-300/90 mb-2">
              <MessageSquare size={14} />
              Your reply, sent {formatDateTime(notice.repliedAt)}
            </p>
            <div className="rounded-lg bg-[#0F1120] border-l-2 border-emerald-500/50 px-4 py-3 text-sm text-white/80 leading-relaxed whitespace-pre-wrap break-words">
              {notice.reply}
            </div>
          </div>
        ) : acknowledged && !replyOpen ? (
          <button
            onClick={() => setReplyOpen(true)}
            className="inline-flex items-center gap-2 text-sm text-white/50 hover:text-white transition-colors"
          >
            <MessageSquare size={15} />
            Write a reply to HR (optional)
          </button>
        ) : acknowledged ? (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor={`reply-${notice.id}`} className="text-white/60 text-xs">
                Your written reply
              </label>
              <span className="text-white/25 text-xs">
                {reply.length}/{MAX_NOTICE_REPLY}
              </span>
            </div>
            <textarea
              id={`reply-${notice.id}`}
              value={reply}
              maxLength={MAX_NOTICE_REPLY}
              onChange={(e) => {
                setReply(e.target.value);
                setConfirming(false);
              }}
              rows={5}
              disabled={busy !== null}
              placeholder="Explain your side clearly: what happened, and anything HR should know."
              className="w-full bg-[#0F1120] border border-[#2A2D45] rounded-xl px-4 py-3 text-white/90 text-sm placeholder:text-white/25 focus:outline-none focus:border-[#FC0175] transition-colors resize-y min-h-[120px]"
            />
            {confirming && (
              <p role="alert" className="mt-2 text-sm text-amber-200">
                Your reply is final and can&apos;t be edited after sending. Send it now?
              </p>
            )}
            <div className="mt-3 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              {confirming && (
                <button
                  onClick={() => setConfirming(false)}
                  disabled={busy !== null}
                  className="px-4 py-2.5 rounded-xl bg-white/5 text-white/60 border border-white/10 text-sm font-medium hover:bg-white/10 transition-colors"
                >
                  Keep editing
                </button>
              )}
              <button
                onClick={sendReply}
                disabled={busy !== null || !reply.trim()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-medium transition-colors disabled:opacity-40"
              >
                {busy === "reply" ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                {confirming ? "Yes, send my reply" : "Send reply"}
              </button>
            </div>
          </div>
        ) : notice.replyDeadline ? (
          <p className="text-xs text-white/40">After you confirm, you can write your reply here.</p>
        ) : null}

        {error && (
          <p role="alert" className="flex items-center gap-2 text-sm text-red-300">
            <AlertTriangle size={15} />
            {error}
          </p>
        )}
      </div>
    </article>
  );
}

// ─── page ────────────────────────────────────────────────────────────────────

export default function MyNoticesPage() {
  const storeUserId = useAuthStore((s) => s.user?.userId);
  const [notices, setNotices] = useState<NoticeDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (userId: number | null) => {
    if (!userId) {
      setError("Could not determine your user account. Please sign in again.");
      setLoading(false);
      return;
    }
    try {
      setNotices(await noticeApi.getNoticesByUserId(userId));
      setError(null);
      // The employee has now seen their notices → clear the sidebar badge.
      notificationApi
        .markNoticesAsRead()
        .then(() => window.dispatchEvent(new Event(EMPLOYEE_BADGES_REFRESH_EVENT)))
        .catch(() => {});
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load your notices"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Data fetching: state is only set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(storeUserId ?? tokenUserId());
  }, [load, storeUserId]);

  const replace = (updated: NoticeDto) =>
    setNotices((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));

  const toAcknowledge = notices.filter((n) => !n.acknowledgedAt).length;
  const toReply = notices.filter((n) => n.replyDeadline && !n.reply).length;

  return (
    <div className="min-h-screen bg-[#070918] text-[#E2E4F0]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-white">My Notices</h1>
          <p className="text-sm text-[#8B8FA8] mt-1">Warnings and termination notices sent to you by HR</p>
        </div>

        {(toAcknowledge > 0 || toReply > 0) && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-[#FC0175]/30 bg-[#FC0175]/[0.07] px-4 py-3 text-sm text-white/80">
            <Bell size={18} className="text-[#FC0175] mt-0.5 shrink-0" />
            <p>
              {[
                toAcknowledge > 0 && `${toAcknowledge} notice${toAcknowledge > 1 ? "s" : ""} to acknowledge`,
                toReply > 0 && `${toReply} written repl${toReply > 1 ? "ies" : "y"} requested`,
              ]
                .filter(Boolean)
                .join(" · ")}
              . Please read each one below.
            </p>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20 gap-2 text-[#8B8FA8]">
            <Loader2 size={20} className="animate-spin text-[#FC0175]" />
            <span className="text-sm">Loading notices...</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-20 gap-2 bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl">
            <AlertTriangle size={24} className="text-red-400" />
            <p className="text-sm text-red-400">{error}</p>
          </div>
        ) : notices.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-2 bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl">
            <Bell size={32} className="text-[#2A2D45]" />
            <p className="text-sm text-[#8B8FA8]">You have no notices</p>
          </div>
        ) : (
          <div className="space-y-4">
            {notices.map((notice) => (
              <NoticeCard key={notice.id} notice={notice} onChange={replace} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
