import { db } from "./firebase";
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  writeBatch,
} from "firebase/firestore";
import {
  Lead,
  LeadStage,
  JourneyLog,
  ApproachNote,
  FinancialDocument,
  ContactPerson,
  LeadInvoice,
  getLeadInvoices,
  compareInvoiceDatesAsc,
} from "@/types/lead";
import { STAGES } from "@/constants/stages";
import { formatINR, formatClosureMonth } from "./formatters";
import { deleteApproachNoteFromFirebase } from "./approachNoteService";
import { deleteFinancialDocumentFromR2 } from "./financialDocumentService";

const COLLECTION_NAME = "b2b_leads";
const LOCAL_STORAGE_KEY = "xmonks_b2b_leads_clean_v1";

// Helper to format date nicely
export function formatTimestamp(date: Date = new Date()): string {
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Recursively removes undefined values from objects/arrays so Firestore never rejects writes.
 */
export function sanitizeForFirestore<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof data === "object" && !(data instanceof Date)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (value !== undefined) {
        cleaned[key] = sanitizeForFirestore(value);
      }
    }
    return cleaned as T;
  }
  return data;
}

// Get initial leads from LocalStorage
export function getStoredLocalLeads(): Lead[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify([]));
      return [];
    }
    const parsed: Lead[] = JSON.parse(raw);
    return parsed.map((lead) => ({
      ...lead,
      weightage: STAGES[lead.stage]?.weightage ?? lead.weightage ?? 0,
    }));
  } catch (err) {
    console.warn("Failed to parse local storage leads", err);
    return [];
  }
}

export function saveStoredLocalLeads(leads: Lead[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(leads));
  } catch (err) {
    console.error("Failed to save leads to localStorage", err);
  }
}

// Firestore Realtime Listener with fallback
export function subscribeToLeads(
  onData: (leads: Lead[], isFirebaseSyncing: boolean) => void
): () => void {
  if (typeof window === "undefined") return () => {};

  let unsubscribed = false;

  try {
    const leadsRef = collection(db, COLLECTION_NAME);
    const q = query(leadsRef, orderBy("updatedAt", "desc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (unsubscribed) return;
        if (snapshot.empty) {
          saveStoredLocalLeads([]);
          onData([], true);
        } else {
          const leads: Lead[] = snapshot.docs.map((docSnap) => {
            const data = docSnap.data() as Omit<Lead, "id">;
            return {
              id: docSnap.id,
              ...data,
              weightage: STAGES[data.stage]?.weightage ?? data.weightage ?? 0,
            };
          });
          saveStoredLocalLeads(leads);
          onData(leads, true);
        }
      },
      (error) => {
        console.warn("Firestore listener fallback to localStorage due to error/rules:", error);
        if (!unsubscribed) {
          const localLeads = getStoredLocalLeads();
          onData(localLeads, false);
        }
      }
    );

    return () => {
      unsubscribed = true;
      unsubscribe();
    };
  } catch (error) {
    console.warn("Failed to initialize Firestore listener:", error);
    const localLeads = getStoredLocalLeads();
    onData(localLeads, false);
    return () => {};
  }
}


// Create new B2B Lead
export async function createLead(
  leadData: Omit<Lead, "id" | "createdAt" | "updatedAt" | "journeyLogs" | "weightage"> & {
    journeyNotes?: string;
  }
): Promise<Lead> {
  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const newId = "lead-" + Date.now();
  const weightage = STAGES[leadData.stage]?.weightage ?? 0;

  const initialLog: JourneyLog = {
    id: "log-" + Date.now(),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "lead_created",
    title: `Lead Sourced - Initial Stage: ${STAGES[leadData.stage]?.label} (${weightage}%)`,
    description: leadData.journeyNotes || `Created lead for ${leadData.companyName} with stage ${STAGES[leadData.stage]?.label}.`,
    author: leadData.owner || "Sales Representative",
    newStage: leadData.stage,
  };

  const initialInvoices = leadData.invoices && leadData.invoices.length > 0
    ? leadData.invoices
    : (leadData.invoiceNumber || leadData.invoiceDate || (typeof leadData.invoiceAmount === "number" && leadData.invoiceAmount > 0))
    ? [
        {
          id: "inv-" + Date.now(),
          invoiceNumber: leadData.invoiceNumber?.trim() || `INV-${newId.slice(-6).toUpperCase()}`,
          invoiceDate: leadData.invoiceDate?.trim() || timestampIso.split("T")[0],
          invoiceAmount: typeof leadData.invoiceAmount === "number" ? leadData.invoiceAmount : leadData.dealValue || 0,
          createdAt: timestampIso,
        },
      ]
    : undefined;

  const newLead: Lead = {
    ...leadData,
    id: newId,
    weightage,
    invoices: initialInvoices,
    createdAt: timestampIso,
    updatedAt: timestampIso,
    journeyLogs: [initialLog],
  };

  // Attempt Firestore Write
  try {
    const docRef = doc(db, COLLECTION_NAME, newId);
    const cleanedLead = sanitizeForFirestore(newLead);
    await setDoc(docRef, cleanedLead);
  } catch (err) {
    console.error("Firestore write failed for lead:", err);
  }

  // Update local storage backup
  const current = getStoredLocalLeads();
  const updated = [newLead, ...current];
  saveStoredLocalLeads(updated);

  return newLead;
}

// Helper to clean phone digits for matching
function cleanDigits(val?: string): string {
  return (val || "").replace(/\D/g, "");
}

