"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Lead } from "@/types/lead";
import { STAGES } from "@/constants/stages";
import { formatINR } from "@/lib/formatters";
import {
  getCompanyInitials,
  getLeadActivitySummary,
  getSilenceBadgeClasses,
  LeadSilenceStatus,
} from "@/lib/leadActivity";
import {
  X,
  Activity,
  Search,
  Building2,
  User,
  Clock,
  Eye,
  MessageSquare,
} from "lucide-react";

interface ActivityTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  leads: Lead[];
  onSelectLead: (lead: Lead) => void;
  initialStatus?: "all" | LeadSilenceStatus;
}

/**
 * Modal displaying the full list of active pipeline leads organized by last interaction/feedback recency.
 */
export const ActivityTrackerModal: React.FC<ActivityTrackerModalProps> = ({
  isOpen,
  onClose,
  leads,
  onSelectLead,
  initialStatus = "all",
}) => {
  const [statusFilter, setStatusFilter] = useState<"all" | LeadSilenceStatus>(initialStatus);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (isOpen) {
      setStatusFilter(initialStatus || "all");
      setSearchTerm("");
    }
  }, [isOpen, initialStatus]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const enrichedItems = useMemo(() => {
    return leads
      .map((lead) => ({
        lead,
        summary: getLeadActivitySummary(lead),
      }))
      .sort((a, b) => b.summary.sortScore - a.summary.sortScore);
  }, [leads]);

  const counts = useMemo(() => {
    let fresh = 0;
    let followup = 0;
    let overdue = 0;
    for (const item of enrichedItems) {
      if (item.summary.status === "fresh") fresh += 1;
      else if (item.summary.status === "followup") followup += 1;
      else overdue += 1;
    }
    return { fresh, followup, overdue, all: enrichedItems.length };
  }, [enrichedItems]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedItems.filter(({ lead, summary }) => {
      if (statusFilter !== "all" && summary.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const latestNote = summary.recentLogs[0]?.description || "";
      return (
        lead.companyName.toLowerCase().includes(q) ||
        lead.contactName.toLowerCase().includes(q) ||
        (lead.owner || "").toLowerCase().includes(q) ||
        (lead.industry || "").toLowerCase().includes(q) ||
        summary.badgeLabel.toLowerCase().includes(q) ||
        latestNote.toLowerCase().includes(q)
      );
    });
  }, [enrichedItems, statusFilter, searchTerm]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-indigo-500/10 via-transparent to-transparent flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Interaction &amp; Follow-up Tracker
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  {counts.all} Active
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                🟢 Updated ≤7d &nbsp;•&nbsp; 🟡 8–14d silent (Follow-up due) &nbsp;•&nbsp; 🔴 15+d silent or missing feedback
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer self-end sm:self-center"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Filter Pills + Search */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                statusFilter === "all"
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <span>All ({counts.all})</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("fresh")}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                statusFilter === "fresh"
                  ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                  : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
              }`}
              title="Updated within the last 7 days"
            >
              <span className={`w-2 h-2 rounded-full ${statusFilter === "fresh" ? "bg-white" : "bg-emerald-500"}`} />
              <span>Spoken ≤ 7d ({counts.fresh})</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("followup")}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                statusFilter === "followup"
                  ? "bg-amber-500 text-white border-amber-500 shadow-xs"
                  : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/60"
              }`}
              title="8–14 days without an update (Follow-up due)"
            >
              <span className={`w-2 h-2 rounded-full ${statusFilter === "followup" ? "bg-white" : "bg-amber-500"}`} />
              <span>8–14d Silent ({counts.followup})</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("overdue")}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                statusFilter === "overdue"
                  ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                  : "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/60"
              }`}
              title="15+ days silent or missing feedback notes"
            >
              <span className={`w-2 h-2 rounded-full ${statusFilter === "overdue" ? "bg-white" : "bg-rose-500"}`} />
              <span>15+d / No Feedback ({counts.overdue})</span>
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by company, contact, owner, or feedback note..."
              className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Scrollable Leads List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Activity className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                No matching leads found
              </p>
              <p className="text-xs text-slate-500">
                Try switching the color tier filter or clearing your search query.
              </p>
            </div>
          ) : (
            filteredItems.map(({ lead, summary }) => {
              const badgeClasses = getSilenceBadgeClasses(summary.status);
              const latestNote =
                summary.recentLogs.find((l) => l.type === "note") ||
                summary.recentLogs[0];
              const stageInfo = STAGES[lead.stage];

              return (
                <div
                  key={lead.id}
                  onClick={() => {
                    onClose();
                    onSelectLead(lead);
                  }}
                  className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer group"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-start space-x-3">
                      {lead.companyLogo ? (
                        <img
                          src={lead.companyLogo}
                          alt={lead.companyName}
                          className="w-10 h-10 rounded-xl object-contain bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-black text-xs flex items-center justify-center border border-indigo-200/60 dark:border-indigo-800/60 shrink-0">
                          {lead.companyName ? (
                            getCompanyInitials(lead.companyName)
                          ) : (
                            <Building2 className="w-4 h-4" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                            {lead.companyName}
                          </h4>

                          {/* Color-coded Recency Pill */}
                          <span
                            className={`inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClasses.pill}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badgeClasses.dot}`} />
                            <span>{summary.badgeLabel}</span>
                          </span>

                          {stageInfo && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${stageInfo.badgeBg} ${stageInfo.badgeText}`}
                            >
                              {stageInfo.label} ({stageInfo.weightage}%)
                            </span>
                          )}

                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {formatINR(lead.dealValue || 0)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 mt-1">
                          <span className="inline-flex items-center space-x-1 font-medium text-slate-700 dark:text-slate-300">
                            <User className="w-3 h-3 text-slate-400" />
                            <span>{lead.contactName}</span>
                          </span>
                          <span>
                            • Owner:{" "}
                            <strong className="text-slate-700 dark:text-slate-300">
                              {lead.owner || "Unassigned"}
                            </strong>
                          </span>
                          <span className="inline-flex items-center space-x-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            <span>Last update: {summary.lastSpokenFormatted}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Latest Feedback Preview */}
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/60 dark:border-slate-800 text-xs flex items-start space-x-2">
                      <MessageSquare className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                        {summary.hasFeedbackNote && latestNote
                          ? latestNote.description
                          : lead.notes?.trim()
                          ? lead.notes.trim()
                          : "No feedback logged yet — open this lead to post an interaction note."}
                      </p>
                    </div>
                  </div>

                  {/* Action */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClose();
                      onSelectLead(lead);
                    }}
                    className="inline-flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white text-slate-700 dark:text-slate-200 transition shrink-0 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Open Lead</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
