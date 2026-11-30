import { JourneyLog, Lead } from "@/types/lead";

export type LeadSilenceStatus = "fresh" | "followup" | "overdue";

export interface LeadActivitySummary {
  daysSinceLastSpoken: number;
  lastSpokenDate: Date | null;
  lastSpokenFormatted: string;
  lastSpokenAuthor: string | null;
  hasFeedbackNote: boolean;
  status: LeadSilenceStatus;
  badgeLabel: string;
  recentLogs: JourneyLog[];
  sortScore: number;
}

/**
 * Generates crisp 1-2 letter initials from a company name for logo fallbacks.
 */
export function getCompanyInitials(companyName?: string): string {
  const clean = (companyName || "").trim();
  if (!clean) return "??";
  const words = clean.split(/[\s&/.-]+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function parseValidDate(val?: string | null): Date | null {
  if (!val) return null;
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Computes how recently a pipeline lead had meaningful interaction or feedback logged,
 * along with its color-coded silence status and recent journey logs for quick hover clarity.
 */
export function getLeadActivitySummary(lead: Lead): LeadActivitySummary {
  const logs = Array.isArray(lead.journeyLogs) ? [...lead.journeyLogs] : [];
  logs.sort((a, b) => {
    const tA = parseValidDate(a.timestamp)?.getTime() ?? 0;
    const tB = parseValidDate(b.timestamp)?.getTime() ?? 0;
    return tB - tA;
  });

  const hasFeedbackNote =
    logs.some((log) => log.type === "note") || Boolean(lead.notes && lead.notes.trim().length > 0);

  // Prefer the latest direct note or stage transition; fall back to any log, then updatedAt/createdAt
  const meaningfulLog =
    logs.find((log) => log.type === "note" || log.type === "stage_change") || logs[0] || null;

  const lastSpokenDate =
    parseValidDate(meaningfulLog?.timestamp) ||
    parseValidDate(lead.updatedAt) ||
    parseValidDate(lead.createdAt) ||
    null;

  const daysSinceLastSpoken = lastSpokenDate
    ? Math.max(0, Math.floor((Date.now() - lastSpokenDate.getTime()) / 86400000))
    : 0;

  const lastSpokenFormatted =
    meaningfulLog?.formattedDate ||
    (lastSpokenDate
      ? lastSpokenDate.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "No recorded activity");

  const lastSpokenAuthor = meaningfulLog?.author || lead.owner || null;

  let status: LeadSilenceStatus = "fresh";
  let badgeLabel = "";

  if (lead.stage === "closure") {
    status = "fresh";
    badgeLabel = daysSinceLastSpoken === 0 ? "Won • Today" : `Won • ${daysSinceLastSpoken}d ago`;
  } else if (!hasFeedbackNote) {
    status = "overdue";
    badgeLabel =
      daysSinceLastSpoken >= 15 ? `${daysSinceLastSpoken}d • No feedback` : "No feedback yet";
  } else if (daysSinceLastSpoken >= 15) {
    status = "overdue";
    badgeLabel = `${daysSinceLastSpoken}d no update`;
  } else if (daysSinceLastSpoken >= 8) {
    status = "followup";
    badgeLabel = `${daysSinceLastSpoken}d silent`;
  } else {
    status = "fresh";
    badgeLabel = daysSinceLastSpoken === 0 ? "Spoken today" : `Spoken ${daysSinceLastSpoken}d ago`;
  }

  // Higher sortScore puts the most silent / no-feedback active deals at the top
  const sortScore =
    lead.stage === "closure"
      ? -1
      : !hasFeedbackNote
      ? 10000 + daysSinceLastSpoken
      : daysSinceLastSpoken;

  return {
    daysSinceLastSpoken,
    lastSpokenDate,
    lastSpokenFormatted,
    lastSpokenAuthor,
    hasFeedbackNote,
    status,
    badgeLabel,
    recentLogs: logs.slice(0, 3),
    sortScore,
  };
}

/**
 * Returns true if an active pipeline lead needs follow-up attention (8+ days silent or missing feedback).
 */
export function isLeadSilent(lead: Lead): boolean {
  if (lead.stage === "closure" || lead.stage === "closed_lost") return false;
  const { status } = getLeadActivitySummary(lead);
  return status === "followup" || status === "overdue";
}

/**
 * Returns Tailwind classes for the color-coded Last Spoken badge.
 */
export function getSilenceBadgeClasses(status: LeadSilenceStatus): {
  pill: string;
  dot: string;
} {
  if (status === "fresh") {
    return {
      pill: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60",
      dot: "bg-emerald-500",
    };
  }
  if (status === "followup") {
    return {
      pill: "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60",
      dot: "bg-amber-500",
    };
  }
  return {
    pill: "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60",
    dot: "bg-rose-500",
  };
}
