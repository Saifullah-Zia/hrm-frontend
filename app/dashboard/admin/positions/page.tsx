"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import apiClient from "@/lib/apiClient";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";
import { Toast } from "@/app/components/Toast";
import { AlertTriangle, Briefcase, Loader2, Pencil, Plus, Search, Trash2, Users, X } from "lucide-react";

// ─── types ───────────────────────────────────────────────────────────────────

interface Department {
  id: number;
  name: string;
}

interface Position {
  id: number;
  title: string;
  description?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  employeeCount: number;
}

interface Holder {
  userId: number;
  name: string;
  email: string;
  department: string | null;
  employmentStatus: string | null;
}

const MAX_TITLE = 100;
const MAX_DESCRIPTION = 255;
const NO_DEPT = "none";

const inputClass =
  "w-full px-3 py-2.5 text-sm rounded-xl bg-[#0F1120] border border-[#2A2D45] text-white/90 placeholder:text-white/25 focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/40 transition-colors";

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// ─── modal shell ─────────────────────────────────────────────────────────────

function Modal({
  labelId,
  onClose,
  children,
  wide = false,
}: {
  labelId: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${wide ? "max-w-lg" : "max-w-md"} max-h-[90vh] flex flex-col bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl shadow-2xl`}
      >
        {children}
      </div>
    </div>
  );
}

function ModalHeader({ id, title, subtitle, onClose }: { id: string; title: string; subtitle?: string; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-[#2A2D45]">
      <div className="min-w-0">
        <h2 id={id} className="text-base font-semibold text-white truncate">
          {title}
        </h2>
        {subtitle && <p className="text-xs text-[#8B8FA8] mt-0.5">{subtitle}</p>}
      </div>
      <button onClick={onClose} aria-label="Close" className="p-1.5 -mr-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5">
        <X size={18} />
      </button>
    </div>
  );
}

// ─── add / edit form ─────────────────────────────────────────────────────────

function PositionForm({
  position,
  departments,
  defaultDepartmentId,
  onClose,
  onSaved,
}: {
  position: Position | null;
  departments: Department[];
  defaultDepartmentId: number | null;
  onClose: () => void;
  onSaved: (p: Position, created: boolean) => void;
}) {
  const [title, setTitle] = useState(position?.title ?? "");
  const [departmentId, setDepartmentId] = useState(
    String(position ? position.departmentId ?? "" : defaultDepartmentId ?? "")
  );
  const [description, setDescription] = useState(position?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Enter a position title.");
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      title: title.trim(),
      description: description.trim() || null,
      departmentId: departmentId ? Number(departmentId) : null,
    };
    try {
      const res = position
        ? await apiClient.put<Position>(`/api/positions/${position.id}`, body)
        : await apiClient.post<Position>("/api/positions", body);
      onSaved(res.data, !position);
    } catch (err) {
      setError(getApiErrorMessage(err, "The position could not be saved."));
      setSaving(false);
    }
  };

  return (
    <Modal labelId="position-form-title" onClose={onClose}>
      <ModalHeader id="position-form-title" title={position ? "Edit position" : "Add position"} onClose={onClose} />
      <form onSubmit={submit} className="px-6 py-5 space-y-4 overflow-y-auto">
        <div>
          <label htmlFor="position-title" className="block text-xs font-medium text-white/60 mb-1.5">
            Position title
          </label>
          <input
            id="position-title"
            autoFocus
            className={inputClass}
            placeholder="e.g. Medical Biller"
            value={title}
            maxLength={MAX_TITLE}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="position-department" className="block text-xs font-medium text-white/60 mb-1.5">
            Department <span className="text-white/30">(optional)</span>
          </label>
          <select
            id="position-department"
            className={`${inputClass} [color-scheme:dark]`}
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
          >
            <option value="">No department</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <label htmlFor="position-description" className="block text-xs font-medium text-white/60">
              Description <span className="text-white/30">(optional)</span>
            </label>
            <span className="text-[11px] text-white/30">
              {description.length}/{MAX_DESCRIPTION}
            </span>
          </div>
          <textarea
            id="position-description"
            rows={3}
            className={`${inputClass} resize-none`}
            placeholder="What does this role do?"
            value={description}
            maxLength={MAX_DESCRIPTION}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm text-white/60 border border-[#2A2D45] rounded-xl hover:bg-white/5 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#FC0175] hover:bg-[#d40068] text-white rounded-xl disabled:opacity-50 transition-colors"
          >
            {saving && <Loader2 size={15} className="animate-spin" />}
            {position ? "Save changes" : "Add position"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── who holds a position ────────────────────────────────────────────────────

function HoldersModal({ position, onClose }: { position: Position; onClose: () => void }) {
  const [holders, setHolders] = useState<Holder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    apiClient
      .get<Holder[]>(`/api/positions/${position.id}/employees`)
      .then((r) => live && setHolders(r.data))
      .catch((err) => live && setError(getApiErrorMessage(err, "Could not load the employees.")));
    return () => {
      live = false;
    };
  }, [position.id]);

  return (
    <Modal labelId="holders-title" onClose={onClose} wide>
      <ModalHeader
        id="holders-title"
        title={position.title}
        subtitle={holders ? plural(holders.length, "employee") + " with this position" : "Employees with this position"}
        onClose={onClose}
      />
      <div className="overflow-y-auto px-6 py-4">
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        {!holders && !error && (
          <div className="flex justify-center py-8">
            <Loader2 size={20} className="animate-spin text-[#FC0175]" />
          </div>
        )}
        {holders && holders.length === 0 && <p className="text-sm text-white/50 py-6 text-center">Nobody has this position yet.</p>}
        {holders && holders.length > 0 && (
          <ul className="divide-y divide-[#2A2D45]">
            {holders.map((h) => (
              <li key={h.userId} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm text-white/90 truncate">{h.name}</p>
                  <p className="text-xs text-white/40 truncate">
                    {h.email}
                    {h.department && ` · ${h.department}`}
                  </p>
                </div>
                {h.employmentStatus && h.employmentStatus !== "ACTIVE" && (
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/5 text-white/50 border border-white/10">
                    {h.employmentStatus.toLowerCase()}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="px-6 py-4 border-t border-[#2A2D45] text-xs text-white/40">
        To change someone&apos;s position, edit their profile in{" "}
        <Link href="/dashboard/admin/employee-profiles" className="text-[#FC0175] hover:underline">
          Employee Profiles
        </Link>
        .
      </div>
    </Modal>
  );
}

// ─── delete ──────────────────────────────────────────────────────────────────

function DeleteModal({
  position,
  onClose,
  onDeleted,
  onShowHolders,
}: {
  position: Position;
  onClose: () => void;
  onDeleted: (p: Position) => void;
  onShowHolders: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inUse = position.employeeCount > 0;

  const remove = async () => {
    setDeleting(true);
    setError(null);
    try {
      await apiClient.delete(`/api/positions/${position.id}`);
      onDeleted(position);
    } catch (err) {
      setError(getApiErrorMessage(err, "The position could not be deleted."));
      setDeleting(false);
    }
  };

  return (
    <Modal labelId="delete-position-title" onClose={onClose}>
      <div className="px-6 pt-6 pb-5">
        <div className="flex items-center gap-3 mb-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${inUse ? "bg-amber-500/15 text-amber-300" : "bg-rose-500/15 text-rose-300"}`}>
            {inUse ? <AlertTriangle size={18} /> : <Trash2 size={18} />}
          </div>
          <h2 id="delete-position-title" className="text-base font-semibold text-white">
            {inUse ? "This position is in use" : "Delete this position?"}
          </h2>
        </div>
        {inUse ? (
          <p className="text-sm text-white/55 leading-relaxed">
            <span className="text-white/85 font-medium">{plural(position.employeeCount, "employee")}</span>{" "}
            {position.employeeCount === 1 ? "has" : "have"} the position{" "}
            <span className="text-white/85 font-medium">{position.title}</span>. Give them another position first, then delete it.
          </p>
        ) : (
          <p className="text-sm text-white/55 leading-relaxed">
            <span className="text-white/85 font-medium">{position.title}</span> will be removed. Nobody has this position, so no
            employee is affected.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-6 pb-6">
        <button
          onClick={onClose}
          className="px-4 py-2.5 text-sm text-white/60 border border-[#2A2D45] rounded-xl hover:bg-white/5 hover:text-white transition-colors"
        >
          {inUse ? "Close" : "Cancel"}
        </button>
        {inUse ? (
          <button
            onClick={onShowHolders}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-white/10 hover:bg-white/15 text-white rounded-xl transition-colors"
          >
            <Users size={15} />
            See who
          </button>
        ) : (
          <button
            onClick={remove}
            disabled={deleting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-xl disabled:opacity-50 transition-colors"
          >
            {deleting && <Loader2 size={15} className="animate-spin" />}
            Delete
          </button>
        )}
      </div>
    </Modal>
  );
}

// ─── page ────────────────────────────────────────────────────────────────────

type Dialog =
  | { kind: "form"; position: Position | null }
  | { kind: "delete"; position: Position }
  | { kind: "holders"; position: Position }
  | null;

export default function PositionsPage() {
  const [positions, setPositions] = useState<Position[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);
  const closeToast = useCallback(() => setToast(null), []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [p, d] = await Promise.all([
        apiClient.get<Position[]>("/api/positions"),
        apiClient.get<Department[]>("/api/departments"),
      ]);
      setPositions(p.data);
      setDepartments([...d.data].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (err) {
      setLoadError(getApiErrorMessage(err, "Could not load positions."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Data fetching: state is only set after the requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Department chips: only departments that have positions, plus "No department" when needed.
  const chips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of positions) {
      const key = p.departmentId ? String(p.departmentId) : NO_DEPT;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const list = departments
      .filter((d) => counts.has(String(d.id)))
      .map((d) => ({ key: String(d.id), label: d.name, count: counts.get(String(d.id)) ?? 0 }));
    if (counts.has(NO_DEPT)) list.push({ key: NO_DEPT, label: "No department", count: counts.get(NO_DEPT) ?? 0 });
    return list;
  }, [positions, departments]);

  // A chip can disappear after an edit or delete; fall back to "All" then.
  const activeFilter = deptFilter === "all" || chips.some((c) => c.key === deptFilter) ? deptFilter : "all";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return positions
      .filter((p) => {
        if (activeFilter === NO_DEPT && p.departmentId) return false;
        if (activeFilter !== "all" && activeFilter !== NO_DEPT && String(p.departmentId) !== activeFilter) return false;
        if (!q) return true;
        return [p.title, p.departmentName, p.description].some((v) => v?.toLowerCase().includes(q));
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [positions, search, activeFilter]);

  const assigned = positions.reduce((n, p) => n + p.employeeCount, 0);
  const unused = positions.filter((p) => p.employeeCount === 0).length;

  const onSaved = (p: Position, created: boolean) => {
    setPositions((prev) => (created ? [...prev, p] : prev.map((x) => (x.id === p.id ? p : x))));
    setDialog(null);
    setToast({ message: created ? `"${p.title}" added` : `"${p.title}" saved`, type: "success" });
  };

  const onDeleted = (p: Position) => {
    setPositions((prev) => prev.filter((x) => x.id !== p.id));
    setDialog(null);
    setToast({ message: `"${p.title}" deleted`, type: "success" });
  };

  const defaultDept = activeFilter !== "all" && activeFilter !== NO_DEPT ? Number(activeFilter) : null;

  const actions = (p: Position) => (
    <div className="flex items-center justify-end gap-1">
      <button
        onClick={() => setDialog({ kind: "form", position: p })}
        title="Edit position"
        aria-label={`Edit ${p.title}`}
        className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors"
      >
        <Pencil size={15} />
      </button>
      <button
        onClick={() => setDialog({ kind: "delete", position: p })}
        title="Delete position"
        aria-label={`Delete ${p.title}`}
        className="p-2 rounded-lg text-white/40 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
      >
        <Trash2 size={15} />
      </button>
    </div>
  );

  const holdersButton = (p: Position) =>
    p.employeeCount > 0 ? (
      <button
        onClick={() => setDialog({ kind: "holders", position: p })}
        title="See who has this position"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-[#FF7AB8] bg-[#FC0175]/10 hover:bg-[#FC0175]/20 transition-colors"
      >
        <Users size={13} />
        {plural(p.employeeCount, "employee")}
      </button>
    ) : (
      <span className="text-xs text-white/30">Nobody yet</span>
    );

  const deptBadge = (p: Position) =>
    p.departmentName ? (
      <span className="inline-block max-w-full truncate px-2 py-0.5 rounded-md text-xs text-white/70 bg-white/[0.05] border border-white/[0.08]">
        {p.departmentName}
      </span>
    ) : (
      <span className="text-xs text-white/30">No department</span>
    );

  return (
    <div className="min-h-screen bg-[#070918] text-[#E2E4F0]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {/* header */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white">Positions</h1>
            <p className="text-sm text-[#8B8FA8] mt-1">
              {loading || loadError
                ? "Job titles your employees can hold"
                : `${plural(positions.length, "position")} · ${plural(assigned, "employee")} assigned${unused ? ` · ${unused} not used yet` : ""}`}
            </p>
          </div>
          <button
            onClick={() => setDialog({ kind: "form", position: null })}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-medium shadow-lg shadow-[#FC0175]/20 transition-colors w-full sm:w-auto"
          >
            <Plus size={16} />
            Add position
          </button>
        </div>

        {/* search + department filter */}
        <div className="flex flex-col gap-3 mb-4">
          <div className="relative w-full sm:max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
            <input
              type="search"
              aria-label="Search positions"
              placeholder="Search by title, department or description"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${inputClass} pl-9`}
            />
          </div>
          {chips.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by department">
              {[{ key: "all", label: "All", count: positions.length }, ...chips].map((c) => {
                const on = activeFilter === c.key;
                return (
                  <button
                    key={c.key}
                    onClick={() => setDeptFilter(c.key)}
                    aria-pressed={on}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      on
                        ? "bg-[#FC0175]/15 border-[#FC0175]/40 text-[#FF7AB8]"
                        : "bg-white/[0.03] border-[#2A2D45] text-white/55 hover:text-white hover:border-white/20"
                    }`}
                  >
                    {c.label} <span className="opacity-60">{c.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* content */}
        {loadError ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] px-6 py-12 text-center">
            <p className="text-sm text-rose-300 mb-4">{loadError}</p>
            <button onClick={() => void load()} className="px-4 py-2 rounded-xl text-sm bg-white/10 hover:bg-white/15 text-white">
              Try again
            </button>
          </div>
        ) : loading ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] divide-y divide-[#2A2D45]" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                <div className="w-9 h-9 rounded-xl bg-white/[0.06]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-40 rounded bg-white/[0.08]" />
                  <div className="h-2.5 w-24 rounded bg-white/[0.05]" />
                </div>
                <div className="hidden md:block h-3 w-20 rounded bg-white/[0.05]" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] px-6 py-14 text-center">
            <Briefcase size={28} className="mx-auto mb-3 text-white/20" />
            {positions.length === 0 ? (
              <>
                <p className="text-white/80 font-medium">No positions yet</p>
                <p className="text-sm text-white/40 mt-1">Add job titles like &quot;Medical Biller&quot; so you can assign them to employees.</p>
              </>
            ) : (
              <>
                <p className="text-white/80 font-medium">No positions match</p>
                <button
                  onClick={() => {
                    setSearch("");
                    setDeptFilter("all");
                  }}
                  className="text-sm text-[#FC0175] hover:underline mt-1"
                >
                  Clear search and filter
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {/* desktop table */}
            <div className="hidden md:block rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] overflow-hidden">
              <table className="w-full text-sm table-fixed">
                <thead>
                  <tr className="border-b border-[#2A2D45] text-left text-[11px] font-semibold uppercase tracking-wider text-white/35">
                    <th className="px-5 py-3.5 w-[44%]">Position</th>
                    <th className="px-5 py-3.5 w-[22%]">Department</th>
                    <th className="px-5 py-3.5 w-[20%]">Employees</th>
                    <th className="px-5 py-3.5 w-[14%] text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2A2D45]">
                  {filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 shrink-0 rounded-xl bg-[#FC0175]/10 border border-[#FC0175]/20 flex items-center justify-center text-[#FF7AB8]">
                            <Briefcase size={15} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-white/90 font-medium truncate">{p.title}</p>
                            {p.description && (
                              <p className="text-xs text-white/40 truncate" title={p.description}>
                                {p.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">{deptBadge(p)}</td>
                      <td className="px-5 py-3.5">{holdersButton(p)}</td>
                      <td className="px-5 py-3.5">{actions(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* phone cards */}
            <ul className="md:hidden space-y-3">
              {filtered.map((p) => (
                <li key={p.id} className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-white/90 font-medium">{p.title}</p>
                      {p.description && <p className="text-xs text-white/40 mt-0.5">{p.description}</p>}
                    </div>
                    {actions(p)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    {deptBadge(p)}
                    {holdersButton(p)}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {dialog?.kind === "form" && (
        <PositionForm
          position={dialog.position}
          departments={departments}
          defaultDepartmentId={defaultDept}
          onClose={closeDialog}
          onSaved={onSaved}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteModal
          position={dialog.position}
          onClose={closeDialog}
          onDeleted={onDeleted}
          onShowHolders={() => setDialog({ kind: "holders", position: dialog.position })}
        />
      )}
      {dialog?.kind === "holders" && <HoldersModal position={dialog.position} onClose={closeDialog} />}

      {toast && <Toast message={toast.message} type={toast.type} onClose={closeToast} />}
    </div>
  );
}