// Bulk create B2B Leads in Firestore with deduplication and atomic batching
export async function createLeadsBulk(
  leadsData: Array<
    Omit<Lead, "id" | "createdAt" | "updatedAt" | "journeyLogs" | "weightage"> & {
      journeyNotes?: string;
    }
  >
): Promise<Lead[]> {
  if (leadsData.length === 0) return [];

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  // 1. Fetch current leads to perform deduplication (by Email, Phone, Company+Contact)
  const currentLeads = getStoredLocalLeads();
  const existingEmails = new Set<string>();
  const existingPhones = new Set<string>();
  const existingCompanyContacts = new Set<string>();

  currentLeads.forEach((l) => {
    if (l.contactEmail && l.contactEmail.includes("@")) {
      existingEmails.add(l.contactEmail.toLowerCase().trim());
    }
    const phoneDig = cleanDigits(l.contactPhone);
    if (phoneDig.length >= 8) {
      existingPhones.add(phoneDig.slice(-10));
    }
    const comp = (l.companyName || "").toLowerCase().trim();
    const cont = (l.contactName || "").toLowerCase().trim();
    if (comp && cont) {
      existingCompanyContacts.add(`${comp}|${cont}`);
    }
  });

  // Also track duplicates within the incoming batch itself
  const batchEmails = new Set<string>();
  const batchPhones = new Set<string>();
  const batchCompCont = new Set<string>();

  const nonDuplicateInputs = leadsData.filter((data) => {
    const email = (data.contactEmail || "").toLowerCase().trim();
    const phone = cleanDigits(data.contactPhone).slice(-10);
    const comp = (data.companyName || "").toLowerCase().trim();
    const cont = (data.contactName || "").toLowerCase().trim();
    const compContKey = `${comp}|${cont}`;

    // Check against existing database
    if (email && email.includes("@") && existingEmails.has(email)) return false;
    if (phone && phone.length >= 8 && existingPhones.has(phone)) return false;
    if (comp && cont && existingCompanyContacts.has(compContKey)) return false;

    // Check against current batch
    if (email && email.includes("@")) {
      if (batchEmails.has(email)) return false;
      batchEmails.add(email);
    }
    if (phone && phone.length >= 8) {
      if (batchPhones.has(phone)) return false;
      batchPhones.add(phone);
    }
    if (comp && cont) {
      if (batchCompCont.has(compContKey)) return false;
      batchCompCont.add(compContKey);
    }

    return true;
  });

  if (nonDuplicateInputs.length === 0) {
    return [];
  }

  const createdLeads: Lead[] = nonDuplicateInputs.map((data, idx) => {
    const uniqueId = `lead-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`;
    const weightage = STAGES[data.stage]?.weightage ?? 0;
    const initialLog: JourneyLog = {
      id: `log-${Date.now()}-${idx}`,
      timestamp: timestampIso,
      formattedDate: formattedDate,
      type: "lead_created",
      title: `Lead Sourced - Initial Stage: ${STAGES[data.stage]?.label} (${weightage}%)`,
      description:
        data.journeyNotes ||
        `Created lead for ${data.companyName} with stage ${STAGES[data.stage]?.label}.`,
      author: data.owner || "Sales Representative",
      newStage: data.stage,
    };

    return {
      ...data,
      id: uniqueId,
      weightage,
      createdAt: timestampIso,
      updatedAt: timestampIso,
      journeyLogs: [initialLog],
    };
  });

  // Write in batches of 450 (Firestore limit is 500 per batch)
  const BATCH_SIZE = 450;
  for (let i = 0; i < createdLeads.length; i += BATCH_SIZE) {
    const chunk = createdLeads.slice(i, i + BATCH_SIZE);
    try {
      const batch = writeBatch(db);
      for (const lead of chunk) {
        const docRef = doc(db, COLLECTION_NAME, lead.id);
        batch.set(docRef, sanitizeForFirestore(lead));
      }
      await batch.commit();
    } catch (err) {
      console.warn("Firestore batch write error, attempting single write fallback:", err);
      for (const lead of chunk) {
        try {
          const docRef = doc(db, COLLECTION_NAME, lead.id);
          await setDoc(docRef, sanitizeForFirestore(lead));
        } catch (singleErr) {
          console.error("Single write fallback failed for lead:", lead.id, singleErr);
        }
      }
    }
  }

  // Update local storage backup
  const updated = [...createdLeads, ...currentLeads];
  saveStoredLocalLeads(updated);

  return createdLeads;
}

// Update Lead Stage (Core Requirement: Updates weightage and appends timestamped Journey Log)
export async function updateLeadStage(
  leadId: string,
  newStage: LeadStage,
  notes?: string,
  author: string = "Sales Manager"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  if (target.stage === newStage && !notes) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);
  const oldStage = target.stage;
  const oldWeightage = target.weightage;
  const newWeightage = STAGES[newStage]?.weightage ?? 0;

  const stageLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "stage_change",
    title: `Stage Changed: ${STAGES[oldStage]?.label} (${oldWeightage}%) → ${STAGES[newStage]?.label} (${newWeightage}%)`,
    description:
      notes ||
      `Lead stage advanced to ${STAGES[newStage]?.label}. Weightage updated to ${newWeightage}%.`,
    previousStage: oldStage,
    newStage: newStage,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    stage: newStage,
    weightage: newWeightage,
    updatedAt: timestampIso,
    journeyLogs: [stageLog, ...target.journeyLogs],
  };

  // Attempt Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      stage: newStage,
      weightage: newWeightage,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore update skipped, updating local state", err);
  }

  // Update Local Storage
  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Add Custom Note / Activity Log to Customer Journey
