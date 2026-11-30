"use client";

import React, { useState, useMemo } from "react";
import { Lead, LeadStage } from "@/types/lead";
import { ColdClientStatus } from "@/types/outreach";
import { formatINR } from "@/lib/formatters";
import { getCompanyInitials, getLeadActivitySummary } from "@/lib/leadActivity";
import {
  X,
  XCircle,
  Search,
  RotateCcw,
  Send,
  Eye,
  Building2,
  User,
  Mail,
  Phone,
  MapPin,
  CheckCircle2,
  Loader2,
  History,
} from "lucide-react";

interface DealsLostModalProps {
  isOpen: boolean;
  onClose: () => void;
  lostLeads: Lead[];
  onSelectLead: (lead: Lead) => void;
  onRestoreLead: (leadId: string, targetStage: LeadStage, note: string) => void | Promise<void>;
  onReturnToOutreach?: (lead: Lead, targetStatus?: ColdClientStatus, reason?: string) => Promise<void>;
  readOnly?: boolean;
}

export const DealsLostModal: React.FC<DealsLostModalProps> = ({
  isOpen,
  onClose,
  lostLeads,
  onSelectLead,
  onRestoreLead,
  onReturnToOutreach,
  readOnly = false,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [targetOutreachStatus, setTargetOutreachStatus] = useState<ColdClientStatus>("future_prospect");
  const [returningIds, setReturningIds] = useState<Record<string, boolean>>({});
  const [returnedIds, setReturnedIds] = useState<Record<string, boolean>>({});
  const [restoringIds, setRestoringIds] = useState<Record<string, boolean>>({});

  const filteredLostLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const sorted = [...lostLeads].sort(
      (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
    );
    if (!q) return sorted;
    return sorted.filter((lead) => {
      const activity = getLeadActivitySummary(lead);
      const latestDesc = activity.recentLogs[0]?.description || "";
      return (
        lead.companyName.toLowerCase().includes(q) ||
        lead.contactName.toLowerCase().includes(q) ||
        (lead.owner || "").toLowerCase().includes(q) ||
        (lead.industry || "").toLowerCase().includes(q) ||
        latestDesc.toLowerCase().includes(q)
      );
    });
  }, [lostLeads, searchTerm]);

  const totalLostValue = useMemo(
    () => lostLeads.reduce((sum, l) => sum + (l.dealValue || 0), 0),
    [lostLeads]
  );

  if (!isOpen) return null;

  const handleRestore = async (lead: Lead) => {
    if (readOnly) return;
    setRestoringIds((prev) => ({ ...prev, [lead.id]: true }));
    try {
      await onRestoreLead(
        lead.id,
        "interest",
        "Restored from Deals Lost back to active pipeline."
      );
    } finally {
      setRestoringIds((prev) => ({ ...prev, [lead.id]: false }));
    }
  };

  const handleSendToOutreach = async (lead: Lead) => {
    if (readOnly || !onReturnToOutreach) return;
    const lostLog = (lead.journeyLogs || []).find(
      (j) => j.newStage === "closed_lost" || j.type === "note"
    );
    setReturningIds((prev) => ({ ...prev, [lead.id]: true }));
    try {
      await onReturnToOutreach(lead, targetOutreachStatus, lostLog?.description);
      setReturnedIds((prev) => ({ ...prev, [lead.id]: true }));
    } finally {
      setReturningIds((prev) => ({ ...prev, [lead.id]: false }));
    }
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
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-rose-500/10 via-transparent to-transparent flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20">
              <XCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  Deals Lost
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70">
                  {lostLeads.length} {lostLeads.length === 1 ? "Deal" : "Deals"}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {formatINR(totalLostValue)}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Clients archived instead of deleted — restore to Pipeline or send back to Outreach Client List anytime.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition self-end sm:self-center cursor-pointer"
            title="Close Deals Lost"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Return Target Controls */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search lost deals by company, contact, owner, or reason..."
              className="w-full pl-9 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 text-slate-900 dark:text-white"
            />
          </div>

          {!readOnly && onReturnToOutreach && (
            <div className="flex items-center space-x-2 text-xs shrink-0">
              <span className="text-slate-500 font-medium">Client List Target:</span>
              <select
                value={targetOutreachStatus}
                onChange={(e) => setTargetOutreachStatus(e.target.value as ColdClientStatus)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="future_prospect">Future Prospect (Nurture)</option>
                <option value="not_interested_lost">Not Interested / Lost</option>
              </select>
            </div>
          )}
        </div>

        {/* Deals List Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {filteredLostLeads.length === 0 ? (
            <div className="py-14 px-6 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 space-y-2">
              <div className="mx-auto w-11 h-11 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-500 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {lostLeads.length === 0 ? "No lost deals archived yet" : "No matching lost deals found"}
              </h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {lostLeads.length === 0
                  ? "When a client says No, set their stage to \"Deal Lost\" inside the lead modal instead of deleting them. They will appear here safely."
                  : "Try clearing or adjusting your search query."}
              </p>
            </div>
          ) : (
            filteredLostLeads.map((lead) => {
              const lostLog =
                (lead.journeyLogs || []).find((j) => j.newStage === "closed_lost") ||
                lead.journeyLogs?.[0];
              const isReturning = Boolean(returningIds[lead.id]);
              const isReturned = Boolean(returnedIds[lead.id]);
              const isRestoring = Boolean(restoringIds[lead.id]);

              return (
                <div
                  key={lead.id}
                  className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-rose-300 dark:hover:border-rose-800/70 transition-all shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    {/* Top row */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center space-x-3 min-w-0">
                        {lead.companyLogo ? (
                          <img
                            src={lead.companyLogo}
                            alt={lead.companyName}
                            className="w-10 h-10 rounded-xl object-cover bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 font-black text-xs flex items-center justify-center border border-rose-200/60 dark:border-rose-800/60 shrink-0">
                            {lead.companyName ? getCompanyInitials(lead.companyName) : <Building2 className="w-4 h-4" />}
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
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/70">
                              Deal Lost (0%)
                            </span>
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
                            <span>• Owner: <strong className="text-slate-700 dark:text-slate-300">{lead.owner || "Unassigned"}</strong></span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Contact + Reason */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span className="flex items-center space-x-1 font-medium text-slate-700 dark:text-slate-300">
                        <User className="w-3 h-3 text-slate-400" />
                        <span>{lead.contactName}</span>
                        {lead.designation && <span className="text-slate-400">({lead.designation})</span>}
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

                    {lostLog && (
                      <div className="p-2.5 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/50 dark:border-rose-900/40 text-xs">
                        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
                          <span className="font-bold text-rose-700 dark:text-rose-300">
                            {lostLog.title}
                          </span>
                          <span className="flex items-center space-x-1">
                            <History className="w-2.5 h-2.5" />
                            <span>{lostLog.formattedDate}</span>
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                          {lostLog.description}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0 lg:w-44">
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

                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => handleRestore(lead)}
                        disabled={isRestoring}
                        className="flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 transition cursor-pointer disabled:opacity-50"
                      >
                        {isRestoring ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        <span>Restore to Pipeline</span>
                      </button>
                    )}

                    {!readOnly && onReturnToOutreach && (
                      <button
                        type="button"
                        onClick={() => handleSendToOutreach(lead)}
                        disabled={isReturning || isReturned}
                        className={`flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer disabled:cursor-default ${
                          isReturned
                            ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                            : "bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                        }`}
                      >
                        {isReturning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isReturned ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{isReturned ? "Sent to Client List" : "Send to Client List"}</span>
                      </button>
                    )}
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
