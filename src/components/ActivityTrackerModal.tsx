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
  Mail,
  Phone,
  MapPin,
  History,
  Clock,
  Eye,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

interface ActivityTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  leads: Lead[];
  onSelectLead: (lead: Lead) => void;
  initialStatus?: "all" | LeadSilenceStatus;
}

/**
 * Deals-Lost-style modal showing active pipeline leads grouped/filtered by interaction recency:
 * Green (<=7d), Amber (8-14d silent), Red (15+d silent or missing feedback).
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

  const totalFilteredValue = useMemo(
    () => filteredItems.reduce((sum, item) => sum + (item.lead.dealValue || 0), 0),
    [filteredItems]
  );

  if (!isOpen) return null;

  const headerTheme =
    statusFilter === "fresh"
      ? {
          gradient: "from-emerald-500/10 via-transparent to-transparent",
          iconBox: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
          countBadge: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
          title: "Updated Within 7 Days",
          subtitle: "Active leads spoken to or updated within the last 7 days.",
          icon: <CheckCircle2 className="w-5 h-5" />,
        }
      : statusFilter === "followup"
      ? {
          gradient: "from-amber-500/10 via-transparent to-transparent",
          iconBox: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/20",
          countBadge: "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
          title: "8–14 Days Silent (Follow-up Due)",
          subtitle: "Active leads with 8–14 days since the last logged feedback or interaction.",
          icon: <Clock className="w-5 h-5" />,
        }
      : statusFilter === "overdue"
      ? {
          gradient: "from-rose-500/10 via-transparent to-transparent",
          iconBox: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/20",
          countBadge: "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
          title: "15+ Days Silent / Missing Feedback",
          subtitle: "Active leads silent for 15+ days or missing logged feedback notes.",
          icon: <AlertCircle className="w-5 h-5" />,
        }
      : {
          gradient: "from-indigo-500/10 via-transparent to-transparent",
          iconBox: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/20",
          countBadge: "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800",
          title: "All Pipeline Activity",
          subtitle: "All active pipeline leads tracked by last logged feedback/interaction.",
          icon: <Activity className="w-5 h-5" />,
        };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (matching DealsLostModal.tsx layout) */}
        <div
          className={`p-5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r ${headerTheme.gradient} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
        >
          <div className="flex items-center space-x-3">
            <div className={`p-2.5 rounded-xl border ${headerTheme.iconBox}`}>
              {headerTheme.icon}
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {headerTheme.title}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${headerTheme.countBadge}`}
                >
                  {filteredItems.length} {filteredItems.length === 1 ? "Deal" : "Deals"}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {formatINR(totalFilteredValue)}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {headerTheme.subtitle}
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

        {/* Quick-Switch Pills + Search Bar */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter("fresh")}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                statusFilter === "fresh"
                  ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                  : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
              }`}
              title="Updated within the last 7 days"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === "fresh" ? "bg-white" : "bg-emerald-500"
                }`}
              />
              <span>Updated ≤7d ({counts.fresh})</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("followup")}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                statusFilter === "followup"
                  ? "bg-amber-500 text-white border-amber-500 shadow-xs"
                  : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/80 hover:bg-amber-100 dark:hover:bg-amber-900/60"
              }`}
              title="8–14 days without an update (Follow-up due)"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === "followup" ? "bg-white" : "bg-amber-500"
                }`}
              />
              <span>8–14d Silent ({counts.followup})</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("overdue")}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                statusFilter === "overdue"
                  ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                  : "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/80 hover:bg-rose-100 dark:hover:bg-rose-900/60"
              }`}
              title="15+ days silent or missing feedback notes"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === "overdue" ? "bg-white" : "bg-rose-500"
                }`}
              />
              <span>15+d / No Feedback ({counts.overdue})</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                statusFilter === "all"
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <span>All ({counts.all})</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search leads by company, contact, owner, or feedback note..."
              className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Scrollable Leads List (matching DealsLostModal.tsx cards) */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Activity className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                No deals in this category
              </p>
              <p className="text-xs text-slate-500">
                Switch between Green, Amber, Red, or All above, or clear your search filter.
              </p>
            </div>
          ) : (
            filteredItems.map(({ lead, summary }) => {
              const badgeClasses = getSilenceBadgeClasses(summary.status);
              const latestLog =
                summary.recentLogs.find((l) => l.type === "note") ||
                summary.recentLogs[0];
              const stageInfo = STAGES[lead.stage];

              const noteBoxStyle =
                summary.status === "fresh"
                  ? {
                      box: "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-900/40",
                      title: "text-emerald-700 dark:text-emerald-300",
                    }
                  : summary.status === "followup"
                  ? {
                      box: "bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/60 dark:border-amber-900/40",
                      title: "text-amber-800 dark:text-amber-300",
                    }
                  : {
                      box: "bg-rose-50/50 dark:bg-rose-950/20 border-rose-200/50 dark:border-rose-900/40",
                      title: "text-rose-700 dark:text-rose-300",
                    };

              const cardHoverBorder =
                summary.status === "fresh"
                  ? "hover:border-emerald-300 dark:hover:border-emerald-800/70"
                  : summary.status === "followup"
                  ? "hover:border-amber-300 dark:hover:border-amber-800/70"
                  : "hover:border-rose-300 dark:hover:border-rose-800/70";

              return (
                <div
                  key={lead.id}
                  className={`p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 ${cardHoverBorder} transition-all shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4`}
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    {/* Top row */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center space-x-3 min-w-0">
                        {lead.companyLogo ? (
                          <img
                            src={lead.companyLogo}
                            alt={lead.companyName}
                            className="w-10 h-10 rounded-xl object-contain bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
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
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-2">
                            <h4
                              onClick={() => {
                                onClose();
                                onSelectLead(lead);
                              }}
                              className="font-bold text-sm text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer truncate"
                            >
                              {lead.companyName}
                            </h4>
                            <span
                              className={`inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeClasses.pill}`}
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
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                            <span>{lead.industry || "General B2B"}</span>
                            {lead.city && (
                              <span className="inline-flex items-center space-x-0.5">
                                <MapPin className="w-3 h-3 text-indigo-400" />
                                <span>{lead.city}</span>
                              </span>
                            )}
                            <span>
                              • Owner:{" "}
                              <strong className="text-slate-700 dark:text-slate-300">
                                {lead.owner || "Unassigned"}
                              </strong>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Contact Row */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span className="flex items-center space-x-1 font-medium text-slate-700 dark:text-slate-300">
                        <User className="w-3 h-3 text-slate-400" />
                        <span>{lead.contactName}</span>
                        {lead.designation && (
                          <span className="text-slate-400">({lead.designation})</span>
                        )}
                      </span>
                      {lead.contactEmail && (
                        <span className="flex items-center space-x-1">
                          <Mail className="w-3 h-3 text-slate-400" />
                          <span>{lead.contactEmail}</span>
                        </span>
                      )}
                      {lead.contactPhone && (
                        <span className="flex items-center space-x-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{lead.contactPhone}</span>
                        </span>
                      )}
                    </div>

                    {/* Latest Feedback / Log Box (matching DealsLostModal.tsx) */}
                    <div className={`p-2.5 rounded-xl border text-xs ${noteBoxStyle.box}`}>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5 gap-2">
                        <span className={`font-bold truncate ${noteBoxStyle.title}`}>
                          {summary.hasFeedbackNote && latestLog
                            ? latestLog.title
                            : lead.notes?.trim()
                            ? "Lead Note"
                            : "No feedback logged yet"}
                        </span>
                        <span className="flex items-center space-x-1 shrink-0">
                          <History className="w-2.5 h-2.5" />
                          <span>
                            {latestLog?.formattedDate || summary.lastSpokenFormatted}
                          </span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                        {summary.hasFeedbackNote && latestLog
                          ? latestLog.description
                          : lead.notes?.trim()
                          ? lead.notes.trim()
                          : "No feedback logged yet — open this lead to log an update."}
                      </p>
                    </div>
                  </div>

                  {/* Action */}
                  <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0 lg:w-40">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectLead(lead);
                      }}
                      className="flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Lead</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
