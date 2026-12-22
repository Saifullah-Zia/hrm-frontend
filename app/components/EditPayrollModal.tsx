"use client";

import { useState } from "react";
import { PayrollDTO, payrollApi, UpdatePayrollPayload } from "@/services/payrollApi";
import { getApiErrorMessage } from "@/lib/getApiErrorMessage";

interface EditPayrollModalProps {
  payroll: PayrollDTO;
  onClose: () => void;
  onSuccess: () => void;
}

const inputClass =
  "w-full px-3 py-2 text-sm rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/90 placeholder:text-white/25 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 transition-colors disabled:opacity-40";

const rs = (n: number) => `Rs. ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

type DayField = "presentDays" | "absentDays" | "unpaidLeaveDays" | "paidLeaveDays" | "lateDays";

const DAY_FIELDS: { key: DayField; label: string }[] = [
  { key: "presentDays", label: "Present" },
  { key: "absentDays", label: "Absent" },
  { key: "unpaidLeaveDays", label: "Unpaid leave" },
  { key: "paidLeaveDays", label: "Paid leave" },
  { key: "lateDays", label: "Late" },
];

export default function EditPayrollModal({ payroll, onClose, onSuccess }: EditPayrollModalProps) {
  const basicSalary = payroll.basicSalary || payroll.salary || 0;
  const dailySalary = payroll.dailySalary || 0;
  const workingDays = payroll.workingDays || 0;
  const autoTax = payroll.autoFbrTax ?? payroll.fbrTaxDeduction ?? 0;
  const isDraft = (payroll.status || "DRAFT") === "DRAFT";

  const [days, setDays] = useState<Record<DayField, string>>(() => ({
    presentDays: String(payroll.presentDays ?? 0),
    absentDays: String(payroll.absentDays ?? 0),
    unpaidLeaveDays: String(payroll.unpaidLeaveDays ?? 0),
    paidLeaveDays: String(payroll.paidLeaveDays ?? 0),
    lateDays: String(payroll.lateDays ?? 0),
  }));
  // Payrolls made under the per-minute rule have late minutes; older ones still use late days
  const perMinute = payroll.lateMinutes != null;
  const minuteRate = payroll.lateMinuteRate ?? 0;
  const [lateMinutes, setLateMinutes] = useState(String(payroll.lateMinutes ?? 0));
  const [bonuses, setBonuses] = useState(String(payroll.totalBonuses ?? payroll.bonuses ?? 0));
  const [allowances, setAllowances] = useState(String(payroll.totalAllowances ?? 0));
  const [manualDeduction, setManualDeduction] = useState(String(payroll.manualDeduction ?? 0));
  const [customTax, setCustomTax] = useState(payroll.fbrTaxOverride != null);
  const [taxAmount, setTaxAmount] = useState(String(payroll.fbrTaxOverride ?? autoTax));
  const [note, setNote] = useState(payroll.deductionNote ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live preview. Per-day rates come from the server's current figures so the
  // payroll policy (e.g. a partial absent deduction) is respected.
  const absentRate = payroll.absentDays ? (payroll.absentDeduction ?? 0) / payroll.absentDays : dailySalary;
  const unpaidRate = payroll.unpaidLeaveDays ? (payroll.unpaidLeaveDeduction ?? 0) / payroll.unpaidLeaveDays : dailySalary;
  const lateChanged = !perMinute && num(days.lateDays) !== (payroll.lateDays ?? 0);
  // The punctuality bonus depends on absent and leave days; the server decides it again on save
  const bonusMayChange =
    perMinute &&
    (num(days.absentDays) !== (payroll.absentDays ?? 0) ||
      num(days.unpaidLeaveDays) !== (payroll.unpaidLeaveDays ?? 0) ||
      num(days.paidLeaveDays) !== (payroll.paidLeaveDays ?? 0));
  const punctualityBonus = payroll.punctualityBonus ?? 0;

  const gross = basicSalary + num(allowances) + num(bonuses) + punctualityBonus;
  const absentDeduction = num(days.absentDays) * absentRate;
  const unpaidDeduction = num(days.unpaidLeaveDays) * unpaidRate;
  const lateDeduction = perMinute
    ? Math.round(num(lateMinutes) * minuteRate * 100) / 100
    : lateChanged
      ? 0
      : payroll.lateDeduction ?? 0;
  const tax = customTax ? num(taxAmount) : autoTax;
  const totalDeductions = absentDeduction + unpaidDeduction + lateDeduction + tax + num(manualDeduction);
  const net = Math.max(0, gross - totalDeductions);

  const deductedDays = num(days.absentDays) + num(days.unpaidLeaveDays);
  const validationError =
    Object.values(days).some((d) => num(d) < 0 || !Number.isInteger(num(d)))
      ? "Days must be whole numbers of 0 or more."
      : workingDays > 0 && deductedDays > workingDays
        ? `Absent + unpaid leave days (${deductedDays}) cannot exceed working days (${workingDays}).`
        : perMinute && (num(lateMinutes) < 0 || !Number.isInteger(num(lateMinutes)))
          ? "Late minutes must be a whole number of 0 or more."
        : [bonuses, allowances, manualDeduction, taxAmount].some((v) => num(v) < 0 || Number.isNaN(num(v)))
          ? "Amounts cannot be negative."
          : !note.trim()
            ? "Add a reason for this change (saved in the audit log)."
            : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validationError) {
      setError(validationError);
      return;
    }
    const payload: UpdatePayrollPayload = {
      totalBonuses: num(bonuses),
      totalAllowances: num(allowances),
      manualDeduction: num(manualDeduction),
      presentDays: num(days.presentDays),
      absentDays: num(days.absentDays),
      unpaidLeaveDays: num(days.unpaidLeaveDays),
      paidLeaveDays: num(days.paidLeaveDays),
      lateDays: num(days.lateDays),
      ...(perMinute ? { lateMinutes: num(lateMinutes) } : {}),
      deductionNote: note.trim(),
      ...(customTax ? { fbrTaxOverride: num(taxAmount) } : { useAutoFbrTax: true }),
    };
    try {
      setSaving(true);
      setError(null);
      await payrollApi.update(payroll.id, payload);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "Failed to update payroll record"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-[#13151e] border border-white/[0.08] rounded-2xl shadow-2xl w-full max-w-2xl p-6 space-y-4 text-white/90 my-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center pb-3 border-b border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-white/90">Edit Payroll</h2>
            <p className="text-xs text-white/40 mt-0.5">
              Employee: <span className="font-semibold text-white/80">{payroll.userName || `ID #${payroll.userId}`}</span>
              {" · "}Basic {rs(basicSalary)} · Daily rate {rs(dailySalary)} · {workingDays} working days
              {(payroll.holidayDays ?? 0) > 0 && ` + ${payroll.holidayDays} paid holiday${payroll.holidayDays === 1 ? "" : "s"}`}
            </p>
          </div>
          <button onClick={onClose} className="text-white/30 hover:text-white/70">
            ✕
          </button>
        </div>

        {!isDraft && (
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs rounded-xl">
            This payroll is {payroll.status}. Only DRAFT payrolls can be edited.
          </div>
        )}
        {error && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-xl">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset disabled={!isDraft || saving} className="space-y-4">
            <section>
              <h3 className="text-xs font-semibold text-white/60 mb-2">Attendance (days)</h3>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {DAY_FIELDS.map(({ key, label }) => (
                  <label key={key} className="block">
                    <span className="block text-[11px] text-white/40 mb-1">{label}</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={days[key]}
                      onChange={(e) => setDays((d) => ({ ...d, [key]: e.target.value }))}
                      className={inputClass}
                    />
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-white/30 mt-1.5">Absent and unpaid leave days are deducted at the daily rate.</p>
            </section>

            {perMinute && (
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-white/60 mb-1">Late minutes (after grace, whole month)</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={lateMinutes}
                    onChange={(e) => setLateMinutes(e.target.value)}
                    className={inputClass}
                  />
                  <p className="text-[11px] text-white/30 mt-1">Charged at {rs(minuteRate)} a minute</p>
                </label>
                <div className="text-xs">
                  <span className="block font-medium text-white/60 mb-1">Punctuality bonus</span>
                  <p className={punctualityBonus > 0 ? "text-emerald-300 font-semibold" : "text-white/50"}>
                    {punctualityBonus > 0 ? rs(punctualityBonus) : "Not given"}
                  </p>
                  {payroll.punctualityNote && <p className="text-[11px] text-white/30 mt-1">{payroll.punctualityNote}</p>}
                </div>
              </section>
            )}

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-white/60 mb-1">Bonus (PKR)</span>
                <input type="number" min="0" step="any" value={bonuses} onChange={(e) => setBonuses(e.target.value)} className={inputClass} />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-white/60 mb-1">Allowances (PKR)</span>
                <input type="number" min="0" step="any" value={allowances} onChange={(e) => setAllowances(e.target.value)} className={inputClass} />
              </label>
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-white/60">FBR tax (PKR)</span>
                  <div className="flex text-[11px] rounded-lg border border-white/[0.08] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setCustomTax(false)}
                      className={`px-2 py-0.5 ${!customTax ? "bg-indigo-600 text-white" : "text-white/50 hover:bg-white/[0.05]"}`}
                    >
                      Automatic
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomTax(true);
                        if (payroll.fbrTaxOverride == null) setTaxAmount(String(autoTax));
                      }}
                      className={`px-2 py-0.5 ${customTax ? "bg-indigo-600 text-white" : "text-white/50 hover:bg-white/[0.05]"}`}
                    >
                      Custom
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={customTax ? taxAmount : String(autoTax)}
                  onChange={(e) => setTaxAmount(e.target.value)}
                  disabled={!customTax}
                  className={inputClass}
                />
                <p className="text-[11px] text-white/30 mt-1">Automatic tax on the fixed basic salary: {rs(autoTax)}</p>
                {payroll.taxBasis && <p className="text-[11px] text-white/30">{payroll.taxBasis}</p>}
              </div>
              <label className="block">
                <span className="block text-xs font-medium text-white/60 mb-1">Other deduction (PKR)</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={manualDeduction}
                  onChange={(e) => setManualDeduction(e.target.value)}
                  className={inputClass}
                />
                <p className="text-[11px] text-white/30 mt-1">e.g. advance or loan recovery</p>
              </label>
            </section>

            <label className="block">
              <span className="block text-xs font-medium text-white/60 mb-1">Reason for change</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="e.g. Tax adjusted per employee's FBR certificate"
                className={inputClass}
              />
            </label>
          </fieldset>

          <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-xl p-3 space-y-1 text-xs text-indigo-200">
            <Row label="Basic salary" value={rs(basicSalary)} />
            <Row label="+ Allowances" value={rs(num(allowances))} />
            <Row label="+ Bonus" value={rs(num(bonuses))} />
            {perMinute && (
              <Row label="+ Punctuality bonus" value={bonusMayChange ? "checked again on save" : rs(punctualityBonus)} />
            )}
            <Row label="Gross salary" value={rs(gross)} strong />
            <Row label={`− Absent (${num(days.absentDays)} days)`} value={rs(absentDeduction)} negative />
            <Row label={`− Unpaid leave (${num(days.unpaidLeaveDays)} days)`} value={rs(unpaidDeduction)} negative />
            <Row
              label={perMinute ? `− Late (${num(lateMinutes)} min)` : "− Late"}
              value={lateChanged ? "recalculated on save" : rs(lateDeduction)}
              negative
            />
            <Row label={`− FBR tax${customTax ? " (custom)" : ""}`} value={rs(tax)} negative />
            <Row label="− Other deduction" value={rs(num(manualDeduction))} negative />
            <div className="flex justify-between border-t border-indigo-500/20 pt-1 font-bold text-sm text-indigo-300">
              <span>{lateChanged || bonusMayChange ? "Estimated net salary" : "Net salary"}</span>
              <span>{rs(net)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-white/50 border border-white/[0.08] rounded-xl hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !isDraft}
              className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-xl hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Row({ label, value, strong, negative }: { label: string; value: string; strong?: boolean; negative?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "font-semibold border-t border-indigo-500/20 pt-1" : ""}`}>
      <span>{label}</span>
      <span className={negative ? "text-rose-400" : "font-semibold"}>{value}</span>
    </div>
  );
}
