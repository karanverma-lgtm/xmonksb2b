"use client";

import React from "react";
import { Filter, RotateCcw, Search, UserCheck, Compass, GraduationCap, XCircle } from "lucide-react";
import { LeadSilenceStatus } from "@/lib/leadActivity";

const MONTH_OPTIONS = [
  { value: "01", label: "January" },
  { value: "02", label: "February" },
  { value: "03", label: "March" },
  { value: "04", label: "April" },
  { value: "05", label: "May" },
  { value: "06", label: "June" },
  { value: "07", label: "July" },
  { value: "08", label: "August" },
  { value: "09", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];
import { STAGES, STAGE_ORDER } from "@/constants/stages";
import { VALID_USERS } from "@/constants/users";
import { LEAD_SOURCES } from "@/constants/leadSources";
import { PRESET_PROGRAMS } from "@/constants/programs";

interface FilterBarProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  fromDate?: string;
  setFromDate?: (date: string) => void;
  toDate?: string;
  setToDate?: (date: string) => void;
  selectedWeightage?: string;
  setSelectedWeightage?: (weightage: string) => void;
  selectedMonth?: string;
  setSelectedMonth?: (month: string) => void;
  availableMonths?: string[];
  currentMonthKey?: string;
  lastMonthKey?: string;
  selectedStage: string;
  setSelectedStage: (stage: string) => void;
  selectedLeadSource?: string;
  setSelectedLeadSource?: (source: string) => void;
  selectedProgram?: string;
  setSelectedProgram?: (program: string) => void;
  selectedPartner?: string;
  setSelectedPartner?: (partner: string) => void;
  isAdmin?: boolean;
  onResetFilters: () => void;
  filteredCount: number;
  totalCount: number;
  dealsLostCount?: number;
  onOpenDealsLost?: () => void;
  inactivityFilter?: "all" | "silent";
  setInactivityFilter?: (val: "all" | "silent") => void;
  silentCount?: number;
  sortBySilence?: boolean;
  setSortBySilence?: (val: boolean) => void;
  activityCounts?: { fresh: number; followup: number; overdue: number; total: number };
  onOpenActivityTracker?: (status?: "all" | LeadSilenceStatus) => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  searchTerm,
  setSearchTerm,
  selectedMonth,
  setSelectedMonth,
  availableMonths = [],
  currentMonthKey = "",
  lastMonthKey = "",
  selectedStage,
  setSelectedStage,
  selectedLeadSource = "all",
  setSelectedLeadSource,
  selectedProgram = "all",
  setSelectedProgram,
  selectedPartner = "all",
  setSelectedPartner,
  isAdmin = false,
  onResetFilters,
  filteredCount,
  totalCount,
  dealsLostCount = 0,
  onOpenDealsLost,
  inactivityFilter = "all",
  setInactivityFilter,
  silentCount = 0,
  sortBySilence = false,
  setSortBySilence,
  activityCounts,
  onOpenActivityTracker,
}) => {
  const hasActiveFilters = Boolean(
    searchTerm ||
    (selectedMonth && currentMonthKey && selectedMonth !== currentMonthKey) ||
    selectedStage !== "all" ||
    selectedLeadSource !== "all" ||
    selectedProgram !== "all" ||
    (isAdmin && selectedPartner !== "all")
  );

  const partnerOptions = [
    { name: "Amit", role: "Sales Representative" },
    { name: "Gaurav", role: "Sales Representative" },
    { name: "Preeti", role: "Sales Representative" },
    { name: "Nikhil", role: "Sales Representative" },
    { name: "Ruby", role: "Sales Manager" },
    { name: "Admin User", role: "Administrator" },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm mb-6 space-y-3">
      <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative w-full 2xl:w-72 flex-shrink-0">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search company, contact, email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
          />
        </div>

        {/* Filter Controls Row */}
        <div className="flex flex-wrap items-center gap-2 flex-1">
          {/* Client Partner Filter (Admin View) */}
          {isAdmin && setSelectedPartner && (
            <div className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-indigo-200/80 dark:border-indigo-900/50 rounded-xl text-xs">
              <UserCheck className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
              <span className="text-slate-400 font-medium whitespace-nowrap">Partner:</span>
              <select
                value={selectedPartner}
                onChange={(e) => setSelectedPartner(e.target.value)}
                className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none w-full text-xs font-bold cursor-pointer truncate"
              >
                <option value="all" className="bg-white dark:bg-slate-900">
                  All Partners
                </option>
                {partnerOptions.map((p) => (
                  <option key={p.name} value={p.name} className="bg-white dark:bg-slate-900">
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Lead Source Filter */}
          {setSelectedLeadSource && (
            <div className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-sky-200/80 dark:border-sky-900/50 rounded-xl text-xs">
              <Compass className="w-3.5 h-3.5 text-sky-500 flex-shrink-0" />
              <span className="text-slate-400 font-medium whitespace-nowrap">Source:</span>
              <select
                value={selectedLeadSource}
                onChange={(e) => setSelectedLeadSource(e.target.value)}
                className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none w-full text-xs font-bold cursor-pointer truncate"
              >
                <option value="all" className="bg-white dark:bg-slate-900">
                  All Sources
                </option>
                {LEAD_SOURCES.map((source) => (
                  <option key={source.id} value={source.name} className="bg-white dark:bg-slate-900">
                    {source.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Pitched Program Filter */}
          {setSelectedProgram && (
            <div className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-purple-200/80 dark:border-purple-900/50 rounded-xl text-xs">
              <GraduationCap className="w-3.5 h-3.5 text-purple-500 flex-shrink-0" />
              <span className="text-slate-400 font-medium whitespace-nowrap">Program:</span>
              <select
                value={selectedProgram}
                onChange={(e) => setSelectedProgram(e.target.value)}
                className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none w-full text-xs font-bold cursor-pointer truncate"
              >
                <option value="all" className="bg-white dark:bg-slate-900">
                  All Programs
                </option>
                {PRESET_PROGRAMS.map((prog) => (
                  <option key={prog.id} value={prog.name} className="bg-white dark:bg-slate-900">
                    {prog.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Stage Filter */}
          <div className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
            <Filter className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
            <select
              value={selectedStage}
              onChange={(e) => setSelectedStage(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none w-full text-xs font-bold cursor-pointer truncate"
            >
              <option value="all" className="bg-white dark:bg-slate-900">All Stages</option>
              {STAGE_ORDER.map((stageKey) => (
                <option key={stageKey} value={stageKey} className="bg-white dark:bg-slate-900">
                  {STAGES[stageKey].label} ({STAGES[stageKey].weightage}%)
                </option>
              ))}
            </select>
          </div>

          {/* Month Filter Pills (Replaces From / To / Weight) */}
          {setSelectedMonth && selectedMonth !== undefined && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonthKey)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                  selectedMonth === currentMonthKey
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-indigo-300"
                }`}
              >
                Current Month
              </button>

              <button
                type="button"
                onClick={() => setSelectedMonth(lastMonthKey)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                  selectedMonth === lastMonthKey
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-indigo-300"
                }`}
              >
                Last Month
              </button>

              <button
                type="button"
                onClick={() => setSelectedMonth("all")}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                  selectedMonth === "all"
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-indigo-300"
                }`}
              >
                All Time
              </button>

              {(() => {
                const selectedYear = /^\d{4}/.test(selectedMonth) ? selectedMonth.slice(0, 4) : "";
                const selectedMonthNum = /^\d{4}-(\d{2})/.test(selectedMonth)
                  ? selectedMonth.slice(5, 7)
                  : "";

                const yearSet = new Set<string>();
                if (currentMonthKey && /^\d{4}/.test(currentMonthKey)) {
                  yearSet.add(currentMonthKey.slice(0, 4));
                }
                availableMonths.forEach((mKey) => {
                  if (/^\d{4}/.test(mKey)) {
                    yearSet.add(mKey.slice(0, 4));
                  }
                });
                const availableYears = Array.from(yearSet).sort((a, b) => b.localeCompare(a));

                return (
                  <>
                    {/* Select Year */}
                    <select
                      value={selectedYear}
                      onChange={(e) => {
                        const newYear = e.target.value;
                        if (!newYear) {
                          setSelectedMonth("all");
                        } else if (selectedMonthNum) {
                          setSelectedMonth(`${newYear}-${selectedMonthNum}`);
                        } else {
                          setSelectedMonth(newYear);
                        }
                      }}
                      className="px-3 py-1.5 rounded-full text-xs font-bold bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
                      title="Select year"
                    >
                      <option value="" className="bg-white dark:bg-slate-900">
                        Select Year...
                      </option>
                      {availableYears.map((yr) => (
                        <option key={yr} value={yr} className="bg-white dark:bg-slate-900">
                          {yr}
                        </option>
                      ))}
                    </select>

                    {/* Select Month */}
                    <select
                      value={selectedMonthNum}
                      onChange={(e) => {
                        const newMonth = e.target.value;
                        if (!newMonth) {
                          setSelectedMonth(selectedYear || "all");
                        } else {
                          const yr =
                            selectedYear ||
                            (currentMonthKey ? currentMonthKey.slice(0, 4) : "") ||
                            String(new Date().getFullYear());
                          setSelectedMonth(`${yr}-${newMonth}`);
                        }
                      }}
                      className="px-3 py-1.5 rounded-full text-xs font-bold bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
                      title="Select month"
                    >
                      <option value="" className="bg-white dark:bg-slate-900">
                        {selectedYear ? "All Months" : "Select Month..."}
                      </option>
                      {MONTH_OPTIONS.map((m) => (
                        <option key={m.value} value={m.value} className="bg-white dark:bg-slate-900">
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Active Filter Indicators, Silence Quick Filters, Deals Lost & Reset CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs border-t border-slate-100 dark:border-slate-800/80 pt-2.5">
        <div className="flex items-center space-x-2 text-slate-500 flex-wrap gap-y-1.5">
          <span>Showing <strong className="text-indigo-600 dark:text-indigo-400">{filteredCount}</strong> of {totalCount} leads</span>
          {hasActiveFilters && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              Filters Active
            </span>
          )}
          {isAdmin && selectedPartner && selectedPartner !== "all" && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center space-x-1">
              <UserCheck className="w-3 h-3" />
              <span>Partner: {selectedPartner}</span>
            </span>
          )}
          {selectedLeadSource && selectedLeadSource !== "all" && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20 flex items-center space-x-1">
              <Compass className="w-3 h-3" />
              <span>Source: {selectedLeadSource}</span>
            </span>
          )}
          {selectedProgram && selectedProgram !== "all" && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 flex items-center space-x-1">
              <GraduationCap className="w-3 h-3" />
              <span>Program: {selectedProgram}</span>
            </span>
          )}
        </div>

        <div className="flex items-center flex-wrap gap-2 shrink-0">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="flex items-center space-x-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 text-xs font-medium transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Filters</span>
            </button>
          )}

          {onOpenActivityTracker && activityCounts && (
            <>
              <button
                type="button"
                onClick={() => onOpenActivityTracker("fresh")}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/80 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/80 transition shadow-2xs cursor-pointer"
                title="Updated within the last 7 days — click to view all"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                <span>Updated ≤7d</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-emerald-600 text-white">
                  {activityCounts.fresh}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenActivityTracker("followup")}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/80 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/80 transition shadow-2xs cursor-pointer"
                title="8–14 days silent (Follow-up due) — click to view all"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                <span>8–14d Silent</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-amber-500 text-white">
                  {activityCounts.followup}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenActivityTracker("overdue")}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/80 transition shadow-2xs cursor-pointer"
                title="15+ days silent or missing feedback — click to view all"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                <span>15+d / No Feedback</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                  {activityCounts.overdue}
                </span>
              </button>
            </>
          )}

          {onOpenDealsLost && (
            <button
              type="button"
              onClick={onOpenDealsLost}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/80 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/80 transition shadow-2xs cursor-pointer"
              title="View all Deal Lost opportunities & restore or return them to Client List"
            >
              <XCircle className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Deals Lost</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-blue-600 text-white">
                {dealsLostCount}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
