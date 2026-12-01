"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Lead } from "@/types/lead";
import { UserAccount } from "@/constants/users";
import {
  Target,
  Award,
  CheckCircle2,
  Flag,
  Pencil,
  Check,
  X,
} from "lucide-react";
import { SpringWidget, SpringCounter } from "@/components/spring";
import {
  MonthlyTarget,
  buildTargetDocId,
  subscribeToMonthlyTargets,
  saveMonthlyTarget,
  getLocalMonthKey,
  formatMonthLabel,
  getLeadMonthKey,
  matchesPeriodFilter,
} from "@/lib/targetsService";

interface DashboardStatsProps {
  leads: Lead[];
  currentUser?: UserAccount | null;
  selectedPartner?: string;
  selectedMonth?: string;
  readOnly?: boolean;
}

export const DashboardStats: React.FC<DashboardStatsProps> = ({
  leads,
  currentUser,
  selectedPartner = "all",
  selectedMonth,
  readOnly = false,
}) => {
  const isReadOnly = Boolean(readOnly || currentUser?.readOnly);
  const currentMonthKey = useMemo(() => getLocalMonthKey(0), []);
  const activeMonth = selectedMonth || currentMonthKey;
  const [targets, setTargets] = useState<Record<string, MonthlyTarget>>({});

  // Inline Editing State for Revenue Target & Deals Target
  const [isEditingRevenueTarget, setIsEditingRevenueTarget] = useState(false);
  const [revenueTargetInput, setRevenueTargetInput] = useState("");
  const [isSavingRevenueTarget, setIsSavingRevenueTarget] = useState(false);

  const [isEditingDealsTarget, setIsEditingDealsTarget] = useState(false);
  const [dealsTargetInput, setDealsTargetInput] = useState("");
  const [isSavingDealsTarget, setIsSavingDealsTarget] = useState(false);

  useEffect(() => {
    const unsub = subscribeToMonthlyTargets((data) => {
      setTargets(data);
    });
    return () => unsub();
  }, []);

  // Determine target scope key (selected partner, active rep, or overall "all")
  const targetScopeKey = useMemo(() => {
    if (selectedPartner && selectedPartner !== "all") {
      return selectedPartner.toLowerCase().trim();
    }
    const isAdminOrViewer = Boolean(
      currentUser?.username.toLowerCase() === "admin" ||
        currentUser?.role.toLowerCase().includes("admin") ||
        currentUser?.username.toLowerCase() === "mani" ||
        currentUser?.readOnly
    );
    if (!isAdminOrViewer && currentUser) {
      return (currentUser.name || currentUser.username).toLowerCase().trim();
    }
    return "all";
  }, [selectedPartner, currentUser]);

  // Scoped active leads matching the selected month or year
  const scopedLeads = useMemo(() => {
    return leads.filter((l) => {
      if (l.stage === "closed_lost") return false;
      return matchesPeriodFilter(getLeadMonthKey(l), activeMonth);
    });
  }, [leads, activeMonth]);

  const closedLeads = useMemo(
    () => scopedLeads.filter((l) => l.stage === "closure"),
    [scopedLeads]
  );

  // Metrics
  const revenueDone = useMemo(
    () => closedLeads.reduce((sum, l) => sum + (l.dealValue || 0), 0),
    [closedLeads]
  );

  const dealsClosed = closedLeads.length;

  const pipelineRevenueGoal = useMemo(
    () => scopedLeads.reduce((sum, l) => sum + (l.dealValue || 0), 0),
    [scopedLeads]
  );

  const pipelineDealsGoal = scopedLeads.length;

  const targetDocId = buildTargetDocId(targetScopeKey, activeMonth);
  const savedTarget = targets[targetDocId];

  const hasCustomRevenueTarget =
    typeof savedTarget?.revenueTarget === "number" && !isNaN(savedTarget.revenueTarget);
  const hasCustomDealsTarget =
    typeof savedTarget?.dealsTarget === "number" && !isNaN(savedTarget.dealsTarget);

  const revenueTarget = hasCustomRevenueTarget
    ? (savedTarget.revenueTarget as number)
    : pipelineRevenueGoal;

  const dealsTarget = hasCustomDealsTarget
    ? (savedTarget.dealsTarget as number)
    : pipelineDealsGoal;

  const revenueAttainment =
    revenueTarget > 0 ? Math.min(999, Math.round((revenueDone / revenueTarget) * 100)) : 0;

  const dealsAttainment =
    dealsTarget > 0 ? Math.min(999, Math.round((dealsClosed / dealsTarget) * 100)) : 0;

  // Close inline editors when switching period or scope
  useEffect(() => {
    setIsEditingRevenueTarget(false);
    setIsEditingDealsTarget(false);
  }, [activeMonth, targetScopeKey]);

  const handleSaveRevenueTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(revenueTargetInput);
    if (isNaN(parsed) || parsed < 0) return;

    setIsSavingRevenueTarget(true);
    try {
      const saved = await saveMonthlyTarget(
        targetScopeKey,
        activeMonth,
        { revenueTarget: parsed },
        currentUser?.name || "User"
      );
      setTargets((prev) => ({ ...prev, [targetDocId]: saved }));
      setIsEditingRevenueTarget(false);
    } finally {
      setIsSavingRevenueTarget(false);
    }
  };

  const handleSaveDealsTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(dealsTargetInput, 10);
    if (isNaN(parsed) || parsed < 0) return;

    setIsSavingDealsTarget(true);
    try {
      const saved = await saveMonthlyTarget(
        targetScopeKey,
        activeMonth,
        { dealsTarget: parsed },
        currentUser?.name || "User"
      );
      setTargets((prev) => ({ ...prev, [targetDocId]: saved }));
      setIsEditingDealsTarget(false);
    } finally {
      setIsSavingDealsTarget(false);
    }
  };

  const activePeriodLabel = formatMonthLabel(activeMonth);

  return (
    <div className="mb-6">
      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Revenue Done */}
        <SpringWidget
          delay={0}
          className="relative overflow-hidden p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center space-x-1.5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                  Revenue Done
                </p>
              </div>
              <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                <SpringCounter value={revenueDone} isCurrency />
              </h3>
              <p className="text-xs text-slate-500 mt-1 truncate">
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {revenueAttainment}%
                </span>{" "}
                of target • {dealsClosed} {dealsClosed === 1 ? "won deal" : "won deals"}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Award className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-3 w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
              style={{ width: `${Math.min(100, revenueAttainment)}%` }}
            />
          </div>
          <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-emerald-500/10 to-transparent pointer-events-none rounded-full blur-xl" />
        </SpringWidget>

        {/* 2. Revenue Target (Highlight Card with Inline Edit) */}
        <SpringWidget
          delay={80}
          className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-indigo-950 via-slate-900 to-purple-950 text-white border border-indigo-500/30 shadow-lg shadow-indigo-950/20"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider">
                  Revenue Target
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                  {hasCustomRevenueTarget ? "Custom Target" : "Pipeline Goal"}
                </span>
              </div>

              {isEditingRevenueTarget ? (
                <form
                  onSubmit={handleSaveRevenueTarget}
                  className="mt-2 flex items-center space-x-1.5"
                >
                  <input
                    type="number"
                    min="0"
                    step="any"
                    autoFocus
                    value={revenueTargetInput}
                    onChange={(e) => setRevenueTargetInput(e.target.value)}
                    className="w-full min-w-0 px-2.5 py-1 text-sm font-black bg-slate-900/90 border border-indigo-400 rounded-lg text-white focus:outline-none"
                    placeholder="Enter ₹ target"
                  />
                  <button
                    type="submit"
                    disabled={isSavingRevenueTarget}
                    className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white transition cursor-pointer shrink-0 disabled:opacity-50"
                    title="Save revenue target"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingRevenueTarget(false)}
                    disabled={isSavingRevenueTarget}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer shrink-0"
                    title="Cancel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center space-x-2 mt-1">
                  <h3 className="text-2xl font-black text-white truncate">
                    <SpringCounter value={revenueTarget} isCurrency />
                  </h3>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setRevenueTargetInput(String(revenueTarget || 0));
                        setIsEditingRevenueTarget(true);
                      }}
                      className="p-1 rounded-lg text-indigo-300 hover:text-white hover:bg-indigo-500/20 transition cursor-pointer shrink-0"
                      title={`Edit Revenue Target for ${activePeriodLabel}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <p className="text-xs text-indigo-200/80 mt-1 truncate">
                {activePeriodLabel} goal •{" "}
                {revenueDone >= revenueTarget && revenueTarget > 0
                  ? "Target achieved"
                  : `${Math.max(0, 100 - revenueAttainment)}% remaining`}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shrink-0">
              <Target className="w-6 h-6" />
            </div>
          </div>
          <div className="absolute -bottom-6 -right-6 w-32 h-32 bg-purple-500/20 rounded-full blur-2xl pointer-events-none" />
        </SpringWidget>

        {/* 3. Deals Closed */}
        <SpringWidget
          delay={160}
          className="relative overflow-hidden p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Deals Closed
              </p>
              <h3 className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
                <SpringCounter value={dealsClosed} />
              </h3>
              <p className="text-xs text-slate-500 mt-1 truncate">
                <span className="font-bold text-blue-600 dark:text-blue-400">
                  {dealsAttainment}%
                </span>{" "}
                of deals target ({dealsClosed} of {dealsTarget})
              </p>
            </div>
            <div className="p-3 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-3 w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-500 transition-all duration-500"
              style={{ width: `${Math.min(100, dealsAttainment)}%` }}
            />
          </div>
          <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-blue-500/10 to-transparent pointer-events-none rounded-full blur-xl" />
        </SpringWidget>

        {/* 4. Deals Target (With Inline Edit) */}
        <SpringWidget
          delay={240}
          className="relative overflow-hidden p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Deals Target
                </p>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-50 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/70">
                  {hasCustomDealsTarget ? "Custom Target" : "Pipeline Count"}
                </span>
              </div>

              {isEditingDealsTarget ? (
                <form
                  onSubmit={handleSaveDealsTarget}
                  className="mt-2 flex items-center space-x-1.5"
                >
                  <input
                    type="number"
                    min="0"
                    step="1"
                    autoFocus
                    value={dealsTargetInput}
                    onChange={(e) => setDealsTargetInput(e.target.value)}
                    className="w-full min-w-0 px-2.5 py-1 text-sm font-black bg-slate-50 dark:bg-slate-800 border border-purple-500 rounded-lg text-slate-900 dark:text-white focus:outline-none"
                    placeholder="Deals count"
                  />
                  <button
                    type="submit"
                    disabled={isSavingDealsTarget}
                    className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer shrink-0 disabled:opacity-50"
                    title="Save deals target"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingDealsTarget(false)}
                    disabled={isSavingDealsTarget}
                    className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 transition cursor-pointer shrink-0"
                    title="Cancel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center space-x-2 mt-1">
                  <h3 className="text-2xl font-black text-purple-600 dark:text-purple-400">
                    <SpringCounter value={dealsTarget} />
                  </h3>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setDealsTargetInput(String(dealsTarget || 0));
                        setIsEditingDealsTarget(true);
                      }}
                      className="p-1 rounded-lg text-slate-400 hover:text-purple-600 dark:hover:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/60 transition cursor-pointer shrink-0"
                      title={`Edit Deals Target for ${activePeriodLabel}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <p className="text-xs text-slate-500 mt-1 truncate">
                {scopedLeads.length} active {scopedLeads.length === 1 ? "lead" : "leads"} in{" "}
                {activePeriodLabel}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 shrink-0">
              <Flag className="w-6 h-6" />
            </div>
          </div>
          <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-purple-500/10 to-transparent pointer-events-none rounded-full blur-xl" />
        </SpringWidget>
      </div>
    </div>
  );
};
