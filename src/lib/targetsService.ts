import { db } from "./firebase";
import { collection, doc, setDoc, onSnapshot } from "firebase/firestore";
import { Lead } from "@/types/lead";

const TARGETS_COLLECTION = "b2b_monthly_targets";
const LOCAL_TARGETS_KEY = "xmonks_b2b_monthly_targets_v1";

/**
 * Returns local YYYY-MM string (e.g. "2026-12") without UTC midnight drift.
 */
export function getLocalMonthKey(offsetMonths: number = 0): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (monthKey === "all") return "All Time";
  if (/^\d{4}$/.test(monthKey)) return monthKey;
  const parts = monthKey.split("-");
  if (parts.length !== 2) return monthKey;
  const year = parseInt(parts[0], 10);
  const monthIdx = parseInt(parts[1], 10) - 1;
  if (isNaN(year) || isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return monthKey;
  }
  return new Date(year, monthIdx, 1).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

/**
 * Matches a lead's YYYY-MM key against "all", "YYYY" (full year), or "YYYY-MM" (year + month).
 */
export function matchesPeriodFilter(leadMonthKey: string, selectedPeriod?: string): boolean {
  if (!selectedPeriod || selectedPeriod === "all") return true;
  if (/^\d{4}$/.test(selectedPeriod)) {
    return leadMonthKey.startsWith(`${selectedPeriod}-`);
  }
  return leadMonthKey === selectedPeriod;
}

export function getLeadMonthKey(lead: Lead): string {
  if (lead.closureMonth && /^\d{4}-\d{2}/.test(lead.closureMonth)) {
    return lead.closureMonth.slice(0, 7);
  }
  if (lead.stage === "closure" && Array.isArray(lead.journeyLogs)) {
    const closureLog = lead.journeyLogs.find(
      (j) => j.newStage === "closure" && j.timestamp && /^\d{4}-\d{2}/.test(j.timestamp)
    );
    if (closureLog) {
      return closureLog.timestamp.slice(0, 7);
    }
  }
  if (lead.expectedCloseDate && /^\d{4}-\d{2}/.test(lead.expectedCloseDate)) {
    return lead.expectedCloseDate.slice(0, 7);
  }
  if (lead.updatedAt && /^\d{4}-\d{2}/.test(lead.updatedAt)) {
    return lead.updatedAt.slice(0, 7);
  }
  return "";
}

export interface MonthlyTarget {
  revenueTarget?: number;
  dealsTarget?: number;
  updatedAt: string;
  updatedBy?: string;
}

export function getStoredLocalTargets(): Record<string, MonthlyTarget> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LOCAL_TARGETS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, MonthlyTarget>;
  } catch (err) {
    console.warn("Failed to parse local monthly targets:", err);
    return {};
  }
}

function saveStoredLocalTargets(targets: Record<string, MonthlyTarget>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_TARGETS_KEY, JSON.stringify(targets));
  } catch (err) {
    console.warn("Failed to cache monthly targets locally:", err);
  }
}

export function buildTargetDocId(scopeKey: string, monthKey: string): string {
  const safeScope = scopeKey.toLowerCase().trim().replace(/\//g, "-") || "all";
  const safeMonth = monthKey.trim().replace(/\//g, "-") || "all";
  return `${safeScope}__${safeMonth}`;
}

export function subscribeToMonthlyTargets(
  onData: (targets: Record<string, MonthlyTarget>) => void
): () => void {
  if (typeof window === "undefined") return () => {};

  // Immediately emit cached values while Firestore connects
  onData(getStoredLocalTargets());

  let unsubscribed = false;
  try {
    const targetsRef = collection(db, TARGETS_COLLECTION);
    const unsubscribe = onSnapshot(
      targetsRef,
      (snapshot) => {
        if (unsubscribed) return;
        const map: Record<string, MonthlyTarget> = {};
        snapshot.docs.forEach((docSnap) => {
          map[docSnap.id] = docSnap.data() as MonthlyTarget;
        });
        saveStoredLocalTargets(map);
        onData(map);
      },
      (error) => {
        console.warn("Firestore monthly targets listener error, using local cache:", error);
        if (!unsubscribed) {
          onData(getStoredLocalTargets());
        }
      }
    );

    return () => {
      unsubscribed = true;
      unsubscribe();
    };
  } catch (err) {
    console.warn("Failed to subscribe to monthly targets:", err);
    return () => {};
  }
}

export async function saveMonthlyTarget(
  scopeKey: string,
  monthKey: string,
  updates: { revenueTarget?: number; dealsTarget?: number },
  author: string = "User"
): Promise<MonthlyTarget> {
  const docId = buildTargetDocId(scopeKey, monthKey);
  const existing = getStoredLocalTargets();
  const prev = existing[docId] || ({} as MonthlyTarget);
  const timestampIso = new Date().toISOString();

  const next: MonthlyTarget = {
    ...prev,
    updatedAt: timestampIso,
    updatedBy: author,
  };

  if (typeof updates.revenueTarget === "number" && !isNaN(updates.revenueTarget)) {
    next.revenueTarget = Math.max(0, updates.revenueTarget);
  }
  if (typeof updates.dealsTarget === "number" && !isNaN(updates.dealsTarget)) {
    next.dealsTarget = Math.max(0, Math.round(updates.dealsTarget));
  }

  const nextMap = {
    ...existing,
    [docId]: next,
  };
  saveStoredLocalTargets(nextMap);

  try {
    const docRef = doc(db, TARGETS_COLLECTION, docId);
    const firestorePayload: Record<string, unknown> = {
      updatedAt: timestampIso,
      updatedBy: author,
    };
    if (next.revenueTarget !== undefined) {
      firestorePayload.revenueTarget = next.revenueTarget;
    }
    if (next.dealsTarget !== undefined) {
      firestorePayload.dealsTarget = next.dealsTarget;
    }
    await setDoc(docRef, firestorePayload, { merge: true });
  } catch (err) {
    console.warn("Firestore monthly target save skipped, saved locally:", err);
  }

  return next;
}
