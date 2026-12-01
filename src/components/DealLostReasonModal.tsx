"use client";

import React, { useState, useEffect } from "react";
import { Lead } from "@/types/lead";
import { STAGES } from "@/constants/stages";
import { formatINR } from "@/lib/formatters";
import { X, XCircle, Loader2, AlertCircle } from "lucide-react";

const DEAL_LOST_REASON_CATEGORIES = [
  "Budget Constraints",
  "Competitor Selected",
  "Timing / Postponed",
  "No Response / Went Silent",
  "Scope / Requirement Mismatch",
  "Decision Maker Changed",
  "Other",
] as const;

interface DealLostReasonModalProps {
  isOpen: boolean;
  lead: Lead | null;
  onClose: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
}

/**
 * Modal popup for capturing the structured reason when moving a lead to Deal Lost.
 */
export const DealLostReasonModal: React.FC<DealLostReasonModalProps> = ({
  isOpen,
  lead,
  onClose,
  onConfirm,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [details, setDetails] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setSelectedCategory("");
    setDetails("");
    setIsSubmitting(false);
  }, [isOpen, lead?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !lead) return null;

  const trimmedDetails = details.trim();
  const isValid =
    selectedCategory === "Other"
      ? trimmedDetails.length > 0
      : Boolean(selectedCategory) || trimmedDetails.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || isSubmitting) return;

    let formattedReason = "";
    if (selectedCategory && selectedCategory !== "Other") {
      formattedReason = trimmedDetails
        ? `${selectedCategory}: ${trimmedDetails}`
        : `Reason: ${selectedCategory}`;
    } else {
      formattedReason = trimmedDetails;
    }

    setIsSubmitting(true);
    try {
      await onConfirm(formattedReason);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-fadeIn"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-rose-500/10 via-transparent to-transparent flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20">
              <XCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                Move to Deal Lost
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select a reason and add context before archiving this deal.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!isSubmitting) onClose();
            }}
            disabled={isSubmitting}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Lead Summary Strip */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="font-bold text-slate-900 dark:text-white block truncate">
                {lead.companyName}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Current Stage: {STAGES[lead.stage]?.label || lead.stage}
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/70 shrink-0">
              {formatINR(lead.dealValue || 0)}
            </span>
          </div>

          {/* Quick Reason Category Chips */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
              Primary Reason
            </label>
            <div className="flex flex-wrap gap-2">
              {DEAL_LOST_REASON_CATEGORIES.map((category) => {
                const isSelected = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() =>
                      setSelectedCategory((prev) => (prev === category ? "" : category))
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      isSelected
                        ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-700"
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reason Details Textarea */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>
                Additional Notes{" "}
                {selectedCategory === "Other" ? (
                  <span className="text-rose-500">*</span>
                ) : (
                  <span className="text-slate-400 font-normal">(Optional if category chosen)</span>
                )}
              </span>
            </label>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={3}
              autoFocus
              placeholder="Add specific details about why this deal was lost (saved in Journey Log & Deals Lost archive)..."
              className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
            />
            {selectedCategory === "Other" && !trimmedDetails && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400 flex items-center space-x-1">
                <AlertCircle className="w-3 h-3 shrink-0" />
                <span>Please describe the reason when &ldquo;Other&rdquo; is selected.</span>
              </p>
            )}
          </div>

          {/* Footer Actions */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid || isSubmitting}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Archiving...</span>
                </>
              ) : (
                <>
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Confirm Deal Lost</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
