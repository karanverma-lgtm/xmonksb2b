"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Lead } from "@/types/lead";
import { STAGES } from "@/constants/stages";
import { formatINR, formatClosureMonth } from "@/lib/formatters";
import { getCompanyInitials, getLeadActivitySummary } from "@/lib/leadActivity";
import {
  Calendar,
  Clock,
  Mail,
  MapPin,
  MessageSquareText,
  Phone,
  User,
  Users,
  AlertCircle,
  CheckCircle2,
  History,
} from "lucide-react";

interface LeadHoverPreviewProps {
  lead: Lead;
  children: React.ReactNode;
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
}

const POPOVER_WIDTH = 360;
const POPOVER_ESTIMATED_HEIGHT = 390;

export const LeadHoverPreview: React.FC<LeadHoverPreviewProps> = ({
  lead,
  children,
  className = "",
  onClick,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<NodeJS.Timeout | null>(null);
  const closeTimerRef = useRef<NodeJS.Timeout | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const computePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const margin = 12;

    // Prefer opening below-right of the trigger, flip if constrained by viewport
    let left = rect.left;
    if (left + POPOVER_WIDTH + margin > window.innerWidth) {
      left = Math.max(margin, window.innerWidth - POPOVER_WIDTH - margin);
    }
    if (left < margin) left = margin;

    let top = rect.bottom + 8;
    if (top + POPOVER_ESTIMATED_HEIGHT + margin > window.innerHeight) {
      const aboveTop = rect.top - POPOVER_ESTIMATED_HEIGHT - 8;
      if (aboveTop >= margin) {
        top = aboveTop;
      } else {
        top = Math.max(margin, window.innerHeight - POPOVER_ESTIMATED_HEIGHT - margin);
      }
    }

    setCoords({ top, left });
  }, []);

  const handleMouseEnter = () => {
    clearTimers();
    openTimerRef.current = setTimeout(() => {
      computePosition();
      setIsOpen(true);
    }, 150);
  };

  const handleMouseLeave = () => {
    clearTimers();
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 120);
  };

  const stageInfo = STAGES[lead.stage];
  const activity = getLeadActivitySummary(lead);

  const statusStyles =
    activity.status === "fresh"
      ? {
          bg: "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70",
          text: "text-emerald-700 dark:text-emerald-300",
          dot: "bg-emerald-500",
          Icon: CheckCircle2,
        }
      : activity.status === "followup"
      ? {
          bg: "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70",
          text: "text-amber-700 dark:text-amber-300",
          dot: "bg-amber-500",
          Icon: Clock,
        }
      : {
          bg: "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70",
          text: "text-rose-700 dark:text-rose-300",
          dot: "bg-rose-500",
          Icon: AlertCircle,
        };

  const StatusIcon = statusStyles.Icon;

  return (
    <>
      <div
        ref={triggerRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={onClick}
        className={className}
      >
        {children}
      </div>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onMouseEnter={() => {
              clearTimers();
              setIsOpen(true);
            }}
            onMouseLeave={handleMouseLeave}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${POPOVER_WIDTH}px`,
              zIndex: 9999,
            }}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/90 shadow-2xl shadow-slate-900/20 p-4 text-left space-y-3 pointer-events-auto animate-fadeIn"
          >
            {/* Header: Logo, Company, Industry, Stage */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center space-x-2.5 min-w-0">
                {lead.companyLogo ? (
                  <img
                    src={lead.companyLogo}
                    alt={lead.companyName}
                    className="w-10 h-10 rounded-xl object-cover bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs">
                    {getCompanyInitials(lead.companyName)}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {lead.companyName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center space-x-1.5 truncate">
                    <span className="truncate">{lead.industry || "General B2B"}</span>
                    {lead.city && (
                      <span className="inline-flex items-center space-x-0.5 text-indigo-500 shrink-0">
                        <span>•</span>
                        <MapPin className="w-2.5 h-2.5" />
                        <span>{lead.city}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {stageInfo && (
                <span
                  className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${stageInfo.badgeBg} ${stageInfo.badgeText}`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  <span>{stageInfo.label}</span>
                </span>
              )}
            </div>

            {/* Key Commercials & Target Closure */}
            <div className="grid grid-cols-3 gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800 text-[11px]">
              <div>
                <div className="text-[9px] uppercase font-bold text-slate-400">Deal Value</div>
                <div className="font-black text-slate-900 dark:text-white">
                  {formatINR(lead.dealValue || 0)}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase font-bold text-slate-400">Target Close</div>
                <div className="font-bold text-blue-600 dark:text-blue-400 flex items-center space-x-1">
                  <Calendar className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">
                    {lead.closureMonth ? formatClosureMonth(lead.closureMonth, "short") : "Not set"}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase font-bold text-slate-400">Owner</div>
                <div className="font-bold text-slate-700 dark:text-slate-300 truncate">
                  {lead.owner || "Unassigned"}
                </div>
              </div>
            </div>

            {/* Last Spoken / Feedback Alert Banner */}
            <div className={`p-2.5 rounded-xl border ${statusStyles.bg} flex items-center justify-between gap-2`}>
              <div className="flex items-center space-x-2 min-w-0">
                <StatusIcon className={`w-4 h-4 shrink-0 ${statusStyles.text}`} />
                <div className="min-w-0">
                  <div className={`text-xs font-extrabold ${statusStyles.text}`}>
                    {activity.badgeLabel}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Last activity: {activity.lastSpokenFormatted}
                    {activity.lastSpokenAuthor ? ` • ${activity.lastSpokenAuthor}` : ""}
                  </div>
                </div>
              </div>
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusStyles.dot}`} />
            </div>

            {/* Primary Contact */}
            <div className="text-xs space-y-1 border-t border-slate-100 dark:border-slate-800 pt-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-1.5 font-semibold text-slate-800 dark:text-slate-200 truncate">
                  <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span className="truncate">{lead.contactName}</span>
                  {lead.designation && (
                    <span className="text-[10px] text-slate-400 font-normal truncate">
                      ({lead.designation})
                    </span>
                  )}
                </div>
                {lead.additionalContacts && lead.additionalContacts.length > 0 && (
                  <span className="inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 shrink-0">
                    <Users className="w-2.5 h-2.5" />
                    <span>+{lead.additionalContacts.length}</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {lead.contactPhone && (
                  <span className="flex items-center space-x-1">
                    <Phone className="w-2.5 h-2.5 text-slate-400" />
                    <span>{lead.contactPhone}</span>
                  </span>
                )}
                {lead.contactEmail && (
                  <span className="flex items-center space-x-1 truncate max-w-[210px]">
                    <Mail className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                    <span className="truncate">{lead.contactEmail}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Latest Feedback & Journey Logs */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-2 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span className="flex items-center space-x-1">
                  <MessageSquareText className="w-3 h-3 text-indigo-500" />
                  <span>Recent Feedback & Journey Logs</span>
                </span>
                <span>{lead.journeyLogs?.length || 0} total</span>
              </div>

              {activity.recentLogs.length === 0 ? (
                <div className="p-2 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                  No feedback or conversation notes logged yet.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                  {activity.recentLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 mb-0.5">
                        <span className="font-bold text-slate-700 dark:text-slate-300 truncate">
                          {log.title}
                        </span>
                        <span className="flex items-center space-x-1 shrink-0">
                          <History className="w-2.5 h-2.5" />
                          <span>{log.formattedDate}</span>
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug">
                        {log.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
