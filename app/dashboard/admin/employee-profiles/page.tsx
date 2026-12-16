"use client";
import { Toast } from "@/app/components/Toast";

import { useEffect, useMemo, useRef, useState } from "react";
import apiClient from "@/lib/apiClient";
import {
  employeeProfileApi,
  EmployeeProfileDto,
  mergeProfiles,
  requestSalaryOtp,
  verifySalaryOtp,
} from "@/services/employeeProfileApi";
import {
  User,
  Phone,
  MapPin,
  Calendar,
  CreditCard,
  IdCard,
  AlertTriangle,
  Building2,
  Briefcase,
  Search,
  Plus,
  Pencil,
  Trash2,
  X,
  ChevronDown,
  CheckCircle,
  XCircle,
  Clock,
  Loader2,
  Eye,
  EyeOff,
  ShieldCheck,
  Mail,
  RefreshCw,
} from "lucide-react";

type SystemUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  probationStartDate?: string | null;
  probationEndDate?: string | null;
  probationStatus?: string | null;
};

type DepartmentOption = { id: number; name: string };
type PositionOption = { id: number; title: string; departmentId?: number };

const selectClass =
  "bg-[#0F1120] border border-[#2A2D45] rounded-lg px-3 py-2 text-sm text-[#E2E4F0] w-full focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/30 transition-all disabled:opacity-60 disabled:cursor-default";

// ─── Helper: extract a readable message from any thrown error ─────────────────
function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "response" in err) {
    const res = (err as { response?: { data?: unknown; status?: number } }).response;
    const data = res?.data;
    if (typeof data === "string" && data.trim()) return data.trim();
    if (data && typeof data === "object") {
      const o = data as Record<string, unknown>;
      for (const key of ["message", "error", "detail", "title"]) {
        if (key in o && o[key]) return String(o[key]);
      }
    }
    if (res?.status === 401) return "Session expired. Please log in again.";
    if (res?.status === 403) return "You do not have permission for this action.";
    if (res?.status) return `${fallback} (HTTP ${res.status})`;
  }
  if (err instanceof Error && err.message) {
    if (err.message === "Network Error") {
      return "Cannot reach the backend. Check NEXT_PUBLIC_API_URL on Vercel and backend CORS.";
    }
    return err.message;
  }
  return fallback;
}

// ─── Status Badge ──────────────────────────────────────────────────────────────
const StatusBadge = ({
  status,
}: {
  status: EmployeeProfileDto["employmentStatus"];
}) => {
  const map = {
    ACTIVE: {
      color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
      icon: <CheckCircle size={12} />,
      label: "Active",
    },
    INACTIVE: {
      color: "bg-amber-500/15 text-amber-400 border-amber-500/30",
      icon: <Clock size={12} />,
      label: "Inactive",
    },
    TERMINATED: {
      color: "bg-red-500/15 text-red-400 border-red-500/30",
      icon: <XCircle size={12} />,
      label: "Terminated",
    },
  };
  const cfg = map[status ?? "ACTIVE"];
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.color}`}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  );
};

// ─── Probation Badge ───────────────────────────────────────────────────────────
const ProbationBadge = () => (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-400 border-amber-500/30">
    <Clock size={10} />
    Probation
  </span>
);

// ─── Helper: Check if user is on probation ─────────────────────────────────────
function isOnProbation(user: SystemUser | undefined): boolean {
  if (!user) return false;
  const now = new Date();
  const start = user.probationStartDate ? new Date(user.probationStartDate) : null;
  const end = user.probationEndDate ? new Date(user.probationEndDate) : null;
  
  if (!start || !end) return false;
  
  return now >= start && now <= end;
}

// ─── Avatar ────────────────────────────────────────────────────────────────────
const Avatar = ({
  name,
  picture,
  size = "md",
}: {
  name?: string;
  picture?: string;
  size?: "sm" | "md" | "lg";
}) => {
  const sizes = { sm: "w-8 h-8 text-xs", md: "w-10 h-10 text-sm", lg: "w-14 h-14 text-base" };
  const initials = (name ?? "?")
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  if (picture)
    return (
      <img
        src={picture}
        alt={name}
        className={`${sizes[size]} rounded-full object-cover ring-2 ring-[#FC0175]/30`}
      />
    );
  return (
    <div
      className={`${sizes[size]} rounded-full bg-gradient-to-br from-[#FC0175] to-[#ff6cad] flex items-center justify-center font-semibold text-white ring-2 ring-[#FC0175]/30`}
    >
      {initials}
    </div>
  );
};

