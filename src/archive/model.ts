export const COMPLETION_SOURCES = ["WhatsApp", "Verbal", "Other", "Email"] as const;
export type CompletionSource = (typeof COMPLETION_SOURCES)[number];

export interface CompletionDetails {
  completedOn: string;
  source: CompletionSource;
  notes: string;
  resources: string[];
}

export const MAX_FINAL_IMAGES = 4;

export const MAX_PDF_BYTES = 20 * 1024 * 1024;

// Retain the cover and sample the whole document within the existing preview budget.
export function previewPages(pageCount: number, slots: number): number[] {
  if (!Number.isSafeInteger(pageCount) || pageCount < 1 || !Number.isInteger(slots) || slots < 1) {
    throw new Error("Cannot prepare PDF pages.");
  }
  const n = Math.min(pageCount, slots, MAX_FINAL_IMAGES);
  return n === 1 ? [1] : Array.from({ length: n }, (_, i) => 1 + Math.round(i * (pageCount - 1) / (n - 1)));
}
