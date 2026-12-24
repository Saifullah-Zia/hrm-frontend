"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { payrollApi, PayrollPolicyDTO } from "@/services/payrollApi";

const inputClass =
  "w-full px-3.5 py-2.5 text-sm rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/90 placeholder:text-white/25 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 transition-colors";

export default function PayrollPoliciesPage() {
  const [policies, setPolicies] = useState<PayrollPolicyDTO[]>([]);
  const [activePolicy, setActivePolicy] = useState<PayrollPolicyDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<PayrollPolicyDTO | null>(null);

  const [bonusAmount, setBonusAmount] = useState<number>(0);
  const [bonusLateLimit, setBonusLateLimit] = useState<number>(30);
  const [bonusAllowedLates, setBonusAllowedLates] = useState<number>(1);
  const [unpaidLeavePct, setUnpaidLeavePct] = useState<number>(100);
  const [absentPct, setAbsentPct] = useState<number>(100);
  const [taxEnabled, setTaxEnabled] = useState<boolean>(true);
  const [taxMode, setTaxMode] = useState<"SLABS" | "PERCENTAGE">("PERCENTAGE");
  const [taxPercentage, setTaxPercentage] = useState<number>(5.0);
  const [description, setDescription] = useState<string>("");

  useEffect(() => {
    loadPolicies();
    loadActivePolicy();
  }, []);

  const loadPolicies = async () => {
    try {
      setLoading(true);
      const data = await payrollApi.getAllPayrollPolicies();
      setPolicies(data);
    } catch (error) {
      console.error("Failed to load payroll policies:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadActivePolicy = async () => {
    try {
      const policy = await payrollApi.getActivePayrollPolicy();
      setActivePolicy(policy);
    } catch (error) {
      console.error("Failed to load active policy:", error);
    }
  };

  const DEFAULT_TAX_SLABS = [
    { minAnnual: 0, maxAnnual: 600000, fixedTax: 0, taxRate: 0 },
    { minAnnual: 600000, maxAnnual: 1200000, fixedTax: 0, taxRate: 1 },
    { minAnnual: 1200000, maxAnnual: 2200000, fixedTax: 6000, taxRate: 11 },
    { minAnnual: 2200000, maxAnnual: 3200000, fixedTax: 116000, taxRate: 20 },
    { minAnnual: 3200000, maxAnnual: 4100000, fixedTax: 316000, taxRate: 25 },
    { minAnnual: 4100000, maxAnnual: 99999999, fixedTax: 541000, taxRate: 29 },
  ];

  const parsePolicyJson = (policy: PayrollPolicyDTO) => {
    let lates = { freeLates: 3, deductionPerLate: 100 };
    let unpaid = { deductionPercentage: 100 };
    let absent = { deductionPercentage: 100 };
    let tax = { enabled: true, type: "PERCENTAGE", percentage: 5.0, slabs: DEFAULT_TAX_SLABS };
    try { if (policy.lateDeductionRule) lates = JSON.parse(policy.lateDeductionRule); } catch {}
    try { if (policy.unpaidLeaveDeductionRule) unpaid = JSON.parse(policy.unpaidLeaveDeductionRule); } catch {}
    try { if (policy.absentDeductionRule) absent = JSON.parse(policy.absentDeductionRule); } catch {}
    try { if (policy.incomeTaxRule) tax = JSON.parse(policy.incomeTaxRule); } catch {}
    return { lates, unpaid, absent, tax };
  };

  const resetForm = () => {
    setBonusAmount(0);
    setBonusLateLimit(30);
    setBonusAllowedLates(1);
    setUnpaidLeavePct(100);
    setAbsentPct(100);
    setTaxEnabled(true);
    setTaxMode("PERCENTAGE");
    setTaxPercentage(5.0);
    setDescription("");
  };

  const openCreateModal = () => { resetForm(); setShowCreateModal(true); };

  const openEditModal = (policy: PayrollPolicyDTO) => {
    setEditingPolicy(policy);
    const { lates, unpaid, absent, tax } = parsePolicyJson(policy);
    void lates;
    setBonusAmount(policy.punctualityBonusAmount ?? 0);
    setBonusLateLimit(policy.bonusLateLimitMinutes ?? 30);
    setBonusAllowedLates(policy.bonusAllowedLates ?? 1);
    setUnpaidLeavePct(unpaid.deductionPercentage ?? 100);
    setAbsentPct(absent.deductionPercentage ?? 100);
    setTaxEnabled(tax.enabled !== false);
    setTaxMode(tax.type === "PERCENTAGE" || (tax.percentage !== undefined && !tax.type) ? "PERCENTAGE" : "SLABS");
    setTaxPercentage(tax.percentage ?? 5.0);
    setDescription(policy.description || "");
    setShowEditModal(true);
  };

  const buildPayload = () => ({
    // Only used for payrolls made before the per-minute rule; kept as it was
    lateDeductionRule: (showEditModal && editingPolicy?.lateDeductionRule) || JSON.stringify({ freeLates: 3, deductionPerLate: 100 }),
    punctualityBonusAmount: Number(bonusAmount),
    bonusLateLimitMinutes: Number(bonusLateLimit),
    bonusAllowedLates: Number(bonusAllowedLates),
    unpaidLeaveDeductionRule: JSON.stringify({ deductionPercentage: Number(unpaidLeavePct) }),
    absentDeductionRule: JSON.stringify({ deductionPercentage: Number(absentPct) }),
    incomeTaxRule: JSON.stringify({
      enabled: taxEnabled,
      type: taxMode,
      percentage: Number(taxPercentage),
      slabs: DEFAULT_TAX_SLABS
    }),
    description,
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await payrollApi.createPayrollPolicy({ ...buildPayload(), isActive: true });
      setShowCreateModal(false); resetForm(); loadPolicies(); loadActivePolicy();
    } catch (error) {
      console.error("Failed to create payroll policy:", error);
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPolicy || saving) return;
    setSaving(true);
    try {
      await payrollApi.updatePayrollPolicy(editingPolicy.id, { ...buildPayload(), isActive: editingPolicy.isActive !== false });
      setShowEditModal(false); setEditingPolicy(null); loadPolicies(); loadActivePolicy();
    } catch (error) {
      console.error("Failed to update payroll policy:", error);
    } finally {
      setSaving(false);
    }
  };

  const handleActivate = async (policyId: number) => {
    try {
      const policy = policies.find((p) => p.id === policyId);
      if (policy) {
        await payrollApi.updatePayrollPolicy(policyId, { ...policy, isActive: true });
        loadPolicies(); loadActivePolicy();
      }
    } catch (error) { console.error("Failed to activate policy:", error); }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0f1117] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-500"></div>
      </div>
    );
  }

  const activeRules = activePolicy ? parsePolicyJson(activePolicy) : null;

  return (
    <div className="min-h-screen bg-[#0f1117] p-6 text-white/90">
      <div className="w-full space-y-6">

        {/* Header & Back Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard/admin/payroll"
              className="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/60 hover:text-white hover:bg-white/[0.08] transition"
              title="Back to Payroll Dashboard"
            >
              ← Back
            </Link>
            <div>
              <h1 className="text-xl font-semibold text-white/90">Payroll Policies</h1>
              <p className="text-xs text-white/40 mt-0.5">Late deduction per minute, punctuality bonus, absence rules and tax</p>
            </div>
          </div>
          <button
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm transition shadow-lg shadow-indigo-600/20 flex items-center gap-2"
          >
            <span>+</span> Create Policy
          </button>
        </div>

        {/* Active Policy Overview */}
        {activeRules && (
          <div className="p-5 bg-indigo-500/10 border border-indigo-500/20 rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <h2 className="text-sm font-semibold text-indigo-300">Active Policy Rules</h2>
              </div>
              <span className="text-xs text-white/40">{activePolicy?.description || `Policy #${activePolicy?.id}`}</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
              <div className="bg-white/[0.03] border border-white/[0.06] p-4 rounded-xl">
                <span className="text-[11px] font-semibold text-white/30 uppercase tracking-wide block mb-2">Late &amp; Punctuality</span>
                <p className="text-sm font-bold text-white/90">Per minute after grace</p>
                <p className="text-xs text-white/50 mt-1">
                  {activePolicy?.punctualityBonusAmount
                    ? `Bonus Rs. ${activePolicy.punctualityBonusAmount.toLocaleString()} (${activePolicy.bonusAllowedLates ?? 1} late${(activePolicy.bonusAllowedLates ?? 1) === 1 ? "" : "s"} allowed, limit ${activePolicy.bonusLateLimitMinutes ?? 30} min)`
                    : "Punctuality bonus off"}
                </p>
              </div>
              <div className="bg-white/[0.03] border border-white/[0.06] p-4 rounded-xl">
                <span className="text-[11px] font-semibold text-white/30 uppercase tracking-wide block mb-2">Unpaid Leave Rate</span>
                <p className="text-sm font-bold text-white/90">{activeRules.unpaid.deductionPercentage}%</p>
                <p className="text-xs text-white/50 mt-1">Deduction per unpaid day</p>
              </div>
              <div className="bg-white/[0.03] border border-white/[0.06] p-4 rounded-xl">
                <span className="text-[11px] font-semibold text-white/30 uppercase tracking-wide block mb-2">Absence Rate</span>
                <p className="text-sm font-bold text-white/90">{activeRules.absent.deductionPercentage}%</p>
                <p className="text-xs text-white/50 mt-1">Deduction per absent day</p>
              </div>
              <div className="bg-white/[0.03] border border-white/[0.06] p-4 rounded-xl">
                <span className="text-[11px] font-semibold text-white/30 uppercase tracking-wide block mb-2">Income Tax Mode</span>
                <p className="text-sm font-bold text-white/90">
                  {activeRules.tax.enabled !== false
                    ? activeRules.tax.type === "PERCENTAGE" || (activeRules.tax.percentage !== undefined && !activeRules.tax.type)
                      ? `Flat ${activeRules.tax.percentage}%`
                      : "FBR Slabs"
                    : "Disabled"}
                </p>
                <p className="text-xs text-white/50 mt-1">
                  {activeRules.tax.enabled !== false
                    ? activeRules.tax.type === "PERCENTAGE"
                      ? `Fixed ${activeRules.tax.percentage}% flat withholding`
                      : "Progressive annual slabs"
                    : "Tax withholding disabled"}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Policies Table */}
        <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[650px]">
              <thead>
                <tr className="border-b border-white/[0.06]">
                  {["Description", "Late & Bonus", "Unpaid / Absent Rate", "Income Tax", "Status", ""].map((h) => (
                    <th key={h} className={`px-5 py-3.5 text-white/30 uppercase text-[11px] font-medium ${h === "" ? "text-right" : "text-left"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {policies.map((policy) => {
                  const rules = parsePolicyJson(policy);
                  const isFlatTax = rules.tax.type === "PERCENTAGE" || (rules.tax.percentage !== undefined && !rules.tax.type);
                  return (
                    <tr key={policy.id} className="hover:bg-white/[0.02] transition">
                      <td className="px-5 py-4 font-medium text-white/85">{policy.description || `Policy #${policy.id}`}</td>
                      <td className="px-5 py-4 text-xs text-white/60">
                        <div>Late: per minute</div>
                        <div className="text-white/40">
                          {policy.punctualityBonusAmount ? `Bonus Rs. ${policy.punctualityBonusAmount.toLocaleString()}` : "No bonus"}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-white/60">
                        <div>Unpaid: {rules.unpaid.deductionPercentage}%</div>
                        <div>Absent: {rules.absent.deductionPercentage}%</div>
                      </td>
                      <td className="px-5 py-4 text-xs text-white/60">
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${rules.tax.enabled !== false ? "bg-indigo-500/15 text-indigo-300" : "bg-white/5 text-white/40"}`}>
                          {rules.tax.enabled !== false ? (isFlatTax ? `Flat ${rules.tax.percentage}%` : "FBR Slabs") : "Off"}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        {policy.isActive ? (
                          <span className="inline-flex px-2.5 py-1 text-[11px] font-semibold rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">Active</span>
                        ) : (
                          <span className="inline-flex px-2.5 py-1 text-[11px] font-semibold rounded-full bg-white/[0.05] text-white/40 border border-white/[0.08]">Inactive</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right text-xs font-semibold space-x-3">
                        <button onClick={() => openEditModal(policy)} className="text-indigo-400 hover:text-indigo-300">Edit</button>
                        {!policy.isActive && (
                          <button onClick={() => handleActivate(policy.id)} className="text-emerald-400 hover:text-emerald-300">Set Active</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {policies.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-sm text-white/25">
                      No policies found. Create one to get started.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal (Create or Edit) */}
      {(showCreateModal || showEditModal) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => { setShowCreateModal(false); setShowEditModal(false); }}
        >
          <div
            className="bg-[#13151e] border border-white/[0.08] rounded-2xl shadow-2xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-white/90 mb-5">
              {showEditModal ? "Edit Payroll Policy" : "Create New Payroll Policy"}
            </h2>

            <form onSubmit={showEditModal ? handleEdit : handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-white/50 mb-1.5 uppercase tracking-wide">Policy Description / Title</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Standard Corporate Policy 2026"
                  className={inputClass}
                  required
                />
              </div>

              <div className="border-t border-white/[0.06] pt-4">
                <h3 className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-3">⏰ Late Arrival</h3>
                <p className="text-xs text-white/50 leading-relaxed">
                  Late time is charged per minute after the grace period (set in Office Hours).
                  Per-minute rate = daily rate ÷ shift hours ÷ 60. Example: daily rate Rs. 2,000 and a
                  9-hour shift = Rs. 3.70 a minute, so 5 minutes late = Rs. 18.52.
                </p>
              </div>

              <div className="border-t border-white/[0.06] pt-4">
                <h3 className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-3">🏆 Punctuality Bonus (monthly)</h3>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-white/50 mb-1">Bonus Amount (Rs.)</label>
                    <input type="number" min="0" value={bonusAmount} onChange={(e) => setBonusAmount(Number(e.target.value))} className={inputClass} required />
                    <p className="text-[10px] text-white/30 mt-1">Set to 0 to switch the bonus off</p>
                  </div>
                  <div>
                    <label className="block text-xs text-white/50 mb-1">Late Limit (minutes after start)</label>
                    <input type="number" min="0" max="600" value={bonusLateLimit} onChange={(e) => setBonusLateLimit(Number(e.target.value))} className={inputClass} required />
                    <p className="text-[10px] text-white/30 mt-1">30 = a check-in after 6:30 PM loses it at once</p>
                  </div>
                  <div>
                    <label className="block text-xs text-white/50 mb-1">Lates Allowed (per month)</label>
                    <input type="number" min="0" max="31" value={bonusAllowedLates} onChange={(e) => setBonusAllowedLates(Number(e.target.value))} className={inputClass} required />
                    <p className="text-[10px] text-white/30 mt-1">1 = the 2nd late after grace loses it</p>
                  </div>
                </div>
                <p className="text-[11px] text-white/40 mt-2">
                  Paid when the month has no absent day, no leave of any kind, no more lates after the grace period than allowed, and no check-in later than the limit.
                </p>
              </div>

              <div className="border-t border-white/[0.06] pt-4">
                <h3 className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-3">🏖️ Unpaid Leave & Absence Rules</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-white/50 mb-1">Unpaid Leave Rate (%)</label>
                    <input type="number" min="0" max="100" value={unpaidLeavePct} onChange={(e) => setUnpaidLeavePct(Number(e.target.value))} className={inputClass} required />
                    <p className="text-[10px] text-white/30 mt-1">Set to 0% for no extra policy penalty</p>
                  </div>
                  <div>
                    <label className="block text-xs text-white/50 mb-1">Absent Rate (%)</label>
                    <input type="number" min="0" max="100" value={absentPct} onChange={(e) => setAbsentPct(Number(e.target.value))} className={inputClass} required />
                    <p className="text-[10px] text-white/30 mt-1">Set to 0% for no extra policy penalty</p>
                  </div>
                </div>
              </div>

              <div className="border-t border-white/[0.06] pt-4 space-y-3">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-[11px] font-bold text-white/40 uppercase tracking-widest">🏛️ Income Tax (Withholding Tax)</h3>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={taxEnabled}
                      onChange={(e) => setTaxEnabled(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>

                {taxEnabled && (
                  <div className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-white/60 mb-1.5">Tax Calculation Mode</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setTaxMode("PERCENTAGE")}
                          className={`px-3 py-2 text-xs font-medium rounded-lg border transition ${
                            taxMode === "PERCENTAGE"
                              ? "bg-indigo-600/20 border-indigo-500/50 text-indigo-300 font-semibold"
                              : "bg-white/[0.02] border-white/[0.08] text-white/50 hover:text-white"
                          }`}
                        >
                          Flat Percentage (%)
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaxMode("SLABS")}
                          className={`px-3 py-2 text-xs font-medium rounded-lg border transition ${
                            taxMode === "SLABS"
                              ? "bg-indigo-600/20 border-indigo-500/50 text-indigo-300 font-semibold"
                              : "bg-white/[0.02] border-white/[0.08] text-white/50 hover:text-white"
                          }`}
                        >
                          Progressive Slabs
                        </button>
                      </div>
                    </div>

                    {taxMode === "PERCENTAGE" ? (
                      <div>
                        <label className="block text-xs text-white/50 mb-1">Custom Tax Percentage (%)</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={taxPercentage}
                          onChange={(e) => setTaxPercentage(Number(e.target.value))}
                          className={inputClass}
                          required
                        />
                        <p className="text-[10px] text-white/40 mt-1">
                          Applies a flat {taxPercentage}% tax on monthly gross salary (e.g. 5% of 100,000 = PKR 5,000).
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-white/40">
                        Applies standard FBR Pakistan salaried tax brackets dynamically to annual income.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => { setShowCreateModal(false); setShowEditModal(false); }}
                  className="px-4 py-2 text-sm text-white/50 border border-white/[0.08] rounded-xl hover:bg-white/[0.05]"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold bg-indigo-600 text-white rounded-xl hover:bg-indigo-500 disabled:opacity-50">
                  {showEditModal ? "Save Changes" : "Create Policy"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