export async function addJourneyNote(
  leadId: string,
  noteText: string,
  author: string = "Sales Representative"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const noteLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "note",
    title: "Customer Touchpoint Logged",
    description: noteText,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    updatedAt: timestampIso,
    journeyLogs: [noteLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore note update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Update Deal Value with timestamped Journey Log
export async function updateDealValue(
  leadId: string,
  newDealValue: number,
  author: string = "Sales Representative"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const previousValue = target.dealValue;
  if (previousValue === newDealValue) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const valueLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "value_update",
    title: `Deal Value Updated to ${formatINR(newDealValue)}`,
    description: `Adjusted estimated deal value from ${formatINR(previousValue)} to ${formatINR(newDealValue)}.`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    dealValue: newDealValue,
    updatedAt: timestampIso,
    journeyLogs: [valueLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      dealValue: newDealValue,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore deal value update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Update Pitched Program with timestamped Journey Log
export async function updateLeadProgram(
  leadId: string,
  newProgram: string,
  author: string = "Sales Representative"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const previousProgram = target.program || "Not Assigned";
  const trimmedNew = newProgram.trim();
  if (previousProgram === trimmedNew) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const programLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "program_update",
    title: `Pitched Program: ${trimmedNew || "Unassigned"}`,
    description: `Changed pitched program from "${previousProgram}" to "${trimmedNew || "Unassigned"}".`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    program: trimmedNew,
    updatedAt: timestampIso,
    journeyLogs: [programLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      program: trimmedNew,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore program update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Update Lead Source with timestamped Journey Log
export async function updateLeadSource(
  leadId: string,
  newSource: string,
  author: string = "Sales Representative"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const previousSource = target.leadSource || "Not Assigned";
  const trimmedNew = newSource.trim();
  if (previousSource === trimmedNew) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const sourceLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "lead_source_update",
    title: `Lead Source: ${trimmedNew || "Unassigned"}`,
    description: `Changed lead source from "${previousSource}" to "${trimmedNew || "Unassigned"}".`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    leadSource: trimmedNew,
    updatedAt: timestampIso,
    journeyLogs: [sourceLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      leadSource: trimmedNew,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore lead source update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Delete Lead
export async function deleteLead(leadId: string): Promise<boolean> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);

  // Clean up any uploaded approach notes from Cloudflare R2 / Firebase Storage / Firestore
  if (target?.approachNotes && target.approachNotes.length > 0) {
    for (const note of target.approachNotes) {
      if (note.storagePath) {
        deleteApproachNoteFromFirebase(leadId, note.storagePath).catch((err) => {
          console.warn("Could not delete approach note file during lead deletion:", err);
        });
      }
    }
  } else if (target?.approachNote) {
    try {
      await deleteApproachNoteFromFirebase(leadId, target.approachNote.storagePath);
    } catch (err) {
      console.warn("Could not delete approach note file during lead deletion:", err);
    }
  }

  // Clean up any uploaded financial documents from Cloudflare R2
  if (target?.financialDocuments && target.financialDocuments.length > 0) {
    for (const docItem of target.financialDocuments) {
      if (docItem.storagePath) {
        deleteFinancialDocumentFromR2(docItem.storagePath).catch((err) => {
          console.warn("Could not delete financial document file during lead deletion:", err);
        });
      }
    }
  }

  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await deleteDoc(docRef);
  } catch (err) {
    console.warn("Firestore delete skipped", err);
  }

  const updated = localLeads.filter((l) => l.id !== leadId);
  saveStoredLocalLeads(updated);
  return true;
}

// Update Lead Owner (Allows Admin to reassign leads to Amit, Gaurav, Preeti, Nikhil, Ruby, etc.)
export async function updateLeadOwner(
  leadId: string,
  newOwner: string,
  author: string = "Administrator"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const previousOwner = target.owner || "Unassigned";
  const trimmedNew = newOwner.trim();
  if (previousOwner === trimmedNew) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const ownerLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "contact_update",
    title: `Owner Reassigned: ${trimmedNew}`,
    description: `Reassigned account ownership from "${previousOwner}" to "${trimmedNew}".`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    owner: trimmedNew,
    updatedAt: timestampIso,
    journeyLogs: [ownerLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      owner: trimmedNew,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore lead owner update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Update Closure Month (e.g. Target conversion deadline "YYYY-MM")
export async function updateLeadClosureMonth(
  leadId: string,
  closureMonth: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const previousMonth = target.closureMonth || "Not Set";
  const trimmedNew = closureMonth.trim();
  if (previousMonth === trimmedNew) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const formattedNew = trimmedNew ? formatClosureMonth(trimmedNew, "full") : "Cleared";
  const formattedPrev = previousMonth !== "Not Set" ? formatClosureMonth(previousMonth, "full") : "Not Set";

  const monthLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "closure_month_update",
    title: `Target Closure Date: ${formattedNew}`,
    description: `Set target conversion deadline from ${formattedPrev} to ${formattedNew}.`,
    author: author,
  };

  const isFullDate = /^\d{4}-\d{2}-\d{2}$/.test(trimmedNew);

  const updatedLead: Lead = {
    ...target,
    closureMonth: trimmedNew || undefined,
    expectedCloseDate: isFullDate ? trimmedNew : target.expectedCloseDate,
    updatedAt: timestampIso,
    journeyLogs: [monthLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    const firestoreUpdates: Record<string, unknown> = {
      closureMonth: trimmedNew || null,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    };
    if (isFullDate) {
      firestoreUpdates.expectedCloseDate = trimmedNew;
    }
    await updateDoc(docRef, firestoreUpdates);
  } catch (err) {
    console.warn("Firestore closure month update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Attach Approach Notes (supports multi-upload of all formats) to lead in Firestore & state
export async function attachLeadApproachNotes(
  leadId: string,
  newNotes: ApproachNote[],
  author: string = "Client Partner"
): Promise<Lead | null> {
  if (!newNotes || newNotes.length === 0) return null;

  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const existingNotes: ApproachNote[] =
    target.approachNotes && target.approachNotes.length > 0
      ? target.approachNotes
      : target.approachNote
      ? [target.approachNote]
      : [];

  const combinedNotes = [
    ...newNotes,
    ...existingNotes.filter(
      (n) =>
        !newNotes.some(
          (nn) =>
            (nn.id && n.id && nn.id === n.id) ||
            (nn.storagePath && n.storagePath && nn.storagePath === n.storagePath)
        )
    ),
  ];

  const noteCount = newNotes.length;
  const noteNames = newNotes.map((n) => n.fileName).join(", ");

  const noteLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "approach_note",
    title:
      noteCount === 1
        ? `Approach Note Attached: ${newNotes[0].fileName}`
        : `${noteCount} Approach Notes Attached`,
    description:
      noteCount === 1
        ? `Attached approach note document (${newNotes[0].fileSize}) to client record: ${newNotes[0].fileName}`
        : `Attached ${noteCount} approach note documents to client record: ${noteNames}`,
    author: author || newNotes[0]?.uploadedBy || "Client Partner",
  };

  const updatedLead: Lead = {
    ...target,
    approachNote: combinedNotes[0] || undefined,
    approachNotes: combinedNotes,
    updatedAt: timestampIso,
    journeyLogs: [noteLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        approachNote: combinedNotes[0] || null,
        approachNotes: combinedNotes,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore approach notes update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Backwards-compatible single note attachment
export async function attachLeadApproachNote(
  leadId: string,
  approachNote: ApproachNote,
  author: string = "Client Partner"
): Promise<Lead | null> {
  return attachLeadApproachNotes(leadId, [approachNote], author);
}

// Remove Approach Note (by note ID or legacy single removal) from lead in Firebase & state
export async function removeLeadApproachNote(
  leadId: string,
  noteIdOrPath?: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const existingNotes: ApproachNote[] =
    target.approachNotes && target.approachNotes.length > 0
      ? target.approachNotes
      : target.approachNote
      ? [target.approachNote]
      : [];

  if (existingNotes.length === 0 && !target.approachNote) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  let noteToRemove: ApproachNote | undefined;
  let remainingNotes: ApproachNote[] = [];

  if (noteIdOrPath) {
    noteToRemove = existingNotes.find(
      (n) => n.id === noteIdOrPath || n.storagePath === noteIdOrPath || n.fileName === noteIdOrPath
    );
    remainingNotes = existingNotes.filter(
      (n) => n !== noteToRemove && n.id !== noteIdOrPath && n.storagePath !== noteIdOrPath
    );
  } else {
    noteToRemove = existingNotes[0] || target.approachNote;
    remainingNotes = [];
  }

  const oldFileName = noteToRemove?.fileName || "Approach Note";

  // Delete underlying file
  if (noteToRemove?.storagePath) {
    try {
      await deleteApproachNoteFromFirebase(leadId, noteToRemove.storagePath);
    } catch (err) {
      console.warn("Could not delete approach note file from storage:", err);
    }
  }

  const removeLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "approach_note",
    title: `Approach Note Removed: ${oldFileName}`,
    description: `Removed attached approach note document (${oldFileName}) from client record.`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    approachNote: remainingNotes[0] || undefined,
    approachNotes: remainingNotes,
    updatedAt: timestampIso,
    journeyLogs: [removeLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        approachNote: remainingNotes[0] || null,
        approachNotes: remainingNotes,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore remove approach note skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Update Company Logo for a Lead
export async function updateLeadCompanyLogo(
  leadId: string,
  logoUrl: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const isReplace = Boolean(target.companyLogo);

  const logoLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "logo_update",
    title: isReplace ? "Company Logo Updated" : "Company Logo Uploaded",
    description: `Updated company logo for ${target.companyName}.`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    companyLogo: logoUrl,
    updatedAt: timestampIso,
    journeyLogs: [logoLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      companyLogo: logoUrl,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore company logo update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Remove Company Logo from a Lead
export async function removeLeadCompanyLogo(
  leadId: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;
  if (!target.companyLogo) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const removeLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "logo_update",
    title: "Company Logo Removed",
    description: `Removed custom company logo for ${target.companyName}.`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    companyLogo: undefined,
    updatedAt: timestampIso,
    journeyLogs: [removeLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      companyLogo: null,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore remove company logo skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Update Company Name for a Lead
export async function updateLeadCompanyName(
  leadId: string,
  newCompanyName: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const cleanName = newCompanyName.trim();
  if (!cleanName) return null;

  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const oldName = target.companyName;
  if (oldName === cleanName) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const nameLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "note",
    title: "Company Name Updated",
    description: `Company name updated from "${oldName}" to "${cleanName}".`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    companyName: cleanName,
    updatedAt: timestampIso,
    journeyLogs: [nameLog, ...target.journeyLogs],
  };

  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      companyName: cleanName,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore company name update skipped, updating local state", err);
  }

  const updatedAll = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedAll);

  return updatedLead;
}

// Update Location / City for a Lead
export async function updateLeadLocation(
  leadId: string,
  newLocation: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const cleanLocation = newLocation.trim();

  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const oldLocation = target.city || "";
  if (oldLocation === cleanLocation) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const locationLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "note",
    title: "Location Updated",
    description: oldLocation
      ? cleanLocation
        ? `Location updated from "${oldLocation}" to "${cleanLocation}".`
        : `Location "${oldLocation}" cleared.`
      : `Location set to "${cleanLocation}".`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    city: cleanLocation || undefined,
    updatedAt: timestampIso,
    journeyLogs: [locationLog, ...target.journeyLogs],
  };

  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(docRef, {
      city: cleanLocation || null,
      updatedAt: timestampIso,
      journeyLogs: updatedLead.journeyLogs,
    });
  } catch (err) {
    console.warn("Firestore location update skipped, updating local state", err);
  }

  const updatedAll = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedAll);

  return updatedLead;
}

// Attach Financial Documents (supports multi-upload of all formats) to lead in Firestore & state
export async function attachLeadFinancialDocuments(
  leadId: string,
  newDocuments: FinancialDocument[],
  author: string = "Client Partner"
): Promise<Lead | null> {
  if (!newDocuments || newDocuments.length === 0) return null;

  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const existingDocs = target.financialDocuments || [];
  // Deduplicate by id if needed
  const combinedDocs = [...newDocuments, ...existingDocs.filter(d => !newDocuments.some(nd => nd.id === d.id))];

  const docCount = newDocuments.length;
  const docNames = newDocuments.map((d) => d.fileName).join(", ");

  const docLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "financial_document",
    title:
      docCount === 1
        ? `Financial Document Attached: ${newDocuments[0].fileName}`
        : `${docCount} Financial Documents Attached`,
    description:
      docCount === 1
        ? `Attached financial document (${newDocuments[0].fileSize}) to client record: ${newDocuments[0].fileName}`
        : `Attached ${docCount} financial documents to client record: ${docNames}`,
    author: author || newDocuments[0]?.uploadedBy || "Client Partner",
  };

  const updatedLead: Lead = {
    ...target,
    financialDocuments: combinedDocs,
    updatedAt: timestampIso,
    journeyLogs: [docLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        financialDocuments: combinedDocs,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore financial documents update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Remove a specific Financial Document from lead in Firebase & state
export async function removeLeadFinancialDocument(
  leadId: string,
  documentId: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const existingDocs = target.financialDocuments || [];
  const docToRemove = existingDocs.find((d) => d.id === documentId);
  if (!docToRemove) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  // Clean up underlying file from Cloudflare R2
  if (docToRemove.storagePath) {
    deleteFinancialDocumentFromR2(docToRemove.storagePath).catch((err) => {
      console.warn("Could not delete financial document file from Cloudflare R2:", err);
    });
  }

  const remainingDocs = existingDocs.filter((d) => d.id !== documentId);

  const removeLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "financial_document",
    title: `Financial Document Removed: ${docToRemove.fileName}`,
    description: `Removed attached financial document (${docToRemove.fileName}) from client record.`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    financialDocuments: remainingDocs,
    updatedAt: timestampIso,
    journeyLogs: [removeLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        financialDocuments: remainingDocs,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore remove financial document skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Add an additional person / contact stakeholder to a Lead
export async function addLeadContact(
  leadId: string,
  contactData: Omit<ContactPerson, "id" | "addedAt">,
  author: string = "Client Partner",
  isPrimary: boolean = false
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const newContact: ContactPerson = {
    id: `contact-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    name: contactData.name.trim(),
    contactNumber: contactData.contactNumber?.trim() || undefined,
    email: contactData.email?.trim() || undefined,
    designation: contactData.designation?.trim() || undefined,
    addedAt: timestampIso,
  };

  const existingContacts = target.additionalContacts || [];

  if (isPrimary) {
    const demotedPrimary: ContactPerson = {
      id: `contact-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: target.contactName || "Previous Contact",
      contactNumber: target.contactPhone || undefined,
      email: target.contactEmail || undefined,
      designation: target.designation || undefined,
      addedAt: timestampIso,
    };

    const updatedContacts = target.contactName ? [demotedPrimary, ...existingContacts] : existingContacts;

    const contactLog: JourneyLog = {
      id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      timestamp: timestampIso,
      formattedDate: formattedDate,
      type: "contact_update",
      title: `Primary Contact Added: ${newContact.name}`,
      description: `Added ${newContact.name}${newContact.designation ? ` (${newContact.designation})` : ""} as the primary contact. ${target.contactName ? `Previous primary contact ${target.contactName} moved to additional stakeholders.` : ""}`,
      author: author,
    };

    const updatedLead: Lead = {
      ...target,
      contactName: newContact.name,
      designation: newContact.designation || undefined,
      contactEmail: newContact.email || target.contactEmail,
      contactPhone: newContact.contactNumber || undefined,
      additionalContacts: updatedContacts,
      updatedAt: timestampIso,
      journeyLogs: [contactLog, ...target.journeyLogs],
    };

    try {
      const docRef = doc(db, COLLECTION_NAME, leadId);
      await updateDoc(
        docRef,
        sanitizeForFirestore({
          contactName: updatedLead.contactName,
          designation: updatedLead.designation || null,
          contactEmail: updatedLead.contactEmail,
          contactPhone: updatedLead.contactPhone || null,
          additionalContacts: updatedContacts,
          updatedAt: timestampIso,
          journeyLogs: updatedLead.journeyLogs,
        })
      );
    } catch (err) {
      console.warn("Firestore add primary contact skipped, updating local state", err);
    }

    const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
    saveStoredLocalLeads(updatedLeads);
    return updatedLead;
  }

  const updatedContacts = [...existingContacts, newContact];

  const contactLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "contact_update",
    title: `Stakeholder Added: ${newContact.name}`,
    description: `Added ${newContact.name}${newContact.designation ? ` (${newContact.designation})` : ""} to client contacts list. Email: ${newContact.email || "N/A"}, Phone: ${newContact.contactNumber || "N/A"}.`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    additionalContacts: updatedContacts,
    updatedAt: timestampIso,
    journeyLogs: [contactLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        additionalContacts: updatedContacts,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore add contact skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Remove an additional person / contact stakeholder from a Lead
export async function removeLeadContact(
  leadId: string,
  contactId: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const existingContacts = target.additionalContacts || [];
  const contactToRemove = existingContacts.find((c) => c.id === contactId);
  if (!contactToRemove) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const remainingContacts = existingContacts.filter((c) => c.id !== contactId);

  const removeLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "contact_update",
    title: `Stakeholder Removed: ${contactToRemove.name}`,
    description: `Removed ${contactToRemove.name} from client contacts list.`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    additionalContacts: remainingContacts,
    updatedAt: timestampIso,
    journeyLogs: [removeLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        additionalContacts: remainingContacts,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore remove contact skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Update multiple contacts on a Lead (e.g. edit contact details)
export async function updateLeadContacts(
  leadId: string,
  contacts: ContactPerson[],
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const updatedLead: Lead = {
    ...target,
    additionalContacts: contacts,
    updatedAt: timestampIso,
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        additionalContacts: contacts,
        updatedAt: timestampIso,
      })
    );
  } catch (err) {
    console.warn("Firestore update contacts skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Update primary contact on a Lead
export async function updateLeadPrimaryContact(
  leadId: string,
  contactData: {
    contactName: string;
    designation?: string;
    contactEmail: string;
    contactPhone?: string;
  },
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const contactLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "contact_update",
    title: `Primary Contact Updated: ${contactData.contactName}`,
    description: `Updated primary contact details for ${contactData.contactName} (${contactData.designation || "No title"}).`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    contactName: contactData.contactName.trim(),
    designation: contactData.designation?.trim() || undefined,
    contactEmail: contactData.contactEmail.trim(),
    contactPhone: contactData.contactPhone?.trim() || undefined,
    updatedAt: timestampIso,
    journeyLogs: [contactLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        contactName: updatedLead.contactName,
        designation: updatedLead.designation || null,
        contactEmail: updatedLead.contactEmail,
        contactPhone: updatedLead.contactPhone || null,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore update primary contact skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Edit a specific additional contact on a Lead
export async function editLeadContact(
  leadId: string,
  contactId: string,
  updatedData: Partial<ContactPerson>,
  author: string = "Client Partner",
  isPrimary: boolean = false
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const existingContacts = target.additionalContacts || [];
  const contactIndex = existingContacts.findIndex((c) => c.id === contactId);
  if (contactIndex === -1) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const oldContact = existingContacts[contactIndex];
  const updatedContact: ContactPerson = {
    ...oldContact,
    ...updatedData,
    name: (updatedData.name !== undefined ? updatedData.name : oldContact.name).trim(),
    contactNumber:
      updatedData.contactNumber !== undefined
        ? updatedData.contactNumber?.trim() || undefined
        : oldContact.contactNumber,
    email:
      updatedData.email !== undefined
        ? updatedData.email?.trim() || undefined
        : oldContact.email,
    designation:
      updatedData.designation !== undefined
        ? updatedData.designation?.trim() || undefined
        : oldContact.designation,
  };

  if (isPrimary) {
    const demotedPrimary: ContactPerson = {
      id: `contact-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: target.contactName || "Previous Contact",
      contactNumber: target.contactPhone || undefined,
      email: target.contactEmail || undefined,
      designation: target.designation || undefined,
      addedAt: timestampIso,
    };

    const remainingContacts = existingContacts.filter((c) => c.id !== contactId);
    const updatedContacts = target.contactName ? [demotedPrimary, ...remainingContacts] : remainingContacts;

    const promoLog: JourneyLog = {
      id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      timestamp: timestampIso,
      formattedDate: formattedDate,
      type: "contact_update",
      title: `Primary Contact Changed to: ${updatedContact.name}`,
      description: `${updatedContact.name}${updatedContact.designation ? ` (${updatedContact.designation})` : ""} is now the primary contact. ${target.contactName ? `Previous primary contact ${target.contactName} moved to additional stakeholders.` : ""}`,
      author: author,
    };

    const updatedLead: Lead = {
      ...target,
      contactName: updatedContact.name,
      designation: updatedContact.designation || undefined,
      contactEmail: updatedContact.email || target.contactEmail,
      contactPhone: updatedContact.contactNumber || undefined,
      additionalContacts: updatedContacts,
      updatedAt: timestampIso,
      journeyLogs: [promoLog, ...target.journeyLogs],
    };

    try {
      const docRef = doc(db, COLLECTION_NAME, leadId);
      await updateDoc(
        docRef,
        sanitizeForFirestore({
          contactName: updatedLead.contactName,
          designation: updatedLead.designation || null,
          contactEmail: updatedLead.contactEmail,
          contactPhone: updatedLead.contactPhone || null,
          additionalContacts: updatedContacts,
          updatedAt: timestampIso,
          journeyLogs: updatedLead.journeyLogs,
        })
      );
    } catch (err) {
      console.warn("Firestore edit and promote contact skipped, updating local state", err);
    }

    const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
    saveStoredLocalLeads(updatedLeads);
    return updatedLead;
  }

  const updatedContacts = [...existingContacts];
  updatedContacts[contactIndex] = updatedContact;

  const editLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "contact_update",
    title: `Stakeholder Updated: ${updatedContact.name}`,
    description: `Updated contact details for ${updatedContact.name} (${updatedContact.designation || "Stakeholder"}).`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    additionalContacts: updatedContacts,
    updatedAt: timestampIso,
    journeyLogs: [editLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        additionalContacts: updatedContacts,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore edit contact skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Make an existing contact the Primary Contact on a Lead
export async function setLeadPrimaryContact(
  leadId: string,
  contactId: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const existingContacts = target.additionalContacts || [];
  const contactToPromote = existingContacts.find((c) => c.id === contactId);
  if (!contactToPromote) return target;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const demotedPrimary: ContactPerson = {
    id: `contact-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    name: target.contactName || "Previous Contact",
    contactNumber: target.contactPhone || undefined,
    email: target.contactEmail || undefined,
    designation: target.designation || undefined,
    addedAt: timestampIso,
  };

  const remainingContacts = existingContacts.filter((c) => c.id !== contactId);
  const updatedContacts = target.contactName ? [demotedPrimary, ...remainingContacts] : remainingContacts;

  const promoLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "contact_update",
    title: `Primary Contact Changed to: ${contactToPromote.name}`,
    description: `${contactToPromote.name}${contactToPromote.designation ? ` (${contactToPromote.designation})` : ""} is now the primary contact. ${target.contactName ? `Previous primary contact ${target.contactName} moved to additional stakeholders.` : ""}`,
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    contactName: contactToPromote.name,
    designation: contactToPromote.designation || undefined,
    contactEmail: contactToPromote.email || target.contactEmail,
    contactPhone: contactToPromote.contactNumber || undefined,
    additionalContacts: updatedContacts,
    updatedAt: timestampIso,
    journeyLogs: [promoLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        contactName: updatedLead.contactName,
        designation: updatedLead.designation || null,
        contactEmail: updatedLead.contactEmail,
        contactPhone: updatedLead.contactPhone || null,
        additionalContacts: updatedContacts,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore set primary contact skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

/**
 * Marks an upcoming/due target closing date or follow-up for a pipeline lead as completed:
 * clears expectedCloseDate and adds an audit journey log.
 */
export async function completeLeadFollowup(
  leadId: string,
  author: string = "Admin User",
  note?: string
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  const completionLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "note",
    title: "Follow-up Target Completed",
    description: note || "Scheduled target follow-up date marked as completed.",
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    expectedCloseDate: "",
    updatedAt: timestampIso,
    journeyLogs: [completionLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        expectedCloseDate: null,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore complete lead follow-up skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}




// Save all invoices for a lead (re-calculates summary and syncs)
export async function saveLeadInvoices(
  leadId: string,
  invoices: LeadInvoice[],
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const now = new Date();
  const timestampIso = now.toISOString();
  const formattedDate = formatTimestamp(now);

  // Clean, filter, and sort valid invoices in ascending order of invoice date
  const cleanInvoices = invoices
    .map((inv) => ({
      id: inv.id || "inv-" + Date.now() + "-" + Math.floor(100 + Math.random() * 900),
      invoiceNumber: inv.invoiceNumber?.trim() || `INV-${target.id.slice(-6).toUpperCase()}`,
      invoiceDate: inv.invoiceDate?.trim() || now.toISOString().split("T")[0],
      invoiceAmount: typeof inv.invoiceAmount === "number" && !isNaN(inv.invoiceAmount) ? inv.invoiceAmount : 0,
      billed: inv.billed !== undefined ? Boolean(inv.billed) : true,
      notes: inv.notes?.trim() || undefined,
      createdAt: inv.createdAt || timestampIso,
      updatedAt: timestampIso,
    }))
    .sort(compareInvoiceDatesAsc);

  const totalInvoiced = cleanInvoices.reduce((sum, inv) => sum + (inv.invoiceAmount || 0), 0);
  const latestInvoice = cleanInvoices.length > 0 ? cleanInvoices[cleanInvoices.length - 1] : null;

  const invoiceLog: JourneyLog = {
    id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    timestamp: timestampIso,
    formattedDate: formattedDate,
    type: "invoice_update",
    title: cleanInvoices.length > 0
      ? `Invoices Updated: ${cleanInvoices.length} Invoices (${formatINR(totalInvoiced)})`
      : "Invoices Cleared",
    description: cleanInvoices.length > 0
      ? `Current invoices: ${cleanInvoices
          .map((i) => `#${i.invoiceNumber} (${formatINR(i.invoiceAmount)})`)
          .join(", ")}.`
      : "All invoice entries removed.",
    author: author,
  };

  const updatedLead: Lead = {
    ...target,
    invoices: cleanInvoices,
    invoiceNumber: latestInvoice ? latestInvoice.invoiceNumber : undefined,
    invoiceDate: latestInvoice ? latestInvoice.invoiceDate : undefined,
    invoiceAmount: totalInvoiced > 0 ? totalInvoiced : undefined,
    updatedAt: timestampIso,
    journeyLogs: [invoiceLog, ...target.journeyLogs],
  };

  // Firestore Update
  try {
    const docRef = doc(db, COLLECTION_NAME, leadId);
    await updateDoc(
      docRef,
      sanitizeForFirestore({
        invoices: cleanInvoices,
        invoiceNumber: latestInvoice?.invoiceNumber || null,
        invoiceDate: latestInvoice?.invoiceDate || null,
        invoiceAmount: totalInvoiced > 0 ? totalInvoiced : null,
        updatedAt: timestampIso,
        journeyLogs: updatedLead.journeyLogs,
      })
    );
  } catch (err) {
    console.warn("Firestore saveLeadInvoices update skipped, updating local state", err);
  }

  const updatedLeads = localLeads.map((l) => (l.id === leadId ? updatedLead : l));
  saveStoredLocalLeads(updatedLeads);

  return updatedLead;
}

// Add a single new invoice to a lead
export async function addLeadInvoice(
  leadId: string,
  invoiceData: {
    invoiceNumber: string;
    invoiceDate: string;
    invoiceAmount: number;
    billed?: boolean;
    notes?: string;
  },
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const currentInvoices = getLeadInvoices(target);
  const newInvoice: LeadInvoice = {
    id: "inv-" + Date.now() + "-" + Math.floor(100 + Math.random() * 900),
    invoiceNumber: invoiceData.invoiceNumber.trim(),
    invoiceDate: invoiceData.invoiceDate.trim(),
    invoiceAmount: invoiceData.invoiceAmount,
    billed: invoiceData.billed !== undefined ? Boolean(invoiceData.billed) : true,
    notes: invoiceData.notes?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  return saveLeadInvoices(leadId, [...currentInvoices, newInvoice], author);
}

// Update a specific invoice by its ID
export async function updateLeadSingleInvoice(
  leadId: string,
  invoiceId: string,
  updates: Partial<LeadInvoice>,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const currentInvoices = getLeadInvoices(target);
  let matched = false;
  const updatedInvoices = currentInvoices.map((inv) => {
    if (inv.id === invoiceId) {
      matched = true;
      return {
        ...inv,
        ...updates,
        invoiceNumber: updates.invoiceNumber !== undefined ? updates.invoiceNumber.trim() : inv.invoiceNumber,
        invoiceDate: updates.invoiceDate !== undefined ? updates.invoiceDate.trim() : inv.invoiceDate,
        invoiceAmount:
          typeof updates.invoiceAmount === "number" && !isNaN(updates.invoiceAmount)
            ? updates.invoiceAmount
            : inv.invoiceAmount,
        billed: updates.billed !== undefined ? Boolean(updates.billed) : inv.billed !== false,
        notes: updates.notes !== undefined ? updates.notes?.trim() || undefined : inv.notes,
        updatedAt: new Date().toISOString(),
      };
    }
    return inv;
  });

  // If not matched (e.g. legacy invoice or new ID), push or update first
  if (!matched) {
    if (updatedInvoices.length > 0) {
      updatedInvoices[0] = {
        ...updatedInvoices[0],
        ...updates,
      };
    } else {
      updatedInvoices.push({
        id: invoiceId || "inv-" + Date.now(),
        invoiceNumber: updates.invoiceNumber || "INV-001",
        invoiceDate: updates.invoiceDate || new Date().toISOString().split("T")[0],
        invoiceAmount: updates.invoiceAmount || 0,
        notes: updates.notes,
        createdAt: new Date().toISOString(),
      });
    }
  }

  return saveLeadInvoices(leadId, updatedInvoices, author);
}

// Delete a single invoice from a lead
export async function deleteLeadInvoice(
  leadId: string,
  invoiceId: string,
  author: string = "Client Partner"
): Promise<Lead | null> {
  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const currentInvoices = getLeadInvoices(target);
  const filtered = currentInvoices.filter((inv) => inv.id !== invoiceId);
  return saveLeadInvoices(leadId, filtered, author);
}

// Update Lead Invoice Details (invoiceNumber, invoiceDate, invoiceAmount) - maintains full backward compatibility
export async function updateLeadInvoiceDetails(
  leadId: string,
  invoiceData: {
    invoiceNumber?: string;
    invoiceDate?: string;
    invoiceAmount?: number;
    invoices?: LeadInvoice[];
  },
  author: string = "Client Partner"
): Promise<Lead | null> {
  // If multiple invoices array is passed directly, use saveLeadInvoices
  if (Array.isArray(invoiceData.invoices)) {
    return saveLeadInvoices(leadId, invoiceData.invoices, author);
  }

  const localLeads = getStoredLocalLeads();
  const target = localLeads.find((l) => l.id === leadId);
  if (!target) return null;

  const cleanInvoiceNo = invoiceData.invoiceNumber?.trim() || undefined;
  const cleanInvoiceDate = invoiceData.invoiceDate?.trim() || undefined;
  const cleanInvoiceAmount =
    typeof invoiceData.invoiceAmount === "number" && !isNaN(invoiceData.invoiceAmount)
      ? invoiceData.invoiceAmount
      : undefined;

  const existingInvoices = getLeadInvoices(target);

  if (cleanInvoiceNo || cleanInvoiceDate || cleanInvoiceAmount !== undefined) {
    if (existingInvoices.length <= 1) {
      const singleInvoice: LeadInvoice = {
        id: existingInvoices[0]?.id || "inv-" + Date.now(),
        invoiceNumber: cleanInvoiceNo || existingInvoices[0]?.invoiceNumber || `INV-${target.id.slice(-6).toUpperCase()}`,
        invoiceDate: cleanInvoiceDate || existingInvoices[0]?.invoiceDate || new Date().toISOString().split("T")[0],
        invoiceAmount: cleanInvoiceAmount !== undefined ? cleanInvoiceAmount : existingInvoices[0]?.invoiceAmount || 0,
        createdAt: existingInvoices[0]?.createdAt || new Date().toISOString(),
      };
      return saveLeadInvoices(leadId, [singleInvoice], author);
    } else {
      // If target already has multiple invoices, update the most recent one or match by number
      const updatedList = [...existingInvoices];
      const lastIdx = updatedList.length - 1;
      updatedList[lastIdx] = {
        ...updatedList[lastIdx],
        invoiceNumber: cleanInvoiceNo || updatedList[lastIdx].invoiceNumber,
        invoiceDate: cleanInvoiceDate || updatedList[lastIdx].invoiceDate,
        invoiceAmount: cleanInvoiceAmount !== undefined ? cleanInvoiceAmount : updatedList[lastIdx].invoiceAmount,
      };
      return saveLeadInvoices(leadId, updatedList, author);
    }
  }

  return target;
}