// ─── Field (defined OUTSIDE Modal to prevent remount on every keystroke) ───────
const Field = ({
  label,
  icon,
  field,
  type = "text",
  placeholder,
  form,
  handle,
  isReadOnly,
  salaryRevealed,
  onRevealSalaryClick,
}: {
  label: string;
  icon: React.ReactNode;
  field: keyof EmployeeProfileDto;
  type?: string;
  placeholder?: string;
  form: EmployeeProfileDto;
  handle: (field: keyof EmployeeProfileDto, val: string | number) => void;
  isReadOnly: boolean;
  salaryRevealed?: boolean;
  onRevealSalaryClick?: () => void;
}) => {
  const isSalary = field === "basicSalary";
  const displayType = isSalary && !salaryRevealed ? "password" : type;

  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-[#8B8FA8] flex items-center gap-1.5">
        <span className="text-[#FC0175]">{icon}</span>
        {label}
      </label>
      <div className="relative">
        <input
          type={displayType}
          value={(form[field] as string) ?? ""}
          onChange={(e) => handle(field, e.target.value)}
          disabled={isReadOnly}
          placeholder={placeholder}
          className="bg-[#0F1120] border border-[#2A2D45] rounded-lg pl-3 pr-10 py-2 text-sm text-[#E2E4F0] placeholder-[#3D4065]
            w-full focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/30 transition-all
            disabled:opacity-60 disabled:cursor-default"
        />
        {isSalary && onRevealSalaryClick && (
          <button
            type="button"
            onClick={onRevealSalaryClick}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#8B8FA8] hover:text-[#FC0175] hover:bg-[#FC0175]/10 transition-all"
            title={salaryRevealed ? "Hide salary" : "Reveal salary"}
          >
            {salaryRevealed ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        )}
      </div>
    </div>
  );
};

// ─── Profile Modal (Create / Edit) ────────────────────────────────────────────
const EMPTY: EmployeeProfileDto = {
  userId: 0,
  firstName: "",
  lastName: "",
  employeeCode: "",
  phone: "",
  address: "",
  dateOfBirth: "",
  joiningDate: "",
  cnicNumber: "",
  profilePicture: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  departmentId: undefined,
  positionId: undefined,
  employmentStatus: "ACTIVE",
  basicSalary: undefined,
};

type ModalMode = "create" | "edit" | "view";

const Modal = ({
  mode,
  profile,
  employeeUsers,
  departments,
  positions,
  linkedUserIds,
  onClose,
  onSave,
  salaryRevealed,
  onRevealSalaryClick,
}: {
  mode: ModalMode;
  profile: EmployeeProfileDto | null;
  employeeUsers: SystemUser[];
  departments: DepartmentOption[];
  positions: PositionOption[];
  linkedUserIds: Set<number>;
  onClose: () => void;
  onSave: (dto: EmployeeProfileDto) => Promise<void>;
  salaryRevealed: boolean;
  onRevealSalaryClick: () => void;
}) => {
  const [form, setForm] = useState<EmployeeProfileDto>(profile ?? EMPTY);

  // Esc closes the window, like the other dialogs.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const isReadOnly = mode === "view";

  const handle = (field: keyof EmployeeProfileDto, val: string | number) => {
    if (field === "departmentId" || field === "positionId" || field === "biometricPersonId" || field === "basicSalary") {
      const n = val === "" ? undefined : Number(val);
      const isValid = n !== undefined && Number.isFinite(n) && (field === "basicSalary" ? n >= 0 : n > 0);
      setForm((f) => ({
        ...f,
        [field]: isValid ? n : undefined,
      }));
      return;
    }

    let finalVal: string | number = val;
    if (field === "cnicNumber" && typeof val === "string") {
      finalVal = val.replace(/[^0-9-]/g, "");
    }

    setForm((f) => {
      const next = { ...f, [field]: finalVal };

      if (field === "userId" && typeof finalVal === "number" && finalVal > 0 && mode === "create") {
        const selected = employeeUsers.find((u) => u.id === finalVal);
        if (selected?.name) {
          const parts = selected.name.trim().split(/\s+/);
          next.firstName = parts[0] ?? "";
          next.lastName = parts.slice(1).join(" ") || parts[0] || "";
        }
      }

      // Auto-calculate probation dates (3 months) when joining date is set
      if (field === "joiningDate" && typeof finalVal === "string" && finalVal) {
        const joinDate = new Date(finalVal);
        if (!isNaN(joinDate.getTime())) {
          next.probationStartDate = finalVal;
          const endDate = new Date(joinDate);
          endDate.setMonth(endDate.getMonth() + 3);
          next.probationEndDate = endDate.toISOString().split("T")[0];

          if (!next.probationStatus) {
            next.probationStatus = "ON_PROBATION";
          }
        }
      }
      return next;
    });
  };

  const submit = async () => {
    // Basic client-side guard so we never even hit the API with junk data
    if (mode === "create" && (!form.userId || form.userId <= 0)) {
      setModalError("Select an employee account from the dropdown.");
      return;
    }
    if (!form.firstName?.trim() || !form.lastName?.trim()) {
      setModalError("First name and last name are required.");
      return;
    }

    setModalError(null);
    setSaving(true);
    try {
      await onSave(form);
      // onSave closes the modal on success (handled by parent)
    } catch (err: unknown) {
      setModalError(extractErrorMessage(err, "Failed to save profile."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#2A2D45]">
          <div>
            <h2 className="text-lg font-semibold text-[#E2E4F0]">
              {mode === "create"
                ? "Add Employee Profile"
                : mode === "edit"
                  ? "Edit Employee Profile"
                  : "Employee Profile"}
            </h2>
            <p className="text-xs text-[#8B8FA8] mt-0.5">
              {mode === "view" ? "Profile details" : "Fill in the details below"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[#1E2140] text-[#8B8FA8] hover:text-white transition-all"
          >
            <X size={18} />
          </button>
        </div>

        {/* Error banner */}
        {modalError && (
          <div className="mx-6 mt-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
            <span>{modalError}</span>
          </div>
        )}

        {/* Body */}
        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Employee account */}
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label className="text-xs font-medium text-[#8B8FA8] flex items-center gap-1.5">
              <span className="text-[#FC0175]">
                <User size={13} />
              </span>
              Employee account
            </label>
            {mode === "create" && !isReadOnly ? (
              <select
                value={form.userId || ""}
                onChange={(e) => handle("userId", Number(e.target.value))}
                required
                className="bg-[#0F1120] border border-[#2A2D45] rounded-lg px-3 py-2 text-sm text-[#E2E4F0]
                  focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/30 transition-all"
              >
                <option value="">Select employee login…</option>
                {employeeUsers.map((u) => {
                  const taken = linkedUserIds.has(u.id);
                  return (
                    <option key={u.id} value={u.id} disabled={taken}>
                      {u.name} · {u.email} (User #{u.id})
                      {taken ? " · profile exists" : ""}
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                type="number"
                value={form.userId || ""}
                disabled
                className="bg-[#0F1120] border border-[#2A2D45] rounded-lg px-3 py-2 text-sm text-[#E2E4F0] opacity-60 cursor-default"
              />
            )}
            <p className="text-[11px] text-[#6B7089] mt-0.5">
              {mode === "create" && employeeUsers.length === 0 && (
                <span className="text-amber-400">
                  No EMPLOYEE-role users found. Create a user account with role EMPLOYEE first.
                </span>
              )}
              {mode === "create" &&
                employeeUsers.length > 0 &&
                employeeUsers.every((u) => linkedUserIds.has(u.id)) && (
                  <span className="text-amber-400">
                    Every EMPLOYEE user already has a profile.
                  </span>
                )}
              {mode !== "create" || employeeUsers.length === 0 ? null : (
                <>Must match the registered system user ID.</>
              )}
            </p>
          </div>

          <Field
            label="First Name"
            icon={<User size={13} />}
            field="firstName"
            placeholder="First name"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />
          <Field
            label="Last Name"
            icon={<User size={13} />}
            field="lastName"
            placeholder="Last name"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />
          <Field
            label="Employee ID"
            icon={<IdCard size={13} />}
            field="employeeCode"
            placeholder="e.g. JCAT-001"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />
          <Field
            label="Phone"
            icon={<Phone size={13} />}
            field="phone"
            placeholder="+92 300 0000000"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />
          <Field
            label="CNIC Number"
            icon={<CreditCard size={13} />}
            field="cnicNumber"
            placeholder="XXXXX-XXXXXXX-X"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />
          <Field
            label="Date of Birth"
            icon={<Calendar size={13} />}
            field="dateOfBirth"
            type="date"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />
          <Field
            label="Joining Date"
            icon={<Calendar size={13} />}
            field="joiningDate"
            type="date"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[#8B8FA8] flex items-center gap-1.5">
              <span className="text-[#FC0175]">
                <Building2 size={13} />
              </span>
              Department
            </label>
            <select
              value={form.departmentId ?? ""}
              onChange={(e) => handle("departmentId", e.target.value)}
              disabled={isReadOnly}
              className={selectClass}
            >
              <option value="">None</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[#8B8FA8] flex items-center gap-1.5">
              <span className="text-[#FC0175]">
                <Briefcase size={13} />
              </span>
              Position
            </label>
            <select
              value={form.positionId ?? ""}
              onChange={(e) => handle("positionId", e.target.value)}
              disabled={isReadOnly}
              className={selectClass}
            >
              <option value="">None</option>
              {positions
                .filter((p) => !form.departmentId || p.departmentId === form.departmentId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
            </select>
          </div>

          <Field
            label="Emergency Contact Name"
            icon={<AlertTriangle size={13} />}
            field="emergencyContactName"
            placeholder="Full name"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />
          <Field
            label="Emergency Contact Phone"
            icon={<Phone size={13} />}
            field="emergencyContactPhone"
            placeholder="+92 300 0000000"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />

          <Field
            label="Hikvision Person ID"
            icon={<User size={13} />}
            field="biometricPersonId"
            type="number"
            placeholder="Device Employee ID"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
          />

          <Field
            label="Basic Salary (PKR)"
            icon={<CreditCard size={13} />}
            field="basicSalary"
            type="number"
            placeholder="Base monthly salary"
            form={form}
            handle={handle}
            isReadOnly={isReadOnly}
            salaryRevealed={salaryRevealed}
            onRevealSalaryClick={onRevealSalaryClick}
          />

          {/* Profile Picture */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[#8B8FA8] flex items-center gap-1.5">
              <span className="text-[#FC0175]">
                <User size={13} />
              </span>
              Profile Picture
            </label>

            {form.profilePicture && (
              <img
                src={form.profilePicture}
                alt="Preview"
                className="w-14 h-14 rounded-full object-cover ring-2 ring-[#FC0175]/30 mb-1"
              />
            )}

            {!isReadOnly && (
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () =>
                    setForm((f) => ({
                      ...f,
                      profilePicture: reader.result as string,
                    }));
                  reader.readAsDataURL(file);
                }}
                className="text-sm text-[#8B8FA8] file:mr-3 file:py-1.5 file:px-3
                  file:rounded-lg file:border-0 file:text-xs file:font-medium
                  file:bg-[#FC0175]/20 file:text-[#FC0175] hover:file:bg-[#FC0175]/30
                  file:cursor-pointer cursor-pointer"
              />
            )}

            {isReadOnly && !form.profilePicture && (
              <span className="text-sm text-[#3D4065]">No picture uploaded</span>
            )}
          </div>

          {/* Address */}
          <div className="sm:col-span-2 flex flex-col gap-1">
            <label className="text-xs font-medium text-[#8B8FA8] flex items-center gap-1.5">
              <span className="text-[#FC0175]">
                <MapPin size={13} />
              </span>
              Address
            </label>
            <textarea
              value={form.address ?? ""}
              onChange={(e) => handle("address", e.target.value)}
              disabled={isReadOnly}
              rows={2}
              placeholder="Full address..."
              className="bg-[#0F1120] border border-[#2A2D45] rounded-lg px-3 py-2 text-sm text-[#E2E4F0] placeholder-[#3D4065]
                focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/30 transition-all resize-none
                disabled:opacity-60 disabled:cursor-default"
            />
          </div>

          {/* Employment Status */}
          <div className="sm:col-span-2 flex flex-col gap-1">
            <label className="text-xs font-medium text-[#8B8FA8]">
              Employment Status
            </label>
            <div className="relative">
              <select
                value={form.employmentStatus ?? "ACTIVE"}
                onChange={(e) =>
                  handle(
                    "employmentStatus",
                    e.target.value as EmployeeProfileDto["employmentStatus"] & string
                  )
                }
                disabled={isReadOnly}
                className="w-full appearance-none bg-[#0F1120] border border-[#2A2D45] rounded-lg px-3 py-2 text-sm text-[#E2E4F0]
                  focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/30 transition-all
                  disabled:opacity-60 disabled:cursor-default"
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="TERMINATED">Terminated</option>
              </select>
              <ChevronDown
                size={14}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8B8FA8] pointer-events-none"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        {!isReadOnly && (
          <div className="px-6 py-4 border-t border-[#2A2D45] flex justify-end gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm rounded-lg border border-[#2A2D45] text-[#8B8FA8] hover:text-white hover:border-[#FC0175] transition-all"
            >
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={saving}
              className="px-4 py-2 text-sm rounded-lg bg-[#FC0175] hover:bg-[#d40068] text-white font-medium
                transition-all flex items-center gap-2 disabled:opacity-60"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              {mode === "create" ? "Create Profile" : "Save Changes"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Delete (only profiles without documents or resignations) ─────────────────
const DeleteDialog = ({
  profile,
  name,
  onClose,
  onDeleted,
  onStatusChanged,
}: {
  profile: EmployeeProfileDto;
  name: string;
  onClose: () => void;
  onDeleted: () => void;
  onStatusChanged: (p: EmployeeProfileDto) => void;
}) => {
  const [check, setCheck] = useState<{ canDelete: boolean; records: string[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    apiClient
      .get<{ canDelete: boolean; records: string[] }>(`/api/employee-profiles/${profile.id}/delete-check`)
      .then((r) => live && setCheck(r.data))
      .catch((err) => live && setError(extractErrorMessage(err, "Could not check this profile.")));
    return () => {
      live = false;
    };
  }, [profile.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const setStatus = async (status: "INACTIVE" | "TERMINATED") => {
    setBusy(status);
    setError(null);
    try {
      const res = await apiClient.patch<EmployeeProfileDto>(`/api/employee-profiles/${profile.id}/status`, { status });
      onStatusChanged(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, "The status could not be changed."));
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("delete");
    setError(null);
    try {
      await apiClient.delete(`/api/employee-profiles/${profile.id}`);
      onDeleted();
    } catch (err) {
      setError(extractErrorMessage(err, "The profile could not be deleted."));
      setBusy(null);
    }
  };

  const blocked = check && !check.canDelete;
  const alreadyLeft = profile.employmentStatus === "INACTIVE" || profile.employmentStatus === "TERMINATED";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-profile-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#0D0F1E] border border-[#2A2D45] rounded-2xl shadow-2xl"
      >
        <div className="px-6 pt-6 pb-2">
          <div className="flex items-center gap-3 mb-3">
            <div
              className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${
                blocked ? "bg-amber-500/15 text-amber-300" : "bg-red-500/15 text-red-300"
              }`}
            >
              {blocked ? <AlertTriangle size={18} /> : <Trash2 size={18} />}
            </div>
            <h2 id="delete-profile-title" className="text-base font-semibold text-white">
              {blocked ? `${name} has records` : `Delete ${name}'s profile?`}
            </h2>
          </div>

          {!check && !error && (
            <div className="flex justify-center py-6">
              <Loader2 size={20} className="animate-spin text-[#FC0175]" />
            </div>
          )}

          {check && blocked && (
            <div className="text-sm text-white/60 space-y-2">
              <p>Deleting this profile would permanently erase:</p>
              <ul className="list-disc pl-5 text-white/80">
                {check.records.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <p>
                If {name} has left, change their status instead. Their profile, documents and history stay, and they drop out of
                payroll.
              </p>
            </div>
          )}

          {check && !blocked && (
            <div className="text-sm text-white/60 space-y-2">
              <p>This removes the profile details: phone, CNIC, department, position, salary and probation dates. Their login account, attendance and payroll stay.</p>
              {!alreadyLeft && <p>If {name} has left, marking them Inactive or Terminated keeps the details instead.</p>}
            </div>
          )}

          {error && (
            <p role="alert" className="mt-3 text-sm text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:justify-end gap-2 px-6 py-4 border-t border-[#2A2D45] mt-4">
          <button
            onClick={onClose}
            className="px-4 py-2.5 text-sm text-white/60 border border-[#2A2D45] rounded-xl hover:bg-white/5 hover:text-white transition-colors"
          >
            Cancel
          </button>
          {check && !alreadyLeft && (
            <>
              <button
                onClick={() => setStatus("INACTIVE")}
                disabled={busy !== null}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-white/10 hover:bg-white/15 text-white rounded-xl disabled:opacity-50"
              >
                {busy === "INACTIVE" && <Loader2 size={14} className="animate-spin" />}
                Mark Inactive
              </button>
              <button
                onClick={() => setStatus("TERMINATED")}
                disabled={busy !== null}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 rounded-xl disabled:opacity-50"
              >
                {busy === "TERMINATED" && <Loader2 size={14} className="animate-spin" />}
                Mark Terminated
              </button>
            </>
          )}
          {check && !blocked && (
            <button
              onClick={remove}
              disabled={busy !== null}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-red-600 hover:bg-red-500 text-white rounded-xl disabled:opacity-50"
            >
              {busy === "delete" && <Loader2 size={14} className="animate-spin" />}
              Delete profile
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// ─── Salary OTP Modal ──────────────────────────────────────────────────────────
const SalaryOtpModal = ({
  onSuccess,
  onClose,
}: {
  onSuccess: (token: string) => void;
  onClose: () => void;
}) => {
  const [step, setStep] = useState<"sending" | "input" | "verifying" | "done">("sending");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-send OTP when modal opens
  useEffect(() => {
    (async () => {
      try {
        await requestSalaryOtp();
        setStep("input");
        setTimeout(() => inputRef.current?.focus(), 100);
      } catch (err) {
        setError(extractErrorMessage(err, "Failed to send OTP. Please try again."));
        setStep("input");
      }
    })();
  }, []);

  const handleVerify = async () => {
    if (code.trim().length !== 6) {
      setError("Please enter the 6-digit code.");
      return;
    }
    setStep("verifying");
    setError(null);
    try {
      const res = await verifySalaryOtp(code.trim());
      if (res.valid && res.token) {
        setStep("done");
        setTimeout(() => {
          onSuccess(res.token!);
          onClose();
        }, 800);
      } else {
        setError(res.error ?? "Invalid or expired code. Please try again.");
        setStep("input");
        setCode("");
        setTimeout(() => inputRef.current?.focus(), 100);
      }
    } catch (err) {
      setError(extractErrorMessage(err, "Verification failed. Please try again."));
      setStep("input");
    }
  };

  const handleResend = async () => {
    setResending(true);
    setError(null);
    setCode("");
    try {
      await requestSalaryOtp();
      setError(null);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to resend. Please try again."));
    } finally {
      setResending(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const isLoading = step === "sending" || step === "verifying" || step === "done";

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />
      {/* Panel */}
      <div className="relative w-full max-w-sm mx-4 rounded-2xl overflow-hidden shadow-2xl border border-[#2A2D45] animate-in fade-in zoom-in-95 duration-200">
        {/* Gradient header */}
        <div className="bg-gradient-to-br from-[#1a1a2e] via-[#16213e] to-[#0f0e17] px-6 pt-7 pb-5">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-[#8B8FA8] hover:text-white hover:bg-white/10 transition-all"
          >
            <X size={16} />
          </button>
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#FC0175] to-[#a8005e] flex items-center justify-center shadow-lg shadow-[#FC0175]/30">
              {step === "done" ? (
                <CheckCircle size={26} className="text-white" />
              ) : (
                <ShieldCheck size={26} className="text-white" />
              )}
            </div>
            <div className="text-center">
              <h3 className="text-lg font-bold text-white">
                {step === "done" ? "Verified!" : "Salary Verification"}
              </h3>
              <p className="text-xs text-[#8B8FA8] mt-1">
                {step === "sending"
                  ? "Sending code to your email…"
                  : step === "done"
                  ? "Revealing salary data…"
                  : "Enter the 6-digit code sent to your registered email"}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="bg-[#0F1120] px-6 py-5">
          {step === "sending" ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 size={32} className="animate-spin text-[#FC0175]" />
            </div>
          ) : step === "done" ? (
            <div className="flex items-center justify-center py-6">
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center">
                <CheckCircle size={22} className="text-emerald-400" />
              </div>
            </div>
          ) : (
            <>
              {/* Email sent hint */}
              <div className="flex items-center gap-2 bg-[#FC0175]/10 border border-[#FC0175]/20 rounded-xl px-3 py-2.5 mb-4">
                <Mail size={14} className="text-[#FC0175] shrink-0" />
                <p className="text-xs text-[#FC0175]/90">Code sent to your admin email. Check your inbox.</p>
              </div>

              {/* 6-digit input */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-[#8B8FA8]">Verification Code</label>
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setError(null);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && handleVerify()}
                  placeholder="000000"
                  className="w-full text-center text-2xl font-mono tracking-[0.5em] bg-[#1A1D35] border border-[#2A2D45] rounded-xl px-4 py-3 text-white placeholder-[#3D4065] focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/30 transition-all"
                />
              </div>

              {/* Error */}
              {error && (
                <p className="mt-2 text-xs text-red-400 flex items-center gap-1.5">
                  <AlertTriangle size={12} />{error}
                </p>
              )}

              {/* Verify button */}
              <button
                onClick={handleVerify}
                disabled={step === "verifying" || code.length !== 6}
                className="mt-4 w-full py-2.5 rounded-xl bg-gradient-to-r from-[#FC0175] to-[#a8005e] text-white text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-[#FC0175]/20"
              >
                {step === "verifying" ? (
                  <><Loader2 size={15} className="animate-spin" /> Verifying…</>
                ) : (
                  <><EyeOff size={15} /> Reveal Salary</>
                )}
              </button>

              {/* Resend */}
              <div className="mt-3 text-center">
                <button
                  onClick={handleResend}
                  disabled={resending}
                  className="text-xs text-[#8B8FA8] hover:text-[#FC0175] transition-colors flex items-center gap-1 mx-auto disabled:opacity-50"
                >
                  <RefreshCw size={11} className={resending ? "animate-spin" : ""} />
                  {resending ? "Resending…" : "Resend code"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ─── List helpers ──────────────────────────────────────────────────────────────

/** Details HR should fill for payroll, attendance and offboarding to work smoothly. */
const REQUIRED_FIELDS: { label: string; has: (p: EmployeeProfileDto) => boolean }[] = [
  { label: "employee ID", has: (p) => !!p.employeeCode?.trim() },
  { label: "phone", has: (p) => !!p.phone?.trim() },
  { label: "CNIC", has: (p) => !!p.cnicNumber?.trim() },
  { label: "department", has: (p) => !!p.departmentId },
  { label: "position", has: (p) => !!p.positionId },
  { label: "joining date", has: (p) => !!p.joiningDate },
  { label: "device ID", has: (p) => p.biometricPersonId !== undefined && p.biometricPersonId !== null },
  { label: "emergency contact", has: (p) => !!p.emergencyContactPhone?.trim() },
];
const missingFields = (p: EmployeeProfileDto) => REQUIRED_FIELDS.filter((f) => !f.has(p)).map((f) => f.label);

/** 7140303618747 → 71403•••••••7 (all but the first five and the last digit hidden). */
function maskCnic(cnic: string): string {
  const digits = cnic.replace(/\D/g, "");
  if (digits.length < 7) return "•".repeat(digits.length);
  return `${digits.slice(0, 5)}${"•".repeat(digits.length - 6)}${digits.slice(-1)}`;
}

const parseLocalDay = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE" | "TERMINATED" | "LEFT";
type QuickFilter = "none" | "probation" | "missing" | "newThisMonth";

// ─── Main Page ─────────────────────────────────────────────────────────────────
export default function EmployeeProfilesPage() {
  const [profiles, setProfiles] = useState<EmployeeProfileDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [quick, setQuick] = useState<QuickFilter>("none");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [showCnic, setShowCnic] = useState(false);

  // ── Salary reveal OTP state ──────────────────────────────────────────────────
  const [salaryRevealed, setSalaryRevealed] = useState(false);
  const [revealToken, setRevealToken] = useState<string | null>(null);
  const [showOtpModal, setShowOtpModal] = useState(false);

  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);

  const [modal, setModal] = useState<{
    open: boolean;
    mode: ModalMode;
    profile: EmployeeProfileDto | null;
  }>({ open: false, mode: "create", profile: null });

  const [deleteTarget, setDeleteTarget] = useState<EmployeeProfileDto | null>(null);
  const [employeeUsers, setEmployeeUsers] = useState<SystemUser[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [positions, setPositions] = useState<PositionOption[]>([]);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const linkedUserIds = new Set(profiles.map((p) => p.userId));

  useEffect(() => {
    apiClient
      .get<SystemUser[]>("/api/users")
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setEmployeeUsers(list.filter((u) => (u.role ?? "").replace(/^ROLE_/, "").toUpperCase() === "EMPLOYEE"));
      })
      .catch(() => setEmployeeUsers([]));

    Promise.all([apiClient.get<DepartmentOption[]>("/api/departments"), apiClient.get<PositionOption[]>("/api/positions")])
      .then(([deptRes, posRes]) => {
        setDepartments(Array.isArray(deptRes.data) ? deptRes.data : []);
        setPositions(Array.isArray(posRes.data) ? posRes.data : []);
      })
      .catch(() => {
        setDepartments([]);
        setPositions([]);
      });
  }, []);

  // ── Fetch (single source: GET /api/employee-profiles) ──
  const loadData = async (token?: string): Promise<EmployeeProfileDto[]> => {
    setLoading(true);
    setError(null);
    const activeToken = token !== undefined ? token : (revealToken ?? undefined);
    try {
      const allData = await employeeProfileApi.getAll(activeToken);
      setProfiles(allData);
      return allData;
    } catch (err: unknown) {
      setError(extractErrorMessage(err, "Failed to load employee profiles."));
      return [];
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Loads once on open (state is set after the request resolves); later reloads are explicit.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const userById = useMemo(() => new Map(employeeUsers.map((u) => [u.id, u])), [employeeUsers]);
  const deptName = (id?: number) => (id ? departments.find((d) => d.id === id)?.name ?? null : null);
  const positionTitle = (id?: number) => (id ? positions.find((p) => p.id === id)?.title ?? null : null);
  const nameOf = (p: EmployeeProfileDto) =>
    p.firstName || p.lastName ? `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() : userById.get(p.userId)?.name || `User #${p.userId}`;
  const onProbation = (p: EmployeeProfileDto) => {
    const status = p.probationStatus ?? userById.get(p.userId)?.probationStatus;
    if (status) return status === "ON_PROBATION";
    return isOnProbation(userById.get(p.userId));
  };
  const now = new Date();
  const joinedThisMonth = (p: EmployeeProfileDto) => {
    if (!p.joiningDate) return false;
    const d = parseLocalDay(p.joiningDate);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  };

  const current = profiles.filter((p) => p.employmentStatus !== "INACTIVE" && p.employmentStatus !== "TERMINATED");
  const stats = {
    probation: current.filter(onProbation).length,
    missing: profiles.filter((p) => missingFields(p).length > 0).length,
    newThisMonth: profiles.filter(joinedThisMonth).length,
    left: profiles.length - current.length,
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles
      .filter((p) => {
        const status = p.employmentStatus ?? "ACTIVE";
        if (statusFilter === "LEFT") return status === "INACTIVE" || status === "TERMINATED";
        return statusFilter === "ALL" || status === statusFilter;
      })
      .filter((p) => (deptFilter === "all" ? true : deptFilter === "none" ? !p.departmentId : String(p.departmentId) === deptFilter))
      .filter((p) =>
        quick === "probation" ? onProbation(p) : quick === "missing" ? missingFields(p).length > 0 : quick === "newThisMonth" ? joinedThisMonth(p) : true
      )
      .filter((p) => {
        if (!q) return true;
        const digits = q.replace(/\D/g, "");
        return (
          [nameOf(p), p.employeeCode, userById.get(p.userId)?.email, deptName(p.departmentId), positionTitle(p.positionId), p.address, p.phone]
            .some((v) => v?.toLowerCase().includes(q)) ||
          String(p.userId) === q ||
          (digits.length >= 4 && [p.cnicNumber, p.phone].some((v) => v?.replace(/\D/g, "").includes(digits)))
        );
      })
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: "base" }));
    // nameOf, deptName and positionTitle only read the lists below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profiles, search, statusFilter, deptFilter, quick, employeeUsers, departments, positions]);

  const totalElements = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const filtersOn = search || statusFilter !== "ALL" || quick !== "none" || deptFilter !== "all";
  const resetFilters = () => {
    setSearch("");
    setStatusFilter("ALL");
    setQuick("none");
    setDeptFilter("all");
    setPage(0);
  };

  // ── CRUD handlers ──
  // Throws on failure so the form stays open and shows the message.
  const handleSave = async (dto: EmployeeProfileDto) => {
    let saved: EmployeeProfileDto;
    if (modal.mode === "create") {
      if (!dto.userId || dto.userId <= 0) throw new Error("Select an employee account from the list.");
      if (profiles.some((p) => p.userId === dto.userId)) throw new Error("This employee already has a profile. Edit the existing one instead.");
      saved = await employeeProfileApi.create(dto);
    } else if (modal.mode === "edit" && modal.profile?.id) {
      saved = await employeeProfileApi.update(modal.profile.id, dto);
    } else {
      throw new Error("Nothing to save.");
    }

    const fresh = await employeeProfileApi.getAll(revealToken ?? undefined).catch(() => [] as EmployeeProfileDto[]);
    const merged = mergeProfiles(fresh.length > 0 ? fresh : profiles, saved);
    if (!merged.some((p) => (saved.id && p.id === saved.id) || (saved.userId && p.userId === saved.userId))) {
      throw new Error("The profile was saved but did not appear in the list. Please reload the page.");
    }
    setProfiles(merged);
    setToast({ message: modal.mode === "create" ? "Employee profile created." : "Employee profile updated.", type: "success" });
    setModal({ open: false, mode: "create", profile: null });
  };

  const statCard = (label: string, value: number, tone: string, active: boolean, onClick: () => void, hint?: string) => (
    <button
      onClick={onClick}
      aria-pressed={active}
      title={hint}
      className={`text-left rounded-2xl border px-4 py-3.5 transition-colors ${
        active ? "border-[#FC0175]/45 bg-[#FC0175]/[0.06]" : "border-[#2A2D45] bg-[#0D0F1E] hover:border-white/20"
      }`}
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-white/40">{label}</p>
      <p className={`text-2xl font-semibold mt-1 ${tone}`}>{value}</p>
    </button>
  );

  const pick = (status: StatusFilter, q: QuickFilter) => {
    setStatusFilter(status);
    setQuick(q);
    setPage(0);
  };

  const notAdded = <span className="font-sans text-xs text-white/30">Not added</span>;

  const salaryToggle = () => {
    if (salaryRevealed) {
      setSalaryRevealed(false);
      setRevealToken(null);
      void loadData("");
    } else {
      setShowOtpModal(true);
    }
  };

  const statusBadges = (p: EmployeeProfileDto) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <StatusBadge status={p.employmentStatus} />
      {onProbation(p) && p.employmentStatus !== "TERMINATED" && <ProbationBadge />}
    </div>
  );

  const actions = (p: EmployeeProfileDto, name: string) => (
    <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
      <button
        onClick={() => setModal({ open: true, mode: "view", profile: p })}
        className="p-2 rounded-lg text-[#8B8FA8] hover:text-white hover:bg-white/5 transition-colors"
        title="View profile"
        aria-label={`View ${name}`}
      >
        <Eye size={15} />
      </button>
      <button
        onClick={() => setModal({ open: true, mode: "edit", profile: p })}
        className="p-2 rounded-lg text-[#8B8FA8] hover:text-[#FC0175] hover:bg-[#FC0175]/10 transition-colors"
        title="Edit profile"
        aria-label={`Edit ${name}`}
      >
        <Pencil size={15} />
      </button>
      <button
        onClick={() => {
          if (!p.id) {
            setToast({ message: "This profile has no ID. Refresh the page and try again.", type: "error" });
            return;
          }
          setDeleteTarget(p);
        }}
        className="p-2 rounded-lg text-[#8B8FA8] hover:text-red-400 hover:bg-red-500/10 transition-colors"
        title="Delete profile"
        aria-label={`Delete ${name}`}
      >
        <Trash2 size={15} />
      </button>
    </div>
  );

  const missingNote = (p: EmployeeProfileDto) => {
    const missing = missingFields(p);
    if (missing.length === 0) return null;
    return (
      <p className="text-[11px] text-amber-300/90 truncate" title={`Missing: ${missing.join(", ")}`}>
        Missing: {missing.join(", ")}
      </p>
    );
  };

  const select =
    "bg-[#0D0F1E] border border-[#2A2D45] rounded-xl px-3 py-2.5 text-sm text-white/80 [color-scheme:dark] focus:outline-none focus:border-[#FC0175]";

  return (
    <div className="min-h-screen bg-[#070918] text-[#E2E4F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white">Employee Profiles</h1>
            <p className="text-sm text-[#8B8FA8] mt-1">Personal, job and payroll details for each employee</p>
          </div>
          <button
            onClick={() => setModal({ open: true, mode: "create", profile: null })}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FC0175] hover:bg-[#d40068] text-white text-sm font-medium rounded-xl transition-colors shadow-lg shadow-[#FC0175]/20 w-full sm:w-auto"
          >
            <Plus size={16} />
            Add Profile
          </button>
        </div>

        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

        {/* ── Stats double as quick filters ── */}
        <div className={`grid grid-cols-2 ${stats.left ? "lg:grid-cols-5" : "lg:grid-cols-4"} gap-3 mb-5`}>
          {statCard("All profiles", profiles.length, "text-white", statusFilter === "ALL" && quick === "none", () => pick("ALL", "none"))}
          {statCard("On probation", stats.probation, "text-amber-300", quick === "probation", () => pick("ALL", "probation"))}
          {statCard(
            "Missing info",
            stats.missing,
            stats.missing ? "text-amber-200" : "text-emerald-300",
            quick === "missing",
            () => pick("ALL", "missing"),
            "Profiles without phone, CNIC, department, position, joining date, device ID or emergency contact"
          )}
          {statCard("Joined this month", stats.newThisMonth, "text-sky-300", quick === "newThisMonth", () => pick("ALL", "newThisMonth"))}
          {stats.left > 0 && statCard("Inactive or terminated", stats.left, "text-white/50", statusFilter === "LEFT", () => pick("LEFT", "none"))}
        </div>

        {/* ── Filters ── */}
        <div className="flex flex-col lg:flex-row gap-3 mb-4">
          <div className="relative flex-1 lg:max-w-md">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8B8FA8]" />
            <input
              type="search"
              aria-label="Search employees"
              placeholder="Search name, employee ID, email, department, position, phone or CNIC"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="w-full bg-[#0D0F1E] border border-[#2A2D45] rounded-xl pl-9 pr-4 py-2.5 text-sm text-[#E2E4F0] placeholder-[#5A5E80] focus:outline-none focus:border-[#FC0175] focus:ring-1 focus:ring-[#FC0175]/20"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:flex">
            <select
              aria-label="Department"
              className={select}
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="all">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              <option value="none">No department</option>
            </select>
            <select
              aria-label="Employment status"
              className={select}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter);
                setPage(0);
              }}
            >
              <option value="ALL">Any status</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="TERMINATED">Terminated</option>
            </select>
          </div>
          {filtersOn && (
            <button onClick={resetFilters} className="text-sm text-[#FC0175] hover:underline self-start lg:self-center lg:ml-auto">
              Clear filters
            </button>
          )}
        </div>

        {/* ── List ── */}
        {loading ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] divide-y divide-[#1A1D35]" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                <div className="w-9 h-9 rounded-full bg-white/[0.06]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-40 rounded bg-white/[0.08]" />
                  <div className="h-2.5 w-28 rounded bg-white/[0.05]" />
                </div>
                <div className="hidden md:block h-3 w-24 rounded bg-white/[0.05]" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] flex flex-col items-center justify-center py-16 gap-2">
            <AlertTriangle size={24} className="text-red-400" />
            <p className="text-sm text-red-400">{error}</p>
            <button onClick={() => loadData()} className="mt-2 px-4 py-2 rounded-xl text-sm bg-white/10 hover:bg-white/15 text-white">
              Try again
            </button>
          </div>
        ) : totalElements === 0 ? (
          <div className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] flex flex-col items-center justify-center py-16 gap-2">
            <User size={32} className="text-[#2A2D45]" />
            <p className="text-sm text-white/70">{profiles.length === 0 ? "No profiles yet" : "No profiles match"}</p>
            {filtersOn && (
              <button onClick={resetFilters} className="text-sm text-[#FC0175] hover:underline">
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* desktop table: fixed column widths keep every row lined up */}
            <div className="hidden lg:block rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] overflow-hidden">
              <table className="w-full table-fixed text-sm">
                <colgroup>
                  <col className="w-[25%]" />
                  <col className="w-[16%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[10%]" />
                  <col className="w-[13%]" />
                  <col className="w-[12%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-[#2A2D45] text-left text-[11px] font-semibold uppercase tracking-wider text-white/35">
                    <th className="px-5 py-3.5">Employee</th>
                    <th className="px-3 py-3.5">Position</th>
                    <th className="px-3 py-3.5">Phone</th>
                    <th className="px-3 py-3.5">
                      <span className="inline-flex items-center gap-1.5">
                        CNIC
                        <button
                          onClick={() => setShowCnic((v) => !v)}
                          title={showCnic ? "Hide CNIC numbers" : "Show CNIC numbers"}
                          aria-label={showCnic ? "Hide CNIC numbers" : "Show CNIC numbers"}
                          className="p-1 rounded-md text-white/40 hover:text-[#FC0175] hover:bg-[#FC0175]/10 normal-case"
                        >
                          {showCnic ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                      </span>
                    </th>
                    <th className="px-3 py-3.5">
                      <span className="inline-flex items-center gap-1.5">
                        Salary
                        <button
                          onClick={salaryToggle}
                          title={salaryRevealed ? "Hide salaries" : "Show salaries (needs an email code)"}
                          aria-label={salaryRevealed ? "Hide salaries" : "Show salaries"}
                          className="p-1 rounded-md text-white/40 hover:text-[#FC0175] hover:bg-[#FC0175]/10"
                        >
                          {salaryRevealed ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                      </span>
                    </th>
                    <th className="px-3 py-3.5">Status</th>
                    <th className="px-3 py-3.5">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1D35]">
                  {pageRows.map((p) => {
                    const name = nameOf(p);
                    return (
                      <tr
                        key={p.id ?? `user-${p.userId}`}
                        onClick={() => setModal({ open: true, mode: "view", profile: p })}
                        className="cursor-pointer hover:bg-[#111328] transition-colors align-middle"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="shrink-0">
                              <Avatar name={name} picture={p.profilePicture} size="sm" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-[#E2E4F0] truncate" title={name}>
                                {name}
                              </p>
                              {p.employeeCode && (
                                <p className="text-xs text-[#C2C5DA] truncate" title={p.employeeCode}>ID {p.employeeCode}</p>
                              )}
                              <p className="text-xs text-[#8B8FA8] truncate">
                                {p.joiningDate
                                  ? `Joined ${parseLocalDay(p.joiningDate).toLocaleDateString("en-US", { month: "short", year: "numeric" })}`
                                  : "Joining date not added"}
                              </p>
                              {missingNote(p)}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <p className="text-[#C2C5DA] truncate">{positionTitle(p.positionId) ?? notAdded}</p>
                          <p className="text-xs text-white/40 truncate">{deptName(p.departmentId) ?? "No department"}</p>
                        </td>
                        <td className="px-3 py-3 text-[#C2C5DA] truncate">{p.phone || notAdded}</td>
                        <td className="px-3 py-3 font-mono text-[13px] text-[#C2C5DA] truncate">
                          {p.cnicNumber ? (showCnic ? p.cnicNumber : maskCnic(p.cnicNumber)) : notAdded}
                        </td>
                        <td className="px-3 py-3 truncate">
                          {salaryRevealed ? (
                            p.basicSalary !== undefined && p.basicSalary !== null ? (
                              <span className="text-[#C2C5DA]">PKR {p.basicSalary.toLocaleString()}</span>
                            ) : (
                              notAdded
                            )
                          ) : (
                            <span className="text-white/30 tracking-widest select-none" aria-label="Hidden">
                              ••••••
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">{statusBadges(p)}</td>
                        <td className="px-2 py-3">{actions(p, name)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* phone and tablet cards */}
            <ul className="lg:hidden space-y-3" aria-label="Employees">
              {pageRows.map((p) => {
                const name = nameOf(p);
                return (
                  <li
                    key={p.id ?? `user-${p.userId}`}
                    onClick={() => setModal({ open: true, mode: "view", profile: p })}
                    className="rounded-2xl border border-[#2A2D45] bg-[#0D0F1E] p-4 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="shrink-0">
                          <Avatar name={name} picture={p.profilePicture} size="sm" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-[#E2E4F0] truncate">{name}</p>
                          <p className="text-xs text-[#8B8FA8] truncate">
                            {[positionTitle(p.positionId), deptName(p.departmentId)].filter(Boolean).join(" · ") || "No position yet"}
                          </p>
                        </div>
                      </div>
                      {actions(p, name)}
                    </div>
                    <div className="mt-3 space-y-1.5">
                      {statusBadges(p)}
                      <p className="text-xs text-white/50">{p.phone || "Phone not added"}</p>
                      {missingNote(p)}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* footer */}
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-[#8B8FA8] px-1">
              <span>
                Showing {pageRows.length} of {totalElements}
                {totalElements !== profiles.length ? ` (${profiles.length} profiles in total)` : ""} · click a person to open their profile
              </span>
              {totalElements > 10 && (
                <div className="flex items-center gap-3 self-end sm:self-auto">
                  <label className="flex items-center gap-1.5">
                    <span>Rows</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(0);
                      }}
                      className="rounded-lg border border-[#2A2D45] bg-[#0D0F1E] px-2 py-1 text-xs text-white/90 [color-scheme:dark] focus:outline-none"
                    >
                      {[10, 20, 50, 100].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  {totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 0}
                        onClick={() => setPage(safePage - 1)}
                        className="px-3 py-1.5 rounded-lg border border-[#2A2D45] text-white/70 hover:bg-white/[0.05] disabled:opacity-30"
                      >
                        Previous
                      </button>
                      <span className="text-white/60">
                        Page {safePage + 1} of {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safePage >= totalPages - 1}
                        onClick={() => setPage(safePage + 1)}
                        className="px-3 py-1.5 rounded-lg border border-[#2A2D45] text-white/70 hover:bg-white/[0.05] disabled:opacity-30"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Salary OTP Modal ── */}
      {showOtpModal && (
        <SalaryOtpModal
          onSuccess={(token) => {
            setSalaryRevealed(true);
            setRevealToken(token);
            void loadData(token);
          }}
          onClose={() => setShowOtpModal(false)}
        />
      )}

      {modal.open && (
        <Modal
          mode={modal.mode}
          profile={modal.profile}
          employeeUsers={employeeUsers}
          departments={departments}
          positions={positions}
          linkedUserIds={linkedUserIds}
          onClose={() => setModal({ open: false, mode: "create", profile: null })}
          onSave={handleSave}
          salaryRevealed={salaryRevealed}
          onRevealSalaryClick={() => {
            if (salaryRevealed) {
              setSalaryRevealed(false);
            } else {
              setShowOtpModal(true);
            }
          }}
        />
      )}

      {deleteTarget && (
        <DeleteDialog
          profile={deleteTarget}
          name={nameOf(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onDeleted={() => {
            const name = nameOf(deleteTarget);
            setProfiles((prev) => prev.filter((x) => x.id !== deleteTarget.id));
            setDeleteTarget(null);
            setToast({ message: `${name}'s profile deleted.`, type: "success" });
          }}
          onStatusChanged={(updated) => {
            const name = nameOf(deleteTarget);
            setProfiles((prev) => prev.map((x) => (x.id === updated.id ? { ...x, employmentStatus: updated.employmentStatus } : x)));
            setDeleteTarget(null);
            setToast({
              message: `${name} marked ${updated.employmentStatus === "TERMINATED" ? "Terminated" : "Inactive"}. Find them under "Inactive or terminated".`,
              type: "success",
            });
          }}
        />
      )}
    </div>
  );
}
